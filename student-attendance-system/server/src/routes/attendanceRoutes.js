const express = require('express');
const validateRequest = require('../middleware/validateRequest');
const C = require('../controllers/attendanceController');
const { protect, requireRole, requireTeacherProfile } = require('../middleware/authMiddleware');

const router = express.Router();
router.use(validateRequest, protect);
router.use((req, res, next) => (req.userRole === 'teacher' ? requireTeacherProfile(req, res, next) : next()));

// Older entry points still work when they name a lecture session; date-only records are never written.
router.use((req, res, next) => {
    const sessionId = req.body?.sessionId || req.query.sessionId;
    if (!sessionId || !['POST', 'DELETE'].includes(req.method)) return next();
    if (req.userRole !== 'teacher')
        return res.status(403).json({ success: false, message: 'Only the teaching Teacher may mark or reset attendance.' });
    const S = require('../controllers/academicController');
    req.params.id = sessionId;
    if (req.method === 'POST' && req.path === '/') return S.manual(req, res);
    if (req.method === 'DELETE' && req.path === '/today') return S.reset(req, res);
    if (req.method === 'POST' && ['/face', '/face-multiple', '/bulk-photos'].includes(req.path)) {
        req.body.mode = req.path === '/face' ? 'single' : 'multiple';
        req.body.method = req.path === '/bulk-photos' ? 'photo' : 'face';
        return S.recognise(req, res);
    }
    next();
});
// Every other write is rejected: legacy attendance is read-only.
router.use((req, res, next) =>
    ['POST', 'DELETE', 'PATCH', 'PUT'].includes(req.method)
        ? res.status(req.userRole === 'teacher' ? 409 : 403).json({
              success: false,
              code: 'SESSION_REQUIRED',
              message: 'Select an authorised lecture session before marking or resetting attendance. Legacy attendance is read-only.'
          })
        : next()
);

// Teacher and Admin: read attendance and download CSVs
const staff = requireRole('teacher', 'admin');
router.get('/', staff, C.getAllAttendance);
router.get('/today', staff, C.getTodayAttendance);
router.get('/date/:date', staff, C.getAttendanceByDate);
router.get('/download/today', staff, C.downloadTodayAttendanceCSV);
router.get('/download/range', staff, C.downloadAttendanceCSVRange);
router.get('/download/:date', staff, C.downloadAttendanceCSV);
router.get('/face-status', staff, C.checkFaceApiStatus);

// Student self-access: own attendance only
router.get('/me', requireRole('student'), C.getMyAttendance);

module.exports = router;
