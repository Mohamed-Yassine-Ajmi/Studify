// =============================================================================
// SocraticAI - Socket.IO Handler
// Real-time layer: score updates, chat events, trap reveals, peer escalation
// =============================================================================

const jwt = require('jsonwebtoken');
const { UserStore, SessionStore, BehaviorStore } = require('../data/store');
const scoreService = require('../services/scoreService');

// ---------------------------------------------------------------------------
// Connected users registry
// Map: userId -> Set<socketId>
// One user can have multiple tabs open — we track all their sockets.
// ---------------------------------------------------------------------------
const connectedUsers = new Map();

function registerSocket(userId, socketId) {
  if (!connectedUsers.has(userId)) {
    connectedUsers.set(userId, new Set());
  }
  connectedUsers.get(userId).add(socketId);
}

function unregisterSocket(userId, socketId) {
  const sockets = connectedUsers.get(userId);
  if (sockets) {
    sockets.delete(socketId);
    if (sockets.size === 0) connectedUsers.delete(userId);
  }
}

function isUserConnected(userId) {
  const sockets = connectedUsers.get(userId);
  return sockets && sockets.size > 0;
}

function getConnectedUserIds() {
  return Array.from(connectedUsers.keys());
}

// ---------------------------------------------------------------------------
// Authenticate a socket connection using the JWT sent in the handshake
// ---------------------------------------------------------------------------
function authenticateSocket(socket) {
  const token =
    socket.handshake.auth?.token ||
    socket.handshake.headers?.authorization?.replace('Bearer ', '');

  if (!token) {
    throw new Error('No token provided in socket handshake.');
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  const user    = UserStore.findById(decoded.userId);

  if (!user) {
    throw new Error('User not found for this token.');
  }

  return user;
}

// ---------------------------------------------------------------------------
// Main Socket.IO initialiser — call this once after creating the HTTP server
// ---------------------------------------------------------------------------
function initSocket(io) {
  // ---------------------------------------------------------------------------
  // Authentication middleware — runs before any event handlers
  // ---------------------------------------------------------------------------
  io.use((socket, next) => {
    try {
      const user     = authenticateSocket(socket);
      socket.userId  = user.id;
      socket.userName = user.name;
      next();
    } catch (err) {
      console.warn(`[Socket] Auth failed for socket ${socket.id}: ${err.message}`);
      next(new Error('Authentication failed: ' + err.message));
    }
  });

  // ---------------------------------------------------------------------------
  // Connection handler
  // ---------------------------------------------------------------------------
  io.on('connection', (socket) => {
    const userId = socket.userId;
    const name   = socket.userName;

    console.log(`[Socket] ✅ Connected: ${name} (${userId}) — socket ${socket.id}`);

    // Register the socket
    registerSocket(userId, socket.id);

    // Join a personal room so the server can target this user specifically
    // Usage: io.to(`user:${userId}`).emit(event, data)
    socket.join(`user:${userId}`);

    // Send a welcome event with the current score snapshot
    try {
      const report = scoreService.getScoreReport(userId);
      socket.emit('score:init', report);
    } catch (err) {
      console.error('[Socket] Could not send initial score:', err);
    }

    // -------------------------------------------------------------------------
    // CLIENT → SERVER events
    // -------------------------------------------------------------------------

    // client:join-session
    // Called when a student opens a specific session tab.
    // Joins a session room for session-specific broadcasts.
    socket.on('client:join-session', ({ sessionId }) => {
      try {
        if (!sessionId) return;

        const session = SessionStore.findById(sessionId);
        if (!session || session.userId !== userId) {
          socket.emit('error:session', { message: 'Access denied to session.' });
          return;
        }

        socket.join(`session:${sessionId}`);
        socket.currentSessionId = sessionId;

        console.log(`[Socket] ${name} joined session room: ${sessionId}`);

        socket.emit('session:joined', {
          sessionId,
          status:           session.status,
          assistanceLevel:  session.assistanceLevel,
          masteredConcepts: session.masteredConcepts,
          blindModeActive:  session.blindModeActive,
          messageCount:     session.messageCount,
        });
      } catch (err) {
        console.error('[Socket] client:join-session error:', err);
        socket.emit('error:generic', { message: 'Could not join session room.' });
      }
    });

    // client:leave-session
    // Called when the student closes the session tab.
    socket.on('client:leave-session', ({ sessionId }) => {
      if (!sessionId) return;
      socket.leave(`session:${sessionId}`);
      socket.currentSessionId = null;
      console.log(`[Socket] ${name} left session room: ${sessionId}`);
    });

    // client:typing
    // Forwarded to the session room so a "student is typing…" indicator
    // could be shown to a teacher dashboard in the future.
    socket.on('client:typing', ({ sessionId, isTyping }) => {
      if (!sessionId) return;
      socket.to(`session:${sessionId}`).emit('session:typing', {
        userId,
        name,
        isTyping,
        timestamp: Date.now(),
      });
    });

    // client:copy-event
    // Fast-path copy tracking — sent directly via socket to avoid an HTTP round-trip
    // for latency-sensitive behavioral signals.
    socket.on('client:copy-event', ({ sessionId, timeSinceAiResponseMs = 5000, copiedLength = 0 }) => {
      try {
        if (!sessionId) return;

        const session = SessionStore.findById(sessionId);
        if (!session || session.userId !== userId) return;

        const result = scoreService.processCopyEvent(userId, sessionId, {
          timeSinceAiResponseMs,
          copiedLength,
        });

        const report = scoreService.getScoreReport(userId);

        // Echo the score update back to all of this user's tabs
        io.to(`user:${userId}`).emit('score:update', report);

        // If it was a fast copy, show a warning in the UI
        if (result.penaltyApplied) {
          socket.emit('behavior:warning', {
            type:    'fast_copy',
            message: '⚡ You copied the AI response in under 3 seconds. Autonomy score reduced.',
            delta:   -10,
          });
        }
      } catch (err) {
        console.error('[Socket] client:copy-event error:', err);
      }
    });

    // client:focus-event
    // Track window focus / blur for attention monitoring
    socket.on('client:focus-event', ({ sessionId, eventType, durationMs = 0 }) => {
      try {
        if (!sessionId) return;

        BehaviorStore.record(userId, {
          eventType: eventType === 'focus' ? 'focus_gained' : 'focus_lost',
          sessionId,
          data: { durationMs, via: 'socket' },
        });

        // Long absence — mild penalty
        if (eventType === 'blur' && durationMs > 30_000) {
          const s = require('../data/store').ScoreStore.get(userId);
          require('../data/store').ScoreStore.update(userId, {
            qualite_processus: Math.max(0, (s.qualite_processus || 50) - 3),
          });
          scoreService.recompute(userId);
          io.to(`user:${userId}`).emit('score:update', scoreService.getScoreReport(userId));
        }
      } catch (err) {
        console.error('[Socket] client:focus-event error:', err);
      }
    });

    // client:ping
    // Heartbeat — client sends every 30 s to keep the connection alive
    // and to update the "last seen" timestamp.
    socket.on('client:ping', () => {
      socket.emit('server:pong', { timestamp: Date.now() });
    });

    // client:request-score
    // Pull the latest score on demand (e.g., after tab becomes visible)
    socket.on('client:request-score', () => {
      try {
        const report = scoreService.getScoreReport(userId);
        socket.emit('score:init', report);
      } catch (err) {
        console.error('[Socket] client:request-score error:', err);
      }
    });

    // client:blind-mode-start
    // Student acknowledged the blind mode challenge
    socket.on('client:blind-mode-start', ({ sessionId, concept }) => {
      try {
        if (!sessionId) return;

        BehaviorStore.record(userId, {
          eventType: 'blind_mode_start',
          sessionId,
          data: { concept },
        });

        // Confirm to the client
        socket.emit('blind-mode:started', {
          concept,
          message: `🙈 Blind Mode activated for: "${concept}". The conversation is now hidden. Write your answer from memory.`,
          startedAt: Date.now(),
        });

        // Notify session room (useful for teacher dashboards)
        socket.to(`session:${sessionId}`).emit('session:blind-mode-start', {
          userId,
          concept,
          timestamp: Date.now(),
        });
      } catch (err) {
        console.error('[Socket] client:blind-mode-start error:', err);
      }
    });

    // -------------------------------------------------------------------------
    // Disconnection handler
    // -------------------------------------------------------------------------
    socket.on('disconnect', (reason) => {
      unregisterSocket(userId, socket.id);
      console.log(`[Socket] ❌ Disconnected: ${name} (${userId}) — reason: ${reason}`);

      // If the user has no remaining sockets, mark them as offline
      if (!isUserConnected(userId)) {
        console.log(`[Socket] User ${name} is now fully offline.`);
      }
    });

    // Error handler for this socket
    socket.on('error', (err) => {
      console.error(`[Socket] Error on socket ${socket.id} (${name}):`, err);
    });
  });

  console.log('[Socket] ✅ Socket.IO initialised and listening.');
  return io;
}

// ---------------------------------------------------------------------------
// Server → Client emitters
// These are called from controllers / services to push real-time events.
// ---------------------------------------------------------------------------

/**
 * Emit a score update to all of a user's connected sockets.
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {object} scoreReport - from scoreService.getScoreReport()
 */
function emitScoreUpdate(io, userId, scoreReport) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit('score:update', scoreReport);
}

/**
 * Emit a system message to a specific user's chat window.
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {string} sessionId
 * @param {string} content
 * @param {object} meta
 */
function emitSystemMessage(io, userId, sessionId, content, meta = {}) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit('chat:system', {
    sessionId,
    content,
    meta,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Emit a trap reveal notification to a user.
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {object} trapResolution
 */
function emitTrapReveal(io, userId, trapResolution) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit('trap:reveal', {
    ...trapResolution,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Emit a peer escalation notification.
 * In a real app this would target the peer's socket.
 * For the hackathon we emit to the requesting user as a simulation.
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {object} escalationData
 */
function emitPeerEscalation(io, userId, escalationData) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit('peer:escalation', {
    ...escalationData,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Emit a blind mode trigger to a user.
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {string} concept - the mastered concept
 */
function emitBlindModeTrigger(io, userId, concept) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit('blind-mode:trigger', {
    concept,
    message: `🏆 You've mastered "${concept}"! Time to prove it — entering Blind Mode.`,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Emit an assistance level change notification.
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {number} oldLevel
 * @param {number} newLevel
 * @param {object} assistanceInfo
 */
function emitAssistanceLevelChange(io, userId, oldLevel, newLevel, assistanceInfo) {
  if (!io || !userId) return;

  const direction = newLevel > oldLevel ? 'upgraded' : 'downgraded';
  const emoji     = newLevel > oldLevel ? '📈' : '📉';

  io.to(`user:${userId}`).emit('assistance:level-change', {
    oldLevel,
    newLevel,
    direction,
    assistanceInfo,
    message: `${emoji} Assistance level ${direction}: ${assistanceInfo.label}`,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Broadcast to all connected users (e.g., for system announcements).
 * @param {import('socket.io').Server} io
 * @param {string} event
 * @param {object} data
 */
function broadcast(io, event, data) {
  if (!io) return;
  io.emit(event, { ...data, timestamp: new Date().toISOString() });
}

// ---------------------------------------------------------------------------
// Utility: get stats about connected users (for admin / monitoring)
// ---------------------------------------------------------------------------
function getConnectionStats() {
  return {
    connectedUsers:  connectedUsers.size,
    totalSockets:    Array.from(connectedUsers.values()).reduce((sum, s) => sum + s.size, 0),
    userIds:         getConnectedUserIds(),
  };
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------
module.exports = {
  initSocket,
  emitScoreUpdate,
  emitSystemMessage,
  emitTrapReveal,
  emitPeerEscalation,
  emitBlindModeTrigger,
  emitAssistanceLevelChange,
  broadcast,
  getConnectionStats,
  isUserConnected,
};
