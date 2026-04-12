// =============================================================================
// SocraticAI - Login Page
// Animated auth page with register / login tabs, validation, and form UX
// =============================================================================

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Eye, EyeOff, Brain, Zap, Shield, TrendingUp, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import useAuthStore from '../store/authStore'

// =============================================================================
// Feature list shown on the left panel
// =============================================================================
const FEATURES = [
  {
    icon: Brain,
    title: 'Cognitive Autonomy Engine',
    desc: 'Your autonomy score adapts in real time based on how you think, not just what you ask.',
    color: '#6366f1',
  },
  {
    icon: Shield,
    title: 'AI Trap Detection',
    desc: 'Subtle errors are injected into AI responses. Catching them skyrockets your critical-reading score.',
    color: '#10b981',
  },
  {
    icon: Zap,
    title: 'Healthy Friction Gates',
    desc: 'Rubber Duck pre-thinking and ELI5 summaries force genuine understanding before you move on.',
    color: '#f59e0b',
  },
  {
    icon: TrendingUp,
    title: 'Measurable Progress',
    desc: 'Four proof dimensions — Transfer, Causality, Error Detection, Question Quality — tracked over time.',
    color: '#3b82f6',
  },
]

// =============================================================================
// Animated background grid
// =============================================================================
function BackgroundGrid() {
  return (
    <div
      className="absolute inset-0 opacity-[0.025] pointer-events-none"
      style={{
        backgroundImage: `
          linear-gradient(rgba(99,102,241,1) 1px, transparent 1px),
          linear-gradient(90deg, rgba(99,102,241,1) 1px, transparent 1px)
        `,
        backgroundSize: '48px 48px',
      }}
    />
  )
}

// =============================================================================
// Input field component
// =============================================================================
function FormInput({
  label,
  id,
  type = 'text',
  value,
  onChange,
  placeholder,
  error,
  autoComplete,
  icon: Icon,
  rightElement,
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-text-muted uppercase tracking-wider">
        {label}
      </label>
      <div className="relative">
        {Icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-text-faint pointer-events-none">
            <Icon size={15} />
          </div>
        )}
        <input
          id={id}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className={[
            'input w-full text-sm',
            Icon ? 'pl-9' : 'pl-3',
            rightElement ? 'pr-10' : 'pr-3',
            error ? 'border-danger/60 focus:border-danger focus:ring-danger/20' : '',
          ].join(' ')}
        />
        {rightElement && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            {rightElement}
          </div>
        )}
      </div>
      <AnimatePresence mode="wait">
        {error && (
          <motion.p
            key="error"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="text-xs text-danger flex items-center gap-1"
          >
            <span>⚠</span> {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

// =============================================================================
// Login form
// =============================================================================
function LoginForm({ onSwitch }) {
  const navigate  = useNavigate()
  const { login, isLoading, error, clearError } = useAuthStore()

  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [errors,   setErrors]   = useState({})

  // Clear store error when user starts typing again
  useEffect(() => { clearError() }, [email, password]) // eslint-disable-line

  function validate() {
    const e = {}
    if (!email.trim())              e.email    = 'Email is required.'
    else if (!/\S+@\S+\.\S+/.test(email)) e.email = 'Enter a valid email.'
    if (!password)                  e.password = 'Password is required.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function handleSubmit(evt) {
    evt.preventDefault()
    if (!validate()) return

    const result = await login({ email: email.trim().toLowerCase(), password })
    if (result.success) {
      toast.success(`Welcome back, ${result.user.name}! 🧠`)
      navigate('/chat', { replace: true })
    } else {
      toast.error(result.error || 'Login failed.')
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <FormInput
        label="Email"
        id="login-email"
        type="email"
        value={email}
        onChange={e => setEmail(e.target.value)}
        placeholder="you@university.edu"
        autoComplete="email"
        error={errors.email}
      />

      <FormInput
        label="Password"
        id="login-password"
        type={showPass ? 'text' : 'password'}
        value={password}
        onChange={e => setPassword(e.target.value)}
        placeholder="••••••••"
        autoComplete="current-password"
        error={errors.password}
        rightElement={
          <button
            type="button"
            onClick={() => setShowPass(v => !v)}
            className="text-text-faint hover:text-text-muted transition-colors"
            tabIndex={-1}
            aria-label={showPass ? 'Hide password' : 'Show password'}
          >
            {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        }
      />

      {/* Store-level error */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="alert alert-danger text-xs py-2"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="submit"
        disabled={isLoading}
        className="btn btn-primary w-full mt-1 py-2.5 text-sm font-semibold"
      >
        {isLoading ? (
          <span className="flex items-center gap-2">
            <Loader2 size={15} className="animate-spin" />
            Signing in…
          </span>
        ) : (
          'Sign In →'
        )}
      </button>

      <p className="text-center text-xs text-text-faint">
        No account yet?{' '}
        <button
          type="button"
          onClick={onSwitch}
          className="text-primary-300 hover:text-primary-200 font-medium transition-colors"
        >
          Create one
        </button>
      </p>
    </form>
  )
}

// =============================================================================
// Register form
// =============================================================================
function RegisterForm({ onSwitch }) {
  const navigate = useNavigate()
  const { register, isLoading, error, clearError } = useAuthStore()

  const [name,     setName]     = useState('')
  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [errors,   setErrors]   = useState({})

  useEffect(() => { clearError() }, [name, email, password]) // eslint-disable-line

  function validate() {
    const e = {}
    if (!name.trim())                    e.name     = 'Name is required.'
    else if (name.trim().length < 2)     e.name     = 'Name must be at least 2 characters.'
    if (!email.trim())                   e.email    = 'Email is required.'
    else if (!/\S+@\S+\.\S+/.test(email)) e.email  = 'Enter a valid email.'
    if (!password)                       e.password = 'Password is required.'
    else if (password.length < 6)        e.password = 'Password must be at least 6 characters.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function handleSubmit(evt) {
    evt.preventDefault()
    if (!validate()) return

    const result = await register({
      name:     name.trim(),
      email:    email.trim().toLowerCase(),
      password,
    })

    if (result.success) {
      toast.success(`Welcome to SocraticAI, ${result.user.name}! 🎉`)
      navigate('/chat', { replace: true })
    } else {
      toast.error(result.error || 'Registration failed.')
    }
  }

  // Password strength indicator
  const strength = (() => {
    if (!password) return 0
    let s = 0
    if (password.length >= 6)  s++
    if (password.length >= 10) s++
    if (/[A-Z]/.test(password)) s++
    if (/[0-9]/.test(password)) s++
    if (/[^A-Za-z0-9]/.test(password)) s++
    return s
  })()

  const strengthLabel = ['', 'Weak', 'Fair', 'Good', 'Strong', 'Very Strong'][strength]
  const strengthColor = ['', '#ef4444', '#f97316', '#f59e0b', '#10b981', '#06d6a0'][strength]

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <FormInput
        label="Full Name"
        id="reg-name"
        type="text"
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="Ada Lovelace"
        autoComplete="name"
        error={errors.name}
      />

      <FormInput
        label="Email"
        id="reg-email"
        type="email"
        value={email}
        onChange={e => setEmail(e.target.value)}
        placeholder="you@university.edu"
        autoComplete="email"
        error={errors.email}
      />

      <div className="flex flex-col gap-1.5">
        <FormInput
          label="Password"
          id="reg-password"
          type={showPass ? 'text' : 'password'}
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="••••••••"
          autoComplete="new-password"
          error={errors.password}
          rightElement={
            <button
              type="button"
              onClick={() => setShowPass(v => !v)}
              className="text-text-faint hover:text-text-muted transition-colors"
              tabIndex={-1}
            >
              {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          }
        />

        {/* Password strength bar */}
        {password.length > 0 && (
          <div className="flex items-center gap-2 mt-0.5">
            <div className="flex-1 h-1 rounded-full bg-surface-border overflow-hidden">
              <motion.div
                className="h-full rounded-full"
                style={{ backgroundColor: strengthColor }}
                initial={{ width: 0 }}
                animate={{ width: `${(strength / 5) * 100}%` }}
                transition={{ duration: 0.3 }}
              />
            </div>
            <span className="text-2xs font-medium" style={{ color: strengthColor }}>
              {strengthLabel}
            </span>
          </div>
        )}
      </div>

      {/* Store-level error */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="alert alert-danger text-xs py-2"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Terms note */}
      <p className="text-2xs text-text-faint leading-relaxed -mt-1">
        By creating an account you agree to our{' '}
        <span className="text-primary-400 cursor-pointer hover:underline">Terms of Use</span>{' '}
        and consent to behavioral analytics for educational purposes.
      </p>

      <button
        type="submit"
        disabled={isLoading}
        className="btn btn-primary w-full py-2.5 text-sm font-semibold"
      >
        {isLoading ? (
          <span className="flex items-center gap-2">
            <Loader2 size={15} className="animate-spin" />
            Creating account…
          </span>
        ) : (
          'Create Account →'
        )}
      </button>

      <p className="text-center text-xs text-text-faint">
        Already have an account?{' '}
        <button
          type="button"
          onClick={onSwitch}
          className="text-primary-300 hover:text-primary-200 font-medium transition-colors"
        >
          Sign in
        </button>
      </p>
    </form>
  )
}

// =============================================================================
// Main Login Page
// =============================================================================
export default function LoginPage() {
  const [mode, setMode] = useState('login') // 'login' | 'register'

  return (
    <div className="min-h-screen flex bg-base overflow-hidden">
      <BackgroundGrid />

      {/* ── Left panel — branding & feature list ─────────────────────────── */}
      <div className="hidden lg:flex flex-col justify-between w-[520px] flex-shrink-0 p-12 relative overflow-hidden">
        {/* Gradient blob */}
        <div
          className="absolute top-0 left-0 w-[500px] h-[500px] rounded-full opacity-[0.06] pointer-events-none"
          style={{
            background: 'radial-gradient(circle, #6366f1 0%, transparent 70%)',
            transform: 'translate(-30%, -30%)',
          }}
        />
        <div
          className="absolute bottom-0 right-0 w-[400px] h-[400px] rounded-full opacity-[0.04] pointer-events-none"
          style={{
            background: 'radial-gradient(circle, #10b981 0%, transparent 70%)',
            transform: 'translate(30%, 30%)',
          }}
        />

        {/* Logo */}
        <div>
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="flex items-center gap-3 mb-16"
          >
            <div className="w-10 h-10 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
              <Brain size={22} className="text-primary-300" />
            </div>
            <span
              className="text-2xl font-extrabold tracking-tight"
              style={{
                background: 'linear-gradient(135deg, #6366f1, #818cf8, #06d6a0)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              SocraticAI
            </span>
          </motion.div>

          {/* Tagline */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="mb-12"
          >
            <h1 className="text-4xl font-black leading-tight text-text mb-4">
              Learn to{' '}
              <span
                style={{
                  background: 'linear-gradient(135deg, #6366f1, #06d6a0)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                }}
              >
                think
              </span>
              ,<br />
              not just to copy.
            </h1>
            <p className="text-text-muted text-base leading-relaxed max-w-sm">
              AI that builds your cognitive autonomy through healthy friction,
              measurable scores, and Socratic dialogue.
            </p>
          </motion.div>

          {/* Features */}
          <div className="flex flex-col gap-5">
            {FEATURES.map((feat, i) => (
              <motion.div
                key={feat.title}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: 0.3 + i * 0.08 }}
                className="flex items-start gap-4"
              >
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
                  style={{
                    background: feat.color + '18',
                    border: `1px solid ${feat.color}30`,
                  }}
                >
                  <feat.icon size={16} style={{ color: feat.color }} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-text mb-0.5">{feat.title}</p>
                  <p className="text-xs text-text-muted leading-relaxed">{feat.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Bottom stats */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
          className="flex gap-8 pt-8 border-t border-surface-border"
        >
          {[
            { value: '4', label: 'Proof Dimensions' },
            { value: '∞', label: 'Socratic Depth' },
            { value: '0%', label: 'Copy Tolerance' },
          ].map(stat => (
            <div key={stat.label}>
              <p className="text-2xl font-black text-text">{stat.value}</p>
              <p className="text-xs text-text-faint">{stat.label}</p>
            </div>
          ))}
        </motion.div>
      </div>

      {/* ── Right panel — auth form ─────────────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-6 relative">
        {/* Subtle border separator on large screens */}
        <div className="hidden lg:block absolute left-0 top-8 bottom-8 w-px bg-surface-border" />

        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="w-full max-w-md"
        >
          {/* Mobile logo */}
          <div className="flex lg:hidden items-center gap-2 mb-8 justify-center">
            <div className="w-8 h-8 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
              <Brain size={18} className="text-primary-300" />
            </div>
            <span
              className="text-xl font-extrabold tracking-tight"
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

          {/* Card */}
          <div className="card p-8">
            {/* Tab switcher */}
            <div className="tabs mb-8">
              <button
                type="button"
                className={`tab ${mode === 'login' ? 'active' : ''}`}
                onClick={() => setMode('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`tab ${mode === 'register' ? 'active' : ''}`}
                onClick={() => setMode('register')}
              >
                Create Account
              </button>
            </div>

            {/* Form heading */}
            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <h2 className="text-xl font-bold text-text mb-1">
                  {mode === 'login' ? 'Welcome back' : 'Start learning smarter'}
                </h2>
                <p className="text-sm text-text-muted mb-6">
                  {mode === 'login'
                    ? 'Sign in to continue your Socratic learning journey.'
                    : 'Create your account and begin building real cognitive autonomy.'}
                </p>

                {mode === 'login' ? (
                  <LoginForm onSwitch={() => setMode('register')} />
                ) : (
                  <RegisterForm onSwitch={() => setMode('login')} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Demo note */}
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5 }}
            className="text-center text-xs text-text-faint mt-6 leading-relaxed"
          >
            🏆 Hackathon demo — data is stored in memory and resets on server restart.
            <br />
            OpenAI API key required in{' '}
            <code className="text-primary-400 bg-transparent border-0 p-0">backend/.env</code>.
          </motion.p>
        </motion.div>
      </div>
    </div>
  )
}
