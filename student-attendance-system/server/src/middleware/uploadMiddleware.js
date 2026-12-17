const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { UPLOADS_ROOT, safeSegment } = require('../utils/images');

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };

/**
 * Multer instance storing one image under uploads/<subfolder>/ with an unguessable name.
 * The file's real content is verified afterwards with utils/images.acceptUploadedFile.
 */
const createUploader = (getSubfolder) =>
    multer({
        storage: multer.diskStorage({
            destination: (req, file, cb) => {
                try {
                    const fullPath = path.join(UPLOADS_ROOT, ...getSubfolder(req, file).split('/').map(safeSegment));
                    fs.mkdirSync(fullPath, { recursive: true });
                    cb(null, fullPath);
                } catch (error) {
                    cb(error);
                }
            },
            filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}.${TYPES[file.mimetype]}`)
        }),
        limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 30, fieldSize: 14 * 1024 * 1024 },
        fileFilter: (req, file, cb) =>
            TYPES[file.mimetype] ? cb(null, true) : cb(new Error('Only image files are allowed (jpeg, jpg, png, gif, webp)'))
    });

// uploads/teachers/<teacherProfileId>/
const teacherUploader = createUploader((req) => `teachers/${req.teacherId || 'pending'}`);
// uploads/students/<random batch folder>/ — new profiles have no id yet when the file arrives.
const studentUploader = createUploader(() => 'students/new');
// Admin directory: uploads/teachers/new/ or uploads/students/new/ depending on the :kind route parameter.
const directoryUploader = createUploader((req) => `${req.params.kind === 'teachers' ? 'teachers' : 'students'}/new`);
// uploads/accounts/<accountId>/ — admin profile photos
const accountUploader = createUploader((req) => `accounts/${req.accountId}`);
// uploads/students/<studentProfileId>/ — a Student's own photo
const studentSelfUploader = createUploader((req) => {
    const id = String(req.studentProfile?._id || '');
    if (!id) throw { status: 403, publicMessage: 'Student profile is unavailable.' };
    return 'students/' + id;
});

module.exports = { studentSelfUploader, teacherUploader, studentUploader, accountUploader, directoryUploader };
