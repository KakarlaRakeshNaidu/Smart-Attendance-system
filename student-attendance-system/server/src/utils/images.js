const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const invalid = (message) => {
    throw { status: 400, publicMessage: message };
};

// Identify an image by its magic bytes; the browser-supplied type and extension are not trusted.
function detect(buffer) {
    if (!buffer || buffer.length < 12) return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
    if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
    if (/^GIF8[79]a$/.test(buffer.subarray(0, 6).toString('latin1'))) return 'gif';
    if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
    return null;
}

const publicPath = (absolute) => '/uploads/' + path.relative(UPLOADS_ROOT, absolute).split(path.sep).join('/');

// Resolve a stored /uploads/... path to a file inside the uploads directory, or null.
function resolveUpload(stored) {
    if (typeof stored !== 'string' || !stored.startsWith('/uploads/')) return null;
    const absolute = path.resolve(UPLOADS_ROOT, '.' + stored.slice('/uploads'.length));
    return absolute.startsWith(UPLOADS_ROOT + path.sep) ? absolute : null;
}

async function removeUpload(stored) {
    const absolute = resolveUpload(stored);
    if (absolute) await fs.promises.unlink(absolute).catch(() => {});
}

// Validate a multer file on disk; deletes it and fails when it is not a real image.
async function acceptUploadedFile(file) {
    if (!file) return null;
    const handle = await fs.promises.open(file.path, 'r');
    let header;
    try {
        header = Buffer.alloc(16);
        await handle.read(header, 0, 16, 0);
    } finally {
        await handle.close();
    }
    if (!detect(header)) {
        await fs.promises.unlink(file.path).catch(() => {});
        invalid('The uploaded file is not a supported JPEG, PNG, GIF or WebP image.');
    }
    return publicPath(file.path);
}

// Decode a data-URL/base64 image and verify it is a real image of bounded size.
function decodeImage(value) {
    if (typeof value !== 'string' || !value) invalid('An image is required.');
    const base64 = value.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
    if (base64.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4) invalid('Images must be 10 MB or smaller.');
    const buffer = Buffer.from(base64, 'base64');
    const ext = detect(buffer);
    if (!ext) invalid('The image is not a supported JPEG, PNG, GIF or WebP file.');
    return { buffer, ext };
}

const safeSegment = (value) => String(value || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '') || 'unknown';

async function saveImage(folder, value) {
    const { buffer, ext } = typeof value === 'string' ? decodeImage(value) : value;
    const directory = path.join(UPLOADS_ROOT, ...folder.split('/').map(safeSegment));
    await fs.promises.mkdir(directory, { recursive: true });
    const absolute = path.join(directory, `${crypto.randomUUID()}.${ext}`);
    await fs.promises.writeFile(absolute, buffer);
    return publicPath(absolute);
}

module.exports = { UPLOADS_ROOT, MAX_IMAGE_BYTES, detect, decodeImage, saveImage, acceptUploadedFile, removeUpload, resolveUpload, safeSegment };
