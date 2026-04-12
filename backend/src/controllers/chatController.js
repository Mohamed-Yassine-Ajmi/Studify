// =============================================================================
// SocraticAI - Chat Controller
// Main pipeline: rubber duck → question eval → trap resolve → AI → trap inject
// → ELI5 gate → score update → socket emit
// =============================================================================

const { v4: uuidv4 } = require("uuid");
const { validationResult } = require("express-validator");
const {
  UserStore,
  SessionStore,
  MessageStore,
  BehaviorStore,
  ScoreStore,
  TrapStore,
} = require("../data/store");

const Groq = require("groq-sdk");
const groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

const aiService = require("../services/aiService");
const trapService = require("../services/trapService");
const scoreService = require("../services/scoreService");

// ---------------------------------------------------------------------------
// Helper — emit real-time score update via Socket.IO
// ---------------------------------------------------------------------------
function emitScoreUpdate(io, userId, scoreReport) {
  if (!io) return;
  io.to(`user:${userId}`).emit("score:update", scoreReport);
}

function emitSystemMessage(io, userId, sessionId, content, meta = {}) {
  if (!io) return;
  io.to(`user:${userId}`).emit("chat:system", {
    sessionId,
    content,
    meta,
    timestamp: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// POST /api/chat/session
// ---------------------------------------------------------------------------
async function createSession(req, res) {
  try {
    const { topic = "General" } = req.body;
    const userId = req.user.id;

    const user = UserStore.findById(userId);
    if (user && user.currentSessionId) {
      const existing = SessionStore.findById(user.currentSessionId);
      if (existing && existing.status !== "closed") {
        return res.status(200).json({
          success: true,
          data: { session: existing, resumed: true },
        });
      }
    }

    const session = SessionStore.create(userId, topic);

    MessageStore.add(session.id, {
      role: "assistant",
      content: `👋 Welcome to your SocraticAI session on **${topic}**.\n\nI'm here to help you *think*, not just give you answers. Before you ask me anything, you'll need to tell me:\n1. What you have already tried\n2. Why you think it didn't work\n\nThis isn't bureaucracy — it's how real learning happens. Let's go! 🧠`,
      type: "system",
    });

    return res.status(201).json({
      success: true,
      data: { session, resumed: false },
    });
  } catch (err) {
    console.error("[Chat] createSession error:", err);
    return res
      .status(500)
      .json({ success: false, error: "Could not create session." });
  }
}

// ---------------------------------------------------------------------------
// GET /api/chat/session/:sessionId
// ---------------------------------------------------------------------------
function getSession(req, res) {
  try {
    const { sessionId } = req.params;
    const userId = req.user.id;

    const session = SessionStore.findById(sessionId);
    if (!session) {
      return res
        .status(404)
        .json({ success: false, error: "Session not found." });
    }
    if (session.userId !== userId) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }

    const msgs = MessageStore.getBySession(sessionId);
    const trapStats = trapService.getSessionTrapStats(sessionId);
    const score = scoreService.getScoreReport(userId);

    return res.status(200).json({
      success: true,
      data: { session, messages: msgs, trapStats, score },
    });
  } catch (err) {
    console.error("[Chat] getSession error:", err);
    return res
      .status(500)
      .json({ success: false, error: "Could not retrieve session." });
  }
}

// ---------------------------------------------------------------------------
// GET /api/chat/sessions
// ---------------------------------------------------------------------------
function listSessions(req, res) {
  try {
    const sessions = SessionStore.findByUser(req.user.id).reverse();
    return res.status(200).json({ success: true, data: { sessions } });
  } catch (err) {
    console.error("[Chat] listSessions error:", err);
    return res
      .status(500)
      .json({ success: false, error: "Could not list sessions." });
  }
}

// ---------------------------------------------------------------------------
// POST /api/chat/message — Main SocraticAI pipeline
// ---------------------------------------------------------------------------
async function sendMessage(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        success: false,
        error: "Validation failed.",
        details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
      });
    }

    const userId = req.user.id;
    const {
      sessionId,
      message,
      rubberDuck = null,
      lastAiTimestamp = null,
    } = req.body;

    const session = SessionStore.findById(sessionId);
    if (!session) {
      return res
        .status(404)
        .json({ success: false, error: "Session not found." });
    }
    if (session.userId !== userId) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }

    const io = req.app.get("io");

    // 1. Slow-read bonus
    if (lastAiTimestamp) {
      const elapsed = Date.now() - lastAiTimestamp;
      scoreService.processSlowReadBonus(userId, sessionId, elapsed);
    }

    // 2. Rapid-fire detection
    if (BehaviorStore.isRapidFiring(userId)) {
      scoreService.processRapidFire(userId, sessionId);
      emitScoreUpdate(io, userId, scoreService.getScoreReport(userId));
    }

    // 3. Rubber duck scoring
    let rubberDuckContext = null;
    let rubberDuckResult = null;

    if (rubberDuck && rubberDuck.tried && rubberDuck.whyFailed) {
      rubberDuckContext = rubberDuck;

      const rdEval = await aiService.scoreRubberDuck({
        tried: rubberDuck.tried,
        whyFailed: rubberDuck.whyFailed,
        question: message,
      });

      rubberDuckResult = scoreService.processRubberDuckResult(
        userId,
        sessionId,
        rdEval.score,
      );

      MessageStore.add(sessionId, {
        role: "user",
        content: `**Pre-thinking (Rubber Duck)**\n\n*What I tried:* ${rubberDuck.tried}\n\n*Why I think it failed:* ${rubberDuck.whyFailed}`,
        type: "rubber_duck",
        meta: {
          score: rdEval.score,
          specificity: rdEval.specificity,
          causal: rdEval.causal,
          selfAwareness: rdEval.selfAwareness,
          feedback: rdEval.feedback,
          questionRefined: rdEval.questionRefined,
        },
      });

      emitScoreUpdate(io, userId, scoreService.getScoreReport(userId));
    }

    // 4. Question quality evaluation
    const questionEval = await aiService.evaluateQuestion(message);
    scoreService.processQuestionQuality(userId, sessionId, {
      score: questionEval.score,
      isLazy: questionEval.isLazy,
    });

    // 5. Resolve pending traps from previous AI message
    const trapResolutions = await trapService.resolvePendingTraps({
      session,
      userId,
      userMessage: message,
      aiDetectFn: aiService.detectTrapCatch,
    });

    if (trapResolutions.length > 0) {
      const revealMessage = trapService.buildTrapRevealMessage(trapResolutions);
      if (revealMessage) {
        MessageStore.add(sessionId, {
          role: "assistant",
          content: revealMessage,
          type: "trap_reveal",
          meta: { resolutions: trapResolutions },
        });
        emitScoreUpdate(io, userId, scoreService.getScoreReport(userId));
        emitSystemMessage(io, userId, sessionId, revealMessage, {
          type: "trap_reveal",
          resolutions: trapResolutions,
        });
      }
    }

    // 6. Save user message
    const userMsg = MessageStore.add(sessionId, {
      role: "user",
      content: message,
      type: "normal",
      meta: {
        questionScore: questionEval.score,
        isLazyQuestion: questionEval.isLazy,
        hadRubberDuck: !!rubberDuck,
        rubberDuckScore: rubberDuckResult?.rubberDuckScore ?? null,
      },
    });

    BehaviorStore.record(userId, {
      eventType: "rapid_prompt",
      sessionId,
      data: { messageId: userMsg.id },
    });

    // 7. Detect stuck loop
    const stuckStatus = scoreService.checkStuckStatus(userId, sessionId);
    let peerEscalationSuggestion = null;

    if (stuckStatus.isStuck) {
      const freshSession = SessionStore.findById(sessionId);
      try {
        const escalation = await aiService.generatePeerEscalation({
          topic: freshSession.topic,
          recentMessages: MessageStore.getContextWindow(sessionId, 8),
        });
        peerEscalationSuggestion = escalation;

        BehaviorStore.record(userId, {
          eventType: "stuck_detected",
          sessionId,
          data: { stuckForMs: stuckStatus.stuckForMs, escalation },
        });
      } catch {
        // Non-critical — ignore
      }
    }

    // 8. Get AI response
    const freshSession = SessionStore.findById(sessionId);

    const aiResult = await aiService.chat({
      userId,
      sessionId,
      userMessage: message,
      rubberDuckContext,
    });

    // 9. Stuck loop analysis on message history
    let stuckLoopCheck = { isStuck: false, concept: null, confidence: 0 };
    try {
      stuckLoopCheck = await aiService.detectStuckLoop(
        MessageStore.getContextWindow(sessionId, 8),
      );
    } catch {
      // Non-critical
    }

    // 10. Inject trap
    const placeholderMsgId = uuidv4();
    const trapResult = await trapService.processTrap({
      session: freshSession,
      userId,
      messageId: placeholderMsgId,
      aiResponse: aiResult.reply,
      topic: freshSession.topic,
    });

    // 11. Save AI message
    const aiMsg = MessageStore.add(sessionId, {
      role: "assistant",
      content: trapResult.response,
      type: trapResult.trapInjected ? "trap" : "normal",
      meta: {
        assistanceLevel: aiResult.assistanceLevel,
        requiresELI5: aiResult.requiresELI5,
        trapInjected: trapResult.trapInjected,
        trapId: trapResult.trapId,
        trapMeta: trapResult.trapMeta ?? null,
        stuckLoopDetected: stuckLoopCheck.isStuck,
        stuckConcept: stuckLoopCheck.concept ?? null,
      },
    });

    // 12. Refresh score and emit
    const finalScore = scoreService.getScoreReport(userId);
    emitScoreUpdate(io, userId, finalScore);

    // 13. Update session assistance level
    SessionStore.update(sessionId, {
      assistanceLevel: finalScore.assistance_level,
    });

    return res.status(200).json({
      success: true,
      data: {
        userMessage: userMsg,
        aiMessage: aiMsg,
        requiresELI5: aiResult.requiresELI5,
        trapInjected: trapResult.trapInjected,

        score: {
          score_reel: finalScore.score_reel,
          autonomie_cognitive: finalScore.autonomie_cognitive,
          qualite_processus: finalScore.qualite_processus,
          assistance_level: finalScore.assistance_level,
          assistanceInfo: finalScore.assistanceInfo,
          trend: finalScore.trend,
        },

        rubberDuckFeedback: rubberDuckResult
          ? {
            score: rubberDuckResult.rubberDuckScore,
            average: rubberDuckResult.rubberDuckAverage,
            delta: rubberDuckResult.deltaKey,
          }
          : null,

        questionFeedback: {
          score: questionEval.score,
          isLazy: questionEval.isLazy,
          feedback: questionEval.feedback,
        },

        peerEscalation: peerEscalationSuggestion
          ? {
            isStuck: true,
            stuckForMs: stuckStatus.stuckForMs,
            suggestion: peerEscalationSuggestion,
          }
          : null,

        stuckLoop: stuckLoopCheck.isStuck
          ? {
            concept: stuckLoopCheck.concept,
            confidence: stuckLoopCheck.confidence,
          }
          : null,

        trapResolutions: trapResolutions.length > 0 ? trapResolutions : null,
      },
    });
  } catch (err) {
    console.error("[Chat] sendMessage error:", err);
    return res.status(500).json({
      success: false,
      error: "Failed to process message. Please try again.",
    });
  }
}

// ---------------------------------------------------------------------------
// POST /api/chat/eli5
// ---------------------------------------------------------------------------
async function submitELI5(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(422).json({
        success: false,
        error: "Validation failed.",
        details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
      });
    }

    const userId = req.user.id;
    const { sessionId, aiMessageId, summary } = req.body;

    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }

    const aiMessage = MessageStore.findById(aiMessageId);
    if (!aiMessage) {
      return res
        .status(404)
        .json({ success: false, error: "AI message not found." });
    }

    const eli5Eval = await aiService.scoreELI5({
      originalExplanation: aiMessage.content,
      studentSummary: summary,
    });

    const scoreResult = scoreService.processELI5Result(
      userId,
      sessionId,
      eli5Eval.score,
    );

    const eli5UserMsg = MessageStore.add(sessionId, {
      role: "user",
      content: `**ELI5 Summary:** ${summary}`,
      type: "eli5_gate",
      meta: {
        score: eli5Eval.score,
        accuracy: eli5Eval.accuracy,
        conciseness: eli5Eval.conciseness,
        depth: eli5Eval.depth,
        feedback: eli5Eval.feedback,
        masteredConcept: eli5Eval.masteredConcept,
      },
    });

    const gateUnlockContent = buildELI5FeedbackMessage(eli5Eval, scoreResult);
    const eli5FeedbackMsg = MessageStore.add(sessionId, {
      role: "assistant",
      content: gateUnlockContent,
      type: "eli5_feedback",
      meta: {
        eli5Score: eli5Eval.score,
        unlocked: true,
      },
    });

    let shouldTriggerBlindMode = false;
    if (eli5Eval.masteredConcept) {
      SessionStore.addMasteredConcept(sessionId, eli5Eval.masteredConcept);
      const updatedSession = SessionStore.findById(sessionId);
      shouldTriggerBlindMode =
        eli5Eval.score >= 75 &&
        updatedSession.masteredConcepts.length >= 1 &&
        !updatedSession.blindModeActive;

      if (shouldTriggerBlindMode) {
        SessionStore.update(sessionId, { blindModeActive: true });
      }
    }

    const io = req.app.get("io");
    const finalScore = scoreService.getScoreReport(userId);
    emitScoreUpdate(io, userId, finalScore);

    if (shouldTriggerBlindMode && eli5Eval.masteredConcept) {
      io &&
        io.to(`user:${userId}`).emit("blind-mode:trigger", {
          concept: eli5Eval.masteredConcept,
          message: `🏆 You've mastered "${eli5Eval.masteredConcept}"! Entering Blind Mode.`,
          timestamp: new Date().toISOString(),
        });
    }

    return res.status(200).json({
      success: true,
      data: {
        eli5UserMessage: eli5UserMsg,
        eli5FeedbackMessage: eli5FeedbackMsg,
        evaluation: {
          score: eli5Eval.score,
          accuracy: eli5Eval.accuracy,
          conciseness: eli5Eval.conciseness,
          depth: eli5Eval.depth,
          feedback: eli5Eval.feedback,
          masteredConcept: eli5Eval.masteredConcept ?? null,
        },
        scoreImpact: {
          deltaKey: scoreResult.deltaKey,
          assistanceLevelChanged: scoreResult.assistanceLevelChanged,
          newAssistanceLevel: scoreResult.newAssistanceLevel,
          assistanceInfo: finalScore.assistanceInfo,
        },
        score: {
          score_reel: finalScore.score_reel,
          autonomie_cognitive: finalScore.autonomie_cognitive,
          qualite_processus: finalScore.qualite_processus,
          assistance_level: finalScore.assistance_level,
          trend: finalScore.trend,
        },
        triggerBlindMode: shouldTriggerBlindMode,
        masteredConcept: eli5Eval.masteredConcept ?? null,
      },
    });
  } catch (err) {
    console.error("[Chat] submitELI5 error:", err);
    return res
      .status(500)
      .json({ success: false, error: "Failed to process ELI5 submission." });
  }
}

// ---------------------------------------------------------------------------
// POST /api/chat/blind-mode/complete
// ---------------------------------------------------------------------------
async function completeBlindMode(req, res) {
  try {
    const userId = req.user.id;
    const { sessionId, answer, concept } = req.body;

    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }

    const evalPrompt = `A student was shown an AI explanation of "${concept}" and then the conversation was hidden. They wrote the following from memory:\n\n"""\n${answer}\n"""\n\nDoes this answer demonstrate genuine understanding of "${concept}"?\n\nRespond ONLY with JSON:\n{\n  "score": <integer 0-100>,\n  "passed": <boolean>,\n  "feedback": "<2-sentence assessment>",\n  "gaps": ["<gap1>", "<gap2>"]\n}`;

    let evaluation = {
      score: 50,
      passed: false,
      feedback: "Keep practising.",
      gaps: [],
    };
    try {
      const evalResponse = await groqClient.chat.completions.create({
        model: GROQ_MODEL,
        messages: [{ role: 'user', content: evalPrompt }],
        temperature: 0.3,
        max_tokens: 300,
        response_format: { type: 'json_object' },
      });
      evaluation = JSON.parse(evalResponse.choices[0].message.content);
    } catch {
      /* use default */
    }

    const scoreResult = scoreService.processBlindMode(userId, sessionId, {
      passed: evaluation.passed,
    });

    MessageStore.add(sessionId, {
      role: "user",
      content: `**Blind Mode Answer (${concept}):**\n\n${answer}`,
      type: "blind_mode",
      meta: { concept, score: evaluation.score, passed: evaluation.passed },
    });

    const feedbackContent = evaluation.passed
      ? `✅ **Blind Mode Complete!**\n\nYour answer scored **${evaluation.score}/100**.\n\n${evaluation.feedback}\n\nExcellent recall and transfer of knowledge! Your autonomy score has increased significantly. 🚀`
      : `⚠️ **Blind Mode Result: Keep Practising**\n\nYour answer scored **${evaluation.score}/100**.\n\n${evaluation.feedback}\n\n${evaluation.gaps.length > 0 ? `**Gaps detected:**\n${evaluation.gaps.map((g) => `- ${g}`).join("\n")}` : ""}\n\nRe-read the explanation and try again.`;

    MessageStore.add(sessionId, {
      role: "assistant",
      content: feedbackContent,
      type: "blind_mode_feedback",
      meta: { evaluation },
    });

    SessionStore.update(sessionId, { blindModeActive: false });

    const io = req.app.get("io");
    const finalScore = scoreService.getScoreReport(userId);
    emitScoreUpdate(io, userId, finalScore);

    return res.status(200).json({
      success: true,
      data: {
        evaluation,
        passed: evaluation.passed,
        score: {
          score_reel: finalScore.score_reel,
          autonomie_cognitive: finalScore.autonomie_cognitive,
          assistance_level: finalScore.assistance_level,
        },
      },
    });
  } catch (err) {
    console.error("[Chat] completeBlindMode error:", err);
    return res
      .status(500)
      .json({ success: false, error: "Failed to process blind mode." });
  }
}

// ---------------------------------------------------------------------------
// POST /api/chat/peer-escalation/confirm
// ---------------------------------------------------------------------------
async function confirmPeerEscalation(req, res) {
  try {
    const userId = req.user.id;
    const { sessionId } = req.body;

    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }

    scoreService.applyDelta(userId, "PEER_ESCALATION_SENT");

    BehaviorStore.record(userId, {
      eventType: "peer_escalation_confirmed",
      sessionId,
      data: {},
    });

    MessageStore.add(sessionId, {
      role: "assistant",
      content: `📤 **Peer ping sent!** A classmate who recently mastered this topic has been anonymously notified. While you wait, try rephrasing the problem to yourself one more time — often that's enough to unlock the answer. +5 to your autonomy score for reaching out!`,
      type: "peer_escalation",
      meta: { sessionId },
    });

    const io = req.app.get("io");
    emitScoreUpdate(io, userId, scoreService.getScoreReport(userId));

    return res
      .status(200)
      .json({ success: true, message: "Peer escalation sent." });
  } catch (err) {
    console.error("[Chat] confirmPeerEscalation error:", err);
    return res
      .status(500)
      .json({ success: false, error: "Failed to send peer escalation." });
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/chat/session/:sessionId
// ---------------------------------------------------------------------------
function closeSession(req, res) {
  try {
    const { sessionId } = req.params;
    const userId = req.user.id;

    const session = SessionStore.findById(sessionId);
    if (!session || session.userId !== userId) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }

    SessionStore.update(sessionId, { status: "closed" });
    UserStore.update(userId, { currentSessionId: null });

    return res.status(200).json({ success: true, message: "Session closed." });
  } catch (err) {
    console.error("[Chat] closeSession error:", err);
    return res
      .status(500)
      .json({ success: false, error: "Could not close session." });
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------
function buildELI5FeedbackMessage(eli5Eval, scoreResult) {
  const emoji =
    eli5Eval.score >= 80
      ? "🌟"
      : eli5Eval.score >= 60
        ? "✅"
        : eli5Eval.score >= 40
          ? "📝"
          : "⚠️";

  const filled = Math.round(eli5Eval.score / 10);
  const empty = 10 - filled;
  const bar = `[${"█".repeat(filled)}${"░".repeat(empty)}] ${eli5Eval.score}%`;

  let content = `${emoji} **ELI5 Gate — Score: ${eli5Eval.score}/100**\n\n`;
  content += `${bar}\n\n`;
  content += `📊 **Breakdown:**\n`;
  content += `- Accuracy: ${eli5Eval.accuracy}/40\n`;
  content += `- Your Own Words: ${eli5Eval.conciseness}/30\n`;
  content += `- Shows "Why" (Depth): ${eli5Eval.depth}/30\n\n`;
  content += `💬 *${eli5Eval.feedback}*\n\n`;

  if (eli5Eval.masteredConcept) {
    content += `🏆 **Concept Mastered: ${eli5Eval.masteredConcept}**\n`;
    content += `This concept has been added to your mastery list. A blind-mode challenge may be activated.\n\n`;
  }

  if (scoreResult && scoreResult.assistanceLevelChanged) {
    const newLevel = scoreResult.newAssistanceLevel;
    if (typeof newLevel === "number") {
      content +=
        newLevel > (scoreResult.updated?.assistance_level ?? newLevel)
          ? `📈 **Assistance Level Upgraded!** You've earned more direct help.`
          : `📉 **Assistance Level Changed.** Continue working through the Socratic process.`;
    }
  }

  content += `\n\n🔓 *Chat unlocked. Ask your next question.*`;
  return content;
}

module.exports = {
  createSession,
  getSession,
  listSessions,
  sendMessage,
  submitELI5,
  completeBlindMode,
  confirmPeerEscalation,
  closeSession,
};
