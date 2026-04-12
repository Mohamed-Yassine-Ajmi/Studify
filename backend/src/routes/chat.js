// =============================================================================
// SocraticAI - Chat Routes
// =============================================================================

const express = require('express');
const { body, param } = require('express-validator');
const {
  createSession,
  getSession,
  listSessions,
  sendMessage,
  submitELI5,
  completeBlindMode,
  confirmPeerEscalation,
  closeSession,
} = require('../controllers/chatController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// All chat routes require authentication
router.use(requireAuth);

// ---------------------------------------------------------------------------
// Validation chains
// ---------------------------------------------------------------------------

const createSessionValidation = [
  body('topic')
    .optional()
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Topic must be between 1 and 120 characters.'),
];

const sendMessageValidation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),

  body('message')
    .trim()
    .notEmpty()
    .withMessage('message is required.')
    .isLength({ min: 1, max: 4000 })
    .withMessage('Message must be between 1 and 4000 characters.'),

  body('rubberDuck')
    .optional()
    .isObject()
    .withMessage('rubberDuck must be an object.'),

  body('rubberDuck.tried')
    .optional()
    .trim()
    .isLength({ min: 10, max: 2000 })
    .withMessage('rubberDuck.tried must be between 10 and 2000 characters.'),

  body('rubberDuck.whyFailed')
    .optional()
    .trim()
    .isLength({ min: 10, max: 2000 })
    .withMessage('rubberDuck.whyFailed must be between 10 and 2000 characters.'),

  body('lastAiTimestamp')
    .optional()
    .isNumeric()
    .withMessage('lastAiTimestamp must be a numeric timestamp.'),
];

const submitELI5Validation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),

  body('aiMessageId')
    .trim()
    .notEmpty()
    .withMessage('aiMessageId is required.'),

  body('summary')
    .trim()
    .notEmpty()
    .withMessage('summary is required.')
    .isLength({ min: 10, max: 500 })
    .withMessage('Summary must be between 10 and 500 characters.'),
];

const blindModeValidation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),

  body('answer')
    .trim()
    .notEmpty()
    .withMessage('answer is required.')
    .isLength({ min: 20, max: 4000 })
    .withMessage('Answer must be between 20 and 4000 characters.'),

  body('concept')
    .trim()
    .notEmpty()
    .withMessage('concept is required.')
    .isLength({ min: 2, max: 200 })
    .withMessage('Concept must be between 2 and 200 characters.'),
];

const peerEscalationValidation = [
  body('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId is required.'),
];

const sessionIdParam = [
  param('sessionId')
    .trim()
    .notEmpty()
    .withMessage('sessionId param is required.'),
];

// ---------------------------------------------------------------------------
// Session routes
// ---------------------------------------------------------------------------

// POST /api/chat/session
// Create a new session (or resume active one)
router.post('/session', createSessionValidation, createSession);

// GET /api/chat/sessions
// List all sessions for the authenticated user
router.get('/sessions', listSessions);

// GET /api/chat/session/:sessionId
// Get session details + full message history
router.get('/session/:sessionId', sessionIdParam, getSession);

// DELETE /api/chat/session/:sessionId
// Soft-close a session
router.delete('/session/:sessionId', sessionIdParam, closeSession);

// ---------------------------------------------------------------------------
// Message routes
// ---------------------------------------------------------------------------

// POST /api/chat/message
// Send a message — main SocraticAI pipeline
router.post('/message', sendMessageValidation, sendMessage);

// ---------------------------------------------------------------------------
// ELI5 Gate
// ---------------------------------------------------------------------------

// POST /api/chat/eli5
// Submit a one-sentence summary to unlock the chat after a conceptual response
router.post('/eli5', submitELI5Validation, submitELI5);

// ---------------------------------------------------------------------------
// Blind Mode
// ---------------------------------------------------------------------------

// POST /api/chat/blind-mode/complete
// Submit a from-memory answer during blind mode
router.post('/blind-mode/complete', blindModeValidation, completeBlindMode);

// ---------------------------------------------------------------------------
// Peer Escalation
// ---------------------------------------------------------------------------

// POST /api/chat/peer-escalation/confirm
// Student confirms they want to ping a classmate
router.post('/peer-escalation/confirm', peerEscalationValidation, confirmPeerEscalation);

module.exports = router;
