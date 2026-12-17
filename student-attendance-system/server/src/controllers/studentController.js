const Student = require('../models/Student');
const { generateStudentListCSV } = require('../services/csvService');
const D = require('../services/administrationService');
const A = require('../services/academicService');
const faces = require('../services/studentFaceService');
const images = require('../utils/images');

// Students visible to the caller (teachers: their read scope), excluding archived/inactive profiles.
async function visibleStudents(req) {
    const scope = await D.studentFilter(req);
    return Student.find({ $and: [scope, { status: { $nin: ['archived', 'inactive'] } }] }).sort({ createdAt: -1 });
}
const view = (student) => ({ ...student.toJSON(), id: student.id });

// @route GET /api/students
exports.getAllStudents = D.wrap(async (req, res) => {
    const students = (await visibleStudents(req)).map(view);
    res.json({ success: true, count: students.length, students });
});

// @route GET /api/students/:id  (scope checked by the router)
exports.getStudent = D.wrap(async (req, res) => {
    const student = await Student.findById(A.id(req.params.id));
    if (!student) A.fail(404, 'Student not found.');
    res.json({ success: true, student: view(student) });
});

// @route POST /api/students/:id/register-face
exports.registerFace = D.wrap(async (req, res) => {
    if (!req.body.faceImage) A.fail(400, 'Face image is required.');
    faces.requireConsent(req.body);
    images.decodeImage(req.body.faceImage);
    const student = await Student.findById(A.id(req.params.id));
    if (!student) A.fail(404, 'Student not found.');
    const result = await faces.register(req, student, req.body.faceImage);
    if (!result.success)
        return res
            .status(result.httpStatus || 400)
            .json({ success: false, code: result.code, message: result.message || 'Failed to register face.' });
    await D.audit(req, 'REGISTER_FACE', 'Student', student.id, { studentId: student.studentId });
    res.json({ success: true, message: 'Face registered successfully', student: view(student) });
});

// @route PUT /api/students/:id/profile-photo
exports.updateProfilePhoto = D.wrap(async (req, res) => {
    const image = images.decodeImage(req.body.faceImage || req.body.image);
    const student = await Student.findById(A.id(req.params.id));
    if (!student) A.fail(404, 'Student not found.');
    const previous = student.profilePhoto;
    student.profilePhoto = await images.saveImage(`students/${student._id}`, image);
    await student.save();
    if (previous && previous !== student.profilePhoto) await images.removeUpload(previous);
    res.json({ success: true, message: 'Profile photo updated successfully', student: view(student) });
});

// @route GET /api/students/download/csv
exports.downloadStudentsCSV = D.wrap(async (req, res) => {
    const students = (await visibleStudents(req)).map(view);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=students_list.csv');
    res.status(200).send(generateStudentListCSV(students));
});

// @route GET /api/students/me  (student self-access)
exports.getMyProfile = require('./studentPortalController').profile;
