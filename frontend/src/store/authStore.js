// =============================================================================
// SocraticAI - Auth Store (Zustand)
// Handles authentication state with JWT persistence in localStorage
// =============================================================================

import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import api from '../services/api'

// ---------------------------------------------------------------------------
// Store definition
// ---------------------------------------------------------------------------
const useAuthStore = create(
  persist(
    (set, get) => ({
      // ── State ──────────────────────────────────────────────────────────────
      user:          null,      // { id, name, email, createdAt, currentSessionId }
      token:         null,      // JWT string
      score:         null,      // initial score snapshot from login/register
      isLoading:     false,
      error:         null,
      isInitialised: false,     // true once we've checked the stored token

      // ── Actions ────────────────────────────────────────────────────────────

      /**
       * Register a new account.
       * @param {{ name: string, email: string, password: string }} payload
       */
      register: async ({ name, email, password }) => {
        set({ isLoading: true, error: null })
        try {
          const response = await api.post('/auth/register', { name, email, password })
          const { user, token, score } = response.data.data

          // Persist token in axios defaults immediately
          api.defaults.headers.common['Authorization'] = `Bearer ${token}`

          set({
            user,
            token,
            score,
            isLoading:     false,
            error:         null,
            isInitialised: true,
          })

          return { success: true, user }
        } catch (err) {
          const message = err.response?.data?.error || 'Registration failed. Please try again.'
          set({ isLoading: false, error: message })
          return { success: false, error: message }
        }
      },

      /**
       * Log in with email + password.
       * @param {{ email: string, password: string }} payload
       */
      login: async ({ email, password }) => {
        set({ isLoading: true, error: null })
        try {
          const response = await api.post('/auth/login', { email, password })
          const { user, token, score } = response.data.data

          api.defaults.headers.common['Authorization'] = `Bearer ${token}`

          set({
            user,
            token,
            score,
            isLoading:     false,
            error:         null,
            isInitialised: true,
          })

          return { success: true, user }
        } catch (err) {
          const message = err.response?.data?.error || 'Login failed. Please check your credentials.'
          set({ isLoading: false, error: message })
          return { success: false, error: message }
        }
      },

      /**
       * Log out — clears state and token.
       */
      logout: async () => {
        try {
          await api.post('/auth/logout')
        } catch {
          // Ignore errors — we log out locally regardless
        }

        // Clear the Authorization header
        delete api.defaults.headers.common['Authorization']

        set({
          user:          null,
          token:         null,
          score:         null,
          error:         null,
          isInitialised: true,
        })
      },

      /**
       * Rehydrate from a stored token — called once on app boot.
       * Validates the token against /api/auth/me.
       */
      init: async () => {
        const { token } = get()

        if (!token) {
          set({ isInitialised: true })
          return
        }

        // Restore the Authorization header from the persisted token
        api.defaults.headers.common['Authorization'] = `Bearer ${token}`

        try {
          const response = await api.get('/auth/me')
          const { user, score } = response.data.data

          set({
            user,
            score,
            isLoading:     false,
            error:         null,
            isInitialised: true,
          })
        } catch (err) {
          // Token is invalid or expired — clear everything
          console.warn('[AuthStore] Token validation failed:', err.response?.data?.error)
          delete api.defaults.headers.common['Authorization']
          set({
            user:          null,
            token:         null,
            score:         null,
            isLoading:     false,
            error:         null,
            isInitialised: true,
          })
        }
      },

      /**
       * Update the locally cached user object (e.g., after a profile update).
       * @param {Partial<User>} patch
       */
      updateUser: (patch) => {
        const current = get().user
        if (!current) return
        set({ user: { ...current, ...patch } })
      },

      /**
       * Update the initial score snapshot (called by scoreStore on score:init).
       * @param {object} scoreSnapshot
       */
      updateScore: (scoreSnapshot) => {
        set({ score: { ...(get().score || {}), ...scoreSnapshot } })
      },

      /**
       * Update the currentSessionId on the user object.
       * Called when a session is created or closed.
       * @param {string|null} sessionId
       */
      setCurrentSession: (sessionId) => {
        const current = get().user
        if (!current) return
        set({ user: { ...current, currentSessionId: sessionId } })
      },

      /**
       * Clear any error message (e.g., when the user starts typing again).
       */
      clearError: () => set({ error: null }),

      // ── Computed helpers (not reactive — call from component) ──────────────

      /**
       * Returns true if the user is authenticated with a valid token.
       */
      isAuthenticated: () => {
        const { user, token } = get()
        return !!(user && token)
      },

      /**
       * Returns the user's display name or a fallback.
       */
      displayName: () => {
        const { user } = get()
        if (!user) return 'Guest'
        return user.name || user.email?.split('@')[0] || 'Learner'
      },

      /**
       * Returns the user's initials for avatar display.
       */
      initials: () => {
        const { user } = get()
        if (!user?.name) return '?'
        const parts = user.name.trim().split(/\s+/)
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      },
    }),

    // ── Persistence config ─────────────────────────────────────────────────
    {
      name:    'socratic-auth',                      // localStorage key
      storage: createJSONStorage(() => localStorage),

      // Only persist these fields — never persist loading/error state
      partialize: (state) => ({
        token: state.token,
        user:  state.user,
        score: state.score,
      }),

      // Called after rehydration from storage
      onRehydrateStorage: () => (state) => {
        if (state?.token) {
          // Restore Authorization header as soon as the store hydrates
          api.defaults.headers.common['Authorization'] = `Bearer ${state.token}`
        }
      },
    }
  )
)

export default useAuthStore
