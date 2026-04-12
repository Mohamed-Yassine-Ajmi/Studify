// =============================================================================
// SocraticAI - Score Controller
// Exposes score reports, radar data, coaching feedback, leaderboard, and reset
// =============================================================================

const { ScoreStore, UserStore, SessionStore } = require('../data/store');
const scoreService = require('../services/scoreService');
const { getSessionTrapStats } = require('../services/trapService');

// ---------------------------------------------------------------------------
// Helper — emit real-time score update via Socket.IO
// ---------------------------------------------------------------------------
function emitScoreUpdate(io, userId, scoreReport) {
  if (!io) return;
  io.to(`user:${userId}`).emit('score:update', scoreReport);
}

// ---------------------------------------------------------------------------
// GET /api/score/me
// Full score report for the authenticated user.
// Includes all sub-scores, radar data, history, assistance info, and coaching.
// ---------------------------------------------------------------------------
function getMyScore(req, res) {
  try {
    const userId = req.user.id;

    const report   = scoreService.getScoreReport(userId);
    const coaching = scoreService.generateCoachingFeedback(userId);

    // Attach current session trap stats if the user has an active session
    const user = UserStore.findById(userId);
    let trapStats = null;
    if (user?.currentSessionId) {
      trapStats = getSessionTrapStats(user.currentSessionId);
    }

    return res.status(200).json({
      success: true,
      data: {
        ...report,
        coaching,
        trapStats,
      },
    });
  } catch (err) {
    console.error('[Score] getMyScore error:', err);
    return res.status(500).json({ success: false, error: 'Could not fetch score report.' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/score/history
// Score history snapshots for charting (line chart over time).
// Query:
//   limit  number  (default 50) — number of most-recent snapshots to return
// ---------------------------------------------------------------------------
function getScoreHistory(req, res) {
  try {
    const userId = req.user.id;
    const limit  = Math.min(parseInt(req.query.limit, 10) || 50, 100);

    const s       = ScoreStore.get(userId);
    const history = (s.history || []).slice(-limit);

    // Enrich each snapshot with assistance level for step annotations
    const enriched = history.map((snap, i) => ({
      index:               i + 1,
      timestamp:           snap.timestamp,
      score_reel:          snap.score_reel          ?? 50,
      autonomie_cognitive: snap.autonomie_cognitive ?? 50,
      qualite_processus:   snap.qualite_processus   ?? 50,
      assistance_level:    deriveAssistanceLevel(snap.autonomie_cognitive ?? 50),
    }));

    return res.status(200).json({
      success: true,
      data: {
        history:  enriched,
        total:    (s.history || []).length,
        returned: enriched.length,
      },
    });
  } catch (err) {
    console.error('[Score] getScoreHistory error:', err);
    return res.status(500).json({ success: false, error: 'Could not fetch score history.' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/score/radar
// Radar chart data (6 axes) for the authenticated user.
// ---------------------------------------------------------------------------
function getRadarData(req, res) {
  try {
    const userId = req.user.id;
    const s      = ScoreStore.get(userId);

    const radarData = [
      { subject: 'Transfer',        A: s.transfert        ?? 50, fullMark: 100 },
      { subject: 'Causal',          A: s.causal           ?? 50, fullMark: 100 },
      { subject: 'Error Detection', A: s.error_detection  ?? 50, fullMark: 100 },
      { subject: 'Question Quality',A: s.question_quality ?? 50, fullMark: 100 },
      { subject: 'Autonomy',        A: s.autonomie_cognitive ?? 50, fullMark: 100 },
      { subject: 'Process',         A: s.qualite_processus   ?? 50, fullMark: 100 },
    ];

    return res.status(200).json({
      success: true,
      data: { radarData },
    });
  } catch (err) {
    console.error('[Score] getRadarData error:', err);
    return res.status(500).json({ success: false, error: 'Could not fetch radar data.' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/score/coaching
// Coaching tips tailored to the user's current score profile.
// ---------------------------------------------------------------------------
function getCoaching(req, res) {
  try {
    const userId = req.user.id;
    const tips   = scoreService.generateCoachingFeedback(userId);
    const report = scoreService.getScoreReport(userId);

    return res.status(200).json({
      success: true,
      data: {
        tips,
        autonomyTier:    report.autonomyTier,
        assistanceInfo:  report.assistanceInfo,
        assistance_level: report.assistance_level,
      },
    });
  } catch (err) {
    console.error('[Score] getCoaching error:', err);
    return res.status(500).json({ success: false, error: 'Could not fetch coaching feedback.' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/score/leaderboard
// Anonymous leaderboard — shows all users ranked by score_reel.
// Names are anonymized beyond the top-3 for privacy.
// ---------------------------------------------------------------------------
function getLeaderboard(req, res) {
  try {
    const allScores = ScoreStore.list();
    const allUsers  = UserStore.list();

    // Build a map userId -> user for fast lookup
    const userMap = {};
    for (const u of allUsers) userMap[u.id] = u;

    // Sort by score_reel descending
    const ranked = allScores
      .filter(s => s.userId && userMap[s.userId])
      .sort((a, b) => (b.score_reel ?? 50) - (a.score_reel ?? 50))
      .map((s, i) => {
        const user    = userMap[s.userId];
        const rank    = i + 1;
        const isMe    = s.userId === req.user.id;
        // Only reveal real name for top 3 or for the requesting user
        const name    = (rank <= 3 || isMe) ? user.name : `Learner #${rank}`;

        return {
          rank,
          name,
          isMe,
          score_reel:          s.score_reel          ?? 50,
          autonomie_cognitive: s.autonomie_cognitive ?? 50,
          qualite_processus:   s.qualite_processus   ?? 50,
          assistance_level:    s.assistance_level    ?? 3,
          traps_caught:        s.traps_caught        ?? 0,
          eli5_average:        s.eli5_average        ?? 0,
          total_messages:      s.total_messages      ?? 0,
          autonomyTier:        deriveAutonomyTier(s.autonomie_cognitive ?? 50),
        };
      });

    // Find the requesting user's own rank
    const myEntry = ranked.find(r => r.isMe);

    return res.status(200).json({
      success: true,
      data: {
        leaderboard: ranked.slice(0, 20), // top 20
        myRank:      myEntry?.rank ?? null,
        myEntry:     myEntry ?? null,
        totalUsers:  ranked.length,
      },
    });
  } catch (err) {
    console.error('[Score] getLeaderboard error:', err);
    return res.status(500).json({ success: false, error: 'Could not fetch leaderboard.' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/score/session/:sessionId
// Score snapshot for a specific session with trap stats.
// ---------------------------------------------------------------------------
function getSessionScore(req, res) {
  try {
    const { sessionId } = req.params;
    const userId        = req.user.id;

    const session = SessionStore.findById(sessionId);
    if (!session) {
      return res.status(404).json({ success: false, error: 'Session not found.' });
    }
    if (session.userId !== userId) {
      return res.status(403).json({ success: false, error: 'Access denied.' });
    }

    const report    = scoreService.getScoreReport(userId);
    const trapStats = getSessionTrapStats(sessionId);
    const coaching  = scoreService.generateCoachingFeedback(userId);

    return res.status(200).json({
      success: true,
      data: {
        session: {
          id:               session.id,
          topic:            session.topic,
          status:           session.status,
          assistanceLevel:  session.assistanceLevel,
          messageCount:     session.messageCount,
          masteredConcepts: session.masteredConcepts,
          blindModeActive:  session.blindModeActive,
          stuckSince:       session.stuckSince,
          createdAt:        session.createdAt,
          updatedAt:        session.updatedAt,
        },
        score:     report,
        trapStats,
        coaching,
      },
    });
  } catch (err) {
    console.error('[Score] getSessionScore error:', err);
    return res.status(500).json({ success: false, error: 'Could not fetch session score.' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/score/reset
// Reset all scores back to defaults (demo / testing utility).
// Requires confirmation in the request body.
// Body:
//   confirm  boolean  — must be true
// ---------------------------------------------------------------------------
function resetScore(req, res) {
  try {
    const { confirm } = req.body;

    if (!confirm) {
      return res.status(400).json({
        success: false,
        error: 'Send { "confirm": true } to reset your scores.',
      });
    }

    const userId  = req.user.id;
    const updated = scoreService.resetScores(userId);

    const io = req.app.get('io');
    emitScoreUpdate(io, userId, scoreService.getScoreReport(userId));

    return res.status(200).json({
      success: true,
      message: 'All scores have been reset to default (50).',
      data: {
        score_reel:          updated.score_reel,
        autonomie_cognitive: updated.autonomie_cognitive,
        qualite_processus:   updated.qualite_processus,
        assistance_level:    updated.assistance_level,
      },
    });
  } catch (err) {
    console.error('[Score] resetScore error:', err);
    return res.status(500).json({ success: false, error: 'Could not reset scores.' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/score/demo-boost
// Simulate a positive score event for live demo purposes.
// Body:
//   event  string  — one of: 'eli5_excellent' | 'trap_caught' | 'blind_mode_pass'
//                             | 'rubber_duck_excellent' | 'slow_read'
// ---------------------------------------------------------------------------
function demoBoost(req, res) {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ success: false, error: 'Demo endpoint disabled in production.' });
    }

    const userId = req.user.id;
    const { event = 'eli5_excellent' } = req.body;

    const validEvents = [
      'ELI5_EXCELLENT',
      'TRAP_CAUGHT',
      'BLIND_MODE_PASS',
      'RUBBER_DUCK_EXCELLENT',
      'SLOW_READ_BONUS',
    ];

    const key = event.toUpperCase();
    if (!validEvents.includes(key)) {
      return res.status(400).json({
        success: false,
        error: `Invalid demo event. Valid options: ${validEvents.join(', ')}`,
      });
    }

    const updated = scoreService.applyDelta(userId, key);

    const io = req.app.get('io');
    emitScoreUpdate(io, userId, scoreService.getScoreReport(userId));

    return res.status(200).json({
      success: true,
      message: `Demo boost applied: ${key}`,
      data: {
        score_reel:          updated.score_reel,
        autonomie_cognitive: updated.autonomie_cognitive,
        qualite_processus:   updated.qualite_processus,
        assistance_level:    updated.assistance_level,
        assistanceInfo:      scoreService.ASSISTANCE_LABELS[updated.assistance_level ?? 3],
      },
    });
  } catch (err) {
    console.error('[Score] demoBoost error:', err);
    return res.status(500).json({ success: false, error: 'Could not apply demo boost.' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/score/demo-penalty
// Simulate a negative score event for live demo purposes.
// Body:
//   event  string  — one of: 'copy_fast' | 'trap_missed' | 'rapid_fire'
// ---------------------------------------------------------------------------
function demoPenalty(req, res) {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ success: false, error: 'Demo endpoint disabled in production.' });
    }

    const userId = req.user.id;
    const { event = 'copy_fast' } = req.body;

    const validEvents = ['COPY_FAST', 'TRAP_MISSED', 'RAPID_FIRE', 'PASTE_WITHOUT_MODIFY'];
    const key = event.toUpperCase();

    if (!validEvents.includes(key)) {
      return res.status(400).json({
        success: false,
        error: `Invalid demo event. Valid options: ${validEvents.join(', ')}`,
      });
    }

    const updated = scoreService.applyDelta(userId, key);

    const io = req.app.get('io');
    emitScoreUpdate(io, userId, scoreService.getScoreReport(userId));

    return res.status(200).json({
      success: true,
      message: `Demo penalty applied: ${key}`,
      data: {
        score_reel:          updated.score_reel,
        autonomie_cognitive: updated.autonomie_cognitive,
        qualite_processus:   updated.qualite_processus,
        assistance_level:    updated.assistance_level,
        assistanceInfo:      scoreService.ASSISTANCE_LABELS[updated.assistance_level ?? 3],
      },
    });
  } catch (err) {
    console.error('[Score] demoPenalty error:', err);
    return res.status(500).json({ success: false, error: 'Could not apply demo penalty.' });
  }
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------
function deriveAssistanceLevel(autonomieCognitive) {
  if (autonomieCognitive >= 75) return 3;
  if (autonomieCognitive >= 50) return 2;
  if (autonomieCognitive >= 25) return 1;
  return 0;
}

function deriveAutonomyTier(ac) {
  if (ac >= 80) return { label: 'Independent Thinker',    color: '#10b981' };
  if (ac >= 60) return { label: 'Active Learner',         color: '#6366f1' };
  if (ac >= 40) return { label: 'Guided Learner',         color: '#f59e0b' };
  if (ac >= 20) return { label: 'At Risk of Dependency',  color: '#f97316' };
  return          { label: 'Cognitive Autopilot',         color: '#ef4444' };
}

module.exports = {
  getMyScore,
  getScoreHistory,
  getRadarData,
  getCoaching,
  getLeaderboard,
  getSessionScore,
  resetScore,
  demoBoost,
  demoPenalty,
};
