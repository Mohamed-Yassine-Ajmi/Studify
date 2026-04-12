// =============================================================================
// SocraticAI - Chat Page
// Full chat interface with: Rubber Duck gate, ELI5 gate, Blind Mode,
// Peer Escalation, Trap indicators, real-time score updates, markdown rendering
// =============================================================================

import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Send,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Users,
  Zap,
  Target,
  Brain,
  RefreshCw,
  Plus,
  ChevronDown,
  Loader2,
  Copy,
  Shield,
  MessageSquare,
  Lightbulb,
  BookOpen,
  HelpCircle,
  Star,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import useChatStore, { GATE_STATE, MESSAGE_TYPES } from '../store/chatStore'
import useScoreStore, { ASSISTANCE_INFO, scoreToColor } from '../store/scoreStore'
import useAuthStore from '../store/authStore'
import {
  joinSessionRoom,
  leaveSessionRoom,
  emitCopyEvent,
  emitFocusEvent,
  emitBlindModeStart,
} from '../services/socket'

// =============================================================================
// Utility: render markdown-like content without a heavy dependency
// Handles **bold**, *italic*, `code`, ```blocks```, > blockquote, # headings, lists
// =============================================================================
function renderMarkdown(text) {
  if (!text) return ''

  // Escape HTML first
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  // Fenced code blocks (```...```)
  html = html.replace(/```[\w]*\n?([\s\S]*?)```/g, (_, code) =>
    `<pre><code>${code.trim()}</code></pre>`
  )

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>')

  // Bold (**text**)
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')

  // Italic (*text*)
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>')

  // Headings
  html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>')
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>')
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>')
  html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>')

  // Blockquote
  html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>')

  // Unordered lists
  html = html.replace(/^[-*] (.+)$/gm, '<li>$1</li>')
  html = html.replace(/(<li>.*<\/li>\n?)+/g, (match) => `<ul>${match}</ul>`)

  // Ordered lists
  html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>')

  // Horizontal rule
  html = html.replace(/^---$/gm, '<hr/>')

  // Line breaks → paragraphs
  html = html
    .split('\n\n')
    .map(block => {
      const trimmed = block.trim()
      if (!trimmed) return ''
      if (trimmed.startsWith('<')) return trimmed
      return `<p>${trimmed.replace(/\n/g, '<br/>')}</p>`
    })
    .join('\n')

  return html
}

// =============================================================================
// TypingIndicator — animated dots shown while AI is responding
// =============================================================================
function TypingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="flex items-start gap-3 max-w-[85%]"
    >
      {/* AI Avatar */}
      <div className="w-7 h-7 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Brain size={13} className="text-primary-300" />
      </div>

      <div className="message-ai flex items-center gap-1 py-3 px-4">
        <span className="typing-dot-1" />
        <span className="typing-dot-2" />
        <span className="typing-dot-3" />
      </div>
    </motion.div>
  )
}

// =============================================================================
// MessageBubble — renders a single message with correct styling per type
// =============================================================================
function MessageBubble({ message, onCopy, aiResponseTimestamp }) {
  const { role, content, type, meta, timestamp } = message
  const isUser = role === 'user'
  const isAI   = role === 'assistant'

  // Determine bubble class from message type
  const bubbleClass = (() => {
    if (type === MESSAGE_TYPES.RUBBER_DUCK)   return 'message-rubber-duck'
    if (type === MESSAGE_TYPES.ELI5_GATE)     return 'message-user'
    if (type === MESSAGE_TYPES.ELI5_FEEDBACK) return 'message-eli5'
    if (type === MESSAGE_TYPES.TRAP)          return 'message-trap'
    if (type === MESSAGE_TYPES.TRAP_REVEAL)   return 'message-trap-reveal'
    if (type === MESSAGE_TYPES.SYSTEM)        return 'message-system'
    if (type === MESSAGE_TYPES.PEER_ESCALATION) return 'w-full'
    if (type === MESSAGE_TYPES.BLIND_MODE)    return 'message-user'
    if (type === MESSAGE_TYPES.BLIND_MODE_FEED) return 'w-full'
    return isUser ? 'message-user' : 'message-ai'
  })()

  const isFullWidth = [
    MESSAGE_TYPES.TRAP_REVEAL,
    MESSAGE_TYPES.ELI5_FEEDBACK,
    MESSAGE_TYPES.SYSTEM,
    MESSAGE_TYPES.PEER_ESCALATION,
    MESSAGE_TYPES.BLIND_MODE_FEED,
  ].includes(type)

  // Format timestamp
  const timeStr = timestamp
    ? new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : ''

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`flex ${isUser && !isFullWidth ? 'justify-end' : 'justify-start'} w-full`}
    >
      <div className={`flex flex-col gap-1 ${isFullWidth ? 'w-full' : ''}`}>
        {/* AI avatar — shown for AI messages */}
        {isAI && !isFullWidth && (
          <div className="flex items-start gap-2">
            <div className="w-7 h-7 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Brain size={13} className="text-primary-300" />
            </div>
            <div className={`${bubbleClass} group relative`}>
              {/* Trap indicator badge */}
              {type === MESSAGE_TYPES.TRAP && (
                <div className="flex items-center gap-1.5 mb-2 pb-2 border-b border-warning/20">
                  <Shield size={11} className="text-warning" />
                  <span className="text-[10px] text-warning font-medium">
                    Read carefully — stay critical 👁
                  </span>
                </div>
              )}

              <div
                className="prose-dark"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
              />

              {/* Copy button */}
              <button
                onClick={() => onCopy(content, aiResponseTimestamp)}
                className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity btn-icon btn-ghost p-1"
                title="Copy text"
              >
                <Copy size={11} className="text-text-faint" />
              </button>

              {/* Assistance level watermark */}
              {meta?.assistanceLevel !== undefined && (
                <div className="mt-2 pt-2 border-t border-surface-border/30 flex items-center gap-1">
                  <span className="text-[10px] text-text-faint">
                    {ASSISTANCE_INFO[meta.assistanceLevel]?.icon}{' '}
                    {ASSISTANCE_INFO[meta.assistanceLevel]?.label}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Full-width messages */}
        {isFullWidth && (
          <div className={bubbleClass}>
            <div
              className="prose-dark"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
            />
          </div>
        )}

        {/* User message */}
        {isUser && !isFullWidth && (
          <div className={bubbleClass}>
            {type === MESSAGE_TYPES.RUBBER_DUCK && (
              <div className="flex items-center gap-1.5 mb-2 pb-2 border-b border-info/20">
                <span className="text-[10px] text-info font-semibold flex items-center gap-1">
                  🦆 Pre-thinking submitted
                </span>
              </div>
            )}
            {type === MESSAGE_TYPES.ELI5_GATE && (
              <div className="flex items-center gap-1.5 mb-2 pb-2 border-b border-primary/20">
                <span className="text-[10px] text-primary-300 font-semibold flex items-center gap-1">
                  📝 ELI5 Summary
                  {meta?.score !== undefined && (
                    <span className="ml-1 px-1 rounded bg-primary/10 text-primary-300">
                      {meta.score}/100
                    </span>
                  )}
                </span>
              </div>
            )}
            <div
              className="prose-dark"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
            />

            {/* Lazy question warning */}
            {meta?.isLazyQuestion && (
              <div className="mt-2 pt-1.5 border-t border-warning/20 flex items-center gap-1">
                <AlertTriangle size={10} className="text-warning" />
                <span className="text-[10px] text-warning">
                  Low question quality detected — try being more specific.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Timestamp */}
        {timeStr && (
          <span className={`text-[10px] text-text-faint ${isUser ? 'text-right' : 'pl-9'}`}>
            {timeStr}
          </span>
        )}
      </div>
    </motion.div>
  )
}

// =============================================================================
// RubberDuckModal — pre-thinking gate before sending a message
// =============================================================================
function RubberDuckModal() {
  const {
    rubberDuck,
    updateRubberDuck,
    submitRubberDuck,
    dismissRubberDuck,
  } = useChatStore()

  const triedRef    = useRef(null)
  const submitToast = useRef(null)

  // Auto-focus the first field
  useEffect(() => {
    if (rubberDuck.active) {
      setTimeout(() => triedRef.current?.focus(), 100)
    }
  }, [rubberDuck.active])

  if (!rubberDuck.active) return null

  const canSubmit =
    rubberDuck.tried.trim().length >= 10 &&
    rubberDuck.whyFailed.trim().length >= 10 &&
    !rubberDuck.isSubmitting

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return

    submitToast.current = toast.loading('Analysing your pre-thinking…', { id: 'rubber-duck-submit' })
    const result = await submitRubberDuck()

    toast.dismiss('rubber-duck-submit')
    if (result.success) {
      toast.success('Pre-thinking submitted! Question sent.', { duration: 3000 })
    } else {
      toast.error(result.error || 'Submission failed.')
    }
  }

  return (
    <AnimatePresence>
      {rubberDuck.active && (
        <>
          {/* Backdrop */}
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={dismissRubberDuck}
          />

          {/* Modal */}
          <motion.div
            className="modal-center p-6"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          >
            {/* Header */}
            <div className="flex items-start gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-info/10 border border-info/20 flex items-center justify-center flex-shrink-0">
                <span className="text-xl">🦆</span>
              </div>
              <div className="flex-1">
                <h2 className="text-base font-bold text-text mb-0.5">
                  Rubber Duck Pre-thinking
                </h2>
                <p className="text-xs text-text-muted leading-relaxed">
                  Before the AI helps you, tell me what you've already tried.
                  This builds your diagnostic thinking — and often solves the problem itself.
                </p>
              </div>
              <button
                onClick={dismissRubberDuck}
                className="btn-icon btn-ghost p-1 text-text-faint flex-shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {/* Pending message preview */}
            <div className="mb-4 p-3 rounded-lg bg-surface-muted border border-surface-border text-xs text-text-muted">
              <span className="text-text-faint block mb-1">Your question:</span>
              <span className="text-text italic line-clamp-2">
                "{rubberDuck.pendingMessage}"
              </span>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {/* Field 1: What I tried */}
              <div>
                <label className="block text-xs font-semibold text-text-muted uppercase tracking-wider mb-1.5">
                  What have you already tried?
                  <span className="text-danger ml-1">*</span>
                </label>
                <textarea
                  ref={triedRef}
                  value={rubberDuck.tried}
                  onChange={e => updateRubberDuck('tried', e.target.value)}
                  placeholder="I tried using a for-loop to iterate over the array, but it only returned the first element. I also tried map() but got undefined…"
                  className="textarea w-full text-sm min-h-[90px]"
                  disabled={rubberDuck.isSubmitting}
                />
                <p className="text-[10px] text-text-faint mt-1">
                  Min. 10 characters · {rubberDuck.tried.length} typed
                </p>
              </div>

              {/* Field 2: Why I think it failed */}
              <div>
                <label className="block text-xs font-semibold text-text-muted uppercase tracking-wider mb-1.5">
                  Why do you think it failed?
                  <span className="text-danger ml-1">*</span>
                </label>
                <textarea
                  value={rubberDuck.whyFailed}
                  onChange={e => updateRubberDuck('whyFailed', e.target.value)}
                  placeholder="I think it fails because the function returns early before processing the rest. Maybe the condition on line 3 is incorrect because…"
                  className="textarea w-full text-sm min-h-[90px]"
                  disabled={rubberDuck.isSubmitting}
                />
                <p className="text-[10px] text-text-faint mt-1">
                  Min. 10 characters · {rubberDuck.whyFailed.length} typed
                </p>
              </div>

              {/* Tip */}
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-primary/5 border border-primary/15 text-xs text-text-muted">
                <Lightbulb size={13} className="text-primary-400 flex-shrink-0 mt-0.5" />
                <span>
                  <strong className="text-primary-300">Pro tip:</strong> Describing your failure
                  precisely often reveals the solution before the AI responds.
                  The more specific, the higher your pre-thinking score.
                </span>
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={dismissRubberDuck}
                  disabled={rubberDuck.isSubmitting}
                  className="btn btn-secondary flex-1 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="btn btn-primary flex-1 text-sm"
                >
                  {rubberDuck.isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" />
                      Analysing…
                    </span>
                  ) : (
                    <>
                      <Send size={14} />
                      Submit & Ask
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// =============================================================================
// ELI5Gate — locks the input and asks for a 1-sentence summary
// =============================================================================
function ELI5Gate() {
  const {
    eli5,
    submitELI5,
    skipELI5Gate,
  } = useChatStore()

  const [summary, setSummary] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    if (eli5.active) {
      setSummary('')
      setTimeout(() => inputRef.current?.focus(), 150)
    }
  }, [eli5.active])

  if (!eli5.active) return null

  const canSubmit = summary.trim().length >= 10 && !eli5.isSubmitting

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return

    const loadingId = toast.loading('Evaluating your summary…', { id: 'eli5-submit' })
    const result    = await submitELI5(summary.trim())
    toast.dismiss('eli5-submit')

    if (result.success) {
      const score = result.data.evaluation?.score ?? 0
      if (score >= 80) {
        toast.success(`Excellent summary! Score: ${score}/100 🌟`, { duration: 4000 })
      } else if (score >= 60) {
        toast.success(`Good summary! Score: ${score}/100 ✅`, { duration: 3000 })
      } else {
        toast(`Summary scored ${score}/100 — try to include the "why" next time.`, {
          icon: '📝',
          duration: 4000,
        })
      }
    } else {
      toast.error(result.error || 'Submission failed.')
    }
  }

  // Show a short snippet of the AI message for context
  const aiSnippet = eli5.aiContent?.slice(0, 200) + (eli5.aiContent?.length > 200 ? '…' : '')

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="eli5-gate-container border border-primary/40 rounded-xl p-4 mx-1"
    >
      <div className="eli5-gate-overlay rounded-xl" />

      {/* Header */}
      <div className="flex items-start gap-2.5 mb-3">
        <div className="w-8 h-8 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center flex-shrink-0">
          <Lock size={14} className="text-primary-300" />
        </div>
        <div>
          <p className="text-sm font-bold text-primary-200">ELI5 Gate — Chat Locked</p>
          <p className="text-xs text-text-muted leading-relaxed mt-0.5">
            Summarise the explanation above in <strong>one sentence</strong> in your own words
            to unlock the next prompt. This proves you understood it, not just read it.
          </p>
        </div>
      </div>

      {/* AI content snippet */}
      <div className="mb-3 p-2.5 rounded-lg bg-surface-muted border border-surface-border text-xs text-text-muted leading-relaxed">
        <span className="text-[10px] text-text-faint block mb-1 uppercase tracking-wider font-medium">
          What you need to summarise:
        </span>
        <span className="line-clamp-3">{aiSnippet}</span>
      </div>

      {/* Summary input */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <div className="relative">
          <textarea
            ref={inputRef}
            value={summary}
            onChange={e => setSummary(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (canSubmit) handleSubmit(e)
              }
            }}
            placeholder="In my own words: the key idea is that… because…"
            disabled={eli5.isSubmitting}
            className="textarea w-full text-sm min-h-[64px] border-primary/30 focus:border-primary"
            rows={2}
          />
          <div className="absolute bottom-2 right-2 text-[10px] text-text-faint pointer-events-none">
            {summary.length} / 500
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={!canSubmit}
            className="btn btn-primary flex-1 text-sm py-2"
          >
            {eli5.isSubmitting ? (
              <span className="flex items-center gap-1.5">
                <Loader2 size={13} className="animate-spin" />
                Evaluating…
              </span>
            ) : (
              <>
                <Unlock size={13} />
                Submit & Unlock
              </>
            )}
          </button>

          {/* Skip — available but penalised */}
          <button
            type="button"
            onClick={() => {
              toast('Gate skipped. This will not count toward your ELI5 score.', {
                icon: '⚠️',
                duration: 3000,
              })
              skipELI5Gate()
            }}
            className="btn btn-ghost text-xs text-text-faint px-3 py-2"
            title="Skip (penalised)"
          >
            Skip
          </button>
        </div>
      </form>

      {/* Keyboard hint */}
      <p className="text-[10px] text-text-faint text-center mt-2">
        Press <kbd className="px-1 py-0.5 rounded border border-surface-border text-[9px]">Enter</kbd> to submit
      </p>
    </motion.div>
  )
}

// =============================================================================
// BlindModeOverlay — blurs the conversation and shows an answer textarea
// =============================================================================
function BlindModeOverlay() {
  const {
    blindMode,
    updateBlindModeAnswer,
    submitBlindMode,
    exitBlindMode,
    activeSession,
  } = useChatStore()

  const textareaRef = useRef(null)

  useEffect(() => {
    if (blindMode.active) {
      // Notify the socket that blind mode has started
      if (activeSession?.id && blindMode.concept) {
        emitBlindModeStart({ sessionId: activeSession.id, concept: blindMode.concept })
      }
      setTimeout(() => textareaRef.current?.focus(), 300)
    }
  }, [blindMode.active]) // eslint-disable-line

  if (!blindMode.active) return null

  const canSubmit =
    blindMode.answer.trim().length >= 20 && !blindMode.isSubmitting

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return

    const loadingId = toast.loading('Evaluating your recall…', { id: 'blind-submit' })
    const result    = await submitBlindMode()
    toast.dismiss('blind-submit')

    if (result.success) {
      if (result.data.passed) {
        toast.success(`🏆 Passed! Score: ${result.data.evaluation.score}/100 — Excellent recall!`, {
          duration: 5000,
        })
      } else {
        toast(`Score: ${result.data.evaluation.score}/100 — Keep practising this concept.`, {
          icon: '📚',
          duration: 5000,
        })
      }
    } else {
      toast.error(result.error || 'Submission failed.')
    }
  }

  return (
    <AnimatePresence>
      {blindMode.active && (
        <motion.div
          className="blind-mode-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4 }}
        >
          {/* Scanline effect */}
          <div className="blind-mode-scanline" />

          {/* Content */}
          <div className="relative w-full max-w-lg mx-auto flex flex-col items-center gap-5">
            {/* Icon + Title */}
            <div className="text-center">
              <div className="text-5xl mb-3">🙈</div>
              <h2 className="text-xl font-bold text-text mb-1">Blind Mode Active</h2>
              <p className="text-sm text-text-muted leading-relaxed">
                The conversation is hidden. Prove you understood{' '}
                <strong className="text-primary-300">{blindMode.concept}</strong>{' '}
                by writing from memory.
              </p>
            </div>

            {/* Instructions */}
            <div className="w-full grid grid-cols-3 gap-2 text-center">
              {[
                { icon: Brain,    label: 'No peeking',   desc: 'Chat is blurred' },
                { icon: Star,     label: 'From memory',  desc: 'Write it yourself' },
                { icon: CheckCircle, label: 'Honest attempt', desc: 'Builds real recall' },
              ].map(item => (
                <div
                  key={item.label}
                  className="p-2 rounded-lg bg-surface/60 border border-surface-border/50"
                >
                  <item.icon size={16} className="text-primary-300 mx-auto mb-1" />
                  <p className="text-[11px] font-semibold text-text">{item.label}</p>
                  <p className="text-[10px] text-text-faint">{item.desc}</p>
                </div>
              ))}
            </div>

            {/* Answer textarea */}
            <form onSubmit={handleSubmit} className="w-full flex flex-col gap-3">
              <textarea
                ref={textareaRef}
                value={blindMode.answer}
                onChange={e => updateBlindModeAnswer(e.target.value)}
                placeholder={`Explain ${blindMode.concept} in your own words. Include the key idea, why it works the way it does, and an example…`}
                disabled={blindMode.isSubmitting}
                rows={5}
                className="textarea w-full text-sm resize-none"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    toast('Blind mode exited without submitting.', { icon: '⚠️' })
                    exitBlindMode()
                  }}
                  className="btn btn-secondary text-sm px-4"
                  disabled={blindMode.isSubmitting}
                >
                  Exit
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="btn btn-primary flex-1 text-sm"
                >
                  {blindMode.isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" />
                      Evaluating recall…
                    </span>
                  ) : (
                    <>
                      <CheckCircle size={14} />
                      Submit Answer
                    </>
                  )}
                </button>
              </div>

              <p className="text-[10px] text-text-faint text-center">
                Min. 20 characters required · {blindMode.answer.length} typed
              </p>
            </form>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// =============================================================================
// PeerEscalationBanner — shown when the student is stuck in a loop
// =============================================================================
function PeerEscalationBanner() {
  const { peerEscalation, confirmPeerEscalation, dismissPeerEscalation } = useChatStore()

  if (!peerEscalation.available || peerEscalation.dismissed) return null

  const minutesStuck = peerEscalation.stuckForMs
    ? Math.round(peerEscalation.stuckForMs / 60000)
    : 10

  async function handleConfirm() {
    const result = await confirmPeerEscalation()
    if (result.success) {
      toast.success('Peer ping sent anonymously! +5 to autonomy score. 📤', { duration: 4000 })
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="peer-escalation-banner mx-4 mb-2"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-info/10 border border-info/20 flex items-center justify-center flex-shrink-0">
          <Users size={15} className="text-info" />
        </div>

        <div className="flex-1">
          <p className="text-sm font-semibold text-text mb-0.5">
            🔄 You've been stuck for {minutesStuck}+ minutes
          </p>
          {peerEscalation.suggestion?.anonymousSummary && (
            <p className="text-xs text-text-muted mb-2 leading-relaxed">
              {peerEscalation.suggestion.anonymousSummary}
            </p>
          )}
          <p className="text-xs text-info">
            Want us to anonymously ping a classmate who recently mastered this topic?
          </p>
        </div>

        <button
          onClick={dismissPeerEscalation}
          className="btn-icon btn-ghost p-1 text-text-faint flex-shrink-0"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex gap-2 mt-3">
        <button
          onClick={dismissPeerEscalation}
          className="btn btn-ghost text-xs px-3 py-1.5"
        >
          Stay solo
        </button>
        <button
          onClick={handleConfirm}
          disabled={peerEscalation.isConfirming}
          className="btn btn-secondary text-xs px-3 py-1.5 border-info/30 text-info hover:bg-info/10"
        >
          {peerEscalation.isConfirming ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <>
              <Users size={12} />
              Ping a peer anonymously
            </>
          )}
        </button>
      </div>
    </motion.div>
  )
}

// =============================================================================
// StuckLoopWarning — subtle banner when the AI detects a stuck loop
// =============================================================================
function StuckLoopWarning({ concept }) {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed || !concept) return null

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="mx-4 mb-2 flex items-center gap-2 px-3 py-2 rounded-lg bg-warning/5 border border-warning/20 text-xs"
    >
      <RefreshCw size={12} className="text-warning flex-shrink-0" />
      <span className="text-warning flex-1">
        You seem to be circling on <strong>{concept}</strong>.
        Try approaching it from a completely different angle.
      </span>
      <button
        onClick={() => setDismissed(true)}
        className="text-text-faint hover:text-text-muted"
      >
        <X size={12} />
      </button>
    </motion.div>
  )
}

// =============================================================================
// TrapNotification — floating notification when a trap is resolved
// =============================================================================
function TrapNotification({ trapReveals, onDismiss }) {
  if (!trapReveals || trapReveals.length === 0) return null

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
      <AnimatePresence>
        {trapReveals.slice(0, 3).map(trap => (
          <motion.div
            key={trap.id}
            initial={{ opacity: 0, x: 60, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 60, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className={`rounded-xl border p-3 shadow-card-hover text-sm ${
              trap.caught
                ? 'bg-success/10 border-success/30'
                : 'bg-danger/10 border-danger/30'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <span className="text-lg flex-shrink-0">
                {trap.caught ? '🎯' : '⚠️'}
              </span>
              <div className="flex-1">
                <p className={`font-semibold text-xs mb-1 ${
                  trap.caught ? 'text-success' : 'text-danger'
                }`}>
                  {trap.caught ? 'AI Trap Caught!' : 'AI Trap Missed'}
                </p>
                {trap.description && (
                  <p className="text-[11px] text-text-muted leading-relaxed mb-1">
                    Error: {trap.description}
                  </p>
                )}
                {trap.correction && (
                  <p className="text-[11px] text-success leading-relaxed">
                    ✓ {trap.correction}
                  </p>
                )}
              </div>
              <button
                onClick={() => onDismiss(trap.id)}
                className="text-text-faint hover:text-text flex-shrink-0"
              >
                <X size={13} />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

// =============================================================================
// InputArea — the main chat input with send logic and rubber duck gate
// =============================================================================
function InputArea({ sessionId }) {
  const {
    gateState,
    isSending,
    sendError,
    sendMessage,
    openRubberDuck,
    shouldShowRubberDuck,
    activeSession,
    clearSendError,
  } = useChatStore()

  const { assistance_level } = useScoreStore()

  const [input, setInput] = useState('')
  const textareaRef       = useRef(null)

  const isLocked    = gateState === GATE_STATE.LOCKED
  const isBlind     = gateState === GATE_STATE.BLIND_MODE
  const isDuckOpen  = gateState === GATE_STATE.RUBBER_DUCK
  const inputLocked = isLocked || isBlind || isDuckOpen || isSending

  // Clear send error when user types
  useEffect(() => {
    if (input && sendError) clearSendError()
  }, [input]) // eslint-disable-line

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'
  }, [input])

  const assistanceInfo = ASSISTANCE_INFO[assistance_level ?? 3]

  async function handleSend() {
    const trimmed = input.trim()
    if (!trimmed || inputLocked) return

    // Check if rubber duck gate should fire
    // (session has > 1 messages and gate is idle)
    if (shouldShowRubberDuck()) {
      openRubberDuck(trimmed)
      setInput('')
      return
    }

    setInput('')

    const result = await sendMessage(trimmed)
    if (!result.success) {
      toast.error(result.error || 'Failed to send message.')
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  // Placeholder text changes based on gate state
  const placeholder = (() => {
    if (isLocked)   return '🔒 Complete the ELI5 gate above to continue…'
    if (isBlind)    return '🙈 Blind mode active — write your answer above…'
    if (isDuckOpen) return '🦆 Complete the pre-thinking modal…'
    if (isSending)  return 'Waiting for SocraticAI…'
    if (assistance_level === 0) return 'Ask a question — I will respond with questions only (Socratic Mode)…'
    if (assistance_level === 1) return 'Ask a question — I will guide you to documentation and search terms…'
    if (assistance_level === 2) return 'Ask a question — I will give you pseudocode and structural hints…'
    return 'Ask a question, share your thinking, or describe what you\'re stuck on…'
  })()

  return (
    <div className="chat-input-area">
      {/* ELI5 gate — shown above the input when locked */}
      <AnimatePresence>
        {isLocked && (
          <div className="mb-3">
            <ELI5Gate />
          </div>
        )}
      </AnimatePresence>

      {/* Send error */}
      <AnimatePresence>
        {sendError && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="alert alert-danger text-xs mb-2 py-2"
          >
            {sendError}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input box */}
      <div
        className={`relative flex items-end gap-2 rounded-xl border p-2 transition-all duration-200 ${
          inputLocked
            ? 'border-surface-border bg-surface-muted opacity-60'
            : 'border-surface-border bg-surface-muted focus-within:border-primary/40 focus-within:bg-surface'
        }`}
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={inputLocked}
          rows={1}
          className="flex-1 bg-transparent border-0 text-text text-sm placeholder-text-faint resize-none focus:outline-none py-1 px-1 max-h-40 scrollbar-thin"
          style={{ lineHeight: '1.5' }}
        />

        {/* Send button */}
        <button
          onClick={handleSend}
          disabled={!input.trim() || inputLocked}
          className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-150 mb-0.5"
          style={{
            background: input.trim() && !inputLocked
              ? 'linear-gradient(135deg, #6366f1, #4f46e5)'
              : 'rgba(42,42,64,0.6)',
            boxShadow: input.trim() && !inputLocked
              ? '0 0 12px rgba(99,102,241,0.4)'
              : 'none',
          }}
        >
          {isSending
            ? <Loader2 size={14} className="animate-spin text-white" />
            : <Send size={14} className={input.trim() && !inputLocked ? 'text-white' : 'text-text-faint'} />
          }
        </button>
      </div>

      {/* Bottom status bar */}
      <div className="flex items-center justify-between mt-2 px-1">
        <div className="flex items-center gap-3">
          {/* Assistance level indicator */}
          <div
            className="flex items-center gap-1 text-[10px]"
            style={{ color: assistanceInfo?.color || '#10b981' }}
          >
            <span>{assistanceInfo?.icon}</span>
            <span className="hidden sm:inline font-medium">{assistanceInfo?.label}</span>
          </div>

          {/* Gate state indicator */}
          {isLocked && (
            <div className="flex items-center gap-1 text-[10px] text-primary-300">
              <Lock size={10} />
              <span>ELI5 Gate active</span>
            </div>
          )}
          {isBlind && (
            <div className="flex items-center gap-1 text-[10px] text-warning">
              <EyeOff size={10} />
              <span>Blind Mode active</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-[10px] text-text-faint">
          <span>
            <kbd className="px-1 py-0.5 rounded border border-surface-border">↵</kbd> send
          </span>
          <span>
            <kbd className="px-1 py-0.5 rounded border border-surface-border">⇧↵</kbd> newline
          </span>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// SessionCreator — shown when no active session exists
// =============================================================================
function SessionCreator() {
  const { createSession, isCreatingSession } = useChatStore()
  const [topic, setTopic] = useState('')

  const SUGGESTED_TOPICS = [
    'Recursion in Python',
    'Big-O Complexity',
    'React Hooks',
    'SQL JOIN operations',
    'Binary Trees',
    'REST API design',
    'Closures in JavaScript',
    'Database normalisation',
  ]

  async function handleCreate(selectedTopic) {
    const t = selectedTopic || topic.trim() || 'General'
    const result = await createSession(t)
    if (!result.success) {
      toast.error(result.error || 'Could not create session.')
    } else {
      toast.success(`Session started: ${t} 🧠`)
    }
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
      {/* Icon */}
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className="w-16 h-16 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center mb-6"
      >
        <Brain size={32} className="text-primary-300" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <h2 className="text-2xl font-bold text-text mb-2">
          Start a Socratic Session
        </h2>
        <p className="text-text-muted text-sm leading-relaxed mb-8 max-w-md">
          Choose a topic or enter your own. The AI will adapt its assistance level
          based on your cognitive autonomy score in real time.
        </p>

        {/* Topic input */}
        <div className="flex gap-2 mb-6 max-w-md mx-auto">
          <input
            type="text"
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="Enter a topic (e.g. Recursion, SQL JOINs…)"
            className="input flex-1 text-sm"
            onKeyDown={e => e.key === 'Enter' && handleCreate()}
          />
          <button
            onClick={() => handleCreate()}
            disabled={isCreatingSession}
            className="btn btn-primary px-5"
          >
            {isCreatingSession
              ? <Loader2 size={15} className="animate-spin" />
              : <Plus size={15} />
            }
          </button>
        </div>

        {/* Suggested topics */}
        <div className="max-w-lg mx-auto">
          <p className="text-xs text-text-faint mb-3 uppercase tracking-wider">
            Or pick a topic:
          </p>
          <div className="flex flex-wrap gap-2 justify-center">
            {SUGGESTED_TOPICS.map(t => (
              <button
                key={t}
                onClick={() => handleCreate(t)}
                disabled={isCreatingSession}
                className="btn btn-secondary text-xs px-3 py-1.5"
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Feature highlights */}
        <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto">
          {[
            { icon: '🦆', label: 'Rubber Duck Gate', desc: 'Pre-think before asking' },
            { icon: '📝', label: 'ELI5 Gate',         desc: 'Summarise to unlock' },
            { icon: '🎯', label: 'AI Traps',          desc: 'Catch planted errors' },
            { icon: '🙈', label: 'Blind Mode',        desc: 'Write from memory' },
          ].map(f => (
            <div
              key={f.label}
              className="p-3 rounded-xl bg-surface border border-surface-border text-center"
            >
              <div className="text-2xl mb-1">{f.icon}</div>
              <p className="text-xs font-semibold text-text">{f.label}</p>
              <p className="text-[10px] text-text-muted mt-0.5">{f.desc}</p>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  )
}

// =============================================================================
// SessionHeader — shows topic, message count, mastered concepts
// =============================================================================
function SessionHeader({ session, onNewSession }) {
  const { trapStats } = useChatStore()

  if (!session) return null

  return (
    <div className="flex items-center gap-3 px-5 py-3 border-b border-surface-border flex-shrink-0">
      {/* Topic */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <MessageSquare size={14} className="text-text-faint flex-shrink-0" />
          <span className="text-sm font-semibold text-text truncate">{session.topic}</span>
          {/* Status dot */}
          <span
            className="w-1.5 h-1.5 rounded-full flex-shrink-0"
            style={{
              backgroundColor:
                session.status === 'active'   ? '#10b981' :
                session.status === 'stuck'    ? '#f59e0b' :
                session.status === 'mastered' ? '#6366f1' : '#475569',
            }}
          />
        </div>
        {/* Mastered concepts */}
        {session.masteredConcepts?.length > 0 && (
          <div className="flex items-center gap-1 mt-0.5">
            <Star size={10} className="text-success" />
            <span className="text-[10px] text-success">
              Mastered: {session.masteredConcepts.join(', ')}
            </span>
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="hidden sm:flex items-center gap-3 text-xs">
        {/* Message count */}
        <div className="flex items-center gap-1 text-text-faint">
          <MessageSquare size={11} />
          <span>{session.messageCount || 0}</span>
        </div>

        {/* Trap stats */}
        {trapStats.total > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-success font-medium">🎯 {trapStats.caught}</span>
            <span className="text-text-faint">/</span>
            <span className="text-text-faint">{trapStats.total} traps</span>
          </div>
        )}
      </div>

      {/* New session button */}
      <button
        onClick={onNewSession}
        className="btn btn-ghost btn-sm text-text-faint hover:text-text"
        title="New session"
      >
        <Plus size={14} />
        <span className="hidden sm:inline">New</span>
      </button>
    </div>
  )
}

// =============================================================================
// Main Chat Page
// =============================================================================
export default function ChatPage() {
  const {
    activeSession,
    messages,
    isLoadingHistory,
    isCreatingSession,
    isSending,
    gateState,
    blindMode,
    peerEscalation,
    stuckLoop,
    pendingTrapReveals,
    dismissTrapReveal,
    createSession,
    closeSession,
    displayMessages,
    isTyping,
  } = useChatStore()

  const { score_reel, autonomie_cognitive, assistance_level } = useScoreStore()
  const { user } = useAuthStore()

  const messagesEndRef  = useRef(null)
  const containerRef    = useRef(null)
  const aiTimestampRef  = useRef(null)  // tracks when the last AI message appeared

  // ── Scroll to bottom when messages change ──────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isSending])

  // ── Join socket session room when active session changes ───────────────────
  useEffect(() => {
    if (activeSession?.id) {
      joinSessionRoom(activeSession.id)
    }
    return () => {
      if (activeSession?.id) leaveSessionRoom(activeSession.id)
    }
  }, [activeSession?.id])

  // ── Track AI message timestamps for slow-read bonus ───────────────────────
  useEffect(() => {
    const lastMsg = messages[messages.length - 1]
    if (lastMsg?.role === 'assistant' && !lastMsg.meta?.isTyping) {
      aiTimestampRef.current = Date.now()
    }
  }, [messages])

  // ── Focus + blur tracking ──────────────────────────────────────────────────
  useEffect(() => {
    if (!activeSession?.id) return

    let blurTime = null

    const onBlur = () => {
      blurTime = Date.now()
      emitFocusEvent({ sessionId: activeSession.id, eventType: 'blur', durationMs: 0 })
    }
    const onFocus = () => {
      const durationMs = blurTime ? Date.now() - blurTime : 0
      blurTime = null
      emitFocusEvent({ sessionId: activeSession.id, eventType: 'focus', durationMs })
    }

    window.addEventListener('blur',  onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('blur',  onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [activeSession?.id])

  // ── Copy event tracking ────────────────────────────────────────────────────
  const handleCopy = useCallback((content, aiTimestamp) => {
    if (!activeSession?.id) return

    const timeSince = aiTimestamp
      ? Date.now() - aiTimestamp
      : Date.now() - (aiTimestampRef.current || Date.now())

    // Copy to clipboard
    navigator.clipboard.writeText(content).catch(() => {})

    // Track behavioral signal via socket (fast path)
    emitCopyEvent({
      sessionId:            activeSession.id,
      timeSinceAiResponseMs: timeSince,
      copiedLength:          content.length,
    })

    // Show feedback if it was fast
    if (timeSince < 3000) {
      toast('⚡ Fast copy detected — autonomy score reduced.', {
        icon:     '⚡',
        duration: 3000,
        style:    { borderColor: 'rgba(245,158,11,0.4)' },
      })
    } else {
      toast.success('Copied!', { duration: 1500 })
    }
  }, [activeSession?.id])

  async function handleNewSession() {
    if (activeSession?.id) {
      await closeSession(activeSession.id)
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  const displayMsgs = displayMessages()
  const showTyping  = isTyping()
  const isBlindMode = gateState === GATE_STATE.BLIND_MODE

  return (
    <div className="h-full flex flex-col relative overflow-hidden">

      {/* ── Global trap notification overlay ────────────────────────────── */}
      <TrapNotification
        trapReveals={pendingTrapReveals}
        onDismiss={dismissTrapReveal}
      />

      {/* ── Rubber duck modal ────────────────────────────────────────────── */}
      <RubberDuckModal />

      {/* ── No session state ─────────────────────────────────────────────── */}
      {!activeSession && !isCreatingSession && (
        <SessionCreator />
      )}

      {/* ── Loading session ───────────────────────────────────────────────── */}
      {!activeSession && isCreatingSession && (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-4 text-text-muted">
            <Loader2 size={32} className="animate-spin text-primary" />
            <p className="text-sm">Starting your session…</p>
          </div>
        </div>
      )}

      {/* ── Active session ────────────────────────────────────────────────── */}
      {activeSession && (
        <>
          {/* Session header */}
          <SessionHeader
            session={activeSession}
            onNewSession={handleNewSession}
          />

          {/* Chat body — relative so blind mode overlay can fill it */}
          <div className="flex-1 flex flex-col min-h-0 relative">

            {/* Blind mode overlay */}
            {isBlindMode && (
              <div className="absolute inset-0 z-20">
                <BlindModeOverlay />
              </div>
            )}

            {/* Messages list */}
            <div
              ref={containerRef}
              className={`chat-messages flex-1 overflow-y-auto scrollbar-thin transition-all duration-500 ${
                isBlindMode ? 'blur-[6px] pointer-events-none select-none' : ''
              }`}
            >
              {/* Loading history skeleton */}
              {isLoadingHistory && (
                <div className="flex flex-col gap-3 p-4">
                  {[...Array(4)].map((_, i) => (
                    <div
                      key={i}
                      className={`skeleton h-12 ${i % 2 === 0 ? 'w-3/4' : 'w-2/3 ml-auto'}`}
                    />
                  ))}
                </div>
              )}

              {/* Empty state */}
              {!isLoadingHistory && displayMsgs.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full text-center px-8 py-12">
                  <div className="text-4xl mb-4">🧠</div>
                  <p className="text-text-muted text-sm leading-relaxed max-w-sm">
                    Your session on <strong className="text-text">{activeSession.topic}</strong> is ready.
                    <br /><br />
                    Ask your first question. Remember — you'll need to tell me what you've already
                    tried before the AI responds.
                  </p>
                </div>
              )}

              {/* Messages */}
              <AnimatePresence initial={false}>
                {displayMsgs.map(msg => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    onCopy={handleCopy}
                    aiResponseTimestamp={aiTimestampRef.current}
                  />
                ))}
              </AnimatePresence>

              {/* Typing indicator */}
              <AnimatePresence>
                {showTyping && (
                  <TypingIndicator key="typing" />
                )}
              </AnimatePresence>

              {/* Scroll anchor */}
              <div ref={messagesEndRef} className="h-4" />
            </div>

            {/* Stuck loop warning */}
            <AnimatePresence>
              {stuckLoop.detected && stuckLoop.concept && (
                <StuckLoopWarning key="stuck" concept={stuckLoop.concept} />
              )}
            </AnimatePresence>

            {/* Peer escalation banner */}
            <AnimatePresence>
              {peerEscalation.available && !peerEscalation.dismissed && (
                <PeerEscalationBanner key="peer" />
              )}
            </AnimatePresence>

            {/* Input area */}
            <InputArea sessionId={activeSession.id} />
          </div>
        </>
      )}

      {/* ── Background decorative element ────────────────────────────────── */}
      <div
        className="absolute top-0 right-0 w-96 h-96 rounded-full opacity-[0.015] pointer-events-none"
        style={{
          background: `radial-gradient(circle, ${scoreToColor(autonomie_cognitive)}, transparent 70%)`,
          transform: 'translate(40%, -40%)',
        }}
      />
    </div>
  )
}
