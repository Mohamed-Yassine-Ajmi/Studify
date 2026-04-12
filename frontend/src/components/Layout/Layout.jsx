// =============================================================================
// SocraticAI - Layout.jsx
// Main app shell: collapsible sidebar, top header, right score panel, content
// =============================================================================

import { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Brain,
  MessageSquare,
  LayoutDashboard,
  TrendingUp,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Wifi,
  WifiOff,
  Zap,
  Target,
  Award,
  Settings,
  Bell,
} from 'lucide-react'
import toast from 'react-hot-toast'

import useAuthStore  from '../../store/authStore'
import useScoreStore, { ASSISTANCE_INFO, deriveAutonomyTier, scoreToColor } from '../../store/scoreStore'
import useChatStore  from '../../store/chatStore'
import { isConnected } from '../../services/socket'

// =============================================================================
// Navigation items
// =============================================================================
const NAV_ITEMS = [
  {
    to:    '/chat',
    icon:  MessageSquare,
    label: 'Chat',
    desc:  'Socratic conversation',
  },
  {
    to:    '/dashboard',
    icon:  LayoutDashboard,
    label: 'Dashboard',
    desc:  'Score overview',
  },
  {
    to:    '/progress',
    icon:  TrendingUp,
    label: 'Progress',
    desc:  'History & analytics',
  },
]

// =============================================================================
// Score Ring — circular SVG progress indicator
// =============================================================================
function ScoreRing({ score, size = 48, strokeWidth = 5, color }) {
  const radius      = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset      = circumference - (score / 100) * circumference
  const ringColor   = color || scoreToColor(score)

  return (
    <svg width={size} height={size} className="score-ring-svg">
      {/* Track */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="rgba(42,42,64,0.8)"
        strokeWidth={strokeWidth}
      />
      {/* Fill */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={ringColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        style={{
          transform:       'rotate(-90deg)',
          transformOrigin: '50% 50%',
          transition:      'stroke-dashoffset 0.8s cubic-bezier(0.4,0,0.2,1), stroke 0.4s ease',
          filter:          `drop-shadow(0 0 4px ${ringColor}60)`,
        }}
      />
    </svg>
  )
}

// =============================================================================
// Mini score widget shown in the sidebar
// =============================================================================
function SidebarScoreWidget({ collapsed }) {
  const {
    score_reel,
    autonomie_cognitive,
    assistance_level,
    assistanceInfo,
    autonomyTier,
    pendingDeltas,
  } = useScoreStore()

  const info = assistanceInfo || ASSISTANCE_INFO[assistance_level ?? 3]
  const tier = autonomyTier   || deriveAutonomyTier(autonomie_cognitive)

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-3 px-2 py-3">
        {/* Compact score ring */}
        <div className="relative">
          <ScoreRing score={score_reel} size={44} />
          <span
            className="absolute inset-0 flex items-center justify-center text-[10px] font-bold"
            style={{ color: scoreToColor(score_reel) }}
          >
            {score_reel}
          </span>
        </div>

        {/* Assistance level dot */}
        <div
          className="w-2 h-2 rounded-full"
          style={{ backgroundColor: info?.color || '#10b981' }}
          title={info?.label}
        />
      </div>
    )
  }

  return (
    <div className="mx-3 mb-4 rounded-xl p-3 bg-surface-muted border border-surface-border relative overflow-hidden">
      {/* Background glow */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          background: `radial-gradient(circle at top right, ${scoreToColor(score_reel)}, transparent 70%)`,
        }}
      />

      <div className="relative flex items-center gap-3">
        {/* Score ring */}
        <div className="relative flex-shrink-0">
          <ScoreRing score={score_reel} size={52} />
          <span
            className="absolute inset-0 flex items-center justify-center text-sm font-bold animated-counter"
            style={{ color: scoreToColor(score_reel) }}
          >
            {score_reel}
          </span>

          {/* Delta ticks */}
          <AnimatePresence>
            {pendingDeltas
              .filter(d => d.field === 'score_reel')
              .map(delta => (
                <motion.span
                  key={delta.id}
                  initial={{ opacity: 1, y: 0 }}
                  animate={{ opacity: 0, y: delta.amount > 0 ? -16 : 16 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.6 }}
                  className="absolute -top-1 -right-1 text-[10px] font-bold pointer-events-none"
                  style={{ color: delta.amount > 0 ? '#10b981' : '#ef4444' }}
                >
                  {delta.amount > 0 ? `+${delta.amount}` : delta.amount}
                </motion.span>
              ))}
          </AnimatePresence>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-text mb-0.5">Real Score</p>

          {/* Autonomy tier pill */}
          <span
            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium"
            style={{
              color:      tier.color,
              background: tier.bg,
              border:     `1px solid ${tier.color}30`,
            }}
          >
            {tier.label}
          </span>
        </div>
      </div>

      {/* Autonomy bar */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-[10px] text-text-faint mb-1">
          <span>Autonomy</span>
          <span className="font-medium" style={{ color: scoreToColor(autonomie_cognitive) }}>
            {autonomie_cognitive}%
          </span>
        </div>
        <div className="score-bar h-1.5">
          <motion.div
            className="score-bar-fill h-full"
            style={{ background: scoreToColor(autonomie_cognitive) }}
            initial={{ width: 0 }}
            animate={{ width: `${autonomie_cognitive}%` }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
          />
        </div>
      </div>

      {/* Assistance level badge */}
      <div className="mt-2 flex items-center gap-1.5">
        <span className="text-[10px] text-text-faint">Mode:</span>
        <span
          className="text-[10px] font-medium px-1.5 py-0.5 rounded"
          style={{
            color:      info?.color || '#10b981',
            background: (info?.color || '#10b981') + '18',
          }}
        >
          {info?.icon} {info?.label}
        </span>
      </div>
    </div>
  )
}

// =============================================================================
// Sidebar
// =============================================================================
function Sidebar({ collapsed, onToggle }) {
  const navigate   = useNavigate()
  const { user, logout, initials } = useAuthStore()
  const { trapStats } = useChatStore()

  async function handleLogout() {
    await logout()
    toast.success('Logged out. See you next time! 👋')
    navigate('/login', { replace: true })
  }

  return (
    <motion.aside
      className="sidebar-shell flex flex-col relative z-10"
      animate={{ width: collapsed ? 64 : 280 }}
      transition={{ duration: 0.25, ease: 'easeInOut' }}
      style={{ minWidth: collapsed ? 64 : 280 }}
    >
      {/* ── Logo ────────────────────────────────────────────────────────── */}
      <div
        className="flex items-center px-4 border-b border-surface-border flex-shrink-0"
        style={{ height: 60 }}
      >
        <AnimatePresence mode="wait">
          {collapsed ? (
            <motion.div
              key="icon"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mx-auto"
            >
              <div className="w-8 h-8 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center">
                <Brain size={16} className="text-primary-300" />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="full"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-2.5"
            >
              <div className="w-8 h-8 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center flex-shrink-0">
                <Brain size={16} className="text-primary-300" />
              </div>
              <span
                className="text-lg font-extrabold tracking-tight"
                style={{
                  background: 'linear-gradient(135deg, #6366f1, #818cf8)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                }}
              >
                SocraticAI
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Score widget ─────────────────────────────────────────────────── */}
      <div className="pt-4 flex-shrink-0">
        <SidebarScoreWidget collapsed={collapsed} />
      </div>

      {/* ── Navigation ───────────────────────────────────────────────────── */}
      <nav className="flex-1 px-2 overflow-y-auto scrollbar-none">
        {!collapsed && (
          <p className="section-title px-2 mb-2">Navigation</p>
        )}

        <div className="flex flex-col gap-1">
          {NAV_ITEMS.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                [
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer no-underline',
                  isActive
                    ? 'bg-primary/10 text-primary-300 border border-primary/20'
                    : 'text-text-muted hover:text-text hover:bg-surface-light border border-transparent',
                  collapsed ? 'justify-center px-2' : '',
                ].join(' ')
              }
              title={collapsed ? item.label : undefined}
            >
              {({ isActive }) => (
                <>
                  <item.icon
                    size={18}
                    className={isActive ? 'text-primary-300' : ''}
                    style={{ flexShrink: 0 }}
                  />
                  <AnimatePresence>
                    {!collapsed && (
                      <motion.span
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: 'auto' }}
                        exit={{ opacity: 0, width: 0 }}
                        className="overflow-hidden whitespace-nowrap"
                      >
                        {item.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </>
              )}
            </NavLink>
          ))}
        </div>

        {/* Trap stats section — only show when there are traps */}
        {!collapsed && trapStats.total > 0 && (
          <div className="mt-6">
            <p className="section-title px-2 mb-2">Session Traps</p>
            <div className="mx-1 rounded-lg bg-surface-muted border border-surface-border p-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'Total',  value: trapStats.total,  color: '#94a3b8' },
                  { label: 'Caught', value: trapStats.caught, color: '#10b981' },
                  { label: 'Missed', value: trapStats.missed, color: '#ef4444' },
                ].map(stat => (
                  <div key={stat.label}>
                    <p className="text-base font-bold" style={{ color: stat.color }}>
                      {stat.value}
                    </p>
                    <p className="text-[10px] text-text-faint">{stat.label}</p>
                  </div>
                ))}
              </div>
              {trapStats.total > 0 && (
                <div className="mt-2">
                  <div className="score-bar h-1">
                    <div
                      className="score-bar-fill"
                      style={{
                        width: `${trapStats.catchRate || 0}%`,
                        background: '#10b981',
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-text-faint mt-1 text-center">
                    {trapStats.catchRate || 0}% catch rate
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </nav>

      {/* ── User info + logout ────────────────────────────────────────────── */}
      <div className="flex-shrink-0 border-t border-surface-border p-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            {/* Avatar */}
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
              style={{
                background: 'linear-gradient(135deg, #6366f1, #818cf8)',
                color:      '#fff',
              }}
              title={user?.name}
            >
              {useAuthStore.getState().initials()}
            </div>

            {/* Logout icon */}
            <button
              onClick={handleLogout}
              className="btn-icon btn-ghost p-1.5 text-text-faint hover:text-danger"
              title="Log out"
            >
              <LogOut size={14} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            {/* Avatar */}
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
              style={{
                background: 'linear-gradient(135deg, #6366f1, #818cf8)',
                color:      '#fff',
              }}
            >
              {useAuthStore.getState().initials()}
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-text truncate">{user?.name}</p>
              <p className="text-xs text-text-faint truncate">{user?.email}</p>
            </div>

            <button
              onClick={handleLogout}
              className="btn-icon btn-ghost p-1.5 text-text-faint hover:text-danger flex-shrink-0"
              title="Log out"
            >
              <LogOut size={14} />
            </button>
          </div>
        )}
      </div>

      {/* ── Collapse toggle button ────────────────────────────────────────── */}
      <button
        onClick={onToggle}
        className="absolute -right-3 top-[74px] w-6 h-6 rounded-full bg-surface border border-surface-border flex items-center justify-center z-20 hover:bg-surface-light transition-colors shadow-card"
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed
          ? <ChevronRight size={12} className="text-text-muted" />
          : <ChevronLeft  size={12} className="text-text-muted" />
        }
      </button>
    </motion.aside>
  )
}

// =============================================================================
// Header
// =============================================================================
function Header({ onMobileMenuToggle }) {
  const location   = useLocation()
  const { score_reel, autonomie_cognitive, assistance_level, assistanceInfo } = useScoreStore()
  const { activeSession } = useChatStore()
  const [socketOn, setSocketOn] = useState(isConnected())

  // Poll socket status every 5 seconds
  useEffect(() => {
    const id = setInterval(() => setSocketOn(isConnected()), 5000)
    return () => clearInterval(id)
  }, [])

  // Derive page title from current route
  const pageTitle = (() => {
    if (location.pathname.startsWith('/chat'))      return 'Socratic Chat'
    if (location.pathname.startsWith('/dashboard')) return 'Dashboard'
    if (location.pathname.startsWith('/progress'))  return 'Progress'
    return 'SocraticAI'
  })()

  const info = assistanceInfo || ASSISTANCE_INFO[assistance_level ?? 3]

  return (
    <header className="header-shell flex-shrink-0">
      {/* Left: mobile menu + page title */}
      <div className="flex items-center gap-3">
        {/* Mobile menu button */}
        <button
          className="lg:hidden btn-icon btn-ghost"
          onClick={onMobileMenuToggle}
          aria-label="Open menu"
        >
          <Menu size={18} />
        </button>

        <div>
          <h1 className="text-sm font-semibold text-text">{pageTitle}</h1>
          {activeSession && (
            <p className="text-xs text-text-faint truncate max-w-[200px]">
              {activeSession.topic}
            </p>
          )}
        </div>
      </div>

      {/* Right: score chips + connection indicator */}
      <div className="flex items-center gap-2">
        {/* Score chips — compact score summary */}
        <div className="hidden sm:flex items-center gap-1.5">
          {/* Real Score */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold"
            style={{
              background: scoreToColor(score_reel) + '12',
              borderColor: scoreToColor(score_reel) + '30',
              color: scoreToColor(score_reel),
            }}
          >
            <Zap size={11} />
            <span className="animated-counter">{score_reel}</span>
          </div>

          {/* Autonomy */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold"
            style={{
              background: scoreToColor(autonomie_cognitive) + '12',
              borderColor: scoreToColor(autonomie_cognitive) + '30',
              color: scoreToColor(autonomie_cognitive),
            }}
          >
            <Target size={11} />
            <span className="animated-counter">{autonomie_cognitive}%</span>
          </div>

          {/* Assistance level */}
          <div
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium"
            style={{
              background:  (info?.color || '#10b981') + '12',
              borderColor: (info?.color || '#10b981') + '30',
              color:       info?.color || '#10b981',
            }}
            title={info?.description}
          >
            <span>{info?.icon}</span>
            <span className="hidden lg:inline">{info?.label}</span>
          </div>
        </div>

        {/* Socket connection indicator */}
        <div
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs"
          title={socketOn ? 'Real-time sync active' : 'Disconnected from server'}
        >
          {socketOn
            ? <Wifi size={12} className="text-success" />
            : <WifiOff size={12} className="text-danger" />
          }
          <span className={socketOn ? 'text-success' : 'text-danger'}>
            {socketOn ? 'Live' : 'Off'}
          </span>
        </div>
      </div>
    </header>
  )
}

// =============================================================================
// Mobile drawer overlay
// =============================================================================
function MobileDrawer({ open, onClose }) {
  const navigate = useNavigate()
  const { user, logout, initials } = useAuthStore()
  const {
    score_reel,
    autonomie_cognitive,
    assistance_level,
    assistanceInfo,
    autonomyTier,
  } = useScoreStore()

  const info = assistanceInfo || ASSISTANCE_INFO[assistance_level ?? 3]
  const tier = autonomyTier   || deriveAutonomyTier(autonomie_cognitive)

  async function handleLogout() {
    onClose()
    await logout()
    toast.success('Logged out. See you next time! 👋')
    navigate('/login', { replace: true })
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* Drawer */}
          <motion.div
            className="fixed top-0 left-0 bottom-0 z-50 w-72 bg-surface border-r border-surface-border flex flex-col lg:hidden shadow-card-hover"
            initial={{ x: -288 }}
            animate={{ x: 0 }}
            exit={{ x: -288 }}
            transition={{ type: 'spring', stiffness: 400, damping: 40 }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 h-14 border-b border-surface-border">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center">
                  <Brain size={14} className="text-primary-300" />
                </div>
                <span
                  className="text-base font-extrabold"
                  style={{
                    background: 'linear-gradient(135deg, #6366f1, #818cf8)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    backgroundClip: 'text',
                  }}
                >
                  SocraticAI
                </span>
              </div>
              <button onClick={onClose} className="btn-icon btn-ghost">
                <X size={18} />
              </button>
            </div>

            {/* Score strip */}
            <div className="mx-3 mt-4 mb-2 rounded-xl p-3 bg-surface-muted border border-surface-border">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <ScoreRing score={score_reel} size={48} />
                  <span
                    className="absolute inset-0 flex items-center justify-center text-xs font-bold"
                    style={{ color: scoreToColor(score_reel) }}
                  >
                    {score_reel}
                  </span>
                </div>
                <div>
                  <p className="text-xs font-semibold text-text">Real Score</p>
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium mt-0.5"
                    style={{ color: tier.color, background: tier.bg }}
                  >
                    {tier.label}
                  </span>
                </div>
              </div>
            </div>

            {/* Nav */}
            <nav className="flex-1 px-2 py-2">
              {NAV_ITEMS.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    [
                      'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium mb-1 no-underline transition-all',
                      isActive
                        ? 'bg-primary/10 text-primary-300 border border-primary/20'
                        : 'text-text-muted hover:text-text hover:bg-surface-light border border-transparent',
                    ].join(' ')
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon size={18} className={isActive ? 'text-primary-300' : ''} />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>

            {/* User + logout */}
            <div className="border-t border-surface-border p-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                  style={{ background: 'linear-gradient(135deg, #6366f1, #818cf8)', color: '#fff' }}
                >
                  {useAuthStore.getState().initials()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-text truncate">{user?.name}</p>
                  <p className="text-xs text-text-faint truncate">{user?.email}</p>
                </div>
                <button
                  onClick={handleLogout}
                  className="btn-icon btn-ghost p-1.5 text-text-faint hover:text-danger"
                >
                  <LogOut size={14} />
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// =============================================================================
// Main Layout
// =============================================================================
export default function Layout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen,   setMobileMenuOpen]   = useState(false)

  // Fetch initial scores on mount
  const { fetchScore } = useScoreStore()
  useEffect(() => {
    fetchScore()
  }, [fetchScore])

  return (
    <div className="app-shell">
      {/* ── Desktop sidebar ─────────────────────────────────────────────── */}
      <div className="hidden lg:block">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(v => !v)}
        />
      </div>

      {/* ── Mobile drawer ───────────────────────────────────────────────── */}
      <MobileDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {/* ── Main content area ────────────────────────────────────────────── */}
      <div className="main-shell">
        {/* Header */}
        <Header onMobileMenuToggle={() => setMobileMenuOpen(true)} />

        {/* Page content via Outlet */}
        <main className="content-shell">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
