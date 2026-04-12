// =============================================================================
// SocraticAI - Chat Store (Zustand)
// Manages sessions, messages, ELI5 gate, rubber duck modal, blind mode,
// peer escalation, and all chat-related UI state.
// =============================================================================

import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import api from '../services/api'

// ---------------------------------------------------------------------------
// Message type constants (mirrors backend)
// ---------------------------------------------------------------------------
export const MESSAGE_TYPES = {
  NORMAL: 'normal',
  SYSTEM: 'system',
  RUBBER_DUCK: 'rubber_duck',
  ELI5_GATE: 'eli5_gate',
  ELI5_FEEDBACK: 'eli5_feedback',
  TRAP: 'trap',
  TRAP_REVEAL: 'trap_reveal',
  BLIND_MODE: 'blind_mode',
  BLIND_MODE_FEED: 'blind_mode_feedback',
  PEER_ESCALATION: 'peer_escalation',
}

// ---------------------------------------------------------------------------
// Gate state machine values
// ---------------------------------------------------------------------------
export const GATE_STATE = {
  IDLE: 'idle',       // Normal input — student can type freely
  LOCKED: 'locked',     // ELI5 gate is active — input is locked
  RUBBER_DUCK: 'rubber_duck',// Rubber duck modal is open
  BLIND_MODE: 'blind_mode', // Blind mode overlay is active
}

// ---------------------------------------------------------------------------
// Helper — build a local optimistic message (before server confirms)
// ---------------------------------------------------------------------------
function buildOptimisticMessage({ role, content, type = MESSAGE_TYPES.NORMAL, meta = {} }) {
  return {
    id: `optimistic-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    role,
    content,
    type,
    meta,
    timestamp: new Date().toISOString(),
    isOptimistic: true,
  }
}

// ---------------------------------------------------------------------------
// Store definition
// ---------------------------------------------------------------------------
const useChatStore = create(
  subscribeWithSelector((set, get) => ({

    // =========================================================================
    // STATE
    // =========================================================================

    // ── Sessions ──────────────────────────────────────────────────────────────
    sessions: [],      // SessionRecord[]
    activeSession: null,    // SessionRecord | null
    isCreatingSession: false,

    // ── Messages ──────────────────────────────────────────────────────────────
    messages: [],      // MessageRecord[] for the active session
    isLoadingHistory: false,

    // ── Sending state ─────────────────────────────────────────────────────────
    isSending: false,
    sendError: null,

    // Timestamp of the last AI message — used to compute slow-read bonus
    lastAiMessageTimestamp: null,

    // ── Gate states ───────────────────────────────────────────────────────────
    gateState: GATE_STATE.IDLE,

    // ELI5 gate
    eli5: {
      active: false,
      aiMessageId: null,   // ID of the AI message being summarised
      aiContent: '',     // Content of that AI message (shown above gate)
      isSubmitting: false,
      result: null,   // { score, accuracy, conciseness, depth, feedback, masteredConcept }
    },

    // Rubber duck modal
    rubberDuck: {
      active: false,
      tried: '',
      whyFailed: '',
      isSubmitting: false,
      pendingMessage: '',    // The student's question waiting behind the duck gate
      result: null,  // { score, feedback, questionRefined }
    },

    // Blind mode
    blindMode: {
      active: false,
      concept: '',     // The concept the student must recall from memory
      answer: '',     // What they type during blind mode
      isSubmitting: false,
      result: null,   // { score, passed, feedback, gaps }
    },

    // ── Peer escalation ───────────────────────────────────────────────────────
    peerEscalation: {
      available: false,
      suggestion: null,   // { anonymousSummary, suggestedPeerMessage }
      stuckForMs: null,
      isConfirming: false,
      dismissed: false,
    },

    // ── Stuck loop ────────────────────────────────────────────────────────────
    stuckLoop: {
      detected: false,
      concept: null,
      confidence: 0,
    },

    // ── Trap reveal queue ─────────────────────────────────────────────────────
    // Trap resolutions that arrived inline with a message response
    pendingTrapReveals: [],

    // ── Trap indicator (active trap in the current message) ───────────────────
    currentTrap: {
      injected: false,
      trapId: null,
      meta: null,   // { type, difficulty } — never reveals description/correction
    },

    // ── Topic ─────────────────────────────────────────────────────────────────
    sessionTopic: 'General',

    // ── Trap stats (per session) ───────────────────────────────────────────────
    trapStats: {
      total: 0,
      pending: 0,
      caught: 0,
      missed: 0,
      catchRate: 0,
    },

    // ── General UI ────────────────────────────────────────────────────────────
    isSessionPanelOpen: false,   // Mobile session list panel

    // =========================================================================
    // SESSION ACTIONS
    // =========================================================================

    /**
     * Create a new session (or resume the active one for this user).
     * @param {string} topic
     */
    createSession: async (topic = 'General') => {
      set({ isCreatingSession: true, sendError: null })
      try {
        const res = await api.post('/chat/session', { topic })
        const { session, resumed } = res.data.data

        // Reset all message and gate state for the new session
        get()._resetSessionState()

        set({
          activeSession: session,
          sessionTopic: session.topic,
          isCreatingSession: false,
          messages: [],
        })

        // Immediately fetch the session's message history
        await get().fetchHistory(session.id)

        return { success: true, session, resumed }
      } catch (err) {
        const message = err.response?.data?.error || 'Could not create session.'
        set({ isCreatingSession: false, sendError: message })
        return { success: false, error: message }
      }
    },

    /**
     * Load an existing session by ID and fetch its history.
     * @param {string} sessionId
     */
    loadSession: async (sessionId) => {
      set({ isLoadingHistory: true, sendError: null })
      try {
        const res = await api.get(`/chat/session/${sessionId}`)
        const { session, messages, trapStats } = res.data.data

        get()._resetSessionState()

        set({
          activeSession: session,
          sessionTopic: session.topic,
          messages: messages || [],
          trapStats: trapStats || get().trapStats,
          isLoadingHistory: false,
          // If the session has blind mode active, restore it
          blindMode: session.blindModeActive
            ? { ...get().blindMode, active: true }
            : get().blindMode,
        })

        return { success: true, session }
      } catch (err) {
        const message = err.response?.data?.error || 'Could not load session.'
        set({ isLoadingHistory: false, sendError: message })
        return { success: false, error: message }
      }
    },

    /**
     * Fetch the message history for a session (used after create/load).
     * @param {string} sessionId
     */
    fetchHistory: async (sessionId) => {
      set({ isLoadingHistory: true })
      try {
        const res = await api.get(`/chat/session/${sessionId}`)
        const { messages, trapStats } = res.data.data
        set({
          messages: messages || [],
          trapStats: trapStats || get().trapStats,
          isLoadingHistory: false,
        })
        return messages || []
      } catch {
        set({ isLoadingHistory: false })
        return []
      }
    },

    /**
     * List all sessions for the current user.
     */
    listSessions: async () => {
      try {
        const res = await api.get('/chat/sessions')
        const { sessions } = res.data.data
        set({ sessions: sessions || [] })
        return sessions || []
      } catch {
        return []
      }
    },

    /**
     * Close (soft-delete) the active session.
     * @param {string} sessionId
     */
    closeSession: async (sessionId) => {
      try {
        await api.delete(`/chat/session/${sessionId}`)
        set({
          activeSession: null,
          messages: [],
        })
        get()._resetSessionState()
        // Refresh the session list
        get().listSessions()
        return { success: true }
      } catch (err) {
        return { success: false, error: err.response?.data?.error }
      }
    },

    // =========================================================================
    // MESSAGE ACTIONS
    // =========================================================================

    /**
     * Send a message through the full SocraticAI pipeline.
     * Includes rubber duck context, score updates, ELI5 gate triggering,
     * trap injection, and peer escalation suggestions.
     *
     * @param {string} message          — the student's question text
     * @param {object|null} rubberDuck  — { tried, whyFailed } or null
     */
    sendMessage: async (message, rubberDuck = null) => {
      const session = get().activeSession
      if (!session) return { success: false, error: 'No active session.' }
      if (get().isSending) return { success: false, error: 'Already sending.' }

      set({ isSending: true, sendError: null })

      // ── Optimistic UI — add user message immediately ──────────────────────
      const optimisticUserMsg = buildOptimisticMessage({
        role: 'user',
        content: message,
        type: MESSAGE_TYPES.NORMAL,
        meta: { hadRubberDuck: !!rubberDuck },
      })

      // If there was rubber duck context, also add it as a preview message
      let optimisticDuckMsg = null
      if (rubberDuck) {
        optimisticDuckMsg = buildOptimisticMessage({
          role: 'user',
          content: `**Pre-thinking (Rubber Duck)**\n\n*What I tried:* ${rubberDuck.tried}\n\n*Why I think it failed:* ${rubberDuck.whyFailed}`,
          type: MESSAGE_TYPES.RUBBER_DUCK,
        })
        set((state) => ({
          messages: [...state.messages, optimisticDuckMsg, optimisticUserMsg],
        }))
      } else {
        set((state) => ({
          messages: [...state.messages, optimisticUserMsg],
        }))
      }

      // ── Add AI typing indicator ──────────────────────────────────────────
      const typingMsg = buildOptimisticMessage({
        role: 'assistant',
        content: '__typing__',
        type: MESSAGE_TYPES.NORMAL,
        meta: { isTyping: true },
      })
      set((state) => ({
        messages: [...state.messages, typingMsg],
      }))

      try {
        const payload = {
          sessionId: session.id,
          message,
          rubberDuck: rubberDuck || undefined,
          ...(get().lastAiMessageTimestamp != null
            ? { lastAiTimestamp: get().lastAiMessageTimestamp }
            : {}),
        }

        const res = await api.post('/chat/message', payload)
        const data = res.data.data

        // ── Remove optimistic messages and typing indicator ─────────────────
        set((state) => ({
          messages: state.messages.filter(
            (m) => !m.isOptimistic && m.meta?.isTyping !== true
          ),
        }))

        // ── Append confirmed messages from server ─────────────────────────
        const newMessages = []
        if (data.trapResolutions?.length > 0 && data.trapResolutions.some(r => r)) {
          // Trap reveal messages are already saved on the server side;
          // they'll be in the next fetch. We just queue the notification.
          data.trapResolutions.forEach((resolution) => {
            if (resolution) {
              set((state) => ({
                pendingTrapReveals: [...state.pendingTrapReveals, resolution],
              }))
            }
          })
        }

        if (data.userMessage) newMessages.push(data.userMessage)
        if (data.aiMessage) newMessages.push(data.aiMessage)

        set((state) => ({
          messages: [...state.messages, ...newMessages],
          isSending: false,
          lastAiMessageTimestamp: data.aiMessage ? Date.now() : state.lastAiMessageTimestamp,
          currentTrap: {
            injected: data.trapInjected || false,
            trapId: data.aiMessage?.meta?.trapId || null,
            meta: data.aiMessage?.meta?.trapMeta || null,
          },
          stuckLoop: data.stuckLoop
            ? { detected: true, concept: data.stuckLoop.concept, confidence: data.stuckLoop.confidence }
            : { detected: false, concept: null, confidence: 0 },
        }))

        // ── ELI5 gate — lock the input if the AI response needs summarising ──
        if (data.requiresELI5 && data.aiMessage) {
          get().openELI5Gate(data.aiMessage.id, data.aiMessage.content)
        }

        // ── Peer escalation suggestion ────────────────────────────────────
        if (data.peerEscalation?.isStuck) {
          set({
            peerEscalation: {
              available: true,
              suggestion: data.peerEscalation.suggestion,
              stuckForMs: data.peerEscalation.stuckForMs,
              isConfirming: false,
              dismissed: false,
            },
          })
        }

        // ── Refresh trap stats ────────────────────────────────────────────
        get()._refreshTrapStats(session.id)

        return { success: true, data }

      } catch (err) {
        // Remove optimistic messages on failure
        set((state) => ({
          messages: state.messages.filter(
            (m) => !m.isOptimistic && m.meta?.isTyping !== true
          ),
          isSending: false,
          sendError: err.response?.data?.error || 'Failed to send message.',
        }))
        return { success: false, error: err.response?.data?.error }
      }
    },

    // =========================================================================
    // ELI5 GATE ACTIONS
    // =========================================================================

    /**
     * Open the ELI5 gate — locks the input and shows the summarise prompt.
     * @param {string} aiMessageId
     * @param {string} aiContent
     */
    openELI5Gate: (aiMessageId, aiContent) => {
      set({
        gateState: GATE_STATE.LOCKED,
        eli5: {
          active: true,
          aiMessageId,
          aiContent,
          isSubmitting: false,
          result: null,
        },
      })
    },

    /**
     * Submit the student's ELI5 one-sentence summary.
     * Evaluates it server-side and unlocks the chat.
     * @param {string} summary
     */
    submitELI5: async (summary) => {
      const session = get().activeSession
      const { eli5 } = get()

      if (!session || !eli5.active || !eli5.aiMessageId) {
        return { success: false, error: 'ELI5 gate is not active.' }
      }

      set((state) => ({
        eli5: { ...state.eli5, isSubmitting: true },
      }))

      try {
        const res = await api.post('/chat/eli5', {
          sessionId: session.id,
          aiMessageId: eli5.aiMessageId,
          summary,
        })
        const data = res.data.data

        // Append the ELI5 messages to the chat
        const newMessages = []
        if (data.eli5UserMessage) newMessages.push(data.eli5UserMessage)
        if (data.eli5FeedbackMessage) newMessages.push(data.eli5FeedbackMessage)

        set((state) => ({
          messages: [...state.messages, ...newMessages],
          gateState: GATE_STATE.IDLE,
          eli5: {
            active: false,
            aiMessageId: null,
            aiContent: '',
            isSubmitting: false,
            result: data.evaluation,
          },
        }))

        // If blind mode should be triggered (concept mastered), open it
        if (data.triggerBlindMode && data.masteredConcept) {
          get().openBlindMode(data.masteredConcept)
        }

        // Update session mastered concepts locally
        if (data.masteredConcept && get().activeSession) {
          const current = get().activeSession
          const updated = {
            ...current,
            masteredConcepts: [
              ...new Set([...(current.masteredConcepts || []), data.masteredConcept]),
            ],
          }
          set({ activeSession: updated })
        }

        return { success: true, data }

      } catch (err) {
        set((state) => ({
          eli5: { ...state.eli5, isSubmitting: false },
        }))
        return { success: false, error: err.response?.data?.error || 'ELI5 submission failed.' }
      }
    },

    /**
     * Force-unlock the ELI5 gate without submitting (skip — penalises score).
     * Useful only for demo purposes or genuine edge cases.
     */
    skipELI5Gate: () => {
      set({
        gateState: GATE_STATE.IDLE,
        eli5: {
          active: false,
          aiMessageId: null,
          aiContent: '',
          isSubmitting: false,
          result: null,
        },
      })
    },

    // =========================================================================
    // RUBBER DUCK MODAL ACTIONS
    // =========================================================================

    /**
     * Open the rubber duck pre-thinking modal before the student sends a message.
     * The message they were about to send is stored as pendingMessage.
     * @param {string} pendingMessage — the student's question
     */
    openRubberDuck: (pendingMessage) => {
      set({
        gateState: GATE_STATE.RUBBER_DUCK,
        rubberDuck: {
          active: true,
          tried: '',
          whyFailed: '',
          isSubmitting: false,
          pendingMessage,
          result: null,
        },
      })
    },

    /**
     * Update rubber duck form fields.
     * @param {'tried'|'whyFailed'} field
     * @param {string} value
     */
    updateRubberDuck: (field, value) => {
      set((state) => ({
        rubberDuck: { ...state.rubberDuck, [field]: value },
      }))
    },

    /**
     * Submit the rubber duck context and send the pending message.
     * Closes the modal and dispatches sendMessage with the context attached.
     */
    submitRubberDuck: async () => {
      const { rubberDuck } = get()

      if (!rubberDuck.active) return { success: false, error: 'Rubber duck modal is not open.' }
      if (!rubberDuck.tried.trim() || !rubberDuck.whyFailed.trim()) {
        return { success: false, error: 'Please fill in both fields.' }
      }

      set((state) => ({
        gateState: GATE_STATE.IDLE,
        rubberDuck: { ...state.rubberDuck, active: false, isSubmitting: true },
      }))

      // Send the pending message with rubber duck context attached
      const result = await get().sendMessage(rubberDuck.pendingMessage, {
        tried: rubberDuck.tried,
        whyFailed: rubberDuck.whyFailed,
      })

      set((state) => ({
        rubberDuck: { ...state.rubberDuck, isSubmitting: false },
      }))

      return result
    },

    /**
     * Dismiss the rubber duck modal without sending.
     * The pending message is discarded.
     */
    dismissRubberDuck: () => {
      set({
        gateState: GATE_STATE.IDLE,
        rubberDuck: {
          active: false,
          tried: '',
          whyFailed: '',
          isSubmitting: false,
          pendingMessage: '',
          result: null,
        },
      })
    },

    // =========================================================================
    // BLIND MODE ACTIONS
    // =========================================================================

    /**
     * Open blind mode for a mastered concept.
     * The chat messages are blurred and the student must write from memory.
     * @param {string} concept
     */
    openBlindMode: (concept) => {
      set({
        gateState: GATE_STATE.BLIND_MODE,
        blindMode: {
          active: true,
          concept,
          answer: '',
          isSubmitting: false,
          result: null,
        },
      })
    },

    /**
     * Update the blind mode answer text.
     * @param {string} answer
     */
    updateBlindModeAnswer: (answer) => {
      set((state) => ({
        blindMode: { ...state.blindMode, answer },
      }))
    },

    /**
     * Submit the blind mode answer for evaluation.
     */
    submitBlindMode: async () => {
      const session = get().activeSession
      const { blindMode } = get()

      if (!session || !blindMode.active) {
        return { success: false, error: 'Blind mode is not active.' }
      }
      if (!blindMode.answer.trim() || blindMode.answer.trim().length < 20) {
        return { success: false, error: 'Please write at least a sentence or two from memory.' }
      }

      set((state) => ({
        blindMode: { ...state.blindMode, isSubmitting: true },
      }))

      try {
        const res = await api.post('/chat/blind-mode/complete', {
          sessionId: session.id,
          answer: blindMode.answer,
          concept: blindMode.concept,
        })
        const data = res.data.data

        set((state) => ({
          gateState: GATE_STATE.IDLE,
          blindMode: {
            ...state.blindMode,
            active: false,
            isSubmitting: false,
            result: data.evaluation,
          },
          // Mark session blind mode as inactive
          activeSession: state.activeSession
            ? { ...state.activeSession, blindModeActive: false }
            : null,
        }))

        // Refresh the message history to show the blind mode feedback messages
        await get().fetchHistory(session.id)

        return { success: true, data }

      } catch (err) {
        set((state) => ({
          blindMode: { ...state.blindMode, isSubmitting: false },
        }))
        return { success: false, error: err.response?.data?.error || 'Blind mode submission failed.' }
      }
    },

    /**
     * Skip / exit blind mode without submitting.
     * This is penalised — the student chose not to demonstrate recall.
     */
    exitBlindMode: () => {
      set({
        gateState: GATE_STATE.IDLE,
        blindMode: {
          active: false,
          concept: '',
          answer: '',
          isSubmitting: false,
          result: null,
        },
      })
    },

    // =========================================================================
    // PEER ESCALATION ACTIONS
    // =========================================================================

    /**
     * Confirm sending the peer escalation ping.
     * Awards a small autonomy bonus.
     */
    confirmPeerEscalation: async () => {
      const session = get().activeSession
      if (!session) return { success: false }

      set((state) => ({
        peerEscalation: { ...state.peerEscalation, isConfirming: true },
      }))

      try {
        await api.post('/chat/peer-escalation/confirm', { sessionId: session.id })

        set((state) => ({
          peerEscalation: {
            ...state.peerEscalation,
            isConfirming: false,
            dismissed: true,
            available: false,
          },
        }))

        // Refresh messages to show the peer ping confirmation message
        await get().fetchHistory(session.id)

        return { success: true }
      } catch {
        set((state) => ({
          peerEscalation: { ...state.peerEscalation, isConfirming: false },
        }))
        return { success: false }
      }
    },

    /**
     * Dismiss the peer escalation banner without sending.
     */
    dismissPeerEscalation: () => {
      set((state) => ({
        peerEscalation: {
          ...state.peerEscalation,
          available: false,
          dismissed: true,
        },
      }))
    },

    // =========================================================================
    // REAL-TIME SOCKET HANDLERS
    // =========================================================================

    /**
     * Called when a system message arrives via Socket.IO (chat:system).
     * These are server-generated messages not tied to a user prompt.
     * @param {{ sessionId, content, meta, timestamp }} payload
     */
    onSocketSystemMessage: ({ sessionId, content, meta, timestamp }) => {
      // Only apply if this is for the active session
      const active = get().activeSession
      if (!active || active.id !== sessionId) return

      const sysMsg = {
        id: `socket-sys-${Date.now()}`,
        role: 'assistant',
        content,
        type: meta?.type || MESSAGE_TYPES.SYSTEM,
        meta: meta || {},
        timestamp: timestamp || new Date().toISOString(),
      }

      set((state) => ({
        messages: [...state.messages, sysMsg],
      }))
    },

    /**
     * Called when a trap reveal arrives via Socket.IO (trap:reveal).
     * Queues the reveal for display.
     * @param {object} trapReveal
     */
    onSocketTrapReveal: (trapReveal) => {
      set((state) => ({
        pendingTrapReveals: [
          ...state.pendingTrapReveals,
          { ...trapReveal, id: `trap-${Date.now()}` },
        ],
      }))
    },

    /**
     * Called when the server signals blind mode should trigger (blind-mode:trigger).
     * @param {{ concept, message }} payload
     */
    onSocketBlindModeTrigger: ({ concept }) => {
      // Only trigger if not already in a gate state
      if (get().gateState === GATE_STATE.IDLE) {
        get().openBlindMode(concept)
      }
    },

    /**
     * Called when the server signals a session state change (session:joined).
     * @param {object} sessionState
     */
    onSocketSessionJoined: (sessionState) => {
      const active = get().activeSession
      if (!active) return

      set((state) => ({
        activeSession: state.activeSession
          ? {
            ...state.activeSession,
            status: sessionState.status || state.activeSession.status,
            assistanceLevel: sessionState.assistanceLevel || state.activeSession.assistanceLevel,
            masteredConcepts: sessionState.masteredConcepts || state.activeSession.masteredConcepts,
            blindModeActive: sessionState.blindModeActive ?? state.activeSession.blindModeActive,
            messageCount: sessionState.messageCount || state.activeSession.messageCount,
          }
          : null,
      }))
    },

    // =========================================================================
    // TRAP REVEAL QUEUE MANAGEMENT
    // =========================================================================

    /**
     * Dismiss a pending trap reveal notification by ID.
     * @param {string} id
     */
    dismissTrapReveal: (id) => {
      set((state) => ({
        pendingTrapReveals: state.pendingTrapReveals.filter((t) => t.id !== id),
      }))
    },

    /**
     * Dismiss all pending trap reveals.
     */
    clearTrapReveals: () => {
      set({ pendingTrapReveals: [] })
    },

    // =========================================================================
    // UI STATE
    // =========================================================================

    setSessionTopic: (topic) => set({ sessionTopic: topic }),

    toggleSessionPanel: () =>
      set((s) => ({ isSessionPanelOpen: !s.isSessionPanelOpen })),

    clearSendError: () => set({ sendError: null }),

    // =========================================================================
    // PRIVATE HELPERS
    // =========================================================================

    /**
     * Reset all gate / ELI5 / rubber duck / blind mode state.
     * Called when switching sessions.
     */
    _resetSessionState: () => {
      set({
        gateState: GATE_STATE.IDLE,
        eli5: {
          active: false,
          aiMessageId: null,
          aiContent: '',
          isSubmitting: false,
          result: null,
        },
        rubberDuck: {
          active: false,
          tried: '',
          whyFailed: '',
          isSubmitting: false,
          pendingMessage: '',
          result: null,
        },
        blindMode: {
          active: false,
          concept: '',
          answer: '',
          isSubmitting: false,
          result: null,
        },
        peerEscalation: {
          available: false,
          suggestion: null,
          stuckForMs: null,
          isConfirming: false,
          dismissed: false,
        },
        stuckLoop: {
          detected: false,
          concept: null,
          confidence: 0,
        },
        currentTrap: {
          injected: false,
          trapId: null,
          meta: null,
        },
        pendingTrapReveals: [],
        sendError: null,
        isSending: false,
        lastAiMessageTimestamp: null,
      })
    },

    /**
     * Refresh trap stats from the server for a given session.
     * Called quietly in the background after each message exchange.
     * @param {string} sessionId
     */
    _refreshTrapStats: async (sessionId) => {
      try {
        const res = await api.get(`/score/session/${sessionId}`)
        const { trapStats } = res.data.data
        if (trapStats) set({ trapStats })
      } catch {
        // Non-critical — ignore errors
      }
    },

    // =========================================================================
    // COMPUTED SELECTORS
    // =========================================================================

    /**
     * Returns true when the user should be prompted for rubber duck pre-thinking.
     * Criteria: session has more than 0 messages AND the gate is idle.
     */
    shouldShowRubberDuck: () => {
      const { activeSession, gateState } = get()
      if (!activeSession) return false
      if (gateState !== GATE_STATE.IDLE) return false
      if (activeSession.messageCount < 2) return false  // Skip on very first messages
      return true
    },

    /**
     * Returns all non-typing messages for display.
     */
    displayMessages: () => {
      return get().messages.filter(
        (m) => !m.meta?.isTyping
      )
    },

    /**
     * Returns true if there is an active typing indicator.
     */
    isTyping: () => {
      return get().messages.some((m) => m.meta?.isTyping === true)
    },

    /**
     * Returns the count of unresolved (pending) traps in the current session.
     */
    pendingTrapCount: () => get().trapStats.pending || 0,
  }))
)

export default useChatStore
