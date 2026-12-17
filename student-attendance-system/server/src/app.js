const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const connectDB = require('./config/db');
const { protectMedia } = require('./middleware/authMiddleware');
const { UPLOADS_ROOT } = require('./utils/images');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Behind nginx/Render the client address comes from X-Forwarded-For. Only private-network
// proxies are trusted by default so clients cannot spoof their IP to bypass rate limits.
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal');
app.disable('x-powered-by');

app.use((req, res, next) => {
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    next();
});

app.use(
    cors({
        origin: ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:3000', process.env.FRONTEND_URL].filter(
            Boolean
        ),
        credentials: true
    })
);

// Face images arrive as base64 JSON. Batch photo attendance accepts up to 20 images per
// request; every other endpoint is limited to one image.
const batchJson = express.json({ limit: '40mb' });
const standardJson = express.json({ limit: '14mb' });
app.use((req, res, next) =>
    (req.path.startsWith('/api/batch-attendance/bulk-photos') ? batchJson : standardJson)(req, res, next)
);
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Uploaded photos are personal data: only signed-in, active accounts may load them.
app.use('/uploads', protectMedia, express.static(UPLOADS_ROOT, { index: false, dotfiles: 'deny', fallthrough: true }));

// API Routes. Several routers share /api/teacher and /api/admin; protect() authenticates once.
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/admin', require('./routes/directoryRoutes'));
app.use('/api/teacher', require('./routes/teacherDirectoryRoutes'));
app.use('/api/batch-attendance', require('./routes/batchAttendanceRoutes'));
app.use('/api/student', require('./routes/portalRoutes'));
app.use('/api/academic', require('./routes/academicRoutes'));
app.use('/api/students', require('./routes/studentRoutes'));
app.use('/api/student-portal', require('./routes/studentPortalRoutes'));
app.use('/api/attendance', require('./routes/attendanceRoutes'));
app.use('/api/teacher', require('./routes/teacherAdminRoutes'));
app.use('/api/teacher', require('./routes/teacherRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/analytics', require('./routes/analyticsRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/corrections', require('./routes/correctionRoutes'));
app.use('/api/reports', require('./routes/semesterReportRoutes'));

// Health check route
app.get('/api/health', (req, res) => {
    const connected = require('mongoose').connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
        success: connected,
        message: connected ? 'Server is running' : 'Database unavailable'
    });
});

// Error handling middleware
app.use(errorHandler);

// Handle 404
app.use((req, res) => {
    res.status(404).json({ success: false, message: 'Route not found' });
});

// Start the server
const PORT = process.env.PORT || 5000;
async function start() {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16)
        throw new Error('JWT_SECRET must be set to a private value of at least 16 characters.');
    for (const dir of ['teachers', 'students', 'accounts']) fs.mkdirSync(path.join(UPLOADS_ROOT, dir), { recursive: true });
    await connectDB();
    const { Notification, NotificationWork } = require('./models/Notification');
    await Promise.all([Notification.init(), NotificationWork.init()]);
    await Promise.all([
        require('./models/Administration').TeacherAcademicAccess.init(),
        require('./models/Administration').AuditLog.init(),
        ...Object.values(require('./models/Academic')).map((model) => model.init())
    ]);
    const stopNotifications = require('./services/notificationReconciliation').startWorker();
    const stopFinaliser = require('./services/autoFinaliseService').startWorker();
    const server = app.listen(PORT, () => {
        console.log(`Server is running on port ${server.address().port}`);
        console.log(`API available at http://localhost:${PORT}/api`);
    });

    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.error(
                `\n[ERROR] Port ${PORT} is already in use.\n` +
                    `Run this command to free it, then restart:\n` +
                    `  lsof -i :${PORT} -t | xargs kill -9\n`
            );
        } else {
            console.error('[ERROR] Server error:', err.message);
        }
        process.exit(1);
    });

    // Graceful shutdown on CTRL+C / nodemon restart
    const shutdown = async (signal) => {
        console.log(`\n[${signal}] Shutting down gracefully...`);
        const stopping = Promise.all([stopNotifications(), stopFinaliser()]);
        server.close(async () => {
            await stopping;
            console.log('Server closed.');
            process.exit(0);
        });
        // Force-exit if close takes too long
        setTimeout(() => process.exit(1), 5000).unref();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module)
    start().catch((error) => {
        console.error('Server startup failed:', error.message || 'Check database configuration.');
        process.exitCode = 1;
    });

module.exports = app;
module.exports.start = start;
