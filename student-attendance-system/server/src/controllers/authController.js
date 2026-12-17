const respondError = require('../utils/respondError');
const Account = require('../models/Account');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const { generateToken, setMediaCookie, clearMediaCookie } = require('../services/jwtService');
const { loginLock } = require('../middleware/rateLimit');
const { passwordProblem } = require('../utils/password');
const mail = require('../services/mailService');

/**
 * Build the frontend-safe user object returned after login or /me.
 * Never exposes passwordHash, activation/reset tokens or faceEmbedding.
 */
const buildUserResponse = async (account) => {
    const base = {
        profilePhoto: account.profilePhoto || '',
        subject: account.subject || '',
        description: account.description || '',
        id: account._id,
        name: account.name,
        email: account.email,
        role: account.role,
        isActive: account.isActive
    };
    if (account.role === 'teacher' && account.teacherProfileId) {
        const teacher = await Teacher.findById(account.teacherProfileId);
        if (teacher) {
            base.profileId = teacher._id;
            base.subject = teacher.subject;
            base.description = teacher.description;
            base.profilePhoto = teacher.profilePhoto;
        }
    }
    if (account.role === 'student' && account.studentProfileId) {
        const student = await Student.findById(account.studentProfileId).select('-faceEmbedding');
        if (student) {
            base.profileId = student._id;
            base.studentId = student.studentId;
            base.class = student.class;
            base.section = student.section;
            base.profilePhoto = student.profilePhoto;
        }
    }
    return base;
};

let dummy;
const dummyHash = () => (dummy ||= require('bcryptjs').hashSync(require('crypto').randomBytes(16).toString('hex'), 12));

const badRequest = (res, message) => res.status(400).json({ success: false, message });

// POST /api/auth/login — all roles. Repeated failures lock the email for 15 minutes.
exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) return badRequest(res, 'Please provide email and password');
        const normalizedEmail = email.toLowerCase().trim();
        const locked = loginLock.lockedFor(normalizedEmail);
        if (locked)
            return res.status(429).json({
                success: false,
                code: 'ACCOUNT_LOCKED',
                message: `Too many failed attempts. Try again in ${locked} minute(s) or reset your password.`
            });
        const account = await Account.findOne({ email: normalizedEmail }).select('+passwordHash');
        // Compare against a dummy hash when the email is unknown so response timing does not reveal accounts.
        const isMatch = account
            ? await account.comparePassword(password)
            : await require('bcryptjs').compare(password, dummyHash());
        if (!account || !isMatch) {
            loginLock.fail(normalizedEmail);
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }
        loginLock.clear(normalizedEmail);
        if (!account.isActive) {
            return res.status(401).json({
                success: false,
                message: 'Account is inactive. Please complete activation or contact your administrator.'
            });
        }
        const token = generateToken(account);
        setMediaCookie(req, res, token);
        return res.status(200).json({ success: true, token, user: await buildUserResponse(account) });
    } catch (error) {
        return respondError(res, error);
    }
};

// GET /api/auth/me — also refreshes the HttpOnly media cookie used for profile photos.
exports.getMe = async (req, res) => {
    try {
        if (req.authToken) setMediaCookie(req, res, req.authToken);
        return res.status(200).json({ success: true, user: await buildUserResponse(req.account) });
    } catch (error) {
        return respondError(res, error);
    }
};

// POST /api/auth/logout — clears the media cookie. Bearer tokens are discarded by the client.
exports.logout = (req, res) => {
    clearMediaCookie(req, res);
    res.json({ success: true, message: 'Signed out' });
};

const tokenAccount = (field, token) =>
    Account.findOne({ [field]: Account.hashToken(token) }).select(
        '+activationTokenHash +activationTokenExpiry +resetTokenHash +resetTokenExpiry +passwordHash'
    );

// POST /api/auth/activate — consume an activation token and set the first password.
exports.activate = async (req, res) => {
    try {
        const { token, password } = req.body;
        if (!token || !password) return badRequest(res, 'Token and password are required');
        const problem = passwordProblem(password);
        if (problem) return badRequest(res, problem);
        const targetAccount = await tokenAccount('activationTokenHash', token);
        if (!targetAccount || targetAccount.isActive || !targetAccount.verifyActivationToken(token))
            return badRequest(res, 'Invalid or expired activation token');
        // Consume the token atomically so two concurrent activations cannot both succeed.
        const claimed = await Account.updateOne(
            { _id: targetAccount._id, activationTokenHash: targetAccount.activationTokenHash, isActive: false },
            { $unset: { activationTokenHash: 1, activationTokenExpiry: 1 } }
        );
        if (!claimed.modifiedCount) return badRequest(res, 'Invalid or expired activation token');
        targetAccount.activationTokenHash = undefined;
        targetAccount.activationTokenExpiry = undefined;
        await targetAccount.replacePassword(password);
        targetAccount.isActive = true;
        await targetAccount.save();
        return res.status(200).json({ success: true, message: 'Account activated successfully. You can now log in.' });
    } catch (error) {
        return respondError(res, error);
    }
};

// PUT /api/auth/change-password — all roles. Revokes other sessions and returns a fresh token.
exports.changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (!currentPassword || !newPassword) return badRequest(res, 'Please provide current and new password');
        const problem = passwordProblem(newPassword);
        if (problem) return badRequest(res, problem);
        if (currentPassword === newPassword) return badRequest(res, 'Choose a new password that differs from the current one.');
        const account = await Account.findById(req.accountId).select('+passwordHash');
        if (!(await account.comparePassword(currentPassword)))
            return res.status(401).json({ success: false, message: 'Current password is incorrect' });
        await account.replacePassword(newPassword);
        await account.save();
        const token = generateToken(account);
        setMediaCookie(req, res, token);
        return res.status(200).json({ success: true, message: 'Password changed successfully', token });
    } catch (error) {
        return respondError(res, error);
    }
};

// POST /api/auth/forgot-password — emails a one-hour reset link when SMTP is configured.
exports.forgotPassword = async (req, res) => {
    try {
        const email = typeof req.body.email === 'string' ? req.body.email.toLowerCase().trim() : '';
        if (!email) return badRequest(res, 'Enter your account email.');
        if (!mail.configured())
            return res.status(503).json({
                success: false,
                code: 'EMAIL_UNAVAILABLE',
                message: 'Password reset by email is not configured. Ask your administrator to reset your password.'
            });
        const account = await Account.findOne({ email, isActive: true }).select('+resetTokenHash +resetTokenExpiry');
        if (account) {
            const token = account.generateResetToken(60);
            await account.save();
            await mail.send({
                to: account.email,
                subject: 'Reset your Smart Attendance password',
                text: `Hello ${account.name},\n\nUse this link within one hour to choose a new password:\n${mail.frontendUrl()}/reset-password?token=${token}\n\nIf you did not request a reset, ignore this email.`
            });
        }
        // Same response whether or not the email exists.
        return res.json({ success: true, message: 'If an active account uses that email, a reset link has been sent.' });
    } catch (error) {
        return respondError(res, error);
    }
};

// POST /api/auth/reset-password — consume a reset token and set a new password.
exports.resetPassword = async (req, res) => {
    try {
        const { token, password } = req.body;
        if (!token || !password) return badRequest(res, 'Token and password are required');
        const problem = passwordProblem(password);
        if (problem) return badRequest(res, problem);
        const account = await tokenAccount('resetTokenHash', token);
        if (!account || !account.isActive || !account.resetTokenExpiry || account.resetTokenExpiry < new Date())
            return badRequest(res, 'This reset link is invalid or has expired. Request a new one.');
        await account.replacePassword(password);
        await account.save();
        loginLock.clear(account.email);
        return res.json({ success: true, message: 'Password updated. You can now sign in.' });
    } catch (error) {
        return respondError(res, error);
    }
};

// POST /api/auth/register — public registration is disabled.
exports.register = async (req, res) =>
    res.status(403).json({
        success: false,
        message:
            'Public registration is disabled. Accounts are created by an Admin. Use the activation link you were sent.'
    });

// GET /api/auth/activation-context?token=<raw> — name, role and email for a valid pending invitation only.
exports.getActivationContext = async (req, res) => {
    try {
        const rawToken = req.query.token;
        if (!rawToken) return badRequest(res, 'Token is required');
        const account = await tokenAccount('activationTokenHash', rawToken);
        if (!account || account.isActive || !account.verifyActivationToken(rawToken))
            return badRequest(res, 'Invalid or expired activation token');
        return res.status(200).json({
            success: true,
            context: { name: account.name, role: account.role, email: account.email }
        });
    } catch (error) {
        return respondError(res, error);
    }
};

exports.buildUserResponse = buildUserResponse;
