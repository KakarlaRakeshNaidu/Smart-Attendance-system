// Small in-memory fixed-window limiter. Limits apply per API process; run one backend
// instance (or put a shared limiter in front) when scaling horizontally.
function rateLimit({ windowMs, max, key = (req) => req.ip, message = 'Too many requests. Please try again later.' }) {
    const hits = new Map();
    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    }, windowMs);
    sweep.unref();
    return (req, res, next) => {
        if (!max) return next();
        const now = Date.now(),
            id = key(req);
        let entry = hits.get(id);
        if (!entry || entry.reset <= now) {
            entry = { count: 0, reset: now + windowMs };
            hits.set(id, entry);
        }
        entry.count++;
        if (entry.count > max) {
            res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
            return res.status(429).json({ success: false, code: 'RATE_LIMITED', message });
        }
        next();
    };
}

// Locks an identifier (normalised email) after repeated failed password attempts.
function failureLock({ windowMs = 15 * 60 * 1000, max = 5 } = {}) {
    const failures = new Map();
    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [k, v] of failures) if (v.reset <= now) failures.delete(k);
    }, windowMs);
    sweep.unref();
    return {
        lockedFor(id) {
            const entry = failures.get(id);
            if (!entry || entry.reset <= Date.now() || entry.count < max) return 0;
            return Math.ceil((entry.reset - Date.now()) / 60000);
        },
        fail(id) {
            const now = Date.now();
            const entry = failures.get(id);
            if (!entry || entry.reset <= now) failures.set(id, { count: 1, reset: now + windowMs });
            else entry.count++;
        },
        clear(id) {
            failures.delete(id);
        }
    };
}

const number = (name, fallback) => {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
};
const authLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: number('AUTH_RATE_LIMIT_MAX', 30),
    message: 'Too many sign-in attempts from this network. Wait 15 minutes and try again.'
});
const tokenLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: number('TOKEN_RATE_LIMIT_MAX', 20),
    message: 'Too many activation or reset attempts. Wait 15 minutes and try again.'
});
const loginLock = failureLock({ max: number('LOGIN_LOCK_FAILURES', 5) || 5 });

module.exports = { rateLimit, failureLock, authLimit, tokenLimit, loginLock };
