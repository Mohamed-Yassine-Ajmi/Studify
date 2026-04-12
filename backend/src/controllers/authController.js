// =============================================================================
// SocraticAI - Auth Controller
// Handles user registration and login with bcrypt + JWT
// =============================================================================

const bcrypt = require('bcryptjs');
const { validationResult } = require('express-validator');
const { UserStore, ScoreStore } = require('../data/store');
const { signToken } = require('../middleware/auth');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sanitizeUser(user) {
  const { password, ...safe } = user;
  return safe;
}

function authResponse(res, statusCode, user, message) {
  const token = signToken(user.id);
  const score = ScoreStore.get(user.id);

  return res.status(statusCode).json({
    success: true,
    message,
    data: {
      user: sanitizeUser(user),
      token,
      score: {
        score_reel:          score.score_reel          ?? 50,
        autonomie_cognitive: score.autonomie_cognitive ?? 50,
        qualite_processus:   score.qualite_processus   ?? 50,
        assistance_level:    score.assistance_level    ?? 3,
      },
    },
  });
}

// ---------------------------------------------------------------------------
// POST /api/auth/register
// ---------------------------------------------------------------------------
async function register(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        success: false,
        error:   'Validation failed.',
        details: errors.array().map(e => ({ field: e.path, message: e.msg })),
      });
    }

    const { name, email, password } = req.body;

    const existing = UserStore.findByEmail(email);
    if (existing) {
      return res.status(409).json({
        success: false,
        error:   'An account with this email already exists.',
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const user = UserStore.create({
      name:           name.trim(),
      email:          email.toLowerCase().trim(),
      hashedPassword,
    });

    console.log(`[Auth] New user registered: ${user.email} (${user.id})`);

    return authResponse(res, 201, user, 'Account created successfully. Welcome to SocraticAI!');
  } catch (err) {
    console.error('[Auth] register error:', err);
    return res.status(500).json({
      success: false,
      error:   'Server error during registration. Please try again.',
    });
  }
}

// ---------------------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------------------
async function login(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        success: false,
        error:   'Validation failed.',
        details: errors.array().map(e => ({ field: e.path, message: e.msg })),
      });
    }

    const { email, password } = req.body;

    const user = UserStore.findByEmail(email);
    if (!user) {
      return res.status(401).json({
        success: false,
        error:   'Invalid email or password.',
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error:   'Invalid email or password.',
      });
    }

    console.log(`[Auth] User logged in: ${user.email} (${user.id})`);

    return authResponse(res, 200, user, `Welcome back, ${user.name}!`);
  } catch (err) {
    console.error('[Auth] login error:', err);
    return res.status(500).json({
      success: false,
      error:   'Server error during login. Please try again.',
    });
  }
}

// ---------------------------------------------------------------------------
// GET /api/auth/me
// ---------------------------------------------------------------------------
function me(req, res) {
  try {
    const user  = UserStore.findById(req.user.id);
    const score = ScoreStore.get(req.user.id);

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    return res.status(200).json({
      success: true,
      data: {
        user: sanitizeUser(user),
        score: {
          score_reel:          score.score_reel          ?? 50,
          autonomie_cognitive: score.autonomie_cognitive ?? 50,
          qualite_processus:   score.qualite_processus   ?? 50,
          assistance_level:    score.assistance_level    ?? 3,
        },
      },
    });
  } catch (err) {
    console.error('[Auth] me error:', err);
    return res.status(500).json({ success: false, error: 'Server error.' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/auth/logout
// ---------------------------------------------------------------------------
function logout(req, res) {
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully. Please delete your token on the client.',
  });
}

module.exports = { register, login, me, logout };
