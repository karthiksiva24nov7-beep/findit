/**
 * Restricts route access to verified administrator accounts loaded from MongoDB.
 * Never trusts role information sent by the client.
 */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.'
    });
  }

  if (req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: administrator privileges are required for this action.'
    });
  }

  next();
}

module.exports = { requireAdmin };
