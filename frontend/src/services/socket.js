// =============================================================================
// SocraticAI - Socket.IO Client Service
// Connects to the backend Socket.IO server and wires real-time events to stores
// =============================================================================

import { io } from 'socket.io-client'
import toast from 'react-hot-toast'

// ---------------------------------------------------------------------------
// Module-level socket instance (singleton)
// ---------------------------------------------------------------------------
let socket = null
let isInitialised = false

// Store references — set lazily to avoid circular imports
let scoreStore = null
let chatStore  = null
let authStore  = null

// ---------------------------------------------------------------------------
// Connection config
// ---------------------------------------------------------------------------
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000'

const SOCKET_OPTIONS = {
  autoConnect:       false,   // We connect manually after auth
  reconnection:      true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 10,
  timeout:           20000,
  transports:        ['websocket', 'polling'],
}

// ---------------------------------------------------------------------------
// Initialise the singleton socket instance (call once at app boot)
// ---------------------------------------------------------------------------
export function createSocket() {
  if (socket) return socket

  socket = io(SOCKET_URL, SOCKET_OPTIONS)
  return socket
}

// ---------------------------------------------------------------------------
// Connect with a JWT token
// Call this after the user logs in or on app rehydration.
// ---------------------------------------------------------------------------
export function connectSocket(token) {
  if (!socket) createSocket()

  if (!token) {
    console.warn('[Socket] No token — skipping connection.')
    return
  }

  // Attach the token to the handshake auth payload
  socket.auth = { token }

  if (socket.connected) {
    // Already connected — update auth and reconnect to use the new token
    socket.disconnect()
    setTimeout(() => socket.connect(), 100)
  } else {
    socket.connect()
  }
}

// ---------------------------------------------------------------------------
// Disconnect from the server (called on logout)
// ---------------------------------------------------------------------------
export function disconnectSocket() {
  if (socket && socket.connected) {
    socket.disconnect()
  }
}

// ---------------------------------------------------------------------------
// Inject store references (avoids circular imports)
// Call this once from App.jsx after stores are available.
// ---------------------------------------------------------------------------
export function injectStores({ score, chat, auth }) {
  scoreStore = score
  chatStore  = chat
  authStore  = auth
}

// ---------------------------------------------------------------------------
// Join a session room — call after creating or loading a session
// ---------------------------------------------------------------------------
export function joinSessionRoom(sessionId) {
  if (!socket?.connected || !sessionId) return
  socket.emit('client:join-session', { sessionId })
}

// ---------------------------------------------------------------------------
// Leave a session room — call when switching or closing a session
// ---------------------------------------------------------------------------
export function leaveSessionRoom(sessionId) {
  if (!socket?.connected || !sessionId) return
  socket.emit('client:leave-session', { sessionId })
}

// ---------------------------------------------------------------------------
// Emit a copy event (fast-path, avoids an HTTP round-trip)
// ---------------------------------------------------------------------------
export function emitCopyEvent({ sessionId, timeSinceAiResponseMs, copiedLength }) {
  if (!socket?.connected) return
  socket.emit('client:copy-event', { sessionId, timeSinceAiResponseMs, copiedLength })
}

// ---------------------------------------------------------------------------
// Emit a focus / blur event
// ---------------------------------------------------------------------------
export function emitFocusEvent({ sessionId, eventType, durationMs }) {
  if (!socket?.connected) return
  socket.emit('client:focus-event', { sessionId, eventType, durationMs })
}

// ---------------------------------------------------------------------------
// Emit a typing indicator
// ---------------------------------------------------------------------------
export function emitTyping({ sessionId, isTyping }) {
  if (!socket?.connected) return
  socket.emit('client:typing', { sessionId, isTyping })
}

// ---------------------------------------------------------------------------
// Emit blind mode start acknowledgement
// ---------------------------------------------------------------------------
export function emitBlindModeStart({ sessionId, concept }) {
  if (!socket?.connected) return
  socket.emit('client:blind-mode-start', { sessionId, concept })
}

// ---------------------------------------------------------------------------
// Request a fresh score from the server
// ---------------------------------------------------------------------------
export function requestScore() {
  if (!socket?.connected) return
  socket.emit('client:request-score')
}

// ---------------------------------------------------------------------------
// Ping — keep connection alive
// ---------------------------------------------------------------------------
let pingInterval = null

function startPing() {
  stopPing()
  pingInterval = setInterval(() => {
    if (socket?.connected) {
      socket.emit('client:ping')
    }
  }, 30_000)
}

function stopPing() {
  if (pingInterval) {
    clearInterval(pingInterval)
    pingInterval = null
  }
}

// ---------------------------------------------------------------------------
// Wire all SERVER → CLIENT event handlers
// Call this once after injectStores() is ready.
// ---------------------------------------------------------------------------
export function wireEventHandlers() {
  if (!socket) {
    console.error('[Socket] wireEventHandlers() called before createSocket()')
    return
  }

  if (isInitialised) return
  isInitialised = true

  // ── Connection lifecycle ───────────────────────────────────────────────────

  socket.on('connect', () => {
    console.log(`[Socket] ✅ Connected — socket ID: ${socket.id}`)
    startPing()

    // Re-join the active session room after reconnecting
    const activeSession = chatStore?.getState?.()?.activeSession
    if (activeSession?.id) {
      joinSessionRoom(activeSession.id)
    }
  })

  socket.on('connect_error', (err) => {
    console.warn('[Socket] ❌ Connection error:', err.message)

    // If the error is auth-related, notify the user
    if (err.message?.includes('Authentication')) {
      console.warn('[Socket] Auth failure — token may be expired.')
      window.dispatchEvent(new CustomEvent('socratic:auth-expired'))
    }
  })

  socket.on('disconnect', (reason) => {
    console.warn('[Socket] Disconnected:', reason)
    stopPing()

    if (reason === 'io server disconnect') {
      // The server forced a disconnection — don't auto-reconnect
      console.warn('[Socket] Server forcibly disconnected the socket.')
    }
  })

  socket.on('reconnect', (attemptNumber) => {
    console.log(`[Socket] Reconnected after ${attemptNumber} attempt(s)`)
    // Re-join session room
    const activeSession = chatStore?.getState?.()?.activeSession
    if (activeSession?.id) {
      joinSessionRoom(activeSession.id)
    }
  })

  socket.on('reconnect_error', (err) => {
    console.warn('[Socket] Reconnection error:', err.message)
  })

  socket.on('reconnect_failed', () => {
    console.error('[Socket] All reconnection attempts failed.')
    toast.error('Connection to SocraticAI lost. Please refresh the page.', {
      duration: 0, // Persist until dismissed
      id:       'socket-failed',
    })
  })

  // ── server:pong — heartbeat response ──────────────────────────────────────
  socket.on('server:pong', ({ timestamp }) => {
    const latency = Date.now() - timestamp
    if (import.meta.env.DEV) {
      console.debug(`[Socket] Pong received — latency: ${latency}ms`)
    }
  })

  // ── score:init — full score snapshot on first connect ─────────────────────
  socket.on('score:init', (scoreReport) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] score:init received', scoreReport)
    }
    scoreStore?.getState?.()?.onSocketInit(scoreReport)
  })

  // ── score:update — real-time score change ──────────────────────────────────
  socket.on('score:update', (scoreReport) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] score:update received', {
        score_reel:          scoreReport.score_reel,
        autonomie_cognitive: scoreReport.autonomie_cognitive,
        assistance_level:    scoreReport.assistance_level,
      })
    }

    const prevLevel = scoreStore?.getState?.()?.assistance_level

    scoreStore?.getState?.()?.onSocketUpdate(scoreReport)

    // Show a toast notification if the assistance level changed
    const newLevel = scoreReport.assistance_level
    if (newLevel !== undefined && prevLevel !== undefined && newLevel !== prevLevel) {
      const info = ASSISTANCE_TOAST_INFO[newLevel]
      if (info) {
        const isUpgrade = newLevel > prevLevel
        if (isUpgrade) {
          toast.success(`📈 Assistance upgraded: ${info.label}`, {
            duration: 4000,
            id:       'assistance-change',
          })
        } else {
          toast(`📉 Assistance downgraded: ${info.label}`, {
            icon:     info.icon,
            duration: 5000,
            id:       'assistance-change',
            style: {
              borderColor: info.color + '40',
            },
          })
        }
      }
    }
  })

  // ── chat:system — server-generated system message ─────────────────────────
  socket.on('chat:system', (payload) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] chat:system received', payload)
    }
    chatStore?.getState?.()?.onSocketSystemMessage(payload)
  })

  // ── trap:reveal — a planted trap was resolved ──────────────────────────────
  socket.on('trap:reveal', (trapReveal) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] trap:reveal received', trapReveal)
    }

    chatStore?.getState?.()?.onSocketTrapReveal(trapReveal)
    scoreStore?.getState?.()?.onTrapReveal(trapReveal)

    // Show a toast — caught traps get celebration, missed traps get a warning
    if (trapReveal.caught) {
      toast.success('🎯 You caught an AI trap! +20 to Error Detection', {
        duration: 5000,
        id:       `trap-caught-${trapReveal.trapId}`,
      })
    } else {
      toast(`⚠️ You missed a planted error. Check your critical reading!`, {
        icon:     '⚠️',
        duration: 6000,
        id:       `trap-missed-${trapReveal.trapId}`,
        style:    { borderColor: 'rgba(239,68,68,0.4)' },
      })
    }
  })

  // ── blind-mode:trigger — AI detected mastery, trigger blind mode ───────────
  socket.on('blind-mode:trigger', ({ concept, message }) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] blind-mode:trigger received', { concept })
    }

    chatStore?.getState?.()?.onSocketBlindModeTrigger({ concept })

    toast(`🏆 Concept mastered: "${concept}" — Entering Blind Mode!`, {
      icon:     '🙈',
      duration: 5000,
      id:       `blind-mode-${concept}`,
      style:    { borderColor: 'rgba(99,102,241,0.4)' },
    })
  })

  // ── blind-mode:started — server confirmed blind mode start ─────────────────
  socket.on('blind-mode:started', ({ concept, message }) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] blind-mode:started', { concept })
    }
    // The UI already shows blind mode — this is just a confirmation
  })

  // ── assistance:level-change — explicit notification of level change ─────────
  socket.on('assistance:level-change', ({ oldLevel, newLevel, direction, message }) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] assistance:level-change', { oldLevel, newLevel, direction })
    }
    // The score:update handler also fires for this — we avoid double-toasting
    // by relying on the score:update handler above.
  })

  // ── behavior:warning — immediate feedback for a negative behavior ──────────
  socket.on('behavior:warning', ({ type, message, delta }) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] behavior:warning', { type, delta })
    }

    toast(message, {
      icon:     '⚡',
      duration: 4000,
      id:       `behavior-warning-${type}`,
      style:    { borderColor: 'rgba(245,158,11,0.4)' },
    })
  })

  // ── peer:escalation — peer escalation notification ────────────────────────
  socket.on('peer:escalation', (data) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] peer:escalation received', data)
    }
    // Handled by chatStore via the API response — socket is supplementary here
  })

  // ── session:joined — server confirmed joining the session room ─────────────
  socket.on('session:joined', (sessionState) => {
    if (import.meta.env.DEV) {
      console.debug('[Socket] session:joined', sessionState)
    }
    chatStore?.getState?.()?.onSocketSessionJoined(sessionState)
  })

  // ── session:typing — another user is typing (teacher dashboard use case) ───
  socket.on('session:typing', ({ name, isTyping }) => {
    // Not used in student view — reserved for teacher dashboard
    if (import.meta.env.DEV && isTyping) {
      console.debug(`[Socket] ${name} is typing...`)
    }
  })

  // ── error:session — session-level error ────────────────────────────────────
  socket.on('error:session', ({ message }) => {
    console.error('[Socket] Session error:', message)
    toast.error(message, { duration: 4000 })
  })

  // ── error:generic — generic server-side error ─────────────────────────────
  socket.on('error:generic', ({ message }) => {
    console.error('[Socket] Generic error:', message)
  })

  console.log('[Socket] ✅ Event handlers wired.')
}

// ---------------------------------------------------------------------------
// Assistance level info for toast messages
// ---------------------------------------------------------------------------
const ASSISTANCE_TOAST_INFO = {
  3: { label: 'Full Assistance',      icon: '🟢', color: '#10b981' },
  2: { label: 'Pseudocode Only',      icon: '🟡', color: '#f59e0b' },
  1: { label: 'Documentation Guide',  icon: '🟠', color: '#f97316' },
  0: { label: 'Socratic Mode',        icon: '🔴', color: '#ef4444' },
}

// ---------------------------------------------------------------------------
// Get the raw socket instance (for advanced use — prefer the helpers above)
// ---------------------------------------------------------------------------
export function getSocket() {
  return socket
}

// ---------------------------------------------------------------------------
// Check if the socket is currently connected
// ---------------------------------------------------------------------------
export function isConnected() {
  return socket?.connected ?? false
}

// ---------------------------------------------------------------------------
// Get connection diagnostics (for debug panel / health check)
// ---------------------------------------------------------------------------
export function getSocketDiagnostics() {
  return {
    connected:      socket?.connected    ?? false,
    id:             socket?.id           ?? null,
    transport:      socket?.io?.engine?.transport?.name ?? null,
    url:            SOCKET_URL,
    isInitialised,
  }
}

// ---------------------------------------------------------------------------
// Listen to global auth-expired events (fired by api.js interceptor)
// and disconnect the socket when they occur.
// ---------------------------------------------------------------------------
window.addEventListener('socratic:auth-expired', () => {
  disconnectSocket()
})
