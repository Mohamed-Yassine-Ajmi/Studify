/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],

  theme: {
    extend: {
      // -----------------------------------------------------------------------
      // Color palette — dark-first design
      // -----------------------------------------------------------------------
      colors: {
        // Base surfaces
        base: {
          DEFAULT: '#0a0a0f',   // page background
          50:  '#f8f8ff',
          100: '#e8e8f5',
          200: '#c8c8e0',
          300: '#9898c0',
          400: '#6868a0',
          500: '#404070',
          600: '#282850',
          700: '#1a1a35',
          800: '#12121f',
          900: '#0a0a0f',
          950: '#050508',
        },

        surface: {
          DEFAULT: '#12121a',   // card / panel background
          light:   '#1a1a2e',   // elevated card
          muted:   '#0f0f18',   // sunken / input background
          border:  '#2a2a40',   // border color
          hover:   '#1e1e30',   // hover state
        },

        // Primary accent — indigo
        primary: {
          DEFAULT: '#6366f1',
          50:  '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },

        // Autonomy score colors
        autonomy: {
          critical:  '#ef4444',   // 0–24  — Cognitive Autopilot
          low:       '#f97316',   // 25–49 — At Risk
          medium:    '#f59e0b',   // 50–74 — Guided Learner
          high:      '#10b981',   // 75–89 — Active Learner
          peak:      '#06d6a0',   // 90–100 — Independent Thinker
        },

        // Assistance level colors
        assistance: {
          level3: '#10b981',   // Full assistance   — green
          level2: '#f59e0b',   // Pseudocode only  — amber
          level1: '#f97316',   // Docs guide       — orange
          level0: '#ef4444',   // Socratic only    — red
        },

        // Semantic
        success:  '#10b981',
        warning:  '#f59e0b',
        danger:   '#ef4444',
        info:     '#3b82f6',

        // Text hierarchy
        text: {
          DEFAULT:  '#e2e8f0',
          muted:    '#94a3b8',
          faint:    '#475569',
          inverse:  '#0a0a0f',
        },

        // Trap / special event colors
        trap: {
          caught: '#10b981',
          missed: '#ef4444',
          active: '#f59e0b',
        },
      },

      // -----------------------------------------------------------------------
      // Typography
      // -----------------------------------------------------------------------
      fontFamily: {
        sans:  ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono:  ['JetBrains Mono', 'Fira Code', 'Cascadia Code', 'ui-monospace', 'monospace'],
        display: ['Cal Sans', 'Inter', 'ui-sans-serif', 'sans-serif'],
      },

      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '0.875rem' }],
      },

      // -----------------------------------------------------------------------
      // Spacing extras
      // -----------------------------------------------------------------------
      spacing: {
        '18': '4.5rem',
        '22': '5.5rem',
        '72': '18rem',
        '80': '20rem',
        '88': '22rem',
        '96': '24rem',
        '128': '32rem',
      },

      // -----------------------------------------------------------------------
      // Border radius
      // -----------------------------------------------------------------------
      borderRadius: {
        '4xl': '2rem',
        '5xl': '2.5rem',
      },

      // -----------------------------------------------------------------------
      // Box shadow — glows used on score indicators and active elements
      // -----------------------------------------------------------------------
      boxShadow: {
        'glow-primary':   '0 0 20px rgba(99, 102, 241, 0.35)',
        'glow-success':   '0 0 20px rgba(16, 185, 129, 0.35)',
        'glow-warning':   '0 0 20px rgba(245, 158, 11, 0.35)',
        'glow-danger':    '0 0 20px rgba(239, 68, 68, 0.35)',
        'glow-sm-primary':'0 0 10px rgba(99, 102, 241, 0.25)',
        'inner-surface':  'inset 0 2px 8px rgba(0, 0, 0, 0.4)',
        'card':           '0 4px 24px rgba(0, 0, 0, 0.4)',
        'card-hover':     '0 8px 40px rgba(0, 0, 0, 0.5)',
      },

      // -----------------------------------------------------------------------
      // Background gradient shorthands
      // -----------------------------------------------------------------------
      backgroundImage: {
        'gradient-radial':   'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic':    'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
        'gradient-surface':  'linear-gradient(135deg, #12121a 0%, #0f0f18 100%)',
        'gradient-primary':  'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
        'gradient-autonomy-high':  'linear-gradient(90deg, #10b981, #06d6a0)',
        'gradient-autonomy-med':   'linear-gradient(90deg, #f59e0b, #f97316)',
        'gradient-autonomy-low':   'linear-gradient(90deg, #ef4444, #dc2626)',
        'score-bar-high':    'linear-gradient(90deg, #10b981 0%, #6366f1 100%)',
        'score-bar-med':     'linear-gradient(90deg, #f59e0b 0%, #10b981 100%)',
        'score-bar-low':     'linear-gradient(90deg, #ef4444 0%, #f59e0b 100%)',
      },

      // -----------------------------------------------------------------------
      // Animations
      // -----------------------------------------------------------------------
      keyframes: {
        // Subtle pulse used on score indicators
        'score-pulse': {
          '0%, 100%': { opacity: 1, transform: 'scale(1)' },
          '50%':       { opacity: 0.8, transform: 'scale(1.03)' },
        },

        // Slide in from the right (notifications, panels)
        'slide-in-right': {
          from: { transform: 'translateX(100%)', opacity: 0 },
          to:   { transform: 'translateX(0)',    opacity: 1 },
        },

        // Slide in from the bottom (modals, toasts)
        'slide-in-up': {
          from: { transform: 'translateY(20px)', opacity: 0 },
          to:   { transform: 'translateY(0)',     opacity: 1 },
        },

        // Fade in
        'fade-in': {
          from: { opacity: 0 },
          to:   { opacity: 1 },
        },

        // Score bar fill animation
        'fill-bar': {
          from: { width: '0%' },
          to:   { width: 'var(--target-width)' },
        },

        // Shake — used when a copy penalty is applied
        'shake': {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%':       { transform: 'translateX(-6px)' },
          '40%':       { transform: 'translateX(6px)' },
          '60%':       { transform: 'translateX(-4px)' },
          '80%':       { transform: 'translateX(4px)' },
        },

        // Bounce in — used when a trap is caught
        'bounce-in': {
          '0%':   { transform: 'scale(0.3)',  opacity: 0 },
          '50%':  { transform: 'scale(1.08)', opacity: 1 },
          '70%':  { transform: 'scale(0.95)' },
          '100%': { transform: 'scale(1)' },
        },

        // Glow pulse on score ring
        'glow-pulse': {
          '0%, 100%': { boxShadow: '0 0 10px rgba(99,102,241,0.2)' },
          '50%':       { boxShadow: '0 0 30px rgba(99,102,241,0.6)' },
        },

        // Typing dots
        'dot-bounce': {
          '0%, 80%, 100%': { transform: 'scale(0)', opacity: 0.3 },
          '40%':            { transform: 'scale(1)', opacity: 1   },
        },

        // ELI5 gate lock flash
        'lock-flash': {
          '0%, 100%': { borderColor: 'rgba(99,102,241,0.4)' },
          '50%':       { borderColor: 'rgba(99,102,241,1)'   },
        },

        // Scanline sweep (blind mode overlay)
        'scanline': {
          from: { transform: 'translateY(-100%)' },
          to:   { transform: 'translateY(100%)' },
        },
      },

      animation: {
        'score-pulse':    'score-pulse 2s ease-in-out infinite',
        'slide-in-right': 'slide-in-right 0.3s ease-out both',
        'slide-in-up':    'slide-in-up 0.25s ease-out both',
        'fade-in':        'fade-in 0.2s ease-out both',
        'shake':          'shake 0.4s ease-in-out both',
        'bounce-in':      'bounce-in 0.5s cubic-bezier(0.36, 0.07, 0.19, 0.97) both',
        'glow-pulse':     'glow-pulse 2.5s ease-in-out infinite',
        'dot-bounce-1':   'dot-bounce 1.2s ease-in-out 0s    infinite',
        'dot-bounce-2':   'dot-bounce 1.2s ease-in-out 0.2s  infinite',
        'dot-bounce-3':   'dot-bounce 1.2s ease-in-out 0.4s  infinite',
        'lock-flash':     'lock-flash 1s ease-in-out infinite',
        'scanline':       'scanline 3s linear infinite',
      },

      // -----------------------------------------------------------------------
      // Z-index scale
      // -----------------------------------------------------------------------
      zIndex: {
        'dropdown':  1000,
        'sticky':    1020,
        'fixed':     1030,
        'modal-bd':  1040,
        'modal':     1050,
        'popover':   1060,
        'tooltip':   1070,
        'toast':     1080,
      },

      // -----------------------------------------------------------------------
      // Transition timing functions
      // -----------------------------------------------------------------------
      transitionTimingFunction: {
        'bounce-soft': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
        'spring':      'cubic-bezier(0.175, 0.885, 0.32, 1.275)',
      },

      // -----------------------------------------------------------------------
      // Max width for chat content
      // -----------------------------------------------------------------------
      maxWidth: {
        'chat':      '48rem',
        'sidebar':   '18rem',
        'dashboard': '90rem',
      },

      // -----------------------------------------------------------------------
      // Backdrop blur extras
      // -----------------------------------------------------------------------
      backdropBlur: {
        xs: '2px',
      },
    },
  },

  plugins: [],
}
