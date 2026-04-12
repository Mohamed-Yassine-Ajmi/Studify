// =============================================================================
// SocraticAI - Behavior Controller
// Receives behavioral signals from the frontend/extension and updates scores
// =============================================================================

const { validationResult } = require('express-validator');
const { BehaviorStore, SessionStore, ScoreStore } = require('../data/store');
const scoreService = require('../services/scoreService');

// ---------------------------------------------------------------------------
// Helper — emit real-time score update via Socket.IO
// ---------------------------------------------------------------------------
function emitScoreUpdate(io, userId, scoreReport) {
  if (!io) return;
  io.to(`user:${userId}`).emit('score:update', scoreReport);
}

// ---------------------------------------------------------------------------
// POST /api/behavior/copy
// Track when the student copies text from the AI response.
// Body:
//   sessionId           string
//   timeSinceAiResponseMs  number  — ms elapsed since the AI message appeared
//   copiedLength        number  — character count of the copied selection
// ---------------------------------------------------------------------------
async function trackCopy(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        success: false,
        error: 'Validation failed.',
        details: errors.array().map(e => ({ field: e.path, message: e.msg })),
      });
    }

    const userId = req.user.id;
    const {
      sessionId,
      timeSinceAiResponseMs = 5000,
      copiedLength = 0,
    } = req.body;

    // Guard: session must belong to this user
    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: 'Access denied.' });
    }

    const result = scoreService.processCopyEvent(userId, sessionId, {
      timeSinceAiResponseMs,
      copiedLength,
    });

    const io = req.app.get('io');
    const finalScore = scoreService.getScoreReport(userId);
    emitScoreUpdate(io, userId, finalScore);

    return res.status(200).json({
      success: true,
      data: {
        penaltyApplied: result.penaltyApplied,
        reason: result.reason ?? null,
        isFastCopy: timeSinceAiResponseMs < 3000,
        score: {
          autonomie_cognitive: finalScore.autonomie_cognitive,
          assistance_level: finalScore.assistance_level,
        },
      },
    });
  } catch (err) {
    console.error('[Behavior] trackCopy error:', err);
    return res.status(500).json({ success: false, error: 'Server error tracking copy event.' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/behavior/paste
// Track when the student pastes content (presumably AI-generated) into their
// editor or answer box.
// Body:
//   sessionId    string
//   wasModified  boolean  — did the student edit it before pasting?
// ---------------------------------------------------------------------------
async function trackPaste(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        success: false,
        error: 'Validation failed.',
        details: errors.array().map(e => ({ field: e.path, message: e.msg })),
      });
    }

    const userId = req.user.id;
    const { sessionId, wasModified = false } = req.body;

    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: 'Access denied.' });
    }

    const result = scoreService.processPasteEvent(userId, sessionId, { wasModified });

    const io = req.app.get('io');
    const finalScore = scoreService.getScoreReport(userId);
    emitScoreUpdate(io, userId, finalScore);

    return res.status(200).json({
      success: true,
      data: {
        deltaKey: result.deltaKey,
        wasModified,
        score: {
          autonomie_cognitive: finalScore.autonomie_cognitive,
          assistance_level: finalScore.assistance_level,
        },
      },
    });
  } catch (err) {
    console.error('[Behavior] trackPaste error:', err);
    return res.status(500).json({ success: false, error: 'Server error tracking paste event.' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/behavior/focus
// Track focus/blur events — student switched tabs or left the window.
// Body:
//   sessionId   string
//   eventType   'focus' | 'blur'
//   durationMs  number  — how long were they away (for blur events)
// ---------------------------------------------------------------------------
async function trackFocus(req, res) {
  try {
    const userId = req.user.id;
    const { sessionId, eventType = 'blur', durationMs = 0 } = req.body;

    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: 'Access denied.' });
    }

    BehaviorStore.record(userId, {
      eventType: eventType === 'focus' ? 'focus_gained' : 'focus_lost',
      sessionId,
      data: { durationMs, timestamp: new Date().toISOString() },
    });

    // Long focus loss (> 30 s) slightly reduces qualite_processus — the
    // student is probably context-switching unproductively.
    if (eventType === 'blur' && durationMs > 30_000) {
      const s = ScoreStore.get(userId);
      ScoreStore.update(userId, {
        qualite_processus: Math.max(0, (s.qualite_processus || 50) - 3),
      });
      scoreService.recompute(userId);
    }

    return res.status(200).json({ success: true, message: 'Focus event recorded.' });
  } catch (err) {
    console.error('[Behavior] trackFocus error:', err);
    return res.status(500).json({ success: false, error: 'Server error tracking focus event.' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/behavior/idle
// Track when the student is idle (no keyboard/mouse activity for > N seconds).
// Body:
//   sessionId   string
//   idleMs      number  — how long they were idle
// ---------------------------------------------------------------------------
async function trackIdle(req, res) {
  try {
    const userId = req.user.id;
    const { sessionId, idleMs = 0 } = req.body;

    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: 'Access denied.' });
    }

    BehaviorStore.record(userId, {
      eventType: 'idle',
      sessionId,
      data: { idleMs },
    });

    // Extended idle (> 5 min) might mean the student gave up or got distracted.
    // We simply record it without scoring — the stuck-loop detector handles that.
    return res.status(200).json({ success: true, message: 'Idle event recorded.' });
  } catch (err) {
    console.error('[Behavior] trackIdle error:', err);
    return res.status(500).json({ success: false, error: 'Server error tracking idle event.' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/behavior/feed
// Return the last N behavior events for the authenticated user.
// Used by the real-time behavior feed panel in the dashboard.
// Query:
//   limit    number  (default 30)
//   session  string  (optional — filter by sessionId)
// ---------------------------------------------------------------------------
function getBehaviorFeed(req, res) {
  try {
    const userId = req.user.id;
    const limit = parseInt(req.query.limit, 10) || 30;
    const sessionId = req.query.session ?? null;

    let events;
    if (sessionId) {
      const session = SessionStore.findById(sessionId);
      if (!session || session.userId !== userId) {
        return res.status(403).json({ success: false, error: 'Access denied.' });
      }
      events = BehaviorStore.getBySession(userId, sessionId);
    } else {
      events = BehaviorStore.getByUser(userId, limit);
    }

    // Build a human-readable label for each event type
    const labeled = events.map(e => ({
      ...e,
      label: EVENT_LABELS[e.eventType] ?? e.eventType,
      sentiment: EVENT_SENTIMENT[e.eventType] ?? 'neutral',
    }));

    // Reverse so newest events appear first
    return res.status(200).json({
      success: true,
      data: { events: labeled.reverse().slice(0, limit) },
    });
  } catch (err) {
    console.error('[Behavior] getBehaviorFeed error:', err);
    return res.status(500).json({ success: false, error: 'Server error fetching behavior feed.' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/behavior/summary
// Return aggregated behavioral statistics for the user.
// Used by the dashboard score breakdown panel.
// ---------------------------------------------------------------------------
function getBehaviorSummary(req, res) {
  try {
    const userId = req.user.id;

    const allEvents = BehaviorStore.getByUser(userId, 500);

    // Count by event type
    const counts = {};
    for (const e of allEvents) {
      counts[e.eventType] = (counts[e.eventType] || 0) + 1;
    }

    // Copy speed analysis
    const copyEvents = allEvents.filter(e => e.eventType === 'copy');
    const fastCopies = copyEvents.filter(e => (e.data?.timeSinceAiResponseMs ?? Infinity) < 3000).length;
    const copyFastRatio = copyEvents.length > 0
      ? Math.round((fastCopies / copyEvents.length) * 100)
      : 0;

    // Trap performance
    const trapsCaught = counts['trap_caught'] || 0;
    const trapsMissed = counts['trap_missed'] || 0;
    const trapsTotal  = trapsCaught + trapsMissed;
    const trapCatchRate = trapsTotal > 0
      ? Math.round((trapsCaught / trapsTotal) * 100)
      : null;

    // ELI5 stats
    const eli5Events = allEvents.filter(e => e.eventType === 'eli5_submitted');
    const eli5Avg = eli5Events.length > 0
      ? Math.round(eli5Events.reduce((sum, e) => sum + (e.data?.eli5Score ?? 50), 0) / eli5Events.length)
      : null;

    // Rubber duck stats
    const rdEvents = allEvents.filter(e => e.eventType === 'rubber_duck_submitted');
    const rdAvg = rdEvents.length > 0
      ? Math.round(rdEvents.reduce((sum, e) => sum + (e.data?.rubberDuckScore ?? 50), 0) / rdEvents.length)
      : null;

    // Activity timeline — events per hour bucket (last 24 hours)
    const now = Date.now();
    const hourBuckets = Array.from({ length: 24 }, (_, i) => ({
      hour: i,
      label: `${i}:00`,
      count: 0,
    }));
    for (const e of allEvents) {
      const ageMs = now - new Date(e.timestamp).getTime();
      if (ageMs > 24 * 60 * 60 * 1000) continue;
      const hourAgo = Math.floor(ageMs / (60 * 60 * 1000));
      const bucketIdx = 23 - hourAgo;
      if (bucketIdx >= 0 && bucketIdx < 24) {
        hourBuckets[bucketIdx].count += 1;
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        totalEvents: allEvents.length,
        counts,

        // Copy/paste behavior
        copyEvents: copyEvents.length,
        fastCopies,
        copyFastRatio,

        // Trap performance
        trapsCaught,
        trapsMissed,
        trapsTotal,
        trapCatchRate,

        // ELI5 stats
        eli5Submissions: eli5Events.length,
        eli5Average: eli5Avg,

        // Rubber duck stats
        rubberDuckSubmissions: rdEvents.length,
        rubberDuckAverage: rdAvg,

        // Activity timeline
        activityTimeline: hourBuckets,

        // Signals breakdown (for radar / bar chart)
        signals: [
          {
            key: 'eli5',
            label: 'ELI5 Quality',
            value: eli5Avg ?? 0,
            count: eli5Events.length,
            icon: '📝',
          },
          {
            key: 'rubber_duck',
            label: 'Pre-thinking Depth',
            value: rdAvg ?? 0,
            count: rdEvents.length,
            icon: '🦆',
          },
          {
            key: 'trap_catch',
            label: 'Critical Reading',
            value: trapCatchRate ?? 0,
            count: trapsTotal,
            icon: '🎯',
          },
          {
            key: 'copy_speed',
            label: 'Copy Mindfulness',
            value: 100 - copyFastRatio,
            count: copyEvents.length,
            icon: '📋',
          },
        ],
      },
    });
  } catch (err) {
    console.error('[Behavior] getBehaviorSummary error:', err);
    return res.status(500).json({ success: false, error: 'Server error fetching behavior summary.' });
  }
}

// ---------------------------------------------------------------------------
// Event type → human-readable labels and sentiments
// ---------------------------------------------------------------------------
const EVENT_LABELS = {
  copy:                      'Copied AI text',
  paste:                     'Pasted content',
  rapid_prompt:              'Quick follow-up prompt',
  idle:                      'Idle period detected',
  focus_gained:              'Returned to app',
  focus_lost:                'Left the window',
  eli5_submitted:            'Submitted ELI5 summary',
  rubber_duck_submitted:     'Submitted pre-thinking',
  trap_caught:               '🎯 Caught an AI trap!',
  trap_missed:               '⚠️ Missed an AI trap',
  trap_injected:             'Trap injected into response',
  blind_mode_pass:           '✅ Blind mode passed',
  blind_mode_fail:           '❌ Blind mode failed',
  peer_escalation_confirmed: '📤 Peer ping sent',
  stuck_detected:            '🔄 Stuck loop detected',
  slow_read:                 '📖 Thorough read detected',
};

const EVENT_SENTIMENT = {
  copy:                      'warning',
  paste:                     'warning',
  rapid_prompt:              'warning',
  idle:                      'neutral',
  focus_gained:              'neutral',
  focus_lost:                'neutral',
  eli5_submitted:            'positive',
  rubber_duck_submitted:     'positive',
  trap_caught:               'positive',
  trap_missed:               'negative',
  trap_injected:             'neutral',
  blind_mode_pass:           'positive',
  blind_mode_fail:           'negative',
  peer_escalation_confirmed: 'positive',
  stuck_detected:            'negative',
  slow_read:                 'positive',
};

module.exports = {
  trackCopy,
  trackPaste,
  trackFocus,
  trackIdle,
  getBehaviorFeed,
  getBehaviorSummary,
};
