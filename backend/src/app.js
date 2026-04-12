// =============================================================================
// SocraticAI - Main Express Application Entry Point
// =============================================================================

require('dotenv').config();

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const rateLimit  = require('express-rate-limit');

// ---------------------------------------------------------------------------
// Route imports
// ---------------------------------------------------------------------------
const authRoutes     = require('./routes/auth');
const chatRoutes     = require('./routes/chat');
const behaviorRoutes = require('./routes/behavior');
const scoreRoutes    = require('./routes/score');

// ---------------------------------------------------------------------------
// Socket.IO initialiser
// ---------------------------------------------------------------------------
const { initSocket } = require('./socket/index');

// ---------------------------------------------------------------------------
// App & Server setup
// ---------------------------------------------------------------------------
const app    = express();
const server = http.createServer(app);

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

// ---------------------------------------------------------------------------
// Socket.IO
// ---------------------------------------------------------------------------
const io = new Server(server, {
  cors: {
    origin:      [CLIENT_URL, 'http://localhost:5173', 'http://localhost:3000'],
    methods:     ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout:  60000,
  pingInterval: 25000,
});

// Initialise Socket.IO event handlers
initSocket(io);

// Make io accessible inside Express route handlers via req.app.get('io')
app.set('io', io);

// ---------------------------------------------------------------------------
// Security middleware
// ---------------------------------------------------------------------------
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false, // Disabled for API-only server
  })
);

// ---------------------------------------------------------------------------
// CORS
// ---------------------------------------------------------------------------
app.use(
  cors({
    origin: (origin, callback) => {
      const allowed = [
        CLIENT_URL,
        'http://localhost:5173',
        'http://localhost:3000',
        'http://localhost:4173', // Vite preview
      ];
      // Allow requests with no origin (mobile apps, Postman, curl)
      if (!origin || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: Origin "${origin}" is not allowed.`));
      }
    },
    methods:          ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders:   ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials:      true,
    optionsSuccessStatus: 204,
  })
);

// ---------------------------------------------------------------------------
// Request logging
// ---------------------------------------------------------------------------
if (process.env.NODE_ENV !== 'test') {
  app.use(
    morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev')
  );
}

// ---------------------------------------------------------------------------
// Body parsers
// ---------------------------------------------------------------------------
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ---------------------------------------------------------------------------
// Global rate limiter
// ---------------------------------------------------------------------------
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15 min
  max:      parseInt(process.env.RATE_LIMIT_MAX       || '200',    10),
  standardHeaders: true,
  legacyHeaders:   false,
  message: {
    success: false,
    error:   'Too many requests. Please slow down and try again later.',
  },
  skip: (req) => {
    // Skip rate limiting for health checks
    return req.path === '/health' || req.path === '/api/health';
  },
});

app.use(globalLimiter);

// Stricter limiter for auth endpoints to prevent brute-force attacks
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max:      20,              // 20 auth attempts per window
  standardHeaders: true,
  legacyHeaders:   false,
  message: {
    success: false,
    error:   'Too many authentication attempts. Please try again in 15 minutes.',
  },
});

// ---------------------------------------------------------------------------
// Health check (no auth required)
// ---------------------------------------------------------------------------
app.get('/health', (req, res) => {
  const { getConnectionStats } = require('./socket/index');
  const stats = getConnectionStats();

  res.status(200).json({
    status:      'ok',
    service:     'SocraticAI API',
    version:     '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    timestamp:   new Date().toISOString(),
    uptime:      Math.floor(process.uptime()),
    sockets: {
      connectedUsers: stats.connectedUsers,
      totalSockets:   stats.totalSockets,
    },
    memory: {
      heapUsed:  Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + ' MB',
      heapTotal: Math.round(process.memoryUsage().heapTotal / 1024 / 1024) + ' MB',
    },
  });
});

app.get('/api/health', (req, res) => res.redirect('/health'));

// ---------------------------------------------------------------------------
// API routes
// ---------------------------------------------------------------------------
app.use('/api/auth',     authLimiter, authRoutes);
app.use('/api/chat',     chatRoutes);
app.use('/api/behavior', behaviorRoutes);
app.use('/api/score',    scoreRoutes);

// ---------------------------------------------------------------------------
// Root endpoint — API documentation summary
// ---------------------------------------------------------------------------
app.get('/', (req, res) => {
  res.status(200).json({
    service:     'SocraticAI API',
    version:     '1.0.0',
    description: 'AI tutoring system with cognitive autonomy tracking',
    docs: {
      health:   'GET  /health',
      auth: {
        register: 'POST /api/auth/register',
        login:    'POST /api/auth/login',
        me:       'GET  /api/auth/me',
        logout:   'POST /api/auth/logout',
      },
      chat: {
        createSession:        'POST   /api/chat/session',
        listSessions:         'GET    /api/chat/sessions',
        getSession:           'GET    /api/chat/session/:sessionId',
        closeSession:         'DELETE /api/chat/session/:sessionId',
        sendMessage:          'POST   /api/chat/message',
        submitELI5:           'POST   /api/chat/eli5',
        completeBlindMode:    'POST   /api/chat/blind-mode/complete',
        confirmPeerEscalation:'POST   /api/chat/peer-escalation/confirm',
      },
      behavior: {
        trackCopy:          'POST /api/behavior/copy',
        trackPaste:         'POST /api/behavior/paste',
        trackFocus:         'POST /api/behavior/focus',
        trackIdle:          'POST /api/behavior/idle',
        getBehaviorFeed:    'GET  /api/behavior/feed',
        getBehaviorSummary: 'GET  /api/behavior/summary',
      },
      score: {
        getMyScore:       'GET  /api/score/me',
        getHistory:       'GET  /api/score/history',
        getRadar:         'GET  /api/score/radar',
        getCoaching:      'GET  /api/score/coaching',
        getLeaderboard:   'GET  /api/score/leaderboard',
        getSessionScore:  'GET  /api/score/session/:sessionId',
        resetScore:       'POST /api/score/reset',
        demoBoost:        'POST /api/score/demo/boost',
        demoPenalty:      'POST /api/score/demo/penalty',
      },
    },
    socketEvents: {
      client_to_server: [
        'client:join-session',
        'client:leave-session',
        'client:typing',
        'client:copy-event',
        'client:focus-event',
        'client:ping',
        'client:request-score',
        'client:blind-mode-start',
      ],
      server_to_client: [
        'score:init',
        'score:update',
        'chat:system',
        'trap:reveal',
        'peer:escalation',
        'blind-mode:trigger',
        'blind-mode:started',
        'assistance:level-change',
        'behavior:warning',
        'session:joined',
        'session:typing',
        'server:pong',
      ],
    },
  });
});

// ---------------------------------------------------------------------------
// 404 handler
// ---------------------------------------------------------------------------
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error:   `Route not found: ${req.method} ${req.originalUrl}`,
    hint:    'Check GET / for available endpoints.',
  });
});

// ---------------------------------------------------------------------------
// Global error handler
// ---------------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // CORS error
  if (err.message && err.message.startsWith('CORS:')) {
    return res.status(403).json({
      success: false,
      error:   err.message,
    });
  }

  // JSON parse error
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error:   'Invalid JSON in request body.',
    });
  }

  // Payload too large
  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error:   'Request body too large. Maximum size is 10MB.',
    });
  }

  // JWT errors (shouldn't reach here normally — caught in middleware)
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      error:   'Authentication error: ' + err.message,
    });
  }

  console.error('[Global Error Handler]', {
    message: err.message,
    stack:   process.env.NODE_ENV === 'development' ? err.stack : undefined,
    path:    req.originalUrl,
    method:  req.method,
  });

  return res.status(err.status || 500).json({
    success: false,
    error:   process.env.NODE_ENV === 'production'
      ? 'An unexpected error occurred. Please try again.'
      : err.message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
const PORT = parseInt(process.env.PORT || '5000', 10);

server.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║             🧠  SocraticAI Backend                   ║');
  console.log('╠══════════════════════════════════════════════════════╣');
  console.log(`║  HTTP   → http://localhost:${PORT}                      ║`);
  console.log(`║  WS     → ws://localhost:${PORT}                        ║`);
  console.log(`║  Env    → ${(process.env.NODE_ENV || 'development').padEnd(42)}║`);
  console.log(`║  Model  → ${(process.env.OPENAI_MODEL || 'gpt-4o').padEnd(42)}║`);
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log('');
});

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------
function gracefulShutdown(signal) {
  console.log(`\n[Server] ${signal} received — shutting down gracefully…`);

  server.close((err) => {
    if (err) {
      console.error('[Server] Error during shutdown:', err);
      process.exit(1);
    }
    console.log('[Server] HTTP server closed.');
    io.close(() => {
      console.log('[Server] Socket.IO closed.');
      process.exit(0);
    });
  });

  // Force shutdown after 10 seconds if graceful close fails
  setTimeout(() => {
    console.error('[Server] Forced shutdown after timeout.');
    process.exit(1);
  }, 10_000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT',  () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason, promise) => {
  console.error('[Server] Unhandled Promise Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught Exception:', err);
  process.exit(1);
});

module.exports = { app, server, io };
