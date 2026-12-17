const jwt = require('jsonwebtoken');

/**
 * Sign a JWT for an Account. The payload carries the account id and its token version;
 * bumping Account.tokenVersion (password change/reset) revokes every older token.
 * Role and active status are always verified from the database on each request.
 */
const generateToken = (account) =>
    jwt.sign({ id: String(account._id), v: account.tokenVersion || 0 }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d'
    });

// HttpOnly cookie that lets <img> tags load /uploads without exposing the bearer token to scripts.
const MEDIA_COOKIE = 'sas_media';
function cookieAttributes(req) {
    const sameSite = String(process.env.MEDIA_COOKIE_SAMESITE || 'lax').toLowerCase() === 'none' ? 'None' : 'Lax';
    const secure = sameSite === 'None' || req.secure || process.env.MEDIA_COOKIE_SECURE === 'true';
    return `Path=/uploads; HttpOnly; SameSite=${sameSite}${secure ? '; Secure' : ''}`;
}
function setMediaCookie(req, res, token) {
    const decoded = jwt.decode(token);
    const maxAge = decoded?.exp ? Math.max(0, decoded.exp - Math.floor(Date.now() / 1000)) : 0;
    res.append('Set-Cookie', `${MEDIA_COOKIE}=${encodeURIComponent(token)}; Max-Age=${maxAge}; ${cookieAttributes(req)}`);
}
function clearMediaCookie(req, res) {
    res.append('Set-Cookie', `${MEDIA_COOKIE}=; Max-Age=0; ${cookieAttributes(req)}`);
}
function readCookie(req, name) {
    for (const part of String(req.headers.cookie || '').split(';')) {
        const index = part.indexOf('=');
        if (index > 0 && part.slice(0, index).trim() === name) {
            try {
                return decodeURIComponent(part.slice(index + 1).trim());
            } catch {
                return null;
            }
        }
    }
    return null;
}

module.exports = { generateToken, setMediaCookie, clearMediaCookie, readCookie, MEDIA_COOKIE };
