// =============================================================================
// SocraticAI - Behavior Routes
// =============================================================================

const express = require('express');
const { body, query } = require('express-validator');
const {
  trackCopy,
  trackPaste,
  trackFocus,
  trackIdle,
  getBehaviorFeed,
  getBehaviorSummary,
} = require('../controllers/behaviorController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// All behavior routes require authentication
router.use(requireAuth);

// ---------------------------------------------------------------------------
// Validation chains
// ---------------------------------------------------------------------------

const copyValidation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),

  body('timeSinceAiResponseMs')
    .optional()
    .isNumeric()
    .withMessage('timeSinceAiResponseMs must be a number.'),

  body('copiedLength')
    .optional()
    .isInt({ min: 0 })
    .withMessage('copiedLength must be a non-negative integer.'),
];

const pasteValidation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),

  body('wasModified')
    .optional()
    .isBoolean()
    .withMessage('wasModified must be a boolean.'),
];

const focusValidation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),

  body('eventType')
    .optional()
    .isIn(['focus', 'blur'])
    .withMessage('eventType must be "focus" or "blur".'),

  body('durationMs')
    .optional()
    .isNumeric()
    .withMessage('durationMs must be a number.'),
];

const idleValidation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),

  body('idleMs')
    .optional()
    .isNumeric()
    .withMessage('idleMs must be a number.'),
];

const feedQueryValidation = [
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100.'),

  query('session')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('session query param must not be empty if provided.'),
];

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

// POST /api/behavior/copy
// Track a copy event from the AI response area
router.post('/copy', copyValidation, trackCopy);

// POST /api/behavior/paste
// Track a paste event (did the student modify it before pasting?)
router.post('/paste', pasteValidation, trackPaste);

// POST /api/behavior/focus
// Track window focus / blur events
router.post('/focus', focusValidation, trackFocus);

// POST /api/behavior/idle
// Track idle periods
router.post('/idle', idleValidation, trackIdle);

// GET /api/behavior/feed
// Get recent behavior events (for the live behavior feed panel)
router.get('/feed', feedQueryValidation, getBehaviorFeed);

// GET /api/behavior/summary
// Get aggregated behavioral statistics
router.get('/summary', getBehaviorSummary);

module.exports = router;
