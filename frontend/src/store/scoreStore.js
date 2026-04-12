// =============================================================================
// SocraticAI - Score Store (Zustand)
// Manages all cognitive score state with real-time Socket.IO sync
// =============================================================================

import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import api from '../services/api'

// ---------------------------------------------------------------------------
// Assistance level metadata (mirrors backend ASSISTANCE_LABELS)
// ---------------------------------------------------------------------------
export const ASSISTANCE_INFO = {
  3: { label: 'Full Assistance',      color: '#10b981', icon: '🟢', description: 'Complete answers and code examples'      },
  2: { label: 'Pseudocode Only',      color: '#f59e0b', icon: '🟡', description: 'Structural hints, no runnable code'      },
  1: { label: 'Documentation Guide',  color: '#f97316', icon: '🟠', description: 'Links and search terms only'             },
  0: { label: 'Socratic Mode',        color: '#ef4444', icon: '🔴', description: 'Questions only — no answers whatsoever'  },
}

// ---------------------------------------------------------------------------
// Autonomy tier derivation
// ---------------------------------------------------------------------------
export function deriveAutonomyTier(ac) {
  if (ac >= 80) return { label: 'Independent Thinker',     color: '#06d6a0', bg: 'rgba(6,214,160,0.1)'   }
  if (ac >= 60) return { label: 'Active Learner',          color: '#10b981', bg: 'rgba(16,185,129,0.1)'  }
  if (ac >= 40) return { label: 'Guided Learner',          color: '#f59e0b', bg: 'rgba(245,158,11,0.1)'  }
  if (ac >= 20) return { label: 'At Risk of Dependency',   color: '#f97316', bg: 'rgba(249,115,22,0.1)'  }
  return               { label: 'Cognitive Autopilot',     color: '#ef4444', bg: 'rgba(239,68,68,0.1)'   }
}

// ---------------------------------------------------------------------------
// Score color interpolation (for progress rings and bars)
// ---------------------------------------------------------------------------
export function scoreToColor(score) {
  if (score >= 75) return '#10b981'   // green
  if (score >= 50) return '#f59e0b'   // amber
  if (score >= 25) return '#f97316'   // orange
  return '#ef4444'                    // red
}

// ---------------------------------------------------------------------------
// Default score shape (matches backend defaultScore())
// ---------------------------------------------------------------------------
const DEFAULT_SCORE = {
  score_reel:           50,
  autonomie_cognitive:  50,
  qualite_processus:    50,
  transfert:            50,
  causal:               50,
  error_detection:      50,
  question_quality:     50,
  assistance_level:     3,

  // Behavioral averages
  eli5_average:          0,
  eli5_count:            0,
  rubber_duck_depth_avg: 0,
  rubber_duck_count:     0,
  copy_paste_events:     0,
  total_messages:        0,

  // Trap stats
  traps_caught:  0,
  traps_missed:  0,
  trapCatchRate: null,

  // Derived
  trend:         'stable',
  autonomyTier:  deriveAutonomyTier(50),
  assistanceInfo: ASSISTANCE_INFO[3],
  radarData:     [],
  history:       [],
  coaching:      [],

  updatedAt: null,
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
const useScoreStore = create(
  subscribeWithSelector((set, get) => ({
    // ── State ────────────────────────────────────────────────────────────────
    ...DEFAULT_SCORE,

    isLoading:       false,
    isFetching:      false,   // background refresh (not blocking)
    error:           null,
    lastFetchedAt:   null,

    // Track previous assistance level to detect changes for notifications
    prevAssistanceLevel: 3,

    // Delta notifications — shown as floating score ticks in the UI
    // Each: { id, field, amount, timestamp }
    pendingDeltas: [],

    // Trap resolution events waiting to be rendered
    pendingTrapReveals: [],

    // Whether the right-panel score dashboard is expanded
    panelExpanded: true,

    // ── Core actions ─────────────────────────────────────────────────────────

    /**
     * Fetch the full score report from the backend.
     * Called on initial load and after each session action.
     */
    fetchScore: async () => {
      set({ isFetching: true, error: null })
      try {
        const res = await api.get('/score/me')
        const data = res.data.data
        get()._applyScoreData(data)
        set({ isFetching: false, lastFetchedAt: Date.now() })
        return data
      } catch (err) {
        const message = err.response?.data?.error || 'Failed to fetch score.'
        set({ isFetching: false, error: message })
        return null
      }
    },

    /**
     * Fetch score history snapshots for the line chart.
     * @param {number} limit
     */
    fetchHistory: async (limit = 50) => {
      try {
        const res = await api.get(`/score/history?limit=${limit}`)
        const { history } = res.data.data
        set({ history })
        return history
      } catch {
        return []
      }
    },

    /**
     * Fetch radar chart data.
     */
    fetchRadar: async () => {
      try {
        const res = await api.get('/score/radar')
        const { radarData } = res.data.data
        set({ radarData })
        return radarData
      } catch {
        return []
      }
    },

    /**
     * Fetch coaching tips.
     */
    fetchCoaching: async () => {
      try {
        const res = await api.get('/score/coaching')
        const { tips, autonomyTier, assistanceInfo, assistance_level } = res.data.data
        set({ coaching: tips, autonomyTier, assistanceInfo, assistance_level })
        return tips
      } catch {
        return []
      }
    },

    /**
     * Apply a demo boost event (development / demo only).
     * @param {string} event - e.g. 'ELI5_EXCELLENT' | 'TRAP_CAUGHT'
     */
    demoBoost: async (event) => {
      try {
        const res = await api.post('/score/demo/boost', { event })
        const data = res.data.data
        get()._applyPartialScore(data)
        get()._addDelta('score_reel', +10)
        return { success: true, data }
      } catch (err) {
        return { success: false, error: err.response?.data?.error }
      }
    },

    /**
     * Apply a demo penalty event (development / demo only).
     * @param {string} event - e.g. 'COPY_FAST' | 'TRAP_MISSED'
     */
    demoPenalty: async (event) => {
      try {
        const res = await api.post('/score/demo/penalty', { event })
        const data = res.data.data
        get()._applyPartialScore(data)
        get()._addDelta('score_reel', -8)
        return { success: true, data }
      } catch (err) {
        return { success: false, error: err.response?.data?.error }
      }
    },

    /**
     * Reset all scores to default 50 (demo utility).
     */
    resetScore: async () => {
      set({ isLoading: true })
      try {
        await api.post('/score/reset', { confirm: true })
        set({ ...DEFAULT_SCORE, isLoading: false, lastFetchedAt: Date.now() })
        return { success: true }
      } catch (err) {
        set({ isLoading: false })
        return { success: false, error: err.response?.data?.error }
      }
    },

    // ── Real-time handlers (called by socket service) ─────────────────────

    /**
     * Called when the socket emits 'score:init' (on first connect).
     * @param {object} scoreReport - full score report from backend
     */
    onSocketInit: (scoreReport) => {
      get()._applyScoreData(scoreReport)
    },

    /**
     * Called when the socket emits 'score:update'.
     * This is the main real-time score sync path.
     * @param {object} scoreReport - partial or full score report
     */
    onSocketUpdate: (scoreReport) => {
      const prev = get()
      get()._applyScoreData(scoreReport)

      // Detect assistance level change and emit a delta notification
      if (
        scoreReport.assistance_level !== undefined &&
        scoreReport.assistance_level !== prev.prevAssistanceLevel
      ) {
        set({ prevAssistanceLevel: scoreReport.assistance_level })
      }

      // Compute score delta for the animated tick
      if (typeof scoreReport.score_reel === 'number') {
        const delta = scoreReport.score_reel - prev.score_reel
        if (Math.abs(delta) >= 1) {
          get()._addDelta('score_reel', delta)
        }
      }
      if (typeof scoreReport.autonomie_cognitive === 'number') {
        const delta = scoreReport.autonomie_cognitive - prev.autonomie_cognitive
        if (Math.abs(delta) >= 1) {
          get()._addDelta('autonomie_cognitive', delta)
        }
      }
    },

    /**
     * Apply a trap resolution to the pending reveals list.
     * @param {object} trapReveal
     */
    onTrapReveal: (trapReveal) => {
      const id = `trap-${Date.now()}`
      set((state) => ({
        pendingTrapReveals: [...state.pendingTrapReveals, { ...trapReveal, id }],
      }))
    },

    /**
     * Dismiss a trap reveal notification.
     * @param {string} id
     */
    dismissTrapReveal: (id) => {
      set((state) => ({
        pendingTrapReveals: state.pendingTrapReveals.filter((t) => t.id !== id),
      }))
    },

    /**
     * Directly update a partial score (from a chat API response).
     * Used when sendMessage returns a score summary inline.
     * @param {object} partial - { score_reel, autonomie_cognitive, ... }
     */
    applyInlineScore: (partial) => {
      get()._applyPartialScore(partial)
    },

    // ── UI state ─────────────────────────────────────────────────────────────

    togglePanel: () => set((s) => ({ panelExpanded: !s.panelExpanded })),

    clearError: () => set({ error: null }),

    // ── Private helpers ───────────────────────────────────────────────────────

    /**
     * Apply a full score report from the backend (deep merge).
     * Derives autonomy tier, assistance info, and radar data if not provided.
     */
    _applyScoreData: (data) => {
      if (!data) return

      const ac              = data.autonomie_cognitive ?? get().autonomie_cognitive
      const al              = data.assistance_level    ?? get().assistance_level
      const autonomyTier    = data.autonomyTier    || deriveAutonomyTier(ac)
      const assistanceInfo  = data.assistanceInfo  || ASSISTANCE_INFO[al] || ASSISTANCE_INFO[3]

      // Build radar data if not provided by the backend
      const radarData = data.radarData || [
        { subject: 'Transfer',        A: data.transfert        ?? get().transfert,        fullMark: 100 },
        { subject: 'Causal',          A: data.causal           ?? get().causal,           fullMark: 100 },
        { subject: 'Error Detection', A: data.error_detection  ?? get().error_detection,  fullMark: 100 },
        { subject: 'Question Quality',A: data.question_quality ?? get().question_quality, fullMark: 100 },
        { subject: 'Autonomy',        A: ac,                                               fullMark: 100 },
        { subject: 'Process',         A: data.qualite_processus ?? get().qualite_processus, fullMark: 100 },
      ]

      set((state) => ({
        ...state,
        ...data,
        autonomyTier,
        assistanceInfo,
        radarData,
        prevAssistanceLevel: state.assistance_level,
        updatedAt: data.updatedAt || new Date().toISOString(),
      }))
    },

    /**
     * Apply a partial score object without overwriting unrelated fields.
     */
    _applyPartialScore: (partial) => {
      if (!partial) return
      const ac = partial.autonomie_cognitive ?? get().autonomie_cognitive
      const al = partial.assistance_level    ?? get().assistance_level

      set((state) => ({
        ...state,
        ...partial,
        autonomyTier:   partial.autonomyTier   || deriveAutonomyTier(ac),
        assistanceInfo: partial.assistanceInfo || ASSISTANCE_INFO[al] || ASSISTANCE_INFO[3],
      }))
    },

    /**
     * Queue a floating score delta notification.
     * Auto-removes after 2 seconds.
     * @param {string} field  - 'score_reel' | 'autonomie_cognitive' | etc.
     * @param {number} amount - positive or negative delta
     */
    _addDelta: (field, amount) => {
      if (amount === 0) return
      const id = `delta-${field}-${Date.now()}`
      set((state) => ({
        pendingDeltas: [
          ...state.pendingDeltas,
          { id, field, amount, timestamp: Date.now() },
        ],
      }))
      // Auto-remove after the animation completes
      setTimeout(() => {
        set((state) => ({
          pendingDeltas: state.pendingDeltas.filter((d) => d.id !== id),
        }))
      }, 2000)
    },

    // ── Computed selectors (call these from components) ────────────────────

    /**
     * Returns a colour string for the current score_reel value.
     */
    scoreColor: () => scoreToColor(get().score_reel),

    /**
     * Returns a colour string for the current autonomie_cognitive value.
     */
    autonomyColor: () => scoreToColor(get().autonomie_cognitive),

    /**
     * Returns the stroke-dashoffset for an SVG circle progress ring.
     * @param {number} score   - 0–100
     * @param {number} radius  - SVG circle radius (default 48)
     */
    ringOffset: (score, radius = 48) => {
      const circumference = 2 * Math.PI * radius
      const filled = (score / 100) * circumference
      return circumference - filled
    },

    /**
     * Returns whether the current assistance level has changed since last check.
     */
    assistanceLevelChanged: () => {
      return get().assistance_level !== get().prevAssistanceLevel
    },
  }))
)

export default useScoreStore
