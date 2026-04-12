// =============================================================================
// SocraticAI - Progress Page
// Detailed behavioral analytics: feed, activity timeline, session history,
// signal breakdown, and export tools
// =============================================================================

import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  Cell,
  PieChart,
  Pie,
  Legend,
} from 'recharts'
import {
  Activity,
  Clock,
  Copy,
  Target,
  Shield,
  BookOpen,
  Zap,
  Users,
  Eye,
  EyeOff,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Filter,
  Download,
  CheckCircle,
  XCircle,
  AlertTriangle,
  MessageSquare,
  Brain,
  Star,
  TrendingUp,
  TrendingDown,
  Minus,
  Loader2,
  Calendar,
  BarChart2,
  List,
  Info,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { formatDistanceToNow, format } from 'date-fns'

import useScoreStore, { scoreToColor, deriveAutonomyTier } from '../store/scoreStore'
import useChatStore from '../store/chatStore'
import useAuthStore from '../store/authStore'
import api from '../services/api'

// =============================================================================
// Constants
// =============================================================================
const EVENT_META = {
  copy:                      { label: 'Copied AI text',            icon: '📋', sentiment: 'warning'  },
  paste:                     { label: 'Pasted content',            icon: '📄', sentiment: 'warning'  },
  rapid_prompt:              { label: 'Rapid follow-up prompt',    icon: '⚡', sentiment: 'warning'  },
  idle:                      { label: 'Idle period',               icon: '💤', sentiment: 'neutral'  },
  focus_gained:              { label: 'Returned to app',           icon: '👁',  sentiment: 'neutral'  },
  focus_lost:                { label: 'Left the window',           icon: '🚪', sentiment: 'neutral'  },
  eli5_submitted:            { label: 'ELI5 Summary submitted',    icon: '📝', sentiment: 'positive' },
  rubber_duck_submitted:     { label: 'Pre-thinking submitted',    icon: '🦆', sentiment: 'positive' },
  trap_caught:               { label: 'AI trap caught!',           icon: '🎯', sentiment: 'positive' },
  trap_missed:               { label: 'AI trap missed',            icon: '⚠️', sentiment: 'negative' },
  trap_injected:             { label: 'Trap injected into response', icon: '🪤', sentiment: 'neutral' },
  blind_mode_pass:           { label: 'Blind mode passed',         icon: '✅', sentiment: 'positive' },
  blind_mode_fail:           { label: 'Blind mode failed',         icon: '❌', sentiment: 'negative' },
  blind_mode_start:          { label: 'Blind mode started',        icon: '🙈', sentiment: 'neutral'  },
  peer_escalation_confirmed: { label: 'Peer ping sent',            icon: '📤', sentiment: 'positive' },
  stuck_detected:            { label: 'Stuck loop detected',       icon: '🔄', sentiment: 'negative' },
  slow_read:                 { label: 'Thorough read detected',    icon: '📖', sentiment: 'positive' },
}

const SENTIMENT_STYLES = {
  positive: { dot: 'bg-success',  bg: 'bg-success/5  border-success/15',  text: 'text-success'  },
  negative: { dot: 'bg-danger',   bg: 'bg-danger/5   border-danger/15',   text: 'text-danger'   },
  warning:  { dot: 'bg-warning',  bg: 'bg-warning/5  border-warning/15',  text: 'text-warning'  },
  neutral:  { dot: 'bg-text-faint', bg: 'bg-surface-muted border-surface-border', text: 'text-text-muted' },
}

// =============================================================================
// Helpers
// =============================================================================
function formatTime(iso) {
  if (!iso) return ''
  try {
    return format(new Date(iso), 'HH:mm:ss')
  } catch {
    return ''
  }
}

function formatRelative(iso) {
  if (!iso) return ''
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v))
}

// =============================================================================
// AnimatedNumber
// =============================================================================
function AnimatedNumber({ value, suffix = '' }) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const start = prevRef.current
    const end   = value
    if (start === end) return
    prevRef.current = value

    const startTime = performance.now()
    const duration  = 700

    function tick(now) {
      const t = Math.min((now - startTime) / duration, 1)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(Math.round(start + (end - start) * eased))
      if (t < 1) requestAnimationFrame(tick)
      else setDisplay(end)
    }

    requestAnimationFrame(tick)
  }, [value])

  return <span className="tabular-nums">{display}{suffix}</span>
}

// =============================================================================
// StatCard — compact metric tile
// =============================================================================
function StatCard({ icon: Icon, label, value, sub, color, delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay }}
      className="card p-4 flex flex-col gap-2"
    >
      <div className="flex items-center gap-2">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: (color || '#6366f1') + '18', border: `1px solid ${color || '#6366f1'}30` }}
        >
          <Icon size={14} style={{ color: color || '#6366f1' }} />
        </div>
        <span className="text-xs font-medium text-text-muted">{label}</span>
      </div>
      <p
        className="text-2xl font-black tabular-nums leading-none"
        style={{ color: color || '#6366f1' }}
      >
        <AnimatedNumber value={typeof value === 'number' ? value : 0} />
        {typeof value === 'string' && value}
      </p>
      {sub && <p className="text-[11px] text-text-faint">{sub}</p>}
    </motion.div>
  )
}

// =============================================================================
// BehaviorFeed — paginated, filterable list of behavior events
// =============================================================================
function BehaviorFeed() {
  const [events,    setEvents]    = useState([])
  const [loading,   setLoading]   = useState(false)
  const [filter,    setFilter]    = useState('all') // 'all' | 'positive' | 'negative' | 'warning' | 'neutral'
  const [limit,     setLimit]     = useState(30)
  const [expanded,  setExpanded]  = useState(null)

  async function loadFeed() {
    setLoading(true)
    try {
      const res = await api.get(`/behavior/feed?limit=${limit}`)
      setEvents(res.data.data.events || [])
    } catch {
      toast.error('Could not load behavior feed.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadFeed() }, [limit]) // eslint-disable-line

  const filtered = filter === 'all'
    ? events
    : events.filter(e => {
        const meta = EVENT_META[e.eventType]
        return meta?.sentiment === filter
      })

  const FILTERS = [
    { key: 'all',      label: 'All',      color: '#94a3b8' },
    { key: 'positive', label: 'Positive', color: '#10b981' },
    { key: 'negative', label: 'Negative', color: '#ef4444' },
    { key: 'warning',  label: 'Warning',  color: '#f59e0b' },
    { key: 'neutral',  label: 'Neutral',  color: '#64748b' },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="card p-5 flex flex-col"
    >
      {/* Header */}
      <div className="section-header">
        <p className="section-title">Behavior Feed</p>
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-faint">{filtered.length} events</span>
          <button
            onClick={loadFeed}
            className="btn-icon btn-ghost p-1"
            title="Refresh"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'text-text-faint'} />
          </button>
        </div>
      </div>

      <p className="text-xs text-text-faint mb-3 -mt-2">
        Real-time log of every behavioral signal detected during your sessions.
      </p>

      {/* Filter tabs */}
      <div className="flex gap-1 mb-4 overflow-x-auto scrollbar-none pb-1">
        {FILTERS.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={[
              'flex-shrink-0 px-3 py-1 rounded-full text-xs font-medium border transition-all duration-150',
              filter === f.key
                ? 'border-current opacity-100'
                : 'border-surface-border text-text-faint hover:text-text opacity-70 hover:opacity-100',
            ].join(' ')}
            style={filter === f.key ? { color: f.color, background: f.color + '15', borderColor: f.color + '40' } : {}}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Feed list */}
      {loading && events.length === 0 ? (
        <div className="flex items-center justify-center h-32">
          <Loader2 size={22} className="animate-spin text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-center text-text-faint text-xs gap-2">
          <Activity size={24} className="opacity-30" />
          <span>No behavior events yet. Start chatting to see your activity here.</span>
        </div>
      ) : (
        <div className="flex flex-col gap-1 max-h-[480px] overflow-y-auto scrollbar-thin pr-1">
          <AnimatePresence initial={false}>
            {filtered.map((event, i) => {
              const meta      = EVENT_META[event.eventType] || { label: event.label || event.eventType, icon: '•', sentiment: 'neutral' }
              const sentiment = SENTIMENT_STYLES[meta.sentiment] || SENTIMENT_STYLES.neutral
              const isExpanded = expanded === event.id
              const hasData   = event.data && Object.keys(event.data).length > 0

              return (
                <motion.div
                  key={event.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.02, 0.3) }}
                  className={[
                    'rounded-lg border px-3 py-2 transition-colors',
                    sentiment.bg,
                    hasData ? 'cursor-pointer' : '',
                  ].join(' ')}
                  onClick={() => hasData && setExpanded(isExpanded ? null : event.id)}
                >
                  <div className="flex items-center gap-2.5">
                    {/* Dot */}
                    <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${sentiment.dot}`} />

                    {/* Icon + label */}
                    <span className="text-sm flex-shrink-0">{meta.icon}</span>
                    <span className={`text-xs font-medium flex-1 truncate ${sentiment.text}`}>
                      {meta.label}
                    </span>

                    {/* Time */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-[10px] text-text-faint hidden sm:inline">
                        {formatRelative(event.timestamp)}
                      </span>
                      <span className="text-[10px] text-text-faint font-mono">
                        {formatTime(event.timestamp)}
                      </span>
                      {hasData && (
                        <span className="text-text-faint">
                          {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Expanded data */}
                  <AnimatePresence>
                    {isExpanded && hasData && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-2 pt-2 border-t border-current/10 pl-5">
                          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                            {Object.entries(event.data || {}).map(([k, v]) => (
                              <div key={k} className="flex items-center gap-1.5 text-[10px]">
                                <span className="text-text-faint capitalize">
                                  {k.replace(/([A-Z])/g, ' $1').toLowerCase()}:
                                </span>
                                <span className={`font-medium ${sentiment.text}`}>
                                  {typeof v === 'boolean'
                                    ? (v ? 'yes' : 'no')
                                    : typeof v === 'number'
                                      ? v.toLocaleString()
                                      : String(v).slice(0, 60)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Load more */}
      {events.length >= limit && (
        <button
          onClick={() => setLimit(l => l + 30)}
          disabled={loading}
          className="mt-3 btn btn-ghost text-xs text-text-faint flex items-center justify-center gap-1"
        >
          <ChevronDown size={12} />
          Load more events
        </button>
      )}
    </motion.div>
  )
}

// =============================================================================
// ActivityTimeline — bar chart of events per hour over last 24 h
// =============================================================================
function ActivityTimeline() {
  const [data,    setData]    = useState([])
  const [loading, setLoading] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const res = await api.get('/behavior/summary')
      const { activityTimeline } = res.data.data
      setData(activityTimeline || [])
    } catch {
      toast.error('Could not load activity timeline.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const maxCount = Math.max(...(data.map(d => d.count || 0)), 1)

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.1 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Activity Timeline</p>
        <button
          onClick={load}
          className="btn-icon btn-ghost p-1"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'text-text-faint'} />
        </button>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        Behavioral events per hour — last 24 hours.
      </p>

      {loading && data.length === 0 ? (
        <div className="flex items-center justify-center h-36">
          <Loader2 size={22} className="animate-spin text-primary" />
        </div>
      ) : data.filter(d => d.count > 0).length === 0 ? (
        <div className="flex flex-col items-center justify-center h-36 text-center text-text-faint text-xs gap-2">
          <Calendar size={22} className="opacity-30" />
          <span>No activity in the past 24 hours.</span>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -28 }}
            barSize={8}
          >
            <CartesianGrid stroke="#1e1e30" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: '#475569', fontSize: 9 }}
              tickLine={false}
              axisLine={false}
              interval={3}
            />
            <YAxis
              tick={{ fill: '#475569', fontSize: 9 }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={{
                background:   '#1a1a2e',
                border:       '1px solid #2a2a40',
                borderRadius: '0.75rem',
                fontSize:     '11px',
                color:        '#e2e8f0',
              }}
              labelStyle={{ color: '#64748b', marginBottom: 2 }}
              formatter={(value) => [
                <span style={{ color: '#6366f1', fontWeight: 600 }}>{value} events</span>,
                'Activity',
              ]}
            />
            <Bar dataKey="count" radius={[3, 3, 0, 0]}>
              {data.map((entry, i) => (
                <Cell
                  key={i}
                  fill={entry.count === 0 ? '#1e1e30' : entry.count === maxCount ? '#6366f1' : '#6366f130'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </motion.div>
  )
}

// =============================================================================
// SignalsBreakdown — donut / bar for each signal category
// =============================================================================
function SignalsBreakdown() {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const res = await api.get('/behavior/summary')
      setSummary(res.data.data)
    } catch {
      toast.error('Could not load signal breakdown.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  if (!summary && loading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.15 }}
        className="card p-5 flex items-center justify-center h-48"
      >
        <Loader2 size={22} className="animate-spin text-primary" />
      </motion.div>
    )
  }

  if (!summary) return null

  const signals = summary.signals || []

  // Donut chart data (for positive vs negative events)
  const positiveCount = summary.counts
    ? Object.entries(summary.counts)
        .filter(([k]) => EVENT_META[k]?.sentiment === 'positive')
        .reduce((s, [, v]) => s + v, 0)
    : 0
  const negativeCount = summary.counts
    ? Object.entries(summary.counts)
        .filter(([k]) => EVENT_META[k]?.sentiment === 'negative')
        .reduce((s, [, v]) => s + v, 0)
    : 0
  const warningCount = summary.counts
    ? Object.entries(summary.counts)
        .filter(([k]) => EVENT_META[k]?.sentiment === 'warning')
        .reduce((s, [, v]) => s + v, 0)
    : 0
  const neutralCount = summary.totalEvents - positiveCount - negativeCount - warningCount

  const donutData = [
    { name: 'Positive', value: positiveCount, color: '#10b981' },
    { name: 'Warning',  value: warningCount,  color: '#f59e0b' },
    { name: 'Negative', value: negativeCount, color: '#ef4444' },
    { name: 'Neutral',  value: Math.max(0, neutralCount),  color: '#2a2a40' },
  ].filter(d => d.value > 0)

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Signal Breakdown</p>
        <button onClick={load} className="btn-icon btn-ghost p-1">
          <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'text-text-faint'} />
        </button>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        Distribution of behavioral signal types across all your sessions.
      </p>

      <div className="flex flex-col lg:flex-row gap-6 items-center">
        {/* Donut chart */}
        {donutData.length > 0 && (
          <div className="flex-shrink-0">
            <ResponsiveContainer width={160} height={160}>
              <PieChart>
                <Pie
                  data={donutData}
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                  dataKey="value"
                  startAngle={90}
                  endAngle={-270}
                  strokeWidth={0}
                >
                  {donutData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: '#1a1a2e',
                    border: '1px solid #2a2a40',
                    borderRadius: '0.75rem',
                    fontSize: '11px',
                  }}
                  formatter={(v, name) => [
                    <span style={{ color: donutData.find(d => d.name === name)?.color, fontWeight: 600 }}>
                      {v} events
                    </span>,
                    name,
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>

            {/* Legend */}
            <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center mt-1">
              {donutData.map(d => (
                <div key={d.name} className="flex items-center gap-1 text-[10px] text-text-faint">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: d.color }} />
                  {d.name}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Signal quality bars */}
        <div className="flex-1 w-full flex flex-col gap-3">
          {signals.map((sig, i) => (
            <motion.div
              key={sig.key}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.05 * i }}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5 text-xs">
                  <span>{sig.icon}</span>
                  <span className="text-text-muted font-medium">{sig.label}</span>
                  <span className="text-text-faint text-[10px]">({sig.count} events)</span>
                </div>
                <span
                  className="text-xs font-bold tabular-nums"
                  style={{ color: scoreToColor(sig.value) }}
                >
                  <AnimatedNumber value={sig.value} suffix="%" />
                </span>
              </div>
              <div className="score-bar h-2">
                <motion.div
                  className="score-bar-fill rounded-full h-full"
                  style={{ background: scoreToColor(sig.value) }}
                  initial={{ width: 0 }}
                  animate={{ width: `${clamp(sig.value)}%` }}
                  transition={{ duration: 0.9, delay: 0.05 * i }}
                />
              </div>
            </motion.div>
          ))}

          {signals.length === 0 && (
            <div className="text-xs text-text-faint text-center py-4">
              Complete some ELI5 gates and rubber duck sessions to see signal data.
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

// =============================================================================
// TrapHistory — per-session trap catch history
// =============================================================================
function TrapHistory() {
  const { history } = useScoreStore()

  // Extract trap-related score events from history and derive trap catch rate
  const trapPoints = (history || [])
    .filter((_, i, arr) => i % 3 === 0) // Sample every 3rd point for readability
    .map((snap, i) => ({
      index:      i + 1,
      score:      snap.score_reel         ?? 50,
      autonomy:   snap.autonomie_cognitive ?? 50,
    }))

  const { traps_caught, traps_missed, trapCatchRate, error_detection } = useScoreStore()
  const total = traps_caught + traps_missed

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">AI Trap Performance</p>
        <span className="badge badge-primary text-[10px]">
          <Shield size={9} />
          Critical Thinking
        </span>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        SocraticAI injects subtle errors periodically. Your catch rate reflects your critical reading skill.
      </p>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        {[
          { label: 'Total Traps', value: total, color: '#94a3b8', icon: '🪤' },
          {
            label: 'Caught',
            value: traps_caught,
            color: '#10b981',
            icon: '🎯',
            sub: total > 0 ? `${Math.round((traps_caught / total) * 100)}%` : null,
          },
          {
            label: 'Missed',
            value: traps_missed,
            color: '#ef4444',
            icon: '⚠️',
            sub: total > 0 ? `${Math.round((traps_missed / total) * 100)}%` : null,
          },
        ].map(stat => (
          <div
            key={stat.label}
            className="flex flex-col items-center gap-1 p-3 rounded-xl bg-surface-muted border border-surface-border text-center"
          >
            <span className="text-lg">{stat.icon}</span>
            <p className="text-xl font-black tabular-nums" style={{ color: stat.color }}>
              <AnimatedNumber value={stat.value} />
            </p>
            <p className="text-[10px] text-text-faint">{stat.label}</p>
            {stat.sub && (
              <p className="text-[10px] font-medium" style={{ color: stat.color }}>{stat.sub}</p>
            )}
          </div>
        ))}
      </div>

      {/* Catch rate bar */}
      {total > 0 && (
        <div className="mb-5">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-text-muted font-medium">Catch Rate</span>
            <span
              className="font-bold tabular-nums"
              style={{ color: scoreToColor(trapCatchRate ?? 0) }}
            >
              <AnimatedNumber value={trapCatchRate ?? 0} suffix="%" />
            </span>
          </div>
          <div className="score-bar h-3 rounded-full">
            <motion.div
              className="score-bar-fill h-full rounded-full"
              style={{
                background: `linear-gradient(90deg, ${scoreToColor(trapCatchRate ?? 0)}, ${scoreToColor(Math.min(100, (trapCatchRate ?? 0) + 20))})`,
              }}
              initial={{ width: 0 }}
              animate={{ width: `${clamp(trapCatchRate ?? 0)}%` }}
              transition={{ duration: 1, ease: [0.4, 0, 0.2, 1] }}
            />
          </div>
          {trapCatchRate !== null && (
            <p className="text-[10px] text-text-faint mt-1.5 text-center">
              {trapCatchRate >= 70
                ? '🎉 Excellent critical thinking — you\'re hard to fool!'
                : trapCatchRate >= 40
                  ? '🧐 Good awareness — keep questioning AI output.'
                  : '📚 Keep practising — slow down and read every claim carefully.'}
            </p>
          )}
        </div>
      )}

      {/* Error Detection score */}
      <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-surface-muted border border-surface-border">
        <div className="flex items-center gap-2">
          <Shield size={14} style={{ color: scoreToColor(error_detection) }} />
          <div>
            <p className="text-xs font-semibold text-text">Error Detection Score</p>
            <p className="text-[10px] text-text-faint">One of the 4 proof dimensions</p>
          </div>
        </div>
        <p
          className="text-xl font-black tabular-nums"
          style={{ color: scoreToColor(error_detection) }}
        >
          <AnimatedNumber value={error_detection} />
        </p>
      </div>

      {/* Tips */}
      {total === 0 && (
        <div className="mt-4 flex items-start gap-2 p-3 rounded-lg bg-primary/5 border border-primary/15 text-xs">
          <Info size={13} className="text-primary-400 flex-shrink-0 mt-0.5" />
          <span className="text-text-muted leading-relaxed">
            Traps are injected every 5 AI messages. Read every AI response carefully
            — especially factual claims, Big-O notations, and causal relationships.
          </span>
        </div>
      )}
    </motion.div>
  )
}

// =============================================================================
// ELI5Analytics — ELI5 gate performance over time
// =============================================================================
function ELI5Analytics() {
  const {
    eli5_count,
    eli5_average,
    transfert,
    rubber_duck_count,
    rubber_duck_depth_avg,
    causal,
  } = useScoreStore()

  const metrics = [
    {
      icon:   '📝',
      label:  'ELI5 Gates Completed',
      value:  eli5_count,
      suffix: '',
      color:  '#6366f1',
      desc:   'One-sentence summaries you submitted after AI explanations.',
    },
    {
      icon:   '📊',
      label:  'Average ELI5 Quality',
      value:  eli5_average,
      suffix: '/100',
      color:  scoreToColor(eli5_average),
      desc:   'Rolling average score of all your ELI5 summaries.',
    },
    {
      icon:   '🦆',
      label:  'Rubber Duck Sessions',
      value:  rubber_duck_count,
      suffix: '',
      color:  '#3b82f6',
      desc:   'Times you described your problem before asking the AI.',
    },
    {
      icon:   '🧠',
      label:  'Pre-thinking Depth',
      value:  rubber_duck_depth_avg,
      suffix: '/100',
      color:  scoreToColor(rubber_duck_depth_avg),
      desc:   'Average quality of your pre-thinking context.',
    },
  ]

  const ELI5_LEVELS = [
    { range: '80–100', label: 'Excellent',  color: '#10b981', desc: 'Deep understanding, own words, explains the "why".' },
    { range: '60–79',  label: 'Good',       color: '#6366f1', desc: 'Captures the core idea with personal phrasing.' },
    { range: '40–59',  label: 'Average',    color: '#f59e0b', desc: 'Accurate but mostly paraphrased from AI.' },
    { range: '0–39',   label: 'Needs Work', color: '#ef4444', desc: 'Vague or directly copied — try harder next time.' },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.25 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">ELI5 & Rubber Duck Analytics</p>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        The two "friction" mechanics that measure genuine comprehension.
      </p>

      {/* Metric grid */}
      <div className="grid grid-cols-2 gap-3 mb-5">
        {metrics.map((m, i) => (
          <motion.div
            key={m.label}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.05 * i }}
            className="p-3 rounded-xl bg-surface-muted border border-surface-border"
          >
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-base">{m.icon}</span>
              <span className="text-[10px] text-text-faint leading-tight">{m.label}</span>
            </div>
            <p
              className="text-2xl font-black tabular-nums leading-none mb-1"
              style={{ color: m.color }}
            >
              <AnimatedNumber value={m.value} suffix={m.suffix} />
            </p>
            <p className="text-[10px] text-text-faint leading-tight">{m.desc}</p>
          </motion.div>
        ))}
      </div>

      {/* ELI5 scoring rubric */}
      <div>
        <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-2">
          ELI5 Scoring Rubric
        </p>
        <div className="flex flex-col gap-1.5">
          {ELI5_LEVELS.map(level => (
            <div
              key={level.range}
              className={[
                'flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs',
                eli5_average >= parseInt(level.range) && eli5_count > 0
                  ? 'border-current opacity-100'
                  : 'border-surface-border opacity-60',
              ].join(' ')}
              style={
                eli5_average >= parseInt(level.range) && eli5_count > 0
                  ? { borderColor: level.color + '40', background: level.color + '08' }
                  : {}
              }
            >
              <span
                className="font-mono text-[10px] px-1.5 py-0.5 rounded font-bold flex-shrink-0 mt-0.5"
                style={{ color: level.color, background: level.color + '20' }}
              >
                {level.range}
              </span>
              <div>
                <span
                  className="font-semibold"
                  style={{ color: level.color }}
                >
                  {level.label}
                </span>
                <span className="text-text-muted ml-1.5">{level.desc}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Scores linking to proof dimensions */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        {[
          { label: 'Transfert Score', value: transfert, desc: 'Driven by ELI5 quality', icon: Brain },
          { label: 'Causal Score',    value: causal,    desc: 'Driven by Rubber Duck depth', icon: Target },
        ].map(s => (
          <div
            key={s.label}
            className="flex items-center gap-2.5 p-2.5 rounded-lg bg-surface-muted border border-surface-border"
          >
            <s.icon size={14} style={{ color: scoreToColor(s.value), flexShrink: 0 }} />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-text truncate">{s.label}</p>
              <p className="text-[10px] text-text-faint">{s.desc}</p>
            </div>
            <p
              className="text-base font-black tabular-nums flex-shrink-0"
              style={{ color: scoreToColor(s.value) }}
            >
              <AnimatedNumber value={s.value} />
            </p>
          </div>
        ))}
      </div>
    </motion.div>
  )
}

// =============================================================================
// SessionHistory — list of past sessions
// =============================================================================
function SessionHistory() {
  const { listSessions } = useChatStore()
  const [sessions, setSessions] = useState([])
  const [loading,  setLoading]  = useState(false)
  const [expanded, setExpanded] = useState(false)

  async function load() {
    setLoading(true)
    const result = await listSessions()
    setSessions(result || [])
    setLoading(false)
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  const displaySessions = expanded ? sessions : sessions.slice(0, 5)

  const STATUS_STYLES = {
    active:   { label: 'Active',   color: '#10b981', dot: 'bg-success'  },
    stuck:    { label: 'Stuck',    color: '#f59e0b', dot: 'bg-warning'  },
    mastered: { label: 'Mastered', color: '#6366f1', dot: 'bg-primary'  },
    closed:   { label: 'Closed',   color: '#475569', dot: 'bg-text-faint'},
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.3 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Session History</p>
        <button
          onClick={load}
          className="btn-icon btn-ghost p-1"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'text-text-faint'} />
        </button>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        All your past Socratic sessions.
      </p>

      {loading && sessions.length === 0 ? (
        <div className="flex items-center justify-center h-24">
          <Loader2 size={20} className="animate-spin text-primary" />
        </div>
      ) : sessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center text-text-faint text-xs gap-2">
          <MessageSquare size={22} className="opacity-30" />
          <span>No sessions yet. Start a chat to create your first session.</span>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <AnimatePresence>
              {displaySessions.map((session, i) => {
                const statusStyle = STATUS_STYLES[session.status] || STATUS_STYLES.closed
                const hasMastered = session.masteredConcepts?.length > 0

                return (
                  <motion.div
                    key={session.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.04 * i }}
                    className="flex items-start gap-3 px-3 py-3 rounded-xl bg-surface-muted border border-surface-border hover:border-primary/20 transition-colors"
                  >
                    {/* Status dot */}
                    <div className="flex flex-col items-center gap-1 mt-1 flex-shrink-0">
                      <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                        <span className="text-sm font-semibold text-text truncate">
                          {session.topic}
                        </span>
                        <span
                          className="text-[10px] font-medium px-1.5 py-0.5 rounded"
                          style={{
                            color:       statusStyle.color,
                            background:  statusStyle.color + '15',
                          }}
                        >
                          {statusStyle.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-[10px] text-text-faint">
                        <span className="flex items-center gap-1">
                          <MessageSquare size={9} />
                          {session.messageCount || 0} messages
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock size={9} />
                          {formatRelative(session.createdAt)}
                        </span>
                        {session.assistanceLevel !== undefined && (
                          <span>
                            Level {session.assistanceLevel}
                          </span>
                        )}
                      </div>

                      {hasMastered && (
                        <div className="flex items-center gap-1 mt-1">
                          <Star size={9} className="text-success" />
                          <span className="text-[10px] text-success">
                            Mastered: {session.masteredConcepts.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>

          {sessions.length > 5 && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="mt-3 btn btn-ghost text-xs text-text-faint flex items-center justify-center gap-1 w-full"
            >
              {expanded ? (
                <><ChevronUp size={12} /> Show less</>
              ) : (
                <><ChevronDown size={12} /> Show all {sessions.length} sessions</>
              )}
            </button>
          )}
        </>
      )}
    </motion.div>
  )
}

// =============================================================================
// CopyPasteInsights — detailed copy/paste behavioral analysis
// =============================================================================
function CopyPasteInsights() {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const res = await api.get('/behavior/summary')
      setSummary(res.data.data)
    } catch {}
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  if (!summary) return null

  const {
    copyEvents      = 0,
    fastCopies      = 0,
    copyFastRatio   = 0,
    rubberDuckAverage = null,
    eli5Average     = null,
  } = summary

  const safeCopyRatio = Math.min(100, copyFastRatio)
  const mindfulRate   = 100 - safeCopyRatio

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.35 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Copy Mindfulness</p>
        <span
          className="badge text-[10px]"
          style={{
            color:      scoreToColor(mindfulRate),
            background: scoreToColor(mindfulRate) + '15',
            border:     `1px solid ${scoreToColor(mindfulRate)}30`,
          }}
        >
          {mindfulRate}% mindful
        </span>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        Copying AI output within 3 seconds signals passive consumption — not learning.
      </p>

      {loading ? (
        <div className="flex items-center justify-center h-20">
          <Loader2 size={18} className="animate-spin text-primary" />
        </div>
      ) : copyEvents === 0 ? (
        <div className="flex flex-col items-center py-8 text-center text-text-faint text-xs gap-2">
          <Copy size={20} className="opacity-30" />
          <span>No copy events recorded yet.</span>
        </div>
      ) : (
        <>
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            {[
              { label: 'Total Copies', value: copyEvents, color: '#94a3b8', icon: Copy },
              { label: 'Fast Copies',  value: fastCopies,  color: '#ef4444', icon: Zap,
                sub: '< 3 seconds' },
              { label: 'Mindful',      value: copyEvents - fastCopies, color: '#10b981', icon: CheckCircle,
                sub: '≥ 3 seconds' },
            ].map(s => (
              <div
                key={s.label}
                className="flex flex-col gap-1 p-2.5 rounded-xl bg-surface-muted border border-surface-border text-center"
              >
                <s.icon size={14} className="mx-auto" style={{ color: s.color }} />
                <p
                  className="text-xl font-black tabular-nums"
                  style={{ color: s.color }}
                >
                  <AnimatedNumber value={s.value} />
                </p>
                <p className="text-[10px] text-text-faint leading-tight">{s.label}</p>
                {s.sub && <p className="text-[9px] text-text-faint">{s.sub}</p>}
              </div>
            ))}
          </div>

          {/* Mindful copy rate bar */}
          <div className="mb-4">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-text-muted font-medium">Mindful Copy Rate</span>
              <span
                className="font-bold"
                style={{ color: scoreToColor(mindfulRate) }}
              >
                <AnimatedNumber value={mindfulRate} suffix="%" />
              </span>
            </div>
            <div className="score-bar h-3">
              <motion.div
                className="score-bar-fill h-full rounded-full"
                style={{
                  background: `linear-gradient(90deg, ${scoreToColor(mindfulRate)}, ${scoreToColor(Math.min(100, mindfulRate + 20))})`,
                }}
                initial={{ width: 0 }}
                animate={{ width: `${clamp(mindfulRate)}%` }}
                transition={{ duration: 0.9 }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-text-faint mt-1">
              <span>0% — all fast</span>
              <span>100% — all mindful</span>
            </div>
          </div>

          {/* Interpretation */}
          <div
            className="flex items-start gap-2 px-3 py-2.5 rounded-lg text-xs border"
            style={{
              background:  scoreToColor(mindfulRate) + '08',
              borderColor: scoreToColor(mindfulRate) + '30',
              color:       scoreToColor(mindfulRate),
            }}
          >
            {mindfulRate >= 70
              ? <CheckCircle size={13} className="flex-shrink-0 mt-0.5" />
              : <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />
            }
            <span className="leading-relaxed">
              {mindfulRate >= 70
                ? `Strong copy discipline. You wait and read before taking content — this indicates genuine engagement.`
                : mindfulRate >= 40
                  ? `Moderate copy speed. Try reading the full response before selecting text to copy.`
                  : `High fast-copy rate detected. Copying AI responses immediately suggests passive consumption. Slow down and read first.`}
            </span>
          </div>
        </>
      )}
    </motion.div>
  )
}

// =============================================================================
// QuickStatsRow — top-level summary numbers
// =============================================================================
function QuickStatsRow() {
  const {
    score_reel,
    autonomie_cognitive,
    qualite_processus,
    total_messages,
    traps_caught,
    eli5_count,
    rubber_duck_count,
    trend,
  } = useScoreStore()

  const TrendIcon =
    trend === 'improving' ? TrendingUp  :
    trend === 'declining' ? TrendingDown : Minus

  const trendColor =
    trend === 'improving' ? '#10b981' :
    trend === 'declining' ? '#ef4444' : '#64748b'

  const stats = [
    {
      icon:  Zap,
      label: 'Score Réel',
      value: score_reel,
      sub:   <span className="flex items-center gap-0.5" style={{ color: trendColor }}>
               <TrendIcon size={9} /> {trend}
             </span>,
      color: scoreToColor(score_reel),
      delay: 0,
    },
    {
      icon:  Target,
      label: 'Autonomie',
      value: autonomie_cognitive,
      sub:   `${deriveAutonomyTier(autonomie_cognitive).label}`,
      color: scoreToColor(autonomie_cognitive),
      delay: 0.04,
    },
    {
      icon:  Activity,
      label: 'Processus',
      value: qualite_processus,
      sub:   'quality of thinking',
      color: scoreToColor(qualite_processus),
      delay: 0.08,
    },
    {
      icon:  MessageSquare,
      label: 'Messages',
      value: total_messages,
      sub:   'questions analysed',
      color: '#6366f1',
      delay: 0.12,
    },
    {
      icon:  Shield,
      label: 'Traps Caught',
      value: traps_caught,
      sub:   'critical reading wins',
      color: traps_caught > 0 ? '#10b981' : '#64748b',
      delay: 0.16,
    },
    {
      icon:  BookOpen,
      label: 'ELI5 Gates',
      value: eli5_count,
      sub:   `${rubber_duck_count} rubber ducks`,
      color: '#818cf8',
      delay: 0.2,
    },
  ]

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
      {stats.map(s => (
        <StatCard key={s.label} {...s} />
      ))}
    </div>
  )
}

// =============================================================================
// Main Progress Page
// =============================================================================
export default function ProgressPage() {
  const { fetchScore, fetchHistory } = useScoreStore()
  const { user }                     = useAuthStore()
  const [activeTab, setActiveTab]    = useState('feed') // 'feed' | 'analytics' | 'sessions'

  useEffect(() => {
    fetchScore()
    fetchHistory(100)
  }, [fetchScore, fetchHistory])

  const TABS = [
    { key: 'feed',      label: 'Behavior Feed',  icon: List      },
    { key: 'analytics', label: 'Analytics',       icon: BarChart2 },
    { key: 'sessions',  label: 'Sessions',        icon: Calendar  },
  ]

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="max-w-dashboard mx-auto px-4 py-6 pb-12">

        {/* ── Page header ────────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <h1 className="text-xl font-bold text-text mb-0.5">Progress</h1>
          <p className="text-sm text-text-muted">
            Behavioral analytics and cognitive development history
            {user?.name ? ` for ${user.name}` : ''}
          </p>
        </motion.div>

        {/* ── Quick stats row ─────────────────────────────────────────────── */}
        <QuickStatsRow />

        {/* ── Tab navigation ──────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.25 }}
          className="flex gap-1 mb-5 p-1 bg-surface-muted rounded-xl border border-surface-border w-fit"
        >
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={[
                'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-150',
                activeTab === tab.key
                  ? 'bg-surface text-text shadow-sm border border-surface-border'
                  : 'text-text-muted hover:text-text',
              ].join(' ')}
            >
              <tab.icon size={14} />
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </motion.div>

        {/* ── Tab content ─────────────────────────────────────────────────── */}
        <AnimatePresence mode="wait">

          {/* Feed tab */}
          {activeTab === 'feed' && (
            <motion.div
              key="feed"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <BehaviorFeed />
                </div>
                <div className="flex flex-col gap-4">
                  <ActivityTimeline />
                  <CopyPasteInsights />
                </div>
              </div>
            </motion.div>
          )}

          {/* Analytics tab */}
          {activeTab === 'analytics' && (
            <motion.div
              key="analytics"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="flex flex-col gap-4">
                  <TrapHistory />
                  <CopyPasteInsights />
                </div>
                <div className="flex flex-col gap-4">
                  <ELI5Analytics />
                  <SignalsBreakdown />
                </div>
              </div>
            </motion.div>
          )}

          {/* Sessions tab */}
          {activeTab === 'sessions' && (
            <motion.div
              key="sessions"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <SessionHistory />
                </div>
                <div className="flex flex-col gap-4">
                  <ActivityTimeline />
                  <SignalsBreakdown />
                </div>
              </div>
            </motion.div>
          )}

        </AnimatePresence>

        {/* Footer */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1 }}
          className="text-center text-[11px] text-text-faint mt-10"
        >
          Data resets on server restart · All behavioral signals processed in real time via WebSocket
        </motion.p>
      </div>
    </div>
  )
}
