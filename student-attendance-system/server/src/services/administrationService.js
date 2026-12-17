const { TeacherAcademicAccess, AuditLog } = require('../models/Administration');
const A = require('./academicService');
const escape = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plain = (doc) => {
    const value = doc.toJSON ? doc.toJSON() : { ...doc };
    return { ...value, id: String(value._id), status: value.status || 'active' };
};
const BATCH_FIELDS = ['academicYear', 'branch', 'section', 'subsection'];
// Legacy forms send a free-text `section` on its own, so only year/branch/subsection signal batch placement.
const hasBatchFields = (body) =>
    ['academicYear', 'branch', 'subsection'].some((key) => body?.[key] !== undefined && body[key] !== '');
// Empty legacy values ('' section from old records) fall back to defaults instead of failing.
const pickField = (body, previous, key, fallback) =>
    body[key] !== undefined && body[key] !== '' ? body[key] : previous[key] || fallback;
function academicFields(body, previous = {}) {
    const value = {
        academicYear: Number(pickField(body, previous, 'academicYear', 1)),
        branch: String(pickField(body, previous, 'branch', 'CSE')).trim().toUpperCase(),
        section: String(pickField(body, previous, 'section', 'A')).trim().toUpperCase(),
        subsection: String(pickField(body, previous, 'subsection', 'A1')).trim().toUpperCase()
    };
    // A subsection belongs to its section; keep the default consistent when only the section changes.
    if (body.subsection === undefined && !value.subsection.startsWith(value.section)) value.subsection = value.section + '1';
    if (
        ![1, 2, 3, 4].includes(value.academicYear) ||
        !['CSE', 'ECE', 'AIDE'].includes(value.branch) ||
        !['A', 'B', 'C', 'D'].includes(value.section) ||
        ![1, 2, 3].some((n) => value.subsection === value.section + n)
    )
        A.fail(400, 'Choose a valid academic year, branch, section and subsection.');
    return value;
}
function accessFields(body) {
    const subsection = String(body.subsection || 'ALL')
        .trim()
        .toUpperCase();
    const section = String(body.section || 'A')
        .trim()
        .toUpperCase();
    const value = academicFields({ ...body, subsection: subsection === 'ALL' ? section + '1' : subsection });
    return { ...value, subsection };
}
const batchFilter = (batch) => ({
    academicYear: Number(batch.academicYear),
    branch: batch.branch,
    section: batch.section,
    ...(batch.subsection !== 'ALL' ? { subsection: batch.subsection } : {})
});
async function access(req, batch) {
    if (req.userRole === 'admin') return;
    if (!req.teacherId) A.fail(403, 'Teacher profile is required.');
    const permission = await TeacherAcademicAccess.exists({
        teacherId: req.teacherId,
        academicYear: batch.academicYear,
        branch: batch.branch,
        section: batch.section,
        subsection: { $in: batch.subsection === 'ALL' ? ['ALL'] : ['ALL', batch.subsection] }
    });
    if (!permission) A.fail(403, 'This academic batch is not assigned to you.');
}
/**
 * Students a teacher may see. Read scope includes students from lectures the teacher
 * taught historically; write scope (edit, face registration, onboarding) is limited to
 * current batch access, current course enrolments and students the teacher registered.
 */
async function studentFilter(req, { write = false } = {}) {
    if (req.userRole === 'admin') return {};
    if (!req.teacherId) A.fail(403, 'Teacher profile is required.');
    const permissions = await TeacherAcademicAccess.find({ teacherId: req.teacherId }).lean();
    const { CourseOffering } = require('../models/Academic');
    const today = A.campusDate(new Date());
    const offerings = await CourseOffering.find({
        state: 'active',
        assignments: {
            $elemMatch: {
                teacherId: req.teacherId,
                state: 'active',
                startDate: { $lte: today },
                endDate: { $gte: today }
            }
        }
    })
        .select('enrolments')
        .lean();
    const ids = offerings.flatMap((o) =>
        o.enrolments.filter((e) => e.state === 'active' && A.during(e, today)).map((e) => e.studentId)
    );
    if (!write) {
        ids.push(
            ...(await require('../models/Academic').LectureSession.distinct('roster.studentId', { teacherId: req.teacherId })),
            ...(await require('../models/Attendance').distinct('records.studentId', { teacherId: req.teacherId }))
        );
    }
    return { $or: [{ registeredBy: req.teacherId }, { _id: { $in: ids } }, ...permissions.map(batchFilter)] };
}
// Throws 403 unless the signed-in teacher may change this student.
async function assertStudentWrite(req, studentId) {
    if (req.userRole === 'admin') return;
    const Student = require('../models/Student');
    const scope = await studentFilter(req, { write: true });
    if (!(await Student.exists({ $and: [{ _id: A.id(studentId) }, scope] })))
        A.fail(403, 'Student is outside your current teaching scope.');
}
async function audit(req, action, targetModel, targetId, changes = {}) {
    // Never persist credentials, activation tokens or biometric vectors in audit history.
    const safe = Object.fromEntries(
        Object.entries(changes).filter(([key]) => !/password|token|embedding|faceImage|^image$/i.test(key))
    );
    await AuditLog.create({
        actorId: req.accountId,
        actorName: req.account.name,
        actorRole: req.userRole,
        action,
        targetModel,
        targetId: String(targetId || ''),
        changes: safe,
        ip: req.ip,
        userAgent: String(req.get('user-agent') || '').slice(0, 300)
    });
}
const wrap = (handler) => async (req, res) => {
    try {
        await handler(req, res);
    } catch (error) {
        if (error.code === 11000)
            return res
                .status(409)
                .json({ success: false, message: 'A record with these details already exists.' });
        return require('../utils/respondError')(res, error);
    }
};
module.exports = {
    BATCH_FIELDS,
    hasBatchFields,
    assertStudentWrite,
    escape,
    plain,
    academicFields,
    accessFields,
    batchFilter,
    access,
    studentFilter,
    audit,
    wrap
};
