// =============================================================================
// SocraticAI - In-Memory Data Store
// No database needed for hackathon — everything lives in memory
// =============================================================================

const { v4: uuidv4 } = require('uuid');

// ---------------------------------------------------------------------------
// Raw collections
// ---------------------------------------------------------------------------
const users     = new Map(); // userId -> UserRecord
const sessions  = new Map(); // sessionId -> SessionRecord
const messages  = new Map(); // sessionId -> MessageRecord[]
const behaviors = new Map(); // userId -> BehaviorEvent[]
const scores    = new Map(); // userId -> ScoreRecord
const traps     = new Map(); // trapId -> TrapRecord

// ---------------------------------------------------------------------------
// Default score structure
// ---------------------------------------------------------------------------
const defaultScore = () => ({
  score_reel:            50,
  autonomie_cognitive:   50,
  qualite_processus:     50,
  transfert:             50,
  causal:                50,
  error_detection:       50,
  question_quality:      50,
  assistance_level:      3,       // 3=full | 2=pseudocode | 1=docs | 0=socratic
  traps_caught:          0,
  traps_missed:          0,
  eli5_average:          0,
  eli5_count:            0,
  rubber_duck_depth_avg: 0,
  rubber_duck_count:     0,
  copy_paste_events:     0,
  total_messages:        0,
  history:               [],      // [{timestamp, score_reel, autonomie_cognitive}]
  updatedAt:             new Date().toISOString(),
});

// ---------------------------------------------------------------------------
// USER helpers
// ---------------------------------------------------------------------------
const UserStore = {
  create({ name, email, hashedPassword }) {
    const id = uuidv4();
    const user = {
      id,
      name,
      email,
      password: hashedPassword,
      createdAt: new Date().toISOString(),
      currentSessionId: null,
    };
    users.set(id, user);
    scores.set(id, defaultScore());
    return user;
  },

  findByEmail(email) {
    for (const user of users.values()) {
      if (user.email.toLowerCase() === email.toLowerCase()) return user;
    }
    return null;
  },

  findById(id) {
    return users.get(id) || null;
  },

  update(id, patch) {
    const user = users.get(id);
    if (!user) return null;
    const updated = { ...user, ...patch };
    users.set(id, updated);
    return updated;
  },

  list() {
    return Array.from(users.values());
  },
};

// ---------------------------------------------------------------------------
// SESSION helpers
// ---------------------------------------------------------------------------
const SessionStore = {
  create(userId, topic = 'General') {
    const id = uuidv4();
    const session = {
      id,
      userId,
      topic,
      status: 'active',
      assistanceLevel: 3,
      trapsPending: [],
      messageCount: 0,
      stuckSince: null,
      masteredConcepts: [],
      blindModeActive: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    sessions.set(id, session);
    messages.set(id, []);
    UserStore.update(userId, { currentSessionId: id });
    return session;
  },

  findById(id) {
    return sessions.get(id) || null;
  },

  findByUser(userId) {
    return Array.from(sessions.values()).filter(s => s.userId === userId);
  },

  update(id, patch) {
    const session = sessions.get(id);
    if (!session) return null;
    const updated = { ...session, ...patch, updatedAt: new Date().toISOString() };
    sessions.set(id, updated);
    return updated;
  },

  incrementMessageCount(id) {
    const s = sessions.get(id);
    if (!s) return null;
    return SessionStore.update(id, { messageCount: s.messageCount + 1 });
  },

  addMasteredConcept(id, concept) {
    const s = sessions.get(id);
    if (!s) return null;
    const updated = [...new Set([...s.masteredConcepts, concept])];
    return SessionStore.update(id, { masteredConcepts: updated });
  },

  list() {
    return Array.from(sessions.values());
  },
};

// ---------------------------------------------------------------------------
// MESSAGE helpers
// ---------------------------------------------------------------------------
const MessageStore = {
  add(sessionId, { role, content, type = 'normal', meta = {} }) {
    const list = messages.get(sessionId) || [];
    const msg = {
      id: uuidv4(),
      sessionId,
      role,
      content,
      type,
      meta,
      timestamp: new Date().toISOString(),
    };
    list.push(msg);
    messages.set(sessionId, list);
    SessionStore.incrementMessageCount(sessionId);
    return msg;
  },

  getBySession(sessionId) {
    return messages.get(sessionId) || [];
  },

  getContextWindow(sessionId, n = 20) {
    const list = messages.get(sessionId) || [];
    return list.slice(-n);
  },

  findById(msgId) {
    for (const list of messages.values()) {
      const found = list.find(m => m.id === msgId);
      if (found) return found;
    }
    return null;
  },

  patchMeta(msgId, metaPatch) {
    for (const [sessionId, list] of messages.entries()) {
      const idx = list.findIndex(m => m.id === msgId);
      if (idx !== -1) {
        list[idx] = {
          ...list[idx],
          meta: { ...list[idx].meta, ...metaPatch },
        };
        messages.set(sessionId, list);
        return list[idx];
      }
    }
    return null;
  },

  countBySession(sessionId) {
    return (messages.get(sessionId) || []).length;
  },
};

// ---------------------------------------------------------------------------
// BEHAVIOR EVENT helpers
// ---------------------------------------------------------------------------
const BehaviorStore = {
  record(userId, { eventType, sessionId, data = {} }) {
    const list = behaviors.get(userId) || [];
    const event = {
      id: uuidv4(),
      userId,
      sessionId,
      eventType,
      data,
      timestamp: new Date().toISOString(),
    };
    list.push(event);
    behaviors.set(userId, list);
    return event;
  },

  getByUser(userId, limit = 50) {
    const list = behaviors.get(userId) || [];
    return list.slice(-limit);
  },

  getBySession(userId, sessionId) {
    const list = behaviors.get(userId) || [];
    return list.filter(e => e.sessionId === sessionId);
  },

  countEventType(userId, eventType) {
    const list = behaviors.get(userId) || [];
    return list.filter(e => e.eventType === eventType).length;
  },

  recentCopyEvents(userId, windowSeconds = 30) {
    const list = behaviors.get(userId) || [];
    const cutoff = Date.now() - windowSeconds * 1000;
    return list.filter(
      e => e.eventType === 'copy' && new Date(e.timestamp).getTime() > cutoff
    );
  },

  isRapidFiring(userId) {
    const list = behaviors.get(userId) || [];
    const cutoff = Date.now() - 60_000;
    const recent = list.filter(
      e => e.eventType === 'rapid_prompt' && new Date(e.timestamp).getTime() > cutoff
    );
    return recent.length >= 3;
  },
};

// ---------------------------------------------------------------------------
// SCORE helpers
// ---------------------------------------------------------------------------
const ScoreStore = {
  get(userId) {
    return scores.get(userId) || defaultScore();
  },

  update(userId, patch) {
    const current = ScoreStore.get(userId);
    const updated = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    const numericKeys = [
      'score_reel', 'autonomie_cognitive', 'qualite_processus',
      'transfert', 'causal', 'error_detection', 'question_quality',
      'eli5_average', 'rubber_duck_depth_avg',
    ];
    for (const key of numericKeys) {
      if (typeof updated[key] === 'number') {
        updated[key] = Math.max(0, Math.min(100, updated[key]));
      }
    }

    updated.assistance_level = Math.max(0, Math.min(3, updated.assistance_level ?? 3));

    const snapshot = {
      timestamp:           updated.updatedAt,
      score_reel:          updated.score_reel,
      autonomie_cognitive: updated.autonomie_cognitive,
      qualite_processus:   updated.qualite_processus,
    };
    updated.history = [...(current.history || []), snapshot].slice(-100);

    scores.set(userId, updated);
    return updated;
  },

  recompute(userId) {
    const s = ScoreStore.get(userId);
    const score_reel = Math.round(
      s.transfert        * 0.30 +
      s.causal           * 0.25 +
      s.error_detection  * 0.25 +
      s.question_quality * 0.20
    );

    let assistance_level;
    if (s.autonomie_cognitive >= 75)      assistance_level = 3;
    else if (s.autonomie_cognitive >= 50) assistance_level = 2;
    else if (s.autonomie_cognitive >= 25) assistance_level = 1;
    else                                   assistance_level = 0;

    return ScoreStore.update(userId, { score_reel, assistance_level });
  },

  delta(userId, field, amount) {
    const s = ScoreStore.get(userId);
    const newVal = (s[field] || 50) + amount;
    ScoreStore.update(userId, { [field]: newVal });
    return ScoreStore.recompute(userId);
  },

  list() {
    return Array.from(scores.entries()).map(([userId, score]) => ({
      userId,
      ...score,
    }));
  },
};

// ---------------------------------------------------------------------------
// TRAP helpers
// ---------------------------------------------------------------------------
const TrapStore = {
  register({ sessionId, messageId, description, correction, location, difficulty, trapType }) {
    const id = uuidv4();
    const trap = {
      id,
      sessionId,
      messageId,
      description,
      correction,
      location:   location   || '',
      difficulty: difficulty || 3,
      trapType:   trapType   || 'logic',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    traps.set(id, trap);

    const session = SessionStore.findById(sessionId);
    if (session) {
      SessionStore.update(sessionId, {
        trapsPending: [...session.trapsPending, id],
      });
    }
    return trap;
  },

  resolve(trapId, caught) {
    const trap = traps.get(trapId);
    if (!trap) return null;
    const updated = {
      ...trap,
      status: caught ? 'caught' : 'missed',
      resolvedAt: new Date().toISOString(),
    };
    traps.set(trapId, updated);

    const session = SessionStore.findById(trap.sessionId);
    if (session) {
      SessionStore.update(trap.sessionId, {
        trapsPending: session.trapsPending.filter(id => id !== trapId),
      });
    }
    return updated;
  },

  getBySession(sessionId) {
    return Array.from(traps.values()).filter(t => t.sessionId === sessionId);
  },

  findById(id) {
    return traps.get(id) || null;
  },
};

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------
module.exports = {
  UserStore,
  SessionStore,
  MessageStore,
  BehaviorStore,
  ScoreStore,
  TrapStore,
};
