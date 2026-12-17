const express = require('express');
const validateRequest = require('../middleware/validateRequest');
const C = require('../controllers/adminController');
const P = require('../controllers/adminPortalController');
const { protect, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();
// All admin routes require authentication and the admin role.
router.use(validateRequest, protect, requireRole('admin'));

router.get('/overview', P.overview);
router.get('/directories/:kind', P.directory);
router.get('/directories/:kind/:id', P.profile);
router.get('/attendance', P.attendance);
router.get('/accounts', P.accounts);
router.get('/accounts/:accountId', P.account);
router.patch('/accounts/:accountId/status', C.setAccountStatus);
router.post('/accounts/:accountId/invitation', C.reissueInvitation);
router.post('/onboard-teacher', C.onboardTeacher);
router.post('/onboard-student', C.onboardStudent);
router.post('/onboard-admin', C.onboardAdmin);

module.exports = router;
