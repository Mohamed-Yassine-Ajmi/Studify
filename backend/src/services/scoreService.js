// =============================================================================
// SocraticAI - Score Service
// Full autonomy engine: computes, updates, and interprets all cognitive scores.
// =============================================================================

const { ScoreStore, BehaviorStore, SessionStore } = require('../data/store');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const ASSISTANCE_LABELS = {
  3: { label: 'Full Assistance',     color: '#10b981', icon: '🟢', description: 'Complete answers and code examples'      },
  2: { label: 'Pseudocode Only',     color: '#f59e0b', icon: '🟡', description: 'Structural hints, no runnable code'      },
  1: { label: 'Documentation Guide', color: '#f97316', icon: '🟠', description: 'Links and search terms only'            },
  0: { label: 'Socratic Mode',       color: '#ef4444', icon: '🔴', description: 'Questions only — no answers whatsoever' },
};

const SCORE_WEIGHTS = {
  transfert:       0.30,
  causal:          0.25,
  error_detection: 0.25,
  question_quality: 0.20,
};

// Score delta magnitudes — all tuned for a hackathon demo that shows
// visible score changes without wild oscillation.
const DELTAS = {
  // Rubber duck
  RUBBER_DUCK_EXCELLENT:  +12,
  RUBBER_DUCK_GOOD:       +7,
  RUBBER_DUCK_POOR:       -4,

  // ELI5 gate
  ELI5_EXCELLENT:         +15,
  ELI5_GOOD:              +8,
  ELI5_AVERAGE:           +2,
  ELI5_POOR:              -6,

  // Trap detection (handled in trapService, mirrored here for reference)
  TRAP_CAUGHT:            +20,
  TRAP_MISSED:            -8,

  // Copy / paste behavior
  COPY_FAST:              -10,   // copied AI response in < 3 s
  PASTE_WITHOUT_MODIFY:   -7,    // pasted directly into their editor
  PASTE_MODIFIED:         +3,    // pasted but modified (shows engagement)

  // Rapid-fire prompting (>3 messages / 60 s without reading)
  RAPID_FIRE:             -8,

  // Blind mode completion
  BLIND_MODE_PASS:        +18,
  BLIND_MODE_FAIL:        -5,

  // Peer escalation engagement
  PEER_ESCALATION_SENT:   +5,

  // Time-on-task reward (student reads carefully before responding)
  SLOW_READ_BONUS:        +5,   // >60 s between AI response and user reply
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function weightedAverage(scores, weights) {
  let total = 0;
  let weightSum = 0;
  for (const [key, weight] of Object.entries(weights)) {
    if (typeof scores[key] === 'number') {
      total     += scores[key] * weight;
      weightSum += weight;
    }
  }
  return weightSum > 0 ? total / weightSum : 50;
}

function getAssistanceLevel(autonomieCognitive) {
  if (autonomieCognitive >= 75) return 3;
  if (autonomieCognitive >= 50) return 2;
  if (autonomieCognitive >= 25) return 1;
  return 0;
}

// ---------------------------------------------------------------------------
// Core recompute — derives score_reel and assistance_level from sub-scores
// Called after every score mutation to keep everything consistent.
// ---------------------------------------------------------------------------
function recompute(userId) {
  const s = ScoreStore.get(userId);

  const score_reel = clamp(
    Math.round(weightedAverage(s, SCORE_WEIGHTS))
  );

  const assistance_level = getAssistanceLevel(s.autonomie_cognitive);

  return ScoreStore.update(userId, { score_reel, assistance_level });
}

// ---------------------------------------------------------------------------
// Apply a named delta to the correct sub-scores and recompute
// ---------------------------------------------------------------------------
function applyDelta(userId, deltaKey, overrideAmount = null) {
  const amount = overrideAmount ?? DELTAS[deltaKey];
  if (amount === undefined) {
    console.warn(`[ScoreService] Unknown delta key: ${deltaKey}`);
    return ScoreStore.get(userId);
  }

  const s = ScoreStore.get(userId);

  // Each delta key affects specific sub-scores
  const affected = getDeltaAffectedFields(deltaKey);
  const patch = {};

  for (const { field, multiplier } of affected) {
    patch[field] = clamp((s[field] || 50) + amount * (multiplier ?? 1));
  }

  ScoreStore.update(userId, patch);
  return recompute(userId);
}

function getDeltaAffectedFields(deltaKey) {
  const map = {
    RUBBER_DUCK_EXCELLENT:  [{ field: 'autonomie_cognitive', multiplier: 1 }, { field: 'causal', multiplier: 0.7 }],
    RUBBER_DUCK_GOOD:       [{ field: 'autonomie_cognitive', multiplier: 1 }, { field: 'causal', multiplier: 0.5 }],
    RUBBER_DUCK_POOR:       [{ field: 'autonomie_cognitive', multiplier: 1 }],

    ELI5_EXCELLENT:         [{ field: 'transfert', multiplier: 1 }, { field: 'autonomie_cognitive', multiplier: 0.8 }, { field: 'causal', multiplier: 0.5 }],
    ELI5_GOOD:              [{ field: 'transfert', multiplier: 1 }, { field: 'autonomie_cognitive', multiplier: 0.5 }],
    ELI5_AVERAGE:           [{ field: 'transfert', multiplier: 1 }],
    ELI5_POOR:              [{ field: 'transfert', multiplier: 1 }, { field: 'autonomie_cognitive', multiplier: 0.5 }],

    TRAP_CAUGHT:            [{ field: 'error_detection', multiplier: 1 }, { field: 'qualite_processus', multiplier: 0.75 }, { field: 'autonomie_cognitive', multiplier: 0.5 }],
    TRAP_MISSED:            [{ field: 'error_detection', multiplier: 1 }, { field: 'autonomie_cognitive', multiplier: 0.6 }],

    COPY_FAST:              [{ field: 'autonomie_cognitive', multiplier: 1 }, { field: 'qualite_processus', multiplier: 0.6 }],
    PASTE_WITHOUT_MODIFY:   [{ field: 'autonomie_cognitive', multiplier: 1 }],
    PASTE_MODIFIED:         [{ field: 'autonomie_cognitive', multiplier: 1 }, { field: 'qualite_processus', multiplier: 0.4 }],

    RAPID_FIRE:             [{ field: 'autonomie_cognitive', multiplier: 1 }, { field: 'qualite_processus', multiplier: 0.5 }],

    BLIND_MODE_PASS:        [{ field: 'transfert', multiplier: 1 }, { field: 'autonomie_cognitive', multiplier: 0.9 }, { field: 'qualite_processus', multiplier: 0.6 }],
    BLIND_MODE_FAIL:        [{ field: 'transfert', multiplier: 1 }],

    PEER_ESCALATION_SENT:   [{ field: 'autonomie_cognitive', multiplier: 1 }],
    SLOW_READ_BONUS:        [{ field: 'autonomie_cognitive', multiplier: 1 }, { field: 'qualite_processus', multiplier: 0.5 }],
  };

  return map[deltaKey] || [{ field: 'autonomie_cognitive', multiplier: 1 }];
}

// ---------------------------------------------------------------------------
// Process ELI5 gate result
// ---------------------------------------------------------------------------
function processELI5Result(userId, sessionId, eli5Score) {
  const s = ScoreStore.get(userId);

  // Update rolling ELI5 average
  const count   = (s.eli5_count || 0) + 1;
  const prevAvg = s.eli5_average || 0;
  const newAvg  = clamp(Math.round(prevAvg + (eli5Score - prevAvg) / count));

  ScoreStore.update(userId, { eli5_count: count, eli5_average: newAvg });

  // Map numeric score to delta key
  let deltaKey;
  if (eli5Score >= 80)      deltaKey = 'ELI5_EXCELLENT';
  else if (eli5Score >= 60) deltaKey = 'ELI5_GOOD';
  else if (eli5Score >= 40) deltaKey = 'ELI5_AVERAGE';
  else                      deltaKey = 'ELI5_POOR';

  const updated = applyDelta(userId, deltaKey);

  BehaviorStore.record(userId, {
    eventType: 'eli5_submitted',
    sessionId,
    data: { eli5Score, deltaKey, newAvg },
  });

  return {
    updated,
    deltaKey,
    eli5Score,
    eli5Average: newAvg,
    assistanceLevelChanged: updated.assistance_level !== s.assistance_level,
    newAssistanceLevel: updated.assistance_level,
  };
}

// ---------------------------------------------------------------------------
// Process rubber duck result
// ---------------------------------------------------------------------------
function processRubberDuckResult(userId, sessionId, rubberDuckScore) {
  const s = ScoreStore.get(userId);

  const count   = (s.rubber_duck_count || 0) + 1;
  const prevAvg = s.rubber_duck_depth_avg || 0;
  const newAvg  = clamp(Math.round(prevAvg + (rubberDuckScore - prevAvg) / count));

  ScoreStore.update(userId, { rubber_duck_count: count, rubber_duck_depth_avg: newAvg });

  let deltaKey;
  if (rubberDuckScore >= 75)      deltaKey = 'RUBBER_DUCK_EXCELLENT';
  else if (rubberDuckScore >= 45) deltaKey = 'RUBBER_DUCK_GOOD';
  else                            deltaKey = 'RUBBER_DUCK_POOR';

  const updated = applyDelta(userId, deltaKey);

  BehaviorStore.record(userId, {
    eventType: 'rubber_duck_submitted',
    sessionId,
    data: { rubberDuckScore, deltaKey, newAvg },
  });

  return {
    updated,
    deltaKey,
    rubberDuckScore,
    rubberDuckAverage: newAvg,
  };
}

// ---------------------------------------------------------------------------
// Process copy / paste behavioral events
// ---------------------------------------------------------------------------
function processCopyEvent(userId, sessionId, { timeSinceAiResponseMs }) {
  const s = ScoreStore.get(userId);

  ScoreStore.update(userId, {
    copy_paste_events: (s.copy_paste_events || 0) + 1,
  });

  // If copy happens within 3 seconds of the AI response, it's a red flag
  const isFastCopy = timeSinceAiResponseMs < 3000;

  BehaviorStore.record(userId, {
    eventType: 'copy',
    sessionId,
    data: { timeSinceAiResponseMs, isFastCopy },
  });

  if (isFastCopy) {
    const updated = applyDelta(userId, 'COPY_FAST');
    return { updated, penaltyApplied: true, reason: 'Copied AI response in under 3 seconds' };
  }

  return { updated: ScoreStore.get(userId), penaltyApplied: false };
}

function processPasteEvent(userId, sessionId, { wasModified }) {
  BehaviorStore.record(userId, {
    eventType: 'paste',
    sessionId,
    data: { wasModified },
  });

  const deltaKey = wasModified ? 'PASTE_MODIFIED' : 'PASTE_WITHOUT_MODIFY';
  const updated  = applyDelta(userId, deltaKey);

  return { updated, deltaKey };
}

// ---------------------------------------------------------------------------
// Process rapid-fire prompting penalty
// ---------------------------------------------------------------------------
function processRapidFire(userId, sessionId) {
  BehaviorStore.record(userId, {
    eventType: 'rapid_prompt',
    sessionId,
    data: { detectedAt: new Date().toISOString() },
  });

  const updated = applyDelta(userId, 'RAPID_FIRE');
  return { updated, penaltyApplied: true };
}

// ---------------------------------------------------------------------------
// Process question quality result from AI evaluation
// ---------------------------------------------------------------------------
function processQuestionQuality(userId, sessionId, { score, isLazy }) {
  const s = ScoreStore.get(userId);

  // Smooth update of question_quality sub-score toward the new evaluation
  const totalMessages = (s.total_messages || 0) + 1;
  const prevQQ        = s.question_quality || 50;
  // Exponential moving average with alpha = 0.25
  const newQQ         = clamp(Math.round(prevQQ * 0.75 + score * 0.25));

  ScoreStore.update(userId, {
    question_quality: newQQ,
    total_messages:   totalMessages,
  });

  // Lazy question also hurts autonomie_cognitive slightly
  if (isLazy) {
    const current = ScoreStore.get(userId);
    ScoreStore.update(userId, {
      autonomie_cognitive: clamp((current.autonomie_cognitive || 50) - 4),
    });
  }

  return recompute(userId);
}

// ---------------------------------------------------------------------------
// Process slow-read bonus (student took time to read before responding)
// ---------------------------------------------------------------------------
function processSlowReadBonus(userId, sessionId, elapsedMs) {
  if (elapsedMs < 60_000) return ScoreStore.get(userId); // Must be > 60 s
  const updated = applyDelta(userId, 'SLOW_READ_BONUS');
  BehaviorStore.record(userId, {
    eventType: 'slow_read',
    sessionId,
    data: { elapsedMs },
  });
  return updated;
}

// ---------------------------------------------------------------------------
// Process blind mode completion
// ---------------------------------------------------------------------------
function processBlindMode(userId, sessionId, { passed }) {
  const deltaKey = passed ? 'BLIND_MODE_PASS' : 'BLIND_MODE_FAIL';
  const updated  = applyDelta(userId, deltaKey);

  BehaviorStore.record(userId, {
    eventType: passed ? 'blind_mode_pass' : 'blind_mode_fail',
    sessionId,
    data: { passed },
  });

  return { updated, deltaKey };
}

// ---------------------------------------------------------------------------
// Detect if the session has been stuck and for how long
// ---------------------------------------------------------------------------
function checkStuckStatus(userId, sessionId) {
  const STUCK_THRESHOLD_MS =
    parseInt(process.env.STUCK_THRESHOLD_MINUTES || '10', 10) * 60 * 1000;

  const session = SessionStore.findById(sessionId);
  if (!session) return { isStuck: false };

  const behaviors = BehaviorStore.getBySession(userId, sessionId);
  if (behaviors.length < 2) return { isStuck: false };

  // Check if recent events show no positive progress signals
  const recentPositive = behaviors
    .slice(-10)
    .filter(e =>
      ['eli5_submitted', 'rubber_duck_submitted', 'trap_caught', 'slow_read', 'blind_mode_pass'].includes(e.eventType)
    );

  if (recentPositive.length > 0) return { isStuck: false };

  // Check if we've been in low-progress state for STUCK_THRESHOLD_MS
  const oldestRecentEvent = behaviors.slice(-10)[0];
  if (!oldestRecentEvent) return { isStuck: false };

  const elapsed = Date.now() - new Date(oldestRecentEvent.timestamp).getTime();

  if (elapsed >= STUCK_THRESHOLD_MS) {
    // Mark session as stuck if not already
    if (session.status !== 'stuck') {
      SessionStore.update(sessionId, {
        status: 'stuck',
        stuckSince: new Date().toISOString(),
      });
    }
    return { isStuck: true, stuckForMs: elapsed };
  }

  // Reset stuck status if we were previously stuck but now progressing
  if (session.status === 'stuck') {
    SessionStore.update(sessionId, { status: 'active', stuckSince: null });
  }

  return { isStuck: false };
}

// ---------------------------------------------------------------------------
// Get a full, enriched score report for the client
// ---------------------------------------------------------------------------
function getScoreReport(userId) {
  const s = ScoreStore.get(userId);

  const assistanceInfo = ASSISTANCE_LABELS[s.assistance_level ?? 3];

  // Compute trend from recent history (last 5 snapshots)
  const recentHistory = (s.history || []).slice(-5);
  let trend = 'stable';
  if (recentHistory.length >= 2) {
    const first = recentHistory[0].score_reel;
    const last  = recentHistory[recentHistory.length - 1].score_reel;
    const diff  = last - first;
    if (diff >= 5)       trend = 'improving';
    else if (diff <= -5) trend = 'declining';
  }

  // Autonomy tier label
  let autonomyTier;
  const ac = s.autonomie_cognitive ?? 50;
  if (ac >= 80)      autonomyTier = { label: 'Independent Thinker', color: '#10b981' };
  else if (ac >= 60) autonomyTier = { label: 'Active Learner',      color: '#6366f1' };
  else if (ac >= 40) autonomyTier = { label: 'Guided Learner',      color: '#f59e0b' };
  else if (ac >= 20) autonomyTier = { label: 'At Risk of Dependency', color: '#f97316' };
  else               autonomyTier = { label: 'Cognitive Autopilot',  color: '#ef4444' };

  // Build radar chart data
  const radarData = [
    { subject: 'Transfer',       score: s.transfert        ?? 50, fullMark: 100 },
    { subject: 'Causal',         score: s.causal           ?? 50, fullMark: 100 },
    { subject: 'Error Detection',score: s.error_detection  ?? 50, fullMark: 100 },
    { subject: 'Question Quality',score: s.question_quality ?? 50, fullMark: 100 },
    { subject: 'Autonomy',       score: ac,                        fullMark: 100 },
    { subject: 'Process',        score: s.qualite_processus ?? 50, fullMark: 100 },
  ];

  // Trap performance
  const trapCaught  = s.traps_caught  || 0;
  const trapMissed  = s.traps_missed  || 0;
  const trapTotal   = trapCaught + trapMissed;
  const trapCatchRate = trapTotal > 0 ? Math.round((trapCaught / trapTotal) * 100) : null;

  return {
    // Core scores
    score_reel:          s.score_reel         ?? 50,
    autonomie_cognitive: ac,
    qualite_processus:   s.qualite_processus  ?? 50,

    // Sub-scores (for radar)
    transfert:            s.transfert          ?? 50,
    causal:               s.causal             ?? 50,
    error_detection:      s.error_detection    ?? 50,
    question_quality:     s.question_quality   ?? 50,

    // Assistance engine
    assistance_level:  s.assistance_level ?? 3,
    assistanceInfo,

    // Tier & trend
    trend,
    autonomyTier,
    radarData,

    // Behavioral stats
    eli5_average:          s.eli5_average          || 0,
    eli5_count:            s.eli5_count            || 0,
    rubber_duck_depth_avg: s.rubber_duck_depth_avg || 0,
    rubber_duck_count:     s.rubber_duck_count     || 0,
    copy_paste_events:     s.copy_paste_events     || 0,
    total_messages:        s.total_messages        || 0,

    // Trap stats
    traps_caught:  trapCaught,
    traps_missed:  trapMissed,
    trapCatchRate,

    // History for line chart
    history: s.history || [],

    updatedAt: s.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Generate coaching feedback based on current score state
// ---------------------------------------------------------------------------
function generateCoachingFeedback(userId) {
  const s   = ScoreStore.get(userId);
  const ac  = s.autonomie_cognitive ?? 50;
  const al  = s.assistance_level ?? 3;
  const tips = [];

  // Autonomy-level specific advice
  if (al === 0) {
    tips.push({
      type:    'warning',
      title:   'Cognitive Autopilot Detected',
      message: 'You are currently receiving Socratic-only responses. To unlock more assistance, slow down and engage deeply with each question.',
    });
  } else if (al === 1) {
    tips.push({
      type:    'caution',
      title:   'Documentation Mode Active',
      message: 'AI responses are limited to docs and search terms. Spend 60+ seconds reading each response to earn a slow-read bonus.',
    });
  }

  // ELI5 advice
  if ((s.eli5_count || 0) > 0 && (s.eli5_average || 0) < 50) {
    tips.push({
      type:    'tip',
      title:   'Strengthen Your Summaries',
      message: 'Your ELI5 summaries score below 50 on average. Try to explain the "why", not just the "what".',
    });
  }

  // Rubber duck advice
  if ((s.rubber_duck_count || 0) > 0 && (s.rubber_duck_depth_avg || 0) < 50) {
    tips.push({
      type:    'tip',
      title:   'Go Deeper in Your Pre-thinking',
      message: 'Before asking, describe specifically what you tried AND why you believe it failed. Vague pre-thinking lowers your score.',
    });
  }

  // Trap advice
  if ((s.traps_missed || 0) > (s.traps_caught || 0)) {
    tips.push({
      type:    'tip',
      title:   'Read More Critically',
      message: 'You are missing more AI traps than you catch. Always question AI output — even small claims deserve scrutiny.',
    });
  }

  // Positive reinforcement
  if (ac >= 75) {
    tips.push({
      type:    'success',
      title:   'High Autonomy Maintained',
      message: 'Excellent! You are operating with high cognitive independence. Keep it up.',
    });
  }

  if ((s.traps_caught || 0) > 0) {
    tips.push({
      type:    'success',
      title:   `Traps Caught: ${s.traps_caught}`,
      message: 'You have caught AI-injected errors. This is a top-tier critical thinking skill.',
    });
  }

  return tips;
}

// ---------------------------------------------------------------------------
// Reset scores to default (useful for demo / testing)
// ---------------------------------------------------------------------------
function resetScores(userId) {
  return ScoreStore.update(userId, {
    score_reel:           50,
    autonomie_cognitive:  50,
    qualite_processus:    50,
    transfert:            50,
    causal:               50,
    error_detection:      50,
    question_quality:     50,
    assistance_level:     3,
    traps_caught:         0,
    traps_missed:         0,
    eli5_average:         0,
    eli5_count:           0,
    rubber_duck_depth_avg: 0,
    rubber_duck_count:    0,
    copy_paste_events:    0,
    total_messages:       0,
    history:              [],
  });
}

module.exports = {
  recompute,
  applyDelta,
  processELI5Result,
  processRubberDuckResult,
  processCopyEvent,
  processPasteEvent,
  processRapidFire,
  processQuestionQuality,
  processSlowReadBonus,
  processBlindMode,
  checkStuckStatus,
  getScoreReport,
  generateCoachingFeedback,
  resetScores,
  ASSISTANCE_LABELS,
  DELTAS,
};
