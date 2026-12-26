const { validationResult } = require('express-validator');

/**
 * Formats express-validator errors into a consistent 400 JSON payload.
 */
function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map((e) => ({
      field: e.path || e.param,
      message: e.msg
    }));
    return res.status(400).json({
      success: false,
      message: formatted[0].message,
      errors: formatted
    });
  }
  next();
}

module.exports = { handleValidation };
