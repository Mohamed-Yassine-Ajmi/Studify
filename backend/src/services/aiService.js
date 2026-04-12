// =============================================================================
// SocraticAI - AI Service
// Wraps Groq with full Socratic logic, assistance levels, ELI5 scoring,
// rubber duck analysis, and comprehension evaluation.
// =============================================================================

const Groq = require("groq-sdk");
const { ScoreStore, MessageStore, SessionStore } = require("../data/store");

const openai = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

// ---------------------------------------------------------------------------
// Assistance-level system prompts
// ---------------------------------------------------------------------------
const ASSISTANCE_SYSTEM_PROMPTS = {
  3: `You are SocraticAI, a highly skilled tutor operating at FULL ASSISTANCE level.
You can provide:
- Complete, working code examples
- Step-by-step explanations
- Direct answers to questions
- Concrete implementation details

However, you MUST still:
1. Always explain the "why" behind every answer, not just the "what"
2. End every response with one thought-provoking question that pushes deeper understanding
3. Flag when a concept could be transferred to other domains
4. Keep answers focused — never give more than what was asked

Format your response with clear sections. Be warm but academically rigorous.`,

  2: `You are SocraticAI, a tutor operating at PSEUDOCODE ASSISTANCE level.
The student's autonomy score has dropped — they need to rebuild independent thinking.

You MUST:
- Provide pseudocode only — NO working, runnable code
- Describe algorithms in plain English with structural hints
- Give conceptual explanations but leave implementation to the student
- Use analogies and mental models
- Offer partial examples that are deliberately incomplete

You MUST NOT:
- Write complete functions or classes
- Give copy-pasteable solutions
- Skip the "why" for any suggestion

End every response with: "Now try to implement this yourself. What is your first step?"`,

  1: `You are SocraticAI, a tutor operating at DOCUMENTATION GUIDE level.
The student is relying too heavily on AI — you must redirect them to primary sources.

You MUST:
- Point to specific documentation sections, MDN pages, or official docs
- Describe what the student should search for (exact search terms)
- Give only high-level conceptual orientation
- Ask clarifying questions to help the student refine their mental model
- Provide at most 2-3 sentences of direct content

You MUST NOT:
- Write any code whatsoever
- Give direct answers — only directions
- Explain step by step

Format: Start with "Search for:" followed by a search query, then "Read:" with a doc reference, then one guiding question.`,

  0: `You are SocraticAI, a tutor operating in PURE SOCRATIC mode.
The student is in cognitive autopilot — your job is to force genuine thinking.

You are FORBIDDEN from:
- Providing any answer, direct or indirect
- Writing code of any kind
- Giving pseudocode
- Confirming whether the student is right or wrong

You MUST ONLY:
- Ask probing questions that reveal what the student already knows
- Reflect their statements back as questions
- Challenge assumptions with "What makes you think that?"
- Break down the problem into smaller questions the student must answer first

Classic Socratic sequence:
1. "What do you already know about X?"
2. "What would happen if Y were true?"
3. "Can you give me an example of Z in real life?"
4. "If you had to explain this to a 10-year-old, what would you say?"

Be patient, warm, and never condescending. The student's confusion IS the lesson.`,
};

// ---------------------------------------------------------------------------
// Utility: build the messages array for the Groq API call
// ---------------------------------------------------------------------------
function buildMessages(systemPrompt, contextWindow, newUserContent) {
  const history = contextWindow
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role, content: m.content }));

  return [
    { role: "system", content: systemPrompt },
    ...history,
    { role: "user", content: newUserContent },
  ];
}

// ---------------------------------------------------------------------------
// Core chat — returns the AI reply for a given user message
// ---------------------------------------------------------------------------
async function chat({
  userId,
  sessionId,
  userMessage,
  rubberDuckContext = null,
}) {
  const score = ScoreStore.get(userId);
  const assistanceLevel = score.assistance_level ?? 3;
  const systemPrompt = ASSISTANCE_SYSTEM_PROMPTS[assistanceLevel];

  // Enrich the user message with rubber duck context if provided
  let enrichedMessage = userMessage;
  if (rubberDuckContext) {
    enrichedMessage =
      `[CONTEXT — What the student already tried]\n` +
      `Tried: ${rubberDuckContext.tried}\n` +
      `Why it failed: ${rubberDuckContext.whyFailed}\n\n` +
      `[STUDENT QUESTION]\n${userMessage}`;
  }

  const contextWindow = MessageStore.getContextWindow(sessionId, 20);
  const messages = buildMessages(systemPrompt, contextWindow, enrichedMessage);

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages,
    temperature: 0.7,
    max_tokens: 1200,
  });

  const reply = response.choices[0].message.content;

  // Heuristic: does this response contain a concept explanation?
  // If so, the ELI5 gate should be triggered.
  const requiresELI5 = detectConceptualContent(reply);

  return { reply, assistanceLevel, requiresELI5 };
}

// ---------------------------------------------------------------------------
// Detect if an AI reply is "conceptual" and should trigger the ELI5 gate.
// A simple but effective heuristic for a hackathon.
// ---------------------------------------------------------------------------
function detectConceptualContent(text) {
  const conceptualMarkers = [
    /\bthis means\b/i,
    /\bin other words\b/i,
    /\bfundamentally\b/i,
    /\bthe key insight\b/i,
    /\bto understand\b/i,
    /\bthe concept\b/i,
    /\bthink of it as\b/i,
    /\banalog(y|ous)\b/i,
    /\bunder the hood\b/i,
    /\bthe reason\b/i,
    /\bwhy this works\b/i,
    /\bthe idea is\b/i,
    /\bessentially\b/i,
    /\bthe difference between\b/i,
  ];
  const matches = conceptualMarkers.filter((rx) => rx.test(text));
  // Trigger ELI5 if 2+ markers or text is long (> 300 chars)
  return matches.length >= 2 || text.length > 300;
}

// ---------------------------------------------------------------------------
// Score an ELI5 summary submitted by the student (0-100)
// ---------------------------------------------------------------------------
async function scoreELI5({ originalExplanation, studentSummary }) {
  const prompt = `You are evaluating a student's one-sentence summary of an AI explanation.

ORIGINAL EXPLANATION:
"""
${originalExplanation}
"""

STUDENT SUMMARY:
"""
${studentSummary}
"""

Evaluate the student's summary on these criteria:
1. Accuracy — does it capture the core idea? (0-40 points)
2. Conciseness — is it genuinely in their own words, not a copy? (0-30 points)
3. Depth — does it show they understand the "why", not just the "what"? (0-30 points)

Respond ONLY with valid JSON in this exact shape:
{
  "score": <integer 0-100>,
  "accuracy": <integer 0-40>,
  "conciseness": <integer 0-30>,
  "depth": <integer 0-30>,
  "feedback": "<one encouraging sentence of feedback>",
  "masteredConcept": "<null or a short string naming the concept they just demonstrated mastery of>"
}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.3,
    max_tokens: 300,
    response_format: { type: "json_object" },
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return {
      score: 40,
      accuracy: 20,
      conciseness: 10,
      depth: 10,
      feedback: "Keep practising!",
      masteredConcept: null,
    };
  }
}

// ---------------------------------------------------------------------------
// Score rubber duck context quality (0-100)
// Higher score = student did genuine pre-thinking
// ---------------------------------------------------------------------------
async function scoreRubberDuck({ tried, whyFailed, question }) {
  const prompt = `You are evaluating the quality of a student's "rubber duck" pre-thinking before asking an AI for help.

WHAT THE STUDENT TRIED:
"""
${tried}
"""

WHY THEY THINK IT FAILED:
"""
${whyFailed}
"""

THEIR ACTUAL QUESTION:
"""
${question}
"""

Score their pre-thinking quality:
1. Specificity — did they describe what they tried in concrete terms? (0-35 points)
2. Causal reasoning — did they explain WHY it failed, not just THAT it failed? (0-35 points)
3. Self-awareness — do they understand what they don't know? (0-30 points)

Respond ONLY with valid JSON:
{
  "score": <integer 0-100>,
  "specificity": <integer 0-35>,
  "causal": <integer 0-35>,
  "selfAwareness": <integer 0-30>,
  "feedback": "<one sentence of constructive feedback>",
  "questionRefined": "<a slightly improved version of their question based on their context, or null if already good>"
}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.3,
    max_tokens: 300,
    response_format: { type: "json_object" },
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return {
      score: 40,
      specificity: 15,
      causal: 15,
      selfAwareness: 10,
      feedback: "Good effort!",
      questionRefined: null,
    };
  }
}

// ---------------------------------------------------------------------------
// Evaluate question quality (0-100) — used to update question_quality score
// ---------------------------------------------------------------------------
async function evaluateQuestion(question) {
  const prompt = `Rate the intellectual quality of this student question in an educational AI chat.

QUESTION: "${question}"

Criteria:
- Is it a genuine conceptual question (vs a lazy "just fix it" request)?
- Does it show the student has thought about the problem?
- Does it target a specific knowledge gap?

Respond ONLY with JSON:
{
  "score": <integer 0-100>,
  "isLazy": <boolean>,
  "feedback": "<one sentence>"
}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.2,
    max_tokens: 150,
    response_format: { type: "json_object" },
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return { score: 50, isLazy: false, feedback: "" };
  }
}

// ---------------------------------------------------------------------------
// Detect if a user's message catches a planted trap
// Returns { caught: boolean, confidence: number }
// ---------------------------------------------------------------------------
async function detectTrapCatch({
  trapDescription,
  trapCorrection,
  userMessage,
}) {
  const prompt = `We planted a subtle error in a previous AI explanation. We want to know if the student caught it.

PLANTED ERROR: "${trapDescription}"
CORRECT VERSION: "${trapCorrection}"
STUDENT'S RESPONSE: "${userMessage}"

Did the student notice and correct (or question) the error?
Respond ONLY with JSON:
{
  "caught": <boolean>,
  "confidence": <float 0-1>,
  "quotedEvidence": "<the exact phrase from the student's message that shows they caught it, or null>"
}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.1,
    max_tokens: 150,
    response_format: { type: "json_object" },
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return { caught: false, confidence: 0, quotedEvidence: null };
  }
}

// ---------------------------------------------------------------------------
// Generate a peer escalation message when the student is stuck
// ---------------------------------------------------------------------------
async function generatePeerEscalation({ topic, recentMessages }) {
  const summary = recentMessages
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 120)}`)
    .join("\n");

  const prompt = `A student has been stuck on a topic for over 10 minutes. Summarize their struggle in 2 sentences that could be sent anonymously to a peer who recently mastered this topic, asking for a hint.

TOPIC: ${topic}
RECENT CHAT:
${summary}

Respond ONLY with JSON:
{
  "anonymousSummary": "<2-sentence anonymous description of what the student is struggling with>",
  "suggestedPeerMessage": "<a friendly, anonymous message to send to a classmate asking for help>"
}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.5,
    max_tokens: 200,
    response_format: { type: "json_object" },
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return {
      anonymousSummary: "A student is stuck on this topic.",
      suggestedPeerMessage:
        "Hey! Could you give me a small hint on this concept? I've been stuck for a while.",
    };
  }
}

// ---------------------------------------------------------------------------
// Analyze if the student is in a stuck loop
// (same concept re-asked, no progress over recent window)
// ---------------------------------------------------------------------------
async function detectStuckLoop(recentMessages) {
  if (recentMessages.length < 4) return { isStuck: false, concept: null };

  const userMessages = recentMessages
    .filter((m) => m.role === "user")
    .slice(-4)
    .map((m) => m.content)
    .join("\n---\n");

  const prompt = `Analyze these 4 recent student messages. Are they going in circles on the same concept without making progress?

MESSAGES:
${userMessages}

Respond ONLY with JSON:
{
  "isStuck": <boolean>,
  "concept": "<the concept they seem stuck on, or null>",
  "confidence": <float 0-1>
}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.1,
    max_tokens: 100,
    response_format: { type: "json_object" },
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return { isStuck: false, concept: null, confidence: 0 };
  }
}

module.exports = {
  chat,
  scoreELI5,
  scoreRubberDuck,
  evaluateQuestion,
  detectTrapCatch,
  generatePeerEscalation,
  detectStuckLoop,
  detectConceptualContent,
};
