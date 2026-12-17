const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { promisify } = require('util');
const Account = require('../models/Account');
const Teacher = require('../models/Teacher');
const { readCookie, MEDIA_COOKIE } = require('../services/jwtService');

const verifyJwt = promisify(jwt.verify);
const invalid = (res, message) => res.status(401).json({ success: false, code: 'SESSION_INVALID', message });

const bearer = (req) => {
    const header = req.headers.authorization;
    return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : null;
};

// Resolve a token to an active account whose token version still matches.
async function authenticate(token) {
    if (!token) return { error: 'Not authorised. No token provided.' };
    let decoded;
    try {
        decoded = await verifyJwt(token, process.env.JWT_SECRET);
    } catch {
        return { error: 'Token is not valid or has expired.' };
    }
    if (!mongoose.isObjectIdOrHexString(decoded.id)) return { error: 'Session is invalid. Please log in again.' };
    const account = await Account.findById(decoded.id).select('-passwordHash');
    if (!account) return { error: 'Session expired after system upgrade. Please log in again.' };
    if ((decoded.v ?? 0) !== (account.tokenVersion ?? 0))
        return { error: 'Your password changed or your session was revoked. Please log in again.' };
    if (!account.isActive) return { error: 'Account is inactive. Contact your administrator.' };
    return { account, token };
}

/**
 * protect — authenticate any account (idempotent per request).
 * Sets req.account, req.accountId, req.userRole, req.authToken and, for teachers,
 * req.teacher / req.teacherId.
 */
const protect = async (req, res, next) => {
    if (req.account) return next(); // Several routers share a prefix; authenticate once.
    try {
        const result = await authenticate(bearer(req));
        if (result.error) return invalid(res, result.error);
        const { account } = result;
        req.account = account;
        req.accountId = account._id;
        req.userRole = account.role;
        req.authToken = result.token;
        if (account.role === 'teacher' && account.teacherProfileId) {
            const teacher = await Teacher.findById(account.teacherProfileId);
            if (teacher && teacher.status !== 'archived') {
                req.teacher = teacher;
                req.teacherId = teacher._id;
            }
        }
        next();
    } catch {
        return res.status(503).json({ success: false, message: 'Authentication service unavailable. Please try again.' });
    }
};

// Uploaded photos require a signed-in, active account (HttpOnly cookie or bearer token).
const protectMedia = async (req, res, next) => {
    try {
        const result = await authenticate(readCookie(req, MEDIA_COOKIE) || bearer(req));
        if (result.error) return res.status(401).json({ success: false, code: 'SESSION_INVALID', message: 'Sign in to view uploaded photos.' });
        res.set({ 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-site' });
        next();
    } catch {
        return res.status(503).json({ success: false, message: 'Authentication service unavailable. Please try again.' });
    }
};

/**
 * requireRole(...roles) — authorize by role. Must be used AFTER protect.
 */
const requireRole =
    (...roles) =>
    (req, res, next) => {
        if (!req.userRole || !roles.includes(req.userRole)) {
            return res.status(403).json({
                success: false,
                code: 'FORBIDDEN',
                message: `Access denied. Required role: ${roles.join(' or ')}.`
            });
        }
        next();
    };

/**
 * requireTeacherProfile — for routes that need an active linked Teacher profile.
 */
const requireTeacherProfile = (req, res, next) => {
    if (!req.teacher || !req.teacherId) {
        return res.status(403).json({
            success: false,
            code: 'SESSION_INVALID',
            message: 'Teacher profile not found for this account.'
        });
    }
    next();
};

module.exports = { protect, protectMedia, requireRole, requireTeacherProfile, authenticate };
