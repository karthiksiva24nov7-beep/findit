const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const multer = require('multer');

// Vercel serverless functions have a read-only filesystem except os.tmpdir() (/tmp on Linux)
const UPLOAD_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'findit-uploads')
  : path.join(__dirname, '..', 'uploads');
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    try {
      ensureUploadDir();
      cb(null, UPLOAD_DIR);
    } catch (err) {
      cb(err);
    }
  },
  filename(_req, file, cb) {
    // Never trust original filename or extension; assign a cryptographically random name
    const safeExt = ALLOWED_MIME_TO_EXT[file.mimetype] || '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  }
});

function fileFilter(_req, file, cb) {
  if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
    const err = new Error('Invalid file type. Only JPEG, PNG, WebP, and GIF images are allowed.');
    err.statusCode = 400;
    return cb(err, false);
  }
  cb(null, true);
}

const uploadImage = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1
  }
});

/**
 * Inspects actual magic bytes of the saved file to prevent disguised executables
 * or spoofed MIME headers from being stored.
 */
function verifyImageMagicBytes(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buffer, 0, 12, 0);
    if (bytesRead < 4) return false;

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return true;
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytesRead >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return true;
    }
    // GIF: 47 49 46 38 (37|39) 61
    if (
      bytesRead >= 6 &&
      buffer[0] === 0x47 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x38 &&
      (buffer[4] === 0x37 || buffer[4] === 0x39) &&
      buffer[5] === 0x61
    ) {
      return true;
    }
    // WebP: RIFF....WEBP
    if (
      bytesRead >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return true;
    }

    return false;
  } finally {
    fs.closeSync(fd);
  }
}

function safeUnlink(filename) {
  if (!filename) return;
  const base = path.basename(filename);
  const fullPath = path.resolve(UPLOAD_DIR, base);
  if (!fullPath.startsWith(path.resolve(UPLOAD_DIR))) return;
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch (_e) {
      // Ignore cleanup errors
    }
  }
}

/**
 * Post-upload validator middleware that enforces magic-byte verification.
 */
function validateUploadedImage(req, res, next) {
  if (!req.file) return next();

  try {
    const valid = verifyImageMagicBytes(req.file.path);
    if (!valid) {
      safeUnlink(req.file.filename);
      return res.status(400).json({
        success: false,
        message: 'Uploaded file failed image signature verification. Please upload a real JPEG, PNG, WebP, or GIF image.'
      });
    }
    return next();
  } catch (err) {
    safeUnlink(req.file.filename);
    return next(err);
  }
}

module.exports = {
  UPLOAD_DIR,
  uploadImage,
  validateUploadedImage,
  safeUnlink
};
