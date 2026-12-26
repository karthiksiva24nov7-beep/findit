const multer = require('multer');

function notFoundHandler(req, res, _next) {
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(404).json({
      success: false,
      message: `API endpoint not found: ${req.method} ${req.originalUrl}`
    });
  }
  return res.status(404).send('Page not found');
}

function errorHandler(err, req, res, _next) {
  // Handle Multer upload errors cleanly
  if (err instanceof multer.MulterError) {
    let message = 'Image upload failed.';
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Image file is too large. Maximum allowed size is 5 MB.';
    } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'Unexpected upload field. Please attach a single image using the "image" field.';
    }
    return res.status(400).json({ success: false, message });
  }

  // Handle CORS origin rejection
  if (err && err.message && err.message.startsWith('CORS blocked')) {
    return res.status(403).json({ success: false, message: 'Origin is not permitted by CORS policy.' });
  }

  // Handle invalid MongoDB ObjectId casts
  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: 'Invalid record identifier format.'
    });
  }

  // Handle MongoDB duplicate key errors
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'record';
    const message =
      field === 'lostItemId' || field === 'foundItemId'
        ? 'A match record for this pair of reports already exists.'
        : `An account with that ${field} already exists.`;
    return res.status(409).json({ success: false, message });
  }

  // Handle Mongoose schema validation errors
  if (err.name === 'ValidationError') {
    const firstMsg = Object.values(err.errors || {})[0]?.message || 'Validation failed.';
    return res.status(400).json({ success: false, message: firstMsg });
  }

  // Handle invalid JSON bodies
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Malformed JSON in request body.' });
  }

  const statusCode = err.statusCode || err.status || 500;
  if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
    console.error('[ERROR]', err.stack || err.message);
  }

  return res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500
        ? 'An unexpected server error occurred. Please try again later.'
        : err.message || 'Request could not be completed.'
  });
}

module.exports = { notFoundHandler, errorHandler };
