// =============================================================================
// SocraticAI - Dashboard Page
// Score overview, radar chart, line chart history, coaching tips, leaderboard
// =============================================================================

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
} from 'recharts'
import {
  Brain,
  Target,
  Zap,
  TrendingUp,
  TrendingDown,
  Minus,
  Shield,
  Star,
  Award,
  BookOpen,
  Lightbulb,
  AlertTriangle,
  CheckCircle,
  ChevronUp,
  ChevronDown,
  RefreshCw,
  Trophy,
  Activity,
  Copy,
  MessageSquare,
  Eye,
  Loader2,
} from 'lucide-react'
import toast from 'react-hot-toast'

import useScoreStore, {
  ASSISTANCE_INFO,
  deriveAutonomyTier,
  scoreToColor,
} from '../store/scoreStore'
import useAuthStore from '../store/authStore'
import useChatStore from '../store/chatStore'
import api from '../services/api'

// =============================================================================
// Utility helpers
// =============================================================================
function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val))
}

function scoreGrade(score) {
  if (score >= 90) return { label: 'S', color: '#06d6a0' }
  if (score >= 75) return { label: 'A', color: '#10b981' }
  if (score >= 60) return { label: 'B', color: '#6366f1' }
  if (score >= 45) return { label: 'C', color: '#f59e0b' }
  if (score >= 30) return { label: 'D', color: '#f97316' }
  return                    { label: 'F', color: '#ef4444' }
}

function formatTimestamp(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

// =============================================================================
// Animated number — smoothly counts up/down to a target value
// =============================================================================
function AnimatedNumber({ value, duration = 800, suffix = '' }) {
  const [display, setDisplay] = useState(value)
  const [prev,    setPrev]    = useState(value)

  useEffect(() => {
    if (value === prev) return
    const startTime = performance.now()
    const startVal  = prev

    function tick(now) {
      const elapsed  = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      // Ease out cubic
      const eased    = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(startVal + (value - startVal) * eased))
      if (progress < 1) requestAnimationFrame(tick)
      else { setDisplay(value); setPrev(value) }
    }

    requestAnimationFrame(tick)
  }, [value]) // eslint-disable-line

  return (
    <span className="animated-counter tabular-nums">
      {display}{suffix}
    </span>
  )
}

// =============================================================================
// ScoreRing — circular SVG progress ring
// =============================================================================
function ScoreRing({ score, size = 80, strokeWidth = 7, color, children }) {
  const radius       = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset       = circumference - (clamp(score) / 100) * circumference
  const ringColor    = color || scoreToColor(score)

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        {/* Track */}
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none"
          stroke="rgba(42,42,64,0.8)"
          strokeWidth={strokeWidth}
        />
        {/* Fill */}
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transform:       'rotate(-90deg)',
            transformOrigin: '50% 50%',
            transition:      'stroke-dashoffset 1s cubic-bezier(0.4,0,0.2,1), stroke 0.5s ease',
            filter:          `drop-shadow(0 0 6px ${ringColor}50)`,
          }}
        />
      </svg>
      <div className="relative z-10 flex flex-col items-center justify-center">
        {children}
      </div>
    </div>
  )
}

// =============================================================================
// ScoreBar — horizontal progress bar
// =============================================================================
function ScoreBar({ label, score, max = 100, color, icon: Icon, sublabel }) {
  const pct   = clamp(Math.round((score / max) * 100))
  const grade = scoreGrade(score)

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {Icon && <Icon size={12} style={{ color: color || scoreToColor(score) }} />}
          <span className="text-xs font-medium text-text-muted">{label}</span>
          {sublabel && (
            <span className="text-[10px] text-text-faint hidden sm:inline">({sublabel})</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className="text-[10px] font-bold px-1 rounded"
            style={{
              color:       grade.color,
              background:  grade.color + '18',
            }}
          >
            {grade.label}
          </span>
          <span
            className="text-xs font-bold tabular-nums"
            style={{ color: color || scoreToColor(score) }}
          >
            <AnimatedNumber value={score} />
          </span>
        </div>
      </div>
      <div className="score-bar h-2">
        <motion.div
          className="score-bar-fill rounded-full h-full"
          style={{ background: color || scoreToColor(score) }}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
        />
      </div>
    </div>
  )
}

// =============================================================================
// BigScoreCard — the primary score widget at the top of the dashboard
// =============================================================================
function BigScoreCard() {
  const {
    score_reel,
    autonomie_cognitive,
    qualite_processus,
    assistance_level,
    assistanceInfo,
    autonomyTier,
    trend,
    pendingDeltas,
  } = useScoreStore()

  const tier = autonomyTier   || deriveAutonomyTier(autonomie_cognitive)
  const info = assistanceInfo || ASSISTANCE_INFO[assistance_level ?? 3]

  const TrendIcon =
    trend === 'improving' ? TrendingUp  :
    trend === 'declining' ? TrendingDown : Minus

  const trendColor =
    trend === 'improving' ? '#10b981' :
    trend === 'declining' ? '#ef4444' : '#64748b'

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="card p-6 relative overflow-hidden"
    >
      {/* Background glow */}
      <div
        className="absolute top-0 right-0 w-64 h-64 rounded-full opacity-[0.05] pointer-events-none"
        style={{
          background: `radial-gradient(circle, ${scoreToColor(score_reel)}, transparent 70%)`,
          transform:  'translate(30%, -30%)',
        }}
      />

      <div className="relative flex flex-col sm:flex-row items-center sm:items-start gap-6">

        {/* Main score ring */}
        <div className="flex-shrink-0 relative">
          <ScoreRing score={score_reel} size={100} strokeWidth={8}>
            <span
              className="text-2xl font-black tabular-nums leading-none"
              style={{ color: scoreToColor(score_reel) }}
            >
              <AnimatedNumber value={score_reel} />
            </span>
            <span className="text-[10px] text-text-faint mt-0.5">Score Réel</span>
          </ScoreRing>

          {/* Delta ticks */}
          <AnimatePresence>
            {pendingDeltas
              .filter(d => d.field === 'score_reel')
              .slice(0, 1)
              .map(delta => (
                <motion.span
                  key={delta.id}
                  initial={{ opacity: 1, y: 0 }}
                  animate={{ opacity: 0, y: delta.amount > 0 ? -24 : 24 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.7 }}
                  className="absolute -top-1 -right-1 text-xs font-bold pointer-events-none z-10"
                  style={{ color: delta.amount > 0 ? '#10b981' : '#ef4444' }}
                >
                  {delta.amount > 0 ? `+${delta.amount}` : delta.amount}
                </motion.span>
              ))}
          </AnimatePresence>
        </div>

        {/* Score details */}
        <div className="flex-1 w-full">
          {/* Title row */}
          <div className="flex items-center gap-3 mb-4 flex-wrap">
            <h2 className="text-lg font-bold text-text">Cognitive Score</h2>

            {/* Autonomy tier */}
            <span
              className="px-2 py-0.5 rounded-full text-xs font-semibold"
              style={{ color: tier.color, background: tier.bg, border: `1px solid ${tier.color}30` }}
            >
              {tier.label}
            </span>

            {/* Trend */}
            <div
              className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
              style={{
                color:       trendColor,
                background:  trendColor + '15',
                border:      `1px solid ${trendColor}30`,
              }}
            >
              <TrendIcon size={11} />
              <span className="capitalize">{trend}</span>
            </div>
          </div>

          {/* Sub-scores */}
          <div className="flex flex-col gap-2.5">
            <ScoreBar
              label="Autonomie Cognitive"
              score={autonomie_cognitive}
              icon={Target}
              sublabel="independence from AI"
            />
            <ScoreBar
              label="Qualité Processus"
              score={qualite_processus}
              icon={Activity}
              sublabel="thinking quality"
            />
          </div>

          {/* Assistance level */}
          <div
            className="mt-4 flex items-center gap-2.5 px-3 py-2 rounded-lg"
            style={{
              background:  (info?.color || '#10b981') + '10',
              border:      `1px solid ${info?.color || '#10b981'}25`,
            }}
          >
            <span className="text-lg">{info?.icon}</span>
            <div>
              <p
                className="text-xs font-bold"
                style={{ color: info?.color || '#10b981' }}
              >
                {info?.label}
              </p>
              <p className="text-[10px] text-text-faint">{info?.description}</p>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

// =============================================================================
// RadarCard — 6-axis cognitive radar chart
// =============================================================================
function RadarCard() {
  const { radarData, fetchRadar } = useScoreStore()
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setLoading(true)
    fetchRadar().finally(() => setLoading(false))
  }, [fetchRadar])

  // Normalise radarData key name (backend sends 'A', we also accept 'score')
  const data = (radarData || []).map(d => ({
    subject: d.subject,
    A:       d.A ?? d.score ?? 50,
    fullMark: 100,
  }))

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.1 }}
      className="card p-5 flex flex-col"
    >
      <div className="section-header">
        <p className="section-title">Cognitive Radar</p>
        <button
          onClick={() => {
            setLoading(true)
            fetchRadar().finally(() => setLoading(false))
          }}
          className="btn-icon btn-ghost p-1"
          title="Refresh"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'text-text-faint'} />
        </button>
      </div>

      <p className="text-xs text-text-faint mb-4 -mt-2">
        The 4 proofs of real understanding — scored in real time.
      </p>

      {loading && data.length === 0 ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <RadarChart data={data} margin={{ top: 10, right: 20, bottom: 10, left: 20 }}>
            <PolarGrid stroke="#2a2a40" strokeDasharray="3 3" />
            <PolarAngleAxis
              dataKey="subject"
              tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'Inter, sans-serif' }}
            />
            <Radar
              name="You"
              dataKey="A"
              stroke="#6366f1"
              fill="#6366f1"
              fillOpacity={0.18}
              strokeWidth={2}
              dot={{ fill: '#6366f1', r: 3, strokeWidth: 0 }}
            />
          </RadarChart>
        </ResponsiveContainer>
      )}

      {/* Legend */}
      <div className="grid grid-cols-2 gap-2 mt-2">
        {(data || []).map(d => (
          <div key={d.subject} className="flex items-center justify-between px-2 py-1 rounded bg-surface-muted text-xs">
            <span className="text-text-muted">{d.subject}</span>
            <span
              className="font-bold tabular-nums"
              style={{ color: scoreToColor(d.A) }}
            >
              {d.A}
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  )
}

// =============================================================================
// HistoryChart — line chart of score over time
// =============================================================================
function HistoryChart() {
  const { history, fetchHistory } = useScoreStore()
  const [loading, setLoading]   = useState(false)
  const [view,    setView]      = useState('score_reel') // 'score_reel' | 'autonomie' | 'all'

  useEffect(() => {
    setLoading(true)
    fetchHistory(50).finally(() => setLoading(false))
  }, [fetchHistory])

  const chartData = (history || []).map((snap, i) => ({
    index:      i + 1,
    time:       formatTimestamp(snap.timestamp),
    score:      snap.score_reel         ?? 50,
    autonomy:   snap.autonomie_cognitive ?? 50,
    process:    snap.qualite_processus  ?? 50,
  }))

  const VIEWS = [
    { key: 'score_reel', label: 'Score', color: '#6366f1' },
    { key: 'autonomie',  label: 'Autonomy', color: '#10b981' },
    { key: 'all',        label: 'All', color: null },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Score History</p>
        <div className="tabs p-0.5 bg-surface-muted rounded-lg">
          {VIEWS.map(v => (
            <button
              key={v.key}
              onClick={() => setView(v.key)}
              className={`tab text-[11px] py-1 px-2 ${view === v.key ? 'active' : ''}`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {loading && chartData.length === 0 ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 size={22} className="animate-spin text-primary" />
        </div>
      ) : chartData.length < 2 ? (
        <div className="flex flex-col items-center justify-center h-40 text-center text-text-faint text-xs gap-2">
          <Activity size={24} className="text-text-faint opacity-40" />
          <span>Send at least 2 messages to see your score history.</span>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <defs>
              <linearGradient id="gradScore"    x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#6366f1" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gradAutonomy" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#10b981" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gradProcess"  x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#f59e0b" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#1e1e30" strokeDasharray="3 3" />
            <XAxis
              dataKey="index"
              tick={{ fill: '#475569', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fill: '#475569', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              ticks={[0, 25, 50, 75, 100]}
            />
            <Tooltip
              contentStyle={{
                background:   '#1a1a2e',
                border:       '1px solid #2a2a40',
                borderRadius: '0.75rem',
                fontSize:     '11px',
                color:        '#e2e8f0',
              }}
              labelStyle={{ color: '#64748b', marginBottom: 4 }}
              formatter={(value, name) => [
                <span style={{ color: name === 'score' ? '#6366f1' : name === 'autonomy' ? '#10b981' : '#f59e0b', fontWeight: 600 }}>
                  {value}
                </span>,
                name === 'score' ? 'Score Réel' : name === 'autonomy' ? 'Autonomie' : 'Process',
              ]}
            />

            {/* Render lines based on selected view */}
            {(view === 'score_reel' || view === 'all') && (
              <Area
                type="monotone"
                dataKey="score"
                stroke="#6366f1"
                strokeWidth={2}
                fill="url(#gradScore)"
                dot={false}
                activeDot={{ r: 4, fill: '#6366f1', strokeWidth: 0 }}
              />
            )}
            {(view === 'autonomie' || view === 'all') && (
              <Area
                type="monotone"
                dataKey="autonomy"
                stroke="#10b981"
                strokeWidth={2}
                fill="url(#gradAutonomy)"
                dot={false}
                activeDot={{ r: 4, fill: '#10b981', strokeWidth: 0 }}
              />
            )}
            {view === 'all' && (
              <Area
                type="monotone"
                dataKey="process"
                stroke="#f59e0b"
                strokeWidth={2}
                fill="url(#gradProcess)"
                dot={false}
                activeDot={{ r: 4, fill: '#f59e0b', strokeWidth: 0 }}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      )}
    </motion.div>
  )
}

// =============================================================================
// SubScoreGrid — detailed breakdown of the 4 proof dimensions
// =============================================================================
function SubScoreGrid() {
  const {
    transfert,
    causal,
    error_detection,
    question_quality,
    eli5_average,
    eli5_count,
    rubber_duck_depth_avg,
    rubber_duck_count,
    traps_caught,
    traps_missed,
    trapCatchRate,
    copy_paste_events,
    total_messages,
  } = useScoreStore()

  const proofs = [
    {
      key:   'transfert',
      label: 'Transfert',
      score: transfert,
      icon:  Brain,
      desc:  'Can you apply this concept in a different context?',
      signal: eli5_count > 0
        ? `ELI5 avg: ${eli5_average}/100 (${eli5_count} gates)`
        : 'No ELI5 gates completed yet',
      signalColor: eli5_average >= 60 ? '#10b981' : '#f59e0b',
    },
    {
      key:   'causal',
      label: 'Causality',
      score: causal,
      icon:  Target,
      desc:  'Do you understand the why, not just the what?',
      signal: rubber_duck_count > 0
        ? `Pre-thinking avg: ${rubber_duck_depth_avg}/100 (${rubber_duck_count} sessions)`
        : 'No rubber duck sessions yet',
      signalColor: rubber_duck_depth_avg >= 60 ? '#10b981' : '#f59e0b',
    },
    {
      key:   'error_detection',
      label: 'Error Detection',
      score: error_detection,
      icon:  Shield,
      desc:  'Can you spot mistakes in AI-generated content?',
      signal: (traps_caught + traps_missed) > 0
        ? `${traps_caught} caught / ${traps_missed} missed (${trapCatchRate ?? 0}% rate)`
        : 'No traps resolved yet',
      signalColor: (trapCatchRate ?? 0) >= 60 ? '#10b981' : '#ef4444',
    },
    {
      key:   'question_quality',
      label: 'Question Quality',
      score: question_quality,
      icon:  MessageSquare,
      desc:  'Are your questions specific, reasoned, and non-lazy?',
      signal: total_messages > 0
        ? `${total_messages} questions analysed`
        : 'No questions analysed yet',
      signalColor: question_quality >= 60 ? '#10b981' : '#f59e0b',
    },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">4 Proofs of Real Understanding</p>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        Based on Bloom's Taxonomy — these four dimensions measure genuine comprehension.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {proofs.map((proof, i) => {
          const grade = scoreGrade(proof.score)
          return (
            <motion.div
              key={proof.key}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.05 * i }}
              className="p-4 rounded-xl bg-surface-muted border border-surface-border hover:border-primary/20 transition-colors"
            >
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{
                      background: scoreToColor(proof.score) + '15',
                      border:     `1px solid ${scoreToColor(proof.score)}30`,
                    }}
                  >
                    <proof.icon size={14} style={{ color: scoreToColor(proof.score) }} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-text">{proof.label}</p>
                    <p className="text-[10px] text-text-faint leading-tight">{proof.desc}</p>
                  </div>
                </div>

                {/* Grade badge */}
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-black flex-shrink-0"
                  style={{
                    background: grade.color + '18',
                    color:      grade.color,
                    border:     `1px solid ${grade.color}30`,
                  }}
                >
                  {grade.label}
                </div>
              </div>

              {/* Score bar */}
              <div className="mb-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] text-text-faint">Score</span>
                  <span
                    className="text-xs font-bold tabular-nums"
                    style={{ color: scoreToColor(proof.score) }}
                  >
                    <AnimatedNumber value={proof.score} />/100
                  </span>
                </div>
                <div className="score-bar h-1.5">
                  <motion.div
                    className="score-bar-fill rounded-full h-full"
                    style={{ background: scoreToColor(proof.score) }}
                    initial={{ width: 0 }}
                    animate={{ width: `${proof.score}%` }}
                    transition={{ duration: 1, ease: [0.4, 0, 0.2, 1], delay: 0.1 * i }}
                  />
                </div>
              </div>

              {/* Signal */}
              <p className="text-[10px] font-medium" style={{ color: proof.signalColor }}>
                {proof.signal}
              </p>
            </motion.div>
          )
        })}
      </div>
    </motion.div>
  )
}

// =============================================================================
// CoachingPanel — personalised tips based on current score profile
// =============================================================================
function CoachingPanel() {
  const { coaching, fetchCoaching } = useScoreStore()
  const [loading, setLoading]      = useState(false)

  useEffect(() => {
    setLoading(true)
    fetchCoaching().finally(() => setLoading(false))
  }, [fetchCoaching])

  const TIP_ICONS = {
    success: CheckCircle,
    tip:     Lightbulb,
    warning: AlertTriangle,
    caution: AlertTriangle,
    danger:  AlertTriangle,
  }

  const TIP_CLASSES = {
    success: 'coaching-tip-success',
    tip:     'coaching-tip-tip',
    warning: 'coaching-tip-warning',
    caution: 'coaching-tip-caution',
    danger:  'coaching-tip-danger',
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.25 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Coaching Insights</p>
        <button
          onClick={() => {
            setLoading(true)
            fetchCoaching().finally(() => setLoading(false))
          }}
          className="btn-icon btn-ghost p-1"
          title="Refresh coaching"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'text-text-faint'} />
        </button>
      </div>

      {loading && (!coaching || coaching.length === 0) ? (
        <div className="flex items-center justify-center h-24">
          <Loader2 size={20} className="animate-spin text-primary" />
        </div>
      ) : !coaching || coaching.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center text-text-faint text-xs gap-2">
          <Lightbulb size={20} className="opacity-40" />
          <span>Start chatting to get personalised coaching tips.</span>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <AnimatePresence>
            {coaching.map((tip, i) => {
              const Icon      = TIP_ICONS[tip.type]  || Lightbulb
              const tipClass  = TIP_CLASSES[tip.type] || 'coaching-tip-tip'
              return (
                <motion.div
                  key={`${tip.title}-${i}`}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.05 * i }}
                  className={tipClass}
                >
                  <Icon size={13} className="flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-xs mb-0.5">{tip.title}</p>
                    <p className="text-[11px] opacity-80 leading-relaxed">{tip.message}</p>
                  </div>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  )
}

// =============================================================================
// BehaviorStatsCard — copy/paste ratio, trap stats, session stats
// =============================================================================
function BehaviorStatsCard() {
  const {
    eli5_count,
    eli5_average,
    rubber_duck_count,
    rubber_duck_depth_avg,
    traps_caught,
    traps_missed,
    trapCatchRate,
    copy_paste_events,
    total_messages,
  } = useScoreStore()

  const stats = [
    {
      icon:  '📝',
      label: 'ELI5 Gates',
      value: eli5_count,
      sub:   eli5_count > 0 ? `avg ${eli5_average}/100` : 'none yet',
      color: eli5_average >= 60 ? '#10b981' : '#f59e0b',
    },
    {
      icon:  '🦆',
      label: 'Rubber Duck',
      value: rubber_duck_count,
      sub:   rubber_duck_count > 0 ? `avg depth ${rubber_duck_depth_avg}/100` : 'none yet',
      color: rubber_duck_depth_avg >= 60 ? '#10b981' : '#f59e0b',
    },
    {
      icon:  '🎯',
      label: 'Traps Caught',
      value: traps_caught,
      sub:   (traps_caught + traps_missed) > 0 ? `${trapCatchRate ?? 0}% catch rate` : 'none resolved',
      color: (trapCatchRate ?? 0) >= 50 ? '#10b981' : '#ef4444',
    },
    {
      icon:  '📋',
      label: 'Copy Events',
      value: copy_paste_events,
      sub:   copy_paste_events > 5 ? 'high — read more carefully' : copy_paste_events > 0 ? 'moderate' : 'none',
      color: copy_paste_events > 5 ? '#ef4444' : copy_paste_events > 0 ? '#f59e0b' : '#10b981',
    },
    {
      icon:  '💬',
      label: 'Messages Sent',
      value: total_messages,
      sub:   total_messages > 0 ? 'questions analysed' : 'none yet',
      color: '#6366f1',
    },
    {
      icon:  '⚠️',
      label: 'Traps Missed',
      value: traps_missed,
      sub:   traps_missed > 0 ? 'read more critically' : 'none missed',
      color: traps_missed > 0 ? '#ef4444' : '#10b981',
    },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.3 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Behavioral Signals</p>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        Raw metrics driving your autonomy score.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {stats.map(stat => (
          <div
            key={stat.label}
            className="flex flex-col gap-1 p-3 rounded-lg bg-surface-muted border border-surface-border hover:border-surface-hover transition-colors"
          >
            <div className="flex items-center gap-1.5">
              <span className="text-base">{stat.icon}</span>
              <span className="text-[10px] text-text-faint font-medium uppercase tracking-wide">
                {stat.label}
              </span>
            </div>
            <p
              className="text-xl font-black tabular-nums leading-none"
              style={{ color: stat.color }}
            >
              <AnimatedNumber value={stat.value} />
            </p>
            <p className="text-[10px] text-text-faint">{stat.sub}</p>
          </div>
        ))}
      </div>
    </motion.div>
  )
}

// =============================================================================
// Leaderboard — top users ranked by score_reel
// =============================================================================
function LeaderboardCard() {
  const [leaderboard, setLeaderboard] = useState([])
  const [myRank,      setMyRank]      = useState(null)
  const [loading,     setLoading]     = useState(false)
  const [expanded,    setExpanded]    = useState(false)

  async function loadLeaderboard() {
    setLoading(true)
    try {
      const res = await api.get('/score/leaderboard')
      const { leaderboard: lb, myRank: rank } = res.data.data
      setLeaderboard(lb || [])
      setMyRank(rank)
    } catch {
      toast.error('Could not load leaderboard.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLeaderboard()
  }, [])

  const displayRows = expanded ? leaderboard : leaderboard.slice(0, 5)

  const RANK_MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.35 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Leaderboard</p>
        <div className="flex items-center gap-2">
          {myRank && (
            <span className="badge badge-primary text-[10px]">
              <Trophy size={9} />
              Rank #{myRank}
            </span>
          )}
          <button
            onClick={loadLeaderboard}
            className="btn-icon btn-ghost p-1"
            title="Refresh"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'text-text-faint'} />
          </button>
        </div>
      </div>

      <p className="text-xs text-text-faint mb-4 -mt-2">
        Anonymous — only top 3 names are revealed.
      </p>

      {loading && leaderboard.length === 0 ? (
        <div className="flex items-center justify-center h-24">
          <Loader2 size={20} className="animate-spin text-primary" />
        </div>
      ) : leaderboard.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center text-xs text-text-faint gap-2">
          <Trophy size={20} className="opacity-40" />
          <span>No other users yet. Be the first to climb the board!</span>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <AnimatePresence>
              {displayRows.map((entry, i) => {
                const tier = entry.autonomyTier || deriveAutonomyTier(entry.autonomie_cognitive || 50)
                return (
                  <motion.div
                    key={entry.rank}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.04 * i }}
                    className={[
                      'flex items-center gap-3 px-3 py-2 rounded-lg transition-colors',
                      entry.isMe
                        ? 'bg-primary/10 border border-primary/20'
                        : 'hover:bg-surface-muted border border-transparent',
                    ].join(' ')}
                  >
                    {/* Rank */}
                    <div className="w-6 text-center flex-shrink-0">
                      {RANK_MEDALS[entry.rank] ? (
                        <span className="text-base">{RANK_MEDALS[entry.rank]}</span>
                      ) : (
                        <span className="text-xs text-text-faint font-mono">#{entry.rank}</span>
                      )}
                    </div>

                    {/* Name + tier */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-xs font-semibold truncate ${entry.isMe ? 'text-primary-300' : 'text-text'}`}>
                          {entry.name}
                        </span>
                        {entry.isMe && (
                          <span className="text-[10px] text-primary-400 font-medium">(you)</span>
                        )}
                      </div>
                      <span
                        className="text-[10px] font-medium"
                        style={{ color: tier.color }}
                      >
                        {tier.label}
                      </span>
                    </div>

                    {/* Stats */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {entry.traps_caught > 0 && (
                        <span className="text-[10px] text-success">
                          🎯 {entry.traps_caught}
                        </span>
                      )}
                      <div className="text-right">
                        <p
                          className="text-sm font-black tabular-nums"
                          style={{ color: scoreToColor(entry.score_reel) }}
                        >
                          {entry.score_reel}
                        </p>
                        <p className="text-[10px] text-text-faint leading-none">score</p>
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>

          {leaderboard.length > 5 && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="w-full mt-3 btn btn-ghost text-xs text-text-faint flex items-center justify-center gap-1"
            >
              {expanded ? (
                <><ChevronUp size={12} /> Show less</>
              ) : (
                <><ChevronDown size={12} /> Show all {leaderboard.length} users</>
              )}
            </button>
          )}
        </>
      )}
    </motion.div>
  )
}

// =============================================================================
// AssistanceLevelExplainer — explains the current assistance level
// =============================================================================
function AssistanceLevelCard() {
  const { assistance_level, autonomie_cognitive } = useScoreStore()
  const level = assistance_level ?? 3

  const LEVEL_DETAILS = [
    {
      level:  3,
      icon:   '🟢',
      label:  'Full Assistance',
      color:  '#10b981',
      desc:   'You receive complete answers, working code, and step-by-step explanations. This is the starting level.',
      unlock: 'Maintain Autonomie Cognitive ≥ 75',
      how:    'Complete ELI5 gates well, catch AI traps, write deep rubber duck sessions.',
    },
    {
      level:  2,
      icon:   '🟡',
      label:  'Pseudocode Only',
      color:  '#f59e0b',
      desc:   'The AI gives structural hints and pseudocode, but no runnable code. Implementation is on you.',
      unlock: 'Raise Autonomie Cognitive ≥ 75',
      how:    'Slow down, read responses carefully, improve ELI5 summary quality.',
    },
    {
      level:  1,
      icon:   '🟠',
      label:  'Documentation Guide',
      color:  '#f97316',
      desc:   'The AI only provides documentation links and search terms. No code, no pseudocode.',
      unlock: 'Raise Autonomie Cognitive ≥ 50',
      how:    'Submit thoughtful rubber duck context, avoid rapid-fire prompting.',
    },
    {
      level:  0,
      icon:   '🔴',
      label:  'Socratic Mode',
      color:  '#ef4444',
      desc:   'The AI responds with questions only. No answers, no hints, no documentation. This forces genuine thinking.',
      unlock: 'Raise Autonomie Cognitive ≥ 25',
      how:    'Complete blind mode challenges, catch traps, slow down between messages.',
    },
  ]

  const current = LEVEL_DETAILS[3 - level] || LEVEL_DETAILS[0]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.4 }}
      className="card p-5"
    >
      <div className="section-header">
        <p className="section-title">Assistance Level</p>
        <span
          className="badge text-[11px]"
          style={{
            color:       current.color,
            background:  current.color + '15',
            border:      `1px solid ${current.color}30`,
          }}
        >
          {current.icon} Level {level}
        </span>
      </div>

      {/* Level selector (visual only) */}
      <div className="flex gap-1.5 mb-4">
        {LEVEL_DETAILS.slice().reverse().map(ld => (
          <div
            key={ld.level}
            className="flex-1 h-2 rounded-full transition-all duration-300"
            style={{
              background: ld.level <= level ? ld.color : 'rgba(42,42,64,0.6)',
              opacity:    ld.level === level ? 1 : ld.level < level ? 0.7 : 0.25,
              boxShadow:  ld.level === level ? `0 0 8px ${ld.color}60` : 'none',
            }}
          />
        ))}
      </div>

      {/* Current level description */}
      <div
        className="rounded-xl p-4 mb-4"
        style={{
          background:  current.color + '08',
          border:      `1px solid ${current.color}25`,
        }}
      >
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xl">{current.icon}</span>
          <span
            className="text-sm font-bold"
            style={{ color: current.color }}
          >
            {current.label}
          </span>
        </div>
        <p className="text-xs text-text-muted leading-relaxed">{current.desc}</p>
      </div>

      {/* Autonomy progress toward next level */}
      {level < 3 && (
        <div className="rounded-lg p-3 bg-surface-muted border border-surface-border">
          <p className="text-xs font-semibold text-text mb-1 flex items-center gap-1.5">
            <TrendingUp size={12} className="text-success" />
            How to level up:
          </p>
          <p className="text-[11px] text-text-muted mb-2">{current.how}</p>
          <div>
            <div className="flex items-center justify-between text-[10px] text-text-faint mb-1">
              <span>Autonomie Cognitive</span>
              <span style={{ color: scoreToColor(autonomie_cognitive) }}>
                {autonomie_cognitive} / {level < 3 ? (level < 2 ? (level < 1 ? 25 : 50) : 75) : 75}
              </span>
            </div>
            <div className="score-bar h-1.5">
              <motion.div
                className="score-bar-fill rounded-full"
                style={{ background: scoreToColor(autonomie_cognitive) }}
                initial={{ width: 0 }}
                animate={{ width: `${autonomie_cognitive}%` }}
                transition={{ duration: 0.9 }}
              />
            </div>
          </div>
        </div>
      )}

      {level === 3 && (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-success/8 border border-success/20">
          <CheckCircle size={14} className="text-success flex-shrink-0" />
          <p className="text-xs text-success font-medium">
            Maximum assistance level unlocked. Keep your Autonomie Cognitive ≥ 75 to maintain it.
          </p>
        </div>
      )}
    </motion.div>
  )
}

// =============================================================================
// DemoControls — visible in development for live demo purposes
// =============================================================================
function DemoControls() {
  const { demoBoost, demoPenalty } = useScoreStore()
  const [loading, setLoading]     = useState(null)

  if (import.meta.env.PROD) return null

  const BOOSTS = [
    { key: 'ELI5_EXCELLENT',         label: 'ELI5 Excellent',    icon: '📝' },
    { key: 'TRAP_CAUGHT',            label: 'Caught a Trap',      icon: '🎯' },
    { key: 'BLIND_MODE_PASS',        label: 'Blind Mode Pass',   icon: '✅' },
    { key: 'RUBBER_DUCK_EXCELLENT',  label: 'Rubber Duck +++',   icon: '🦆' },
  ]

  const PENALTIES = [
    { key: 'COPY_FAST',             label: 'Fast Copy',          icon: '⚡' },
    { key: 'TRAP_MISSED',           label: 'Missed Trap',        icon: '⚠️' },
    { key: 'RAPID_FIRE',            label: 'Rapid Prompting',    icon: '🔥' },
  ]

  async function runBoost(key) {
    setLoading(key)
    const r = await demoBoost(key)
    setLoading(null)
    if (r.success) toast.success(`Demo boost: ${key}`, { duration: 2000 })
    else toast.error(r.error || 'Failed')
  }

  async function runPenalty(key) {
    setLoading(key)
    const r = await demoPenalty(key)
    setLoading(null)
    if (r.success) toast(`Demo penalty: ${key}`, { icon: '📉', duration: 2000 })
    else toast.error(r.error || 'Failed')
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.45 }}
      className="card p-5 border-warning/20"
      style={{ background: 'rgba(245,158,11,0.03)' }}
    >
      <div className="section-header">
        <p className="section-title">🎮 Demo Controls</p>
        <span className="badge badge-warning text-[10px]">DEV ONLY</span>
      </div>
      <p className="text-xs text-text-faint mb-4 -mt-2">
        Simulate score events for live demonstration. Disabled in production.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <p className="text-[11px] font-semibold text-success mb-2 flex items-center gap-1">
            <TrendingUp size={11} /> Positive Events
          </p>
          <div className="flex flex-col gap-1.5">
            {BOOSTS.map(b => (
              <button
                key={b.key}
                onClick={() => runBoost(b.key)}
                disabled={loading === b.key}
                className="btn btn-success btn-sm text-xs justify-start gap-2"
              >
                {loading === b.key
                  ? <Loader2 size={11} className="animate-spin" />
                  : <span>{b.icon}</span>
                }
                {b.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[11px] font-semibold text-danger mb-2 flex items-center gap-1">
            <TrendingDown size={11} /> Negative Events
          </p>
          <div className="flex flex-col gap-1.5">
            {PENALTIES.map(p => (
              <button
                key={p.key}
                onClick={() => runPenalty(p.key)}
                disabled={loading === p.key}
                className="btn btn-danger btn-sm text-xs justify-start gap-2"
              >
                {loading === p.key
                  ? <Loader2 size={11} className="animate-spin" />
                  : <span>{p.icon}</span>
                }
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  )
}

// =============================================================================
// Main Dashboard Page
// =============================================================================
export default function DashboardPage() {
  const { fetchScore, isLoading } = useScoreStore()
  const { user }                 = useAuthStore()

  // Fetch on mount
  useEffect(() => {
    fetchScore()
  }, [fetchScore])

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="max-w-dashboard mx-auto px-4 py-6 pb-12">

        {/* ── Page header ────────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 flex items-center justify-between"
        >
          <div>
            <h1 className="text-xl font-bold text-text mb-0.5">
              Dashboard
            </h1>
            <p className="text-sm text-text-muted">
              {user?.name ? `${user.name}'s cognitive autonomy snapshot` : 'Your cognitive autonomy snapshot'}
            </p>
          </div>

          <button
            onClick={() => fetchScore()}
            disabled={isLoading}
            className="btn btn-secondary btn-sm text-xs"
          >
            {isLoading
              ? <Loader2 size={12} className="animate-spin" />
              : <RefreshCw size={12} />
            }
            Refresh
          </button>
        </motion.div>

        {/* ── Grid layout ────────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

          {/* ── Left column (full width on mobile, 2/3 on large) ─────────── */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            {/* Big score card */}
            <BigScoreCard />

            {/* Score history chart */}
            <HistoryChart />

            {/* 4 proof dimensions */}
            <SubScoreGrid />

            {/* Behavioral signals */}
            <BehaviorStatsCard />

            {/* Demo controls (dev only) */}
            <DemoControls />
          </div>

          {/* ── Right column (full width on mobile, 1/3 on large) ─────────── */}
          <div className="flex flex-col gap-4">
            {/* Radar chart */}
            <RadarCard />

            {/* Assistance level explainer */}
            <AssistanceLevelCard />

            {/* Coaching tips */}
            <CoachingPanel />

            {/* Leaderboard */}
            <LeaderboardCard />
          </div>

        </div>

        {/* ── Footer note ─────────────────────────────────────────────────── */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8 }}
          className="text-center text-[11px] text-text-faint mt-8"
        >
          Scores update in real time via WebSocket · Based on 4 proof dimensions of genuine comprehension
        </motion.p>
      </div>
    </div>
  )
}
