const crypto = require('crypto');
const Account = require('../models/Account');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const A = require('../services/academicService');
const D = require('../services/administrationService');
const mail = require('../services/mailService');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITATION_MINUTES = 4320; // 72 hours
const randomSecret = () => crypto.randomBytes(32).toString('hex');
function cleanEmail(value) {
    const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (!EMAIL.test(email)) A.fail(400, 'Enter a valid email address.');
    return email;
}
// Message for staff: the link was emailed, or must be handed over securely.
const handoff = (invitation) =>
    invitation.emailed
        ? 'An activation email was sent.'
        : 'Email delivery is not configured. Share the activation link with the account holder privately.';

// Creates an inactive account with an unusable password and a fresh activation invitation.
async function invite(fields) {
    const account = new Account({ ...fields, isActive: false });
    await account.setPassword(randomSecret());
    const token = account.generateActivationToken(INVITATION_MINUTES);
    await account.save();
    return { account, invitation: await mail.invitation(account, token) };
}

// PATCH /api/admin/accounts/:accountId/status
exports.setAccountStatus = D.wrap(async (req, res) => {
    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') A.fail(400, 'isActive must be a boolean.');
    if (req.params.accountId === String(req.accountId)) A.fail(400, 'You cannot change your own account status.');
    const account = await Account.findById(A.id(req.params.accountId)).select('+activationTokenHash');
    if (!account) A.fail(404, 'Account not found.');
    if (isActive && account.activationTokenHash)
        A.fail(409, 'The account holder must complete password activation first.');
    if (!isActive && account.role === 'admin' && account.isActive) {
        const activeAdmins = await Account.countDocuments({ role: 'admin', isActive: true });
        if (activeAdmins <= 1) A.fail(409, 'At least one active administrator is required.');
    }
    account.isActive = isActive;
    await account.save();
    await D.audit(req, isActive ? 'ACTIVATE_ACCOUNT' : 'DEACTIVATE_ACCOUNT', 'Account', account.id, { role: account.role });
    res.json({
        success: true,
        message: `Account ${isActive ? 'activated' : 'deactivated'} successfully`,
        account: account.toPublicJSON()
    });
});

// POST /api/admin/onboard-teacher — Teacher profile + invited account
exports.onboardTeacher = D.wrap(async (req, res) => {
    const name = A.text(req.body.name, 'Name');
    const email = cleanEmail(req.body.email);
    if (await Account.exists({ email })) A.fail(409, 'An account with this email already exists.');
    let teacher = await Teacher.findOne({ email });
    if (teacher && (await Account.exists({ teacherProfileId: teacher._id })))
        A.fail(409, 'This teacher already has an account.');
    const created = !teacher;
    if (created) teacher = await Teacher.create({ name, email, subject: typeof req.body.subject === 'string' ? req.body.subject.trim() : '' });
    let result;
    try {
        result = await invite({ name, email, role: 'teacher', teacherProfileId: teacher._id });
    } catch (error) {
        if (created) await teacher.deleteOne();
        throw error;
    }
    await D.audit(req, 'ONBOARD_TEACHER', 'Teacher', teacher.id, { name, email });
    res.status(201).json({
        success: true,
        message: 'Teacher account created. ' + handoff(result.invitation),
        account: result.account.toPublicJSON(),
        invitation: result.invitation
    });
});

// POST /api/admin/onboard-admin — additional administrator, invited by email/link
exports.onboardAdmin = D.wrap(async (req, res) => {
    const name = A.text(req.body.name, 'Name');
    const email = cleanEmail(req.body.email);
    if (await Account.exists({ email })) A.fail(409, 'An account with this email already exists.');
    const { account, invitation } = await invite({ name, email, role: 'admin' });
    await D.audit(req, 'ONBOARD_ADMIN', 'Account', account.id, { name, email });
    res.status(201).json({
        success: true,
        message: 'Administrator account created. ' + handoff(invitation),
        account: account.toPublicJSON(),
        invitation
    });
});

// POST /api/admin/onboard-student and /api/teacher/onboard-student
// Invite an existing Student profile. Teachers may only invite students in their current scope.
exports.onboardStudent = D.wrap(async (req, res) => {
    const student = await Student.findById(A.id(req.body.studentProfileId));
    if (!student) A.fail(404, 'Student record not found.');
    await D.assertStudentWrite(req, student._id);
    if (student.status === 'archived') A.fail(409, 'Restore the archived student before inviting them.');
    if (!student.email) A.fail(400, 'Student has no email address. Add an email to the student record first.');
    const email = student.email.toLowerCase().trim();
    let account = await Account.findOne({ email }).select('+activationTokenHash');
    let invitation;
    if (account) {
        if (account.role !== 'student' || String(account.studentProfileId) !== String(student._id))
            A.fail(409, 'Email belongs to another account or profile.');
        if (account.isActive) A.fail(409, 'Student already has an active account.');
        if (!account.activationTokenHash) A.fail(403, 'Account disabled. Contact your administrator.');
        const token = account.generateActivationToken(INVITATION_MINUTES);
        await account.save();
        invitation = await mail.invitation(account, token);
    } else {
        if (await Account.exists({ studentProfileId: student._id })) A.fail(409, 'Student already has an account linked.');
        ({ account, invitation } = await invite({ name: student.name, email, role: 'student', studentProfileId: student._id }));
    }
    await D.audit(req, 'ONBOARD_STUDENT', 'Student', student.id, { email });
    res.status(201).json({
        success: true,
        message: 'Student invitation created. ' + handoff(invitation),
        account: account.toPublicJSON(),
        invitation
    });
});

// POST /api/admin/accounts/:accountId/invitation
// Reissue only an unfinished invitation; role, password and profile links remain unchanged.
exports.reissueInvitation = D.wrap(async (req, res) => {
    const account = await Account.findById(A.id(req.params.accountId)).select('+activationTokenHash +activationTokenExpiry');
    if (!account) A.fail(404, 'Account not found.');
    if (account.isActive || !account.activationTokenHash) A.fail(409, 'Only pending invitations can be reissued.');
    const previous = account.activationTokenHash;
    const token = account.generateActivationToken(INVITATION_MINUTES);
    const changed = await Account.findOneAndUpdate(
        { _id: account._id, isActive: false, activationTokenHash: previous },
        { $set: { activationTokenHash: account.activationTokenHash, activationTokenExpiry: account.activationTokenExpiry } },
        { new: true }
    ).select('+activationTokenHash +activationTokenExpiry');
    if (!changed) A.fail(409, 'Invitation changed. Refresh before trying again.');
    const invitation = await mail.invitation(changed, token);
    await D.audit(req, 'REISSUE_INVITATION', 'Account', account.id, { role: account.role });
    res.json({
        success: true,
        message: 'Invitation reissued. Previous unused activation links no longer work. ' + handoff(invitation),
        account: changed.toPublicJSON(),
        invitation
    });
});
