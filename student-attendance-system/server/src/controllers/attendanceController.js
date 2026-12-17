// Read-only attendance endpoints. Marking happens on lecture sessions (academicController);
// legacy date-only Attendance documents are read and exported but never written.
const respondError = require('../utils/respondError');
const Attendance = require('../models/Attendance');
const faceRecognitionService = require('../services/faceRecognitionService');
const reads = require('../services/attendanceReadService');
const { campusDate } = require('../services/academicService');

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        respondError(res, error);
    }
};
const today = () => campusDate(new Date());
const send = (res, attendance) => res.json({ success: true, count: attendance.length, attendance });
const exportAttendance = async (req, res, from, to) => {
    const documents = await reads.read(req, from, to);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="attendance.csv"' }).send(
        reads.csv(documents)
    );
};

// GET /api/attendance/today
exports.getTodayAttendance = handle(async (req, res) => send(res, await reads.read(req, today(), today())));
// GET /api/attendance/date/:date
exports.getAttendanceByDate = handle(async (req, res) => send(res, await reads.read(req, req.params.date, req.params.date)));
// GET /api/attendance
exports.getAllAttendance = handle(async (req, res) => send(res, await reads.read(req)));
// GET /api/attendance/download/today
exports.downloadTodayAttendanceCSV = handle((req, res) => exportAttendance(req, res, today(), today()));
// GET /api/attendance/download/:date
exports.downloadAttendanceCSV = handle((req, res) => exportAttendance(req, res, req.params.date, req.params.date));
// GET /api/attendance/download/range?fromDate=&toDate=
exports.downloadAttendanceCSVRange = handle((req, res) => exportAttendance(req, res, req.query.fromDate, req.query.toDate));
// GET /api/attendance/face-status
exports.checkFaceApiStatus = handle(async (req, res) => res.json(await faceRecognitionService.checkHealth()));

// GET /api/attendance/me — a student's own legacy attendance records only
exports.getMyAttendance = handle(async (req, res) => {
    const studentProfileId = req.account?.studentProfileId;
    if (!studentProfileId) return res.status(404).json({ success: false, message: 'No student profile linked' });
    const docs = await Attendance.find({ 'records.studentId': studentProfileId })
        .select('date subject class section records')
        .sort({ date: -1 });
    const attendance = docs.map((doc) => {
        const mine = doc.records.find((r) => String(r.studentId) === String(studentProfileId));
        return {
            date: doc.date,
            subject: doc.subject,
            class: doc.class,
            section: doc.section,
            status: mine ? mine.status : 'absent',
            markedAt: mine ? mine.markedAt : null
        };
    });
    res.json({ success: true, count: attendance.length, attendance });
});
