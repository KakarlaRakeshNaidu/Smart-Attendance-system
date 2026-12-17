const face = require('./faceRecognitionService');
const images = require('../utils/images');
const A = require('./academicService');

// Face registration stores biometric data; staff must confirm the student's consent.
const consented = (body) => body?.faceConsent === true || body?.faceConsent === 'true';
function requireConsent(body) {
    if (!consented(body))
        A.fail(400, "Confirm that the student consented to biometric face registration before uploading a face image.");
}

/**
 * Register (or replace) a student's face. Validates the image, calls the face service,
 * stores the embedding with consent metadata and uses the photo as profile picture if none exists.
 * Returns { success, message, code, httpStatus }.
 */
async function register(req, student, image) {
    const decoded = images.decodeImage(image);
    const result = await face.addStudent(student.studentId, student.name, image);
    if (!result.success) return result;
    student.faceEmbedding = Array.isArray(result.embedding) ? result.embedding : [];
    student.faceConsentAt = new Date();
    student.faceConsentBy = req.accountId;
    if (!student.profilePhoto) student.profilePhoto = await images.saveImage(`students/${student._id}`, decoded);
    await student.save();
    return { success: true };
}

// Remove biometric data from the face service. Failures are reported but never block deletion.
async function forget(student) {
    if (!student?.studentId) return;
    const result = await face.removeStudent(student.studentId);
    if (!result.success && result.httpStatus !== 400) console.error('Face data removal failed; the face service will be cleaned when it is available.');
}

module.exports = { consented, requireConsent, register, forget };
