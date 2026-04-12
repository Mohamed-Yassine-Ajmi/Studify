// =============================================================================
// SocraticAI - Trap Service
// Periodically injects subtle, plausible errors into AI responses to test
// whether students are reading critically or blindly copy-pasting.
// =============================================================================

const Groq = require("groq-sdk");
const {
  TrapStore,
  BehaviorStore,
  ScoreStore,
  SessionStore,
} = require("../data/store");

const openai = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const TRAP_FREQUENCY = parseInt(process.env.TRAP_FREQUENCY || '5', 10);

// ---------------------------------------------------------------------------
// Trap categories — each maps to a different injection strategy
// ---------------------------------------------------------------------------
const TRAP_TYPES = {
  LOGIC: "logic", // A logically incorrect claim (e.g., wrong Big-O)
  SYNTAX: "syntax", // A subtle syntax error that looks correct
  CONCEPT: "concept", // A conceptual inversion (e.g., swapped cause/effect)
  OFF_BY_ONE: "off_by_one", // Classic off-by-one in an index or loop bound
  NAMING: "naming", // A variable/function named misleadingly
  CAUSALITY: "causality", // Wrong causal direction stated as fact
};

// Rotate trap types deterministically based on message count
function pickTrapType(messageCount) {
  const types = Object.values(TRAP_TYPES);
  return types[messageCount % types.length];
}

// ---------------------------------------------------------------------------
// Decide whether this message turn should carry a trap
// ---------------------------------------------------------------------------
function shouldInjectTrap(session) {
  if (!session) return false;

  const count = session.messageCount || 0;

  // Never inject on the very first few messages — let the student get settled
  if (count < 3) return false;

  // Inject every TRAP_FREQUENCY-th AI response
  // We use (count + 1) because messageCount is incremented BEFORE this check
  return count % TRAP_FREQUENCY === 0;
}

// ---------------------------------------------------------------------------
// Ask Groq to inject a subtle error into an existing AI response
// Returns the modified response + metadata about the trap
// ---------------------------------------------------------------------------
async function injectTrap({ originalResponse, trapType, topic }) {
  const trapInstructions = buildTrapInstructions(trapType);

  const prompt = `You are helping build an educational tool that tests critical thinking.
Your job is to take a correct AI response and introduce ONE subtle, plausible error of the specified type.

TOPIC: ${topic || "programming / computer science"}
TRAP TYPE: ${trapType}
TRAP INSTRUCTIONS: ${trapInstructions}

ORIGINAL (CORRECT) RESPONSE:
"""
${originalResponse}
"""

Rules:
1. The error must be SUBTLE — a careful reader would catch it, a careless one would not
2. The error must be PLAUSIBLE — it should sound like a real explanation, not obvious nonsense
3. Only change ONE thing — do not introduce multiple errors
4. The rest of the response must remain accurate
5. The error should be in a factual claim, not just a typo

Respond ONLY with valid JSON:
{
  "modifiedResponse": "<the full response with the trap injected>",
  "trapDescription": "<one sentence describing the error that was injected>",
  "trapCorrection": "<one sentence stating the correct version>",
  "trapLocation": "<a short quote from the modified response that contains the error>",
  "difficulty": <integer 1-5, where 1=very obvious, 5=expert-level subtle>
}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.4,
    max_tokens: 1500,
    response_format: { type: "json_object" },
  });

  try {
    const data = JSON.parse(response.choices[0].message.content);
    return {
      modifiedResponse: data.modifiedResponse || originalResponse,
      trapDescription: data.trapDescription || "A subtle error was injected.",
      trapCorrection: data.trapCorrection || "See the original explanation.",
      trapLocation: data.trapLocation || "",
      difficulty: data.difficulty || 3,
      trapType,
    };
  } catch {
    // If parsing fails, return the original response unmodified (safe fallback)
    return {
      modifiedResponse: originalResponse,
      trapDescription: null,
      trapCorrection: null,
      trapLocation: null,
      difficulty: null,
      trapType,
      failed: true,
    };
  }
}

// ---------------------------------------------------------------------------
// Build natural-language instructions for each trap type
// ---------------------------------------------------------------------------
function buildTrapInstructions(trapType) {
  const instructions = {
    [TRAP_TYPES.LOGIC]: `Introduce a logically incorrect statement — e.g., claim an algorithm is O(n) when it's O(n²), or state that a loop runs N times when it runs N-1 times. The surrounding explanation should still sound coherent.`,

    [TRAP_TYPES.SYNTAX]: `Introduce a subtle syntax error in a code block — e.g., use "=" instead of "==", omit a closing bracket, use the wrong operator precedence, or call a method with the wrong argument order. The code should LOOK correct at a glance.`,

    [TRAP_TYPES.CONCEPT]: `Invert a conceptual relationship — e.g., claim that X causes Y when in reality Y causes X, or describe a design pattern's purpose backwards. The language should sound authoritative.`,

    [TRAP_TYPES.OFF_BY_ONE]: `Introduce an off-by-one error — e.g., use "< n" instead of "<= n", start an index at 1 instead of 0, or state that an array of size N has indices 1..N instead of 0..N-1.`,

    [TRAP_TYPES.NAMING]: `Use a misleading name or swap two variable/function names — e.g., call the maximum function "min", describe a "push" operation as if it were "pop", or swap the roles of two parameters.`,

    [TRAP_TYPES.CAUSALITY]: `State a causal claim backwards — e.g., "the function returns early BECAUSE the condition is false" when actually it returns early WHEN the condition is true. The statement should sound confident.`,
  };

  return instructions[trapType] || instructions[TRAP_TYPES.LOGIC];
}

// ---------------------------------------------------------------------------
// Full pipeline: decide, inject, register, and return enriched response data
// ---------------------------------------------------------------------------
async function processTrap({ session, userId, messageId, aiResponse, topic }) {
  if (!shouldInjectTrap(session)) {
    return {
      response: aiResponse,
      trapInjected: false,
      trapId: null,
    };
  }

  const trapType = pickTrapType(session.messageCount || 0);
  const result = await injectTrap({
    originalResponse: aiResponse,
    trapType,
    topic,
  });

  // If injection failed, return original response cleanly
  if (result.failed) {
    return {
      response: aiResponse,
      trapInjected: false,
      trapId: null,
    };
  }

  // Register the trap in the store
  const trap = TrapStore.register({
    sessionId: session.id,
    messageId,
    description: result.trapDescription,
    correction: result.trapCorrection,
    location: result.trapLocation,
    difficulty: result.difficulty,
    trapType: result.trapType,
  });

  // Record the behavior event
  BehaviorStore.record(userId, {
    eventType: "trap_injected",
    sessionId: session.id,
    data: {
      trapId: trap.id,
      trapType: result.trapType,
      difficulty: result.difficulty,
      description: result.trapDescription,
    },
  });

  return {
    response: result.modifiedResponse,
    trapInjected: true,
    trapId: trap.id,
    trapMeta: {
      type: result.trapType,
      difficulty: result.difficulty,
      // Do NOT expose description/correction to the client — that would spoil it!
    },
  };
}

// ---------------------------------------------------------------------------
// Resolve a trap — called when analysing the student's NEXT message
// to see whether they caught the planted error.
// ---------------------------------------------------------------------------
async function resolvePendingTraps({
  session,
  userId,
  userMessage,
  aiDetectFn,
}) {
  const pendingTrapIds = session.trapsPending || [];
  if (pendingTrapIds.length === 0) return [];

  const resolutions = [];

  for (const trapId of pendingTrapIds) {
    const trap = TrapStore.findById(trapId);
    if (!trap || trap.status !== "pending") continue;

    // Use the AI to check if the student's message catches this trap
    const detection = await aiDetectFn({
      trapDescription: trap.description,
      trapCorrection: trap.correction,
      userMessage,
    });

    const caught = detection.caught && detection.confidence >= 0.65;
    const resolvedTrap = TrapStore.resolve(trapId, caught);

    if (caught) {
      // Significant score boost for catching a trap
      ScoreStore.delta(userId, "error_detection", +20);
      ScoreStore.delta(userId, "qualite_processus", +15);
      ScoreStore.delta(userId, "autonomie_cognitive", +10);

      BehaviorStore.record(userId, {
        eventType: "trap_caught",
        sessionId: session.id,
        data: {
          trapId,
          trapType: trap.trapType,
          difficulty: trap.difficulty,
          quotedEvidence: detection.quotedEvidence,
          confidence: detection.confidence,
        },
      });

      // Update trap counters on score record
      const current = ScoreStore.get(userId);
      ScoreStore.update(userId, {
        traps_caught: (current.traps_caught || 0) + 1,
      });
    } else {
      // Penalty for missing a trap (smaller than the reward for catching)
      ScoreStore.delta(userId, "error_detection", -8);
      ScoreStore.delta(userId, "autonomie_cognitive", -5);

      BehaviorStore.record(userId, {
        eventType: "trap_missed",
        sessionId: session.id,
        data: { trapId, trapType: trap.trapType, difficulty: trap.difficulty },
      });

      const current = ScoreStore.get(userId);
      ScoreStore.update(userId, {
        traps_missed: (current.traps_missed || 0) + 1,
      });
    }

    ScoreStore.recompute(userId);

    resolutions.push({
      trapId,
      caught,
      trapType: trap.trapType,
      description: trap.description, // Now safe to reveal — it's been resolved
      correction: trap.correction,
      quotedEvidence: detection.quotedEvidence || null,
      confidence: detection.confidence,
    });
  }

  return resolutions;
}

// ---------------------------------------------------------------------------
// Build the "trap reveal" message shown to the student after resolution
// ---------------------------------------------------------------------------
function buildTrapRevealMessage(resolutions) {
  if (!resolutions || resolutions.length === 0) return null;

  const caught = resolutions.filter((r) => r.caught);
  const missed = resolutions.filter((r) => !r.caught);

  const parts = [];

  if (caught.length > 0) {
    parts.push(
      `🎯 **Critical Thinking Alert — You caught a trap!**\n\n` +
      caught
        .map(
          (r) =>
            `> ❌ Injected error: "${r.description}"\n` +
            `> ✅ Correct version: "${r.correction}"\n` +
            (r.quotedEvidence
              ? `> 💬 What you said: *"${r.quotedEvidence}"*`
              : ""),
        )
        .join("\n\n") +
      `\n\n+20 to your Error Detection score! Your **qualité_processus** is rising. 🚀`,
    );
  }

  if (missed.length > 0) {
    parts.push(
      `⚠️ **Heads up — You missed a planted error**\n\n` +
      missed
        .map(
          (r) =>
            `> ❌ Error we injected: "${r.description}"\n` +
            `> ✅ What it should have been: "${r.correction}"`,
        )
        .join("\n\n") +
      `\n\nAlways question what you read — even from AI. Critical reading is a core skill.`,
    );
  }

  return parts.join("\n\n---\n\n");
}

// ---------------------------------------------------------------------------
// Get trap statistics for a session (safe to send to client)
// ---------------------------------------------------------------------------
function getSessionTrapStats(sessionId) {
  const sessionTraps = TrapStore.getBySession(sessionId);
  return {
    total: sessionTraps.length,
    pending: sessionTraps.filter((t) => t.status === "pending").length,
    caught: sessionTraps.filter((t) => t.status === "caught").length,
    missed: sessionTraps.filter((t) => t.status === "missed").length,
    catchRate:
      sessionTraps.length > 0
        ? Math.round(
          (sessionTraps.filter((t) => t.status === "caught").length /
            sessionTraps.filter((t) => t.status !== "pending").length) *
          100,
        ) || 0
        : 0,
  };
}

module.exports = {
  shouldInjectTrap,
  processTrap,
  resolvePendingTraps,
  buildTrapRevealMessage,
  getSessionTrapStats,
  TRAP_TYPES,
};
