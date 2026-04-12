// =============================================================================
// SocraticAI - JWT Authentication Middleware
// =============================================================================

const jwt = require('jsonwebtoken');
const { UserStore } = require('../data/store');

// ---------------------------------------------------------------------------
// Primary auth guard — attaches req.user or returns 401
// ---------------------------------------------------------------------------
function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers['authorization'];

    if (!authHeader) {
      return res.status(401).json({
        success: false,
        error: 'No authorization header provided.',
      });
    }

    // Accept both "Bearer <token>" and raw token
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : authHeader.trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'No token found in authorization header.',
      });
    }

    // Verify and decode
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Confirm the user still exists in the store
    const user = UserStore.findById(decoded.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User no longer exists.',
      });
    }

    // Attach a sanitized user object (never expose the password hash)
    req.user = {
      id:               user.id,
      name:             user.name,
      email:            user.email,
      createdAt:        user.createdAt,
      currentSessionId: user.currentSessionId,
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Token has expired. Please log in again.',
        code:  'TOKEN_EXPIRED',
      });
    }

    if (err.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        error: 'Invalid token.',
        code:  'TOKEN_INVALID',
      });
    }

    console.error('[Auth Middleware] Unexpected error:', err);
    return res.status(500).json({
      success: false,
      error: 'Internal authentication error.',
    });
  }
}

// ---------------------------------------------------------------------------
// Optional auth — attaches req.user if token is present but never blocks
// ---------------------------------------------------------------------------
function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return next();

  try {
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : authHeader.trim();

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user    = UserStore.findById(decoded.userId);

    if (user) {
      req.user = {
        id:               user.id,
        name:             user.name,
        email:            user.email,
        createdAt:        user.createdAt,
        currentSessionId: user.currentSessionId,
      };
    }
  } catch {
    // Silently ignore invalid/expired tokens in optional mode
  }

  next();
}

// ---------------------------------------------------------------------------
// Token factory — call this after successful login / register
// ---------------------------------------------------------------------------
function signToken(userId) {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// ---------------------------------------------------------------------------
// Decode token without verification (for logging / debugging only)
// ---------------------------------------------------------------------------
function decodeToken(token) {
  try {
    return jwt.decode(token);
  } catch {
    return null;
  }
}

module.exports = {
  requireAuth,
  optionalAuth,
  signToken,
  decodeToken,
};
