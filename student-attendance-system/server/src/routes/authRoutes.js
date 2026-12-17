const validateRequest = require('../middleware/validateRequest');
const express = require('express');
const C = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { authLimit, tokenLimit } = require('../middleware/rateLimit');

const router = express.Router();
router.use(validateRequest);

// Public (rate limited)
router.post('/login', authLimit, C.login);
router.post('/activate', tokenLimit, C.activate);
router.get('/activation-context', tokenLimit, C.getActivationContext);
router.post('/forgot-password', tokenLimit, C.forgotPassword);
router.post('/reset-password', tokenLimit, C.resetPassword);
router.post('/logout', C.logout);

// Protected — all roles
router.get('/me', protect, C.getMe);
router.put('/change-password', protect, C.changePassword);

// Deprecated public registration — returns 403
router.post('/register', C.register);

module.exports = router;
