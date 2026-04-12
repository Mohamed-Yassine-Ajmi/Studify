// =============================================================================
// SocraticAI - Axios API Service
// Centralised HTTP client with auth header injection and response interceptors
// =============================================================================

import axios from 'axios'

// ---------------------------------------------------------------------------
// Base instance
// ---------------------------------------------------------------------------
const api = axios.create({
  baseURL: '/api',          // Proxied to http://localhost:5000/api by Vite
  timeout: 30_000,          // 30 s — AI responses can take a few seconds
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  withCredentials: false,   // We use JWT in Authorization header, not cookies
})

// ---------------------------------------------------------------------------
// Request interceptor
// Attaches the stored JWT as a Bearer token on every outgoing request.
// The token is set on api.defaults.headers.common['Authorization'] by the
// auth store immediately after login / register / rehydration.
// ---------------------------------------------------------------------------
api.interceptors.request.use(
  (config) => {
    // The Authorization header is already set on the defaults by authStore,
    // but we double-check here so individual requests can still override it.
    const token = api.defaults.headers.common['Authorization']
    if (token && !config.headers['Authorization']) {
      config.headers['Authorization'] = token
    }

    // Attach a request timestamp for debugging / latency tracking
    config.metadata = { startTime: Date.now() }

    return config
  },
  (error) => {
    console.error('[API] Request interceptor error:', error)
    return Promise.reject(error)
  }
)

// ---------------------------------------------------------------------------
// Response interceptor
// Handles global error cases: 401 token expiry, network errors, etc.
// ---------------------------------------------------------------------------
api.interceptors.response.use(
  (response) => {
    // Log response latency in development
    if (import.meta.env.DEV && response.config.metadata) {
      const latency = Date.now() - response.config.metadata.startTime
      console.debug(
        `[API] ${response.config.method?.toUpperCase()} ${response.config.url}` +
        ` → ${response.status} (${latency}ms)`
      )
    }

    return response
  },

  (error) => {
    const status = error.response?.status
    const url = error.config?.url ?? '(unknown)'
    const method = (error.config?.method ?? 'GET').toUpperCase()
    let message = error.response?.data?.error ?? error.message
    if (typeof message === 'object') {
      message = message.message || JSON.stringify(message)
    }

    // ── 401 — Token expired or invalid ──────────────────────────────────────
    if (status === 401) {
      const code = error.response?.data?.code

      // Clear the stored token so the user is redirected to login.
      // We do this via a custom DOM event so the auth store can react
      // without creating a circular import here.
      if (code === 'TOKEN_EXPIRED' || code === 'TOKEN_INVALID') {
        console.warn('[API] Auth token is invalid/expired — logging out.')
        delete api.defaults.headers.common['Authorization']
        window.dispatchEvent(new CustomEvent('socratic:auth-expired'))
      }
    }

    // ── 429 — Rate limited ───────────────────────────────────────────────────
    if (status === 429) {
      console.warn('[API] Rate limit hit:', url)
      window.dispatchEvent(new CustomEvent('socratic:rate-limited'))
    }

    // ── Network error (no response at all) ───────────────────────────────────
    if (!error.response) {
      console.error('[API] Network error — no response received:', error.message)
      // Augment the error so callers can detect offline state easily
      error.isNetworkError = true
    }

    // ── Log all errors in development ────────────────────────────────────────
    if (import.meta.env.DEV) {
      console.error(
        `[API] ${method} ${url} → ${status ?? 'NO_RESPONSE'}: ${message}`
      )
    }

    return Promise.reject(error)
  }
)

// ---------------------------------------------------------------------------
// Convenience helpers
// ---------------------------------------------------------------------------

/**
 * Set the Authorization header on the shared axios instance.
 * Called by the auth store immediately after login / register.
 * @param {string} token - raw JWT (without "Bearer " prefix)
 */
export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`
  } else {
    delete api.defaults.headers.common['Authorization']
  }
}

/**
 * Clear the Authorization header.
 * Called by the auth store on logout.
 */
export function clearAuthToken() {
  delete api.defaults.headers.common['Authorization']
}

/**
 * Check whether an axios error is a specific HTTP status.
 * @param {any} error
 * @param {number} status
 */
export function isHttpError(error, status) {
  return axios.isAxiosError(error) && error.response?.status === status
}

/**
 * Check whether an axios error is a network/timeout error.
 * @param {any} error
 */
export function isNetworkError(error) {
  return axios.isAxiosError(error) && !error.response
}

/**
 * Extract a human-readable error message from an axios error.
 * Falls back to the raw error message if no API error body is present.
 * @param {any} error
 * @param {string} fallback
 */
export function extractErrorMessage(error, fallback = 'An unexpected error occurred.') {
  if (axios.isAxiosError(error)) {
    let msg = error.response?.data?.error ?? error.message ?? fallback
    if (typeof msg === 'object') {
      return msg.message || JSON.stringify(msg)
    }
    return msg
  }
  if (error instanceof Error) return error.message
  return fallback
}

export default api
