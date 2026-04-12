// =============================================================================
// SocraticAI - Score Routes
// =============================================================================

const express = require('express');
const { body, param, query } = require('express-validator');
const {
  getMyScore,
  getScoreHistory,
  getRadarData,
  getCoaching,
  getLeaderboard,
  getSessionScore,
  resetScore,
  demoBoost,
  demoPenalty,
} = require('../controllers/scoreController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// All score routes require authentication
router.use(requireAuth);

// ---------------------------------------------------------------------------
// Validation chains
// ---------------------------------------------------------------------------

const historyQueryValidation = [
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100.'),
];

const sessionIdParam = [
  param('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId param is required.'),
];

const resetValidation = [
  body('confirm')
    .isBoolean()
    .withMessage('confirm must be a boolean.')
    .custom((val) => {
      if (val !== true) throw new Error('confirm must be true to reset scores.');
      return true;
    }),
];

const demoBoostValidation = [
  body('event')
    .optional()
    .trim()
    .isIn([
      'eli5_excellent',
      'ELI5_EXCELLENT',
      'trap_caught',
      'TRAP_CAUGHT',
      'blind_mode_pass',
      'BLIND_MODE_PASS',
      'rubber_duck_excellent',
      'RUBBER_DUCK_EXCELLENT',
      'slow_read_bonus',
      'SLOW_READ_BONUS',
    ])
    .withMessage('Invalid demo boost event.'),
];

const demoPenaltyValidation = [
  body('event')
    .optional()
    .trim()
    .isIn([
      'copy_fast',
      'COPY_FAST',
      'trap_missed',
      'TRAP_MISSED',
      'rapid_fire',
      'RAPID_FIRE',
      'paste_without_modify',
      'PASTE_WITHOUT_MODIFY',
    ])
    .withMessage('Invalid demo penalty event.'),
];

// ---------------------------------------------------------------------------
// Core score routes
// ---------------------------------------------------------------------------

// GET /api/score/me
// Full score report for the authenticated user
router.get('/me', getMyScore);

// GET /api/score/history
// Score history snapshots for line chart rendering
router.get('/history', historyQueryValidation, getScoreHistory);

// GET /api/score/radar
// Radar chart data (6 cognitive axes)
router.get('/radar', getRadarData);

// GET /api/score/coaching
// Personalised coaching tips based on current score profile
router.get('/coaching', getCoaching);

// ---------------------------------------------------------------------------
// Session-specific score
// ---------------------------------------------------------------------------

// GET /api/score/session/:sessionId
// Score snapshot + trap stats for a specific session
router.get('/session/:sessionId', sessionIdParam, getSessionScore);

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

// GET /api/score/leaderboard
// Anonymous ranked leaderboard of all users
router.get('/leaderboard', getLeaderboard);

// ---------------------------------------------------------------------------
// Score management
// ---------------------------------------------------------------------------

// POST /api/score/reset
// Reset all scores to default 50 (requires { "confirm": true })
router.post('/reset', resetValidation, resetScore);

// ---------------------------------------------------------------------------
// Demo / testing endpoints (disabled in production)
// ---------------------------------------------------------------------------

// POST /api/score/demo/boost
// Simulate a positive score event for live demos
router.post('/demo/boost', demoBoostValidation, demoBoost);

// POST /api/score/demo/penalty
// Simulate a negative score event for live demos
router.post('/demo/penalty', demoPenaltyValidation, demoPenalty);

module.exports = router;
