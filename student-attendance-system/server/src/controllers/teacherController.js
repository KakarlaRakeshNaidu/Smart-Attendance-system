const Account = require('../models/Account');
const Teacher = require('../models/Teacher');
const A = require('../services/academicService');
const D = require('../services/administrationService');
const images = require('../utils/images');

const view = (teacher) => ({
    id: teacher._id,
    name: teacher.name,
    email: teacher.email,
    subject: teacher.subject,
    description: teacher.description,
    profilePhoto: teacher.profilePhoto,
    createdAt: teacher.createdAt
});
async function current(req) {
    const teacher = await Teacher.findById(req.teacherId);
    if (!teacher) A.fail(404, 'Teacher not found.');
    return teacher;
}

// @route GET /api/teacher/profile
exports.getProfile = D.wrap(async (req, res) => {
    res.json({ success: true, teacher: view(await current(req)) });
});

// @route PUT /api/teacher/profile  (login email is managed by administrators)
exports.updateProfile = D.wrap(async (req, res) => {
    const teacher = await current(req);
    if (req.body.name !== undefined) teacher.name = A.text(req.body.name, 'Name');
    for (const key of ['subject', 'description'])
        if (req.body[key] !== undefined) {
            if (typeof req.body[key] !== 'string' || req.body[key].length > 2000)
                A.fail(400, 'Use profile text of at most 2000 characters.');
            teacher[key] = req.body[key].trim();
        }
    await teacher.save();
    await Account.findByIdAndUpdate(req.accountId, { name: teacher.name });
    res.json({ success: true, message: 'Profile updated successfully', teacher: view(teacher) });
});

// @route POST /api/teacher/profile/photo
exports.uploadProfilePhoto = D.wrap(async (req, res) => {
    if (!req.file) A.fail(400, 'Please upload a JPEG, PNG, GIF or WebP image.');
    const photo = await images.acceptUploadedFile(req.file);
    let teacher;
    try {
        teacher = await current(req);
    } catch (error) {
        await images.removeUpload(photo);
        throw error;
    }
    const previous = teacher.profilePhoto;
    teacher.profilePhoto = photo;
    await teacher.save();
    if (previous && previous !== photo) await images.removeUpload(previous);
    res.json({ success: true, message: 'Profile photo uploaded successfully', profilePhoto: photo });
});
