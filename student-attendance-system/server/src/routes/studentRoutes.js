const express = require('express');
const validateRequest = require('../middleware/validateRequest');
const C = require('../controllers/studentController');
const directory = require('../controllers/directoryController');
const D = require('../services/administrationService');
const Student = require('../models/Student');
const respondError = require('../utils/respondError');
const { protect, requireRole } = require('../middleware/authMiddleware');
const { studentUploader } = require('../middleware/uploadMiddleware');

const router = express.Router();
const staff = requireRole('teacher', 'admin');
const asStudents = (req, res, next) => {
    req.params.kind = 'students';
    next();
};

router.use(validateRequest, protect);

// Student self-access (must come before /:id)
router.get('/me', requireRole('student'), C.getMyProfile);

router.get('/', staff, C.getAllStudents);
// One creation path for admins and teachers. Teachers may only create students in their assigned batches.
router.post('/', staff, studentUploader.single('profilePhoto'), validateRequest, asStudents, directory.create);
router.get('/download/csv', staff, C.downloadStudentsCSV);

// Teachers read students they teach (now or historically) but only change students in their current scope.
const scoped = async (req, res, next) => {
    try {
        if (req.userRole === 'teacher') {
            if (req.method === 'GET') {
                const scope = await D.studentFilter(req);
                if (!(await Student.exists({ $and: [{ _id: req.params.id }, scope] })))
                    return res.status(403).json({ success: false, message: 'Student is outside your assigned scope.' });
            } else await D.assertStudentWrite(req, req.params.id);
        }
        next();
    } catch (error) {
        return respondError(res, error);
    }
};

router
    .route('/:id')
    .get(staff, scoped, C.getStudent)
    .put(staff, scoped, asStudents, directory.update)
    // Deleting removes biometric and identity data; only administrators may do it.
    .delete(requireRole('admin'), asStudents, directory.remove);

router.post('/:id/register-face', staff, scoped, C.registerFace);
router.put('/:id/profile-photo', staff, scoped, C.updateProfilePhoto);

module.exports = router;
