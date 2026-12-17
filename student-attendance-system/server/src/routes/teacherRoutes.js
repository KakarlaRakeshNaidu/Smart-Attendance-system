const validateRequest = require('../middleware/validateRequest');
const express = require('express');
const {
    getProfile,
    updateProfile,
    uploadProfilePhoto
} = require('../controllers/teacherController');
const { protect, requireRole, requireTeacherProfile } = require('../middleware/authMiddleware');
const { teacherUploader } = require('../middleware/uploadMiddleware');

const router = express.Router();
router.use(validateRequest);

// All teacher routes require teacher role AND a linked teacher profile
router.use(protect, requireRole('teacher'), requireTeacherProfile);

router.get('/profile', getProfile);
router.put('/profile', updateProfile);
router.post('/profile/photo', teacherUploader.single('profilePhoto'), uploadProfilePhoto);

// Older clients used this path; it behaves exactly like PUT /api/auth/change-password.
router.put('/change-password', require('../controllers/authController').changePassword);

module.exports = router;
