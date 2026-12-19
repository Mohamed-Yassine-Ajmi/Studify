# 🧠 SocraticAI — Learn to Think, Not Just to Copy

> An AI tutoring system that builds **genuine cognitive autonomy** through healthy friction, measurable scores, and Socratic dialogue.

---

## 🏆 Hackathon Concept

SocraticAI targets a real problem: students using AI as a crutch instead of a tutor. Rather than blocking AI access, we inject **healthy friction mechanics** that force genuine understanding at every step — and measure it in real time.

### The 4 Proofs of Real Understanding

| Dimension | Signal | Weight |
|-----------|--------|--------|
| **Transfert** | ELI5 gate quality | 30% |
| **Causality** | Rubber Duck depth | 25% |
| **Error Detection** | AI Trap catch rate | 25% |
| **Question Quality** | AI-scored question specificity | 20% |

---

## ✨ Core Features

### 🦆 Rubber Duck Gate
Before asking the AI anything, students must describe:
1. **What they already tried** (min. 10 chars)
2. **Why they think it failed** (min. 10 chars)

The AI scores the depth of their pre-thinking (0–100) and updates their `causal` sub-score. Describing the problem well often solves it before the AI responds.

### 📝 ELI5 Gate
After every conceptual AI explanation, the chat **locks**. The student must write a one-sentence summary in their own words before the next prompt is unlocked. The AI evaluates:
- **Accuracy** (0–40 pts): Does it capture the core idea?
- **Own Words** (0–30 pts): Is it paraphrased or copied?
- **Depth** (0–30 pts): Does it explain the *why*, not just the *what*?

### 🎯 AI Trap System
Every 5th AI response has a **subtle, plausible error** injected into it (wrong Big-O, logic inversion, off-by-one, causal flip, etc.). If the student catches it in their next message: **+20 Error Detection**. If they miss it: **−8**. The error is revealed either way.

### 🙈 Blind Mode
When a student masters a concept (high ELI5 score + AI confirms mastery), the entire conversation is **blurred**. They must write an explanation of the concept from memory. Passing: **+18 to Transfert and Autonomie**. Failing shows exactly what gaps remain.

### 📈 Autonomy Engine
The `autonomie_cognitive` score (0–100) drives the **Assistance Level**:

| Autonomie | Assistance Level | AI Behaviour |
|-----------|-----------------|--------------|
| ≥ 75 | 🟢 Full Assistance | Complete answers, working code |
| 50–74 | 🟡 Pseudocode Only | No runnable code, structural hints |
| 25–49 | 🟠 Documentation Guide | Links and search terms only |
| 0–24 | 🔴 Socratic Mode | Questions only — zero answers |

### 👥 Peer Escalation
After 10+ minutes of stuck-loop detection (no positive signals), the AI offers to **anonymously ping a classmate** who recently mastered the same topic. Accepting gives a small autonomy bonus for being proactive.

---

## 🏗️ Architecture

```
hackton/
├── backend/                    # Express + Socket.IO API
│   ├── src/
│   │   ├── app.js              # Entry point, middleware, server
│   │   ├── routes/             # auth, chat, behavior, score
│   │   ├── controllers/        # authController, chatController, behaviorController, scoreController
│   │   ├── services/
│   │   │   ├── aiService.js    # OpenAI integration + Socratic logic
│   │   │   ├── scoreService.js # Autonomy engine + score computation
│   │   │   └── trapService.js  # AI trap injection + resolution
│   │   ├── middleware/
│   │   │   └── auth.js         # JWT guard
│   │   ├── data/
│   │   │   └── store.js        # In-memory DB (no setup needed)
│   │   └── socket/
│   │       └── index.js        # Socket.IO real-time layer
│   ├── .env                    # Your config (copy from .env.example)
│   └── package.json
│
└── frontend/                   # React + Vite SPA
    ├── src/
    │   ├── App.jsx             # Routes, auth guard, socket init
    │   ├── pages/
    │   │   ├── Login.jsx       # Auth page (register + login)
    │   │   ├── Chat.jsx        # Main chat interface
    │   │   ├── Dashboard.jsx   # Score overview + radar + coaching
    │   │   └── Progress.jsx    # Behavior feed + analytics
    │   ├── components/
    │   │   └── Layout/         # Sidebar, header, layout shell
    │   ├── store/
    │   │   ├── authStore.js    # Zustand auth + JWT persistence
    │   │   ├── chatStore.js    # Sessions, messages, gate states
    │   │   └── scoreStore.js   # Real-time score sync
    │   ├── services/
    │   │   ├── api.js          # Axios instance + interceptors
    │   │   └── socket.js       # Socket.IO client + event wiring
    │   └── index.css           # Tailwind + custom dark theme
    └── package.json
```

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, Vite, TailwindCSS 3 |
| State | Zustand + subscribeWithSelector |
| Charts | Recharts (Radar, Area, Bar, Pie) |
| Animations | Framer Motion |
| Icons | Lucide React |
| Real-time | Socket.IO (client + server) |
| Backend | Express 4, Node.js 18+ |
| AI | OpenAI SDK (gpt-4o) |
| Auth | JWT (jsonwebtoken) + bcryptjs |
| Data | In-memory store (no DB needed) |

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** 18 or higher
- **npm** 9 or higher
- An **OpenAI API key** ([get one here](https://platform.openai.com/api-keys))

### 1. Clone / open the project

```bash
cd hackton
```

### 2. Set up the Backend

```bash
cd backend

# Install dependencies
npm install

# Configure environment variables
# The .env file already exists — just add your OpenAI API key:
```

Open `backend/.env` and replace the placeholder:

```env
OPENAI_API_KEY=sk-your-actual-openai-api-key-here
```

Everything else in `.env` is pre-configured and works out of the box.

```bash
# Start the backend (development mode with auto-reload)
npm run dev
```

The backend starts at **http://localhost:5000**.
You should see the ASCII banner in the terminal:

```
╔══════════════════════════════════════════════════════╗
║             🧠  SocraticAI Backend                   ║
╠══════════════════════════════════════════════════════╣
║  HTTP   → http://localhost:5000                      ║
║  WS     → ws://localhost:5000                        ║
╚══════════════════════════════════════════════════════╝
```

### 3. Set up the Frontend

Open a **second terminal**:

```bash
cd frontend

# Install dependencies
npm install

# Start the dev server
npm run dev
```

The frontend starts at **http://localhost:5173** and automatically proxies API and Socket.IO requests to `localhost:5000`.

### 4. Open the app

Navigate to **http://localhost:5173** in your browser.

1. Click **Create Account** and register
2. Click **New Session** and choose a topic (e.g. *Recursion in Python*)
3. Ask a question — you'll be prompted for Rubber Duck pre-thinking first
4. After the AI responds, complete the **ELI5 Gate** to unlock the next prompt
5. Watch your **Autonomy Score** update in real time in the sidebar

---

## 🔌 API Reference

All endpoints are prefixed with `/api`.  
Authentication: `Authorization: Bearer <jwt_token>` header.

### Auth

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/auth/me` | Get current user |
| POST | `/api/auth/logout` | Sign out |

### Chat

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/chat/session` | Create/resume session |
| GET | `/api/chat/sessions` | List all sessions |
| GET | `/api/chat/session/:id` | Get session + history |
| DELETE | `/api/chat/session/:id` | Close session |
| POST | `/api/chat/message` | **Main pipeline** — send a message |
| POST | `/api/chat/eli5` | Submit ELI5 summary |
| POST | `/api/chat/blind-mode/complete` | Submit blind mode answer |
| POST | `/api/chat/peer-escalation/confirm` | Send peer ping |

### Behavior Tracking

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/behavior/copy` | Track copy event |
| POST | `/api/behavior/paste` | Track paste event |
| POST | `/api/behavior/focus` | Track focus/blur |
| GET | `/api/behavior/feed` | Behavior event log |
| GET | `/api/behavior/summary` | Aggregated statistics |

### Score Engine

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/score/me` | Full score report |
| GET | `/api/score/history` | Score history (for charts) |
| GET | `/api/score/radar` | Radar chart data |
| GET | `/api/score/coaching` | Personalised coaching tips |
| GET | `/api/score/leaderboard` | Anonymous leaderboard |
| POST | `/api/score/reset` | Reset scores to 50 |
| POST | `/api/score/demo/boost` | Simulate positive event (dev only) |
| POST | `/api/score/demo/penalty` | Simulate negative event (dev only) |

### Health Check

```
GET /health
```

Returns server status, connected socket users, uptime, and memory usage.

---

## ⚡ Socket.IO Events

### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `client:join-session` | `{ sessionId }` | Join a session room |
| `client:leave-session` | `{ sessionId }` | Leave a session room |
| `client:copy-event` | `{ sessionId, timeSinceAiResponseMs, copiedLength }` | Fast-path copy tracking |
| `client:focus-event` | `{ sessionId, eventType, durationMs }` | Focus/blur tracking |
| `client:blind-mode-start` | `{ sessionId, concept }` | Acknowledge blind mode |
| `client:request-score` | — | Pull fresh score snapshot |
| `client:ping` | — | Heartbeat |

### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `score:init` | Full score report | Sent on first connect |
| `score:update` | Full score report | Real-time score change |
| `chat:system` | `{ sessionId, content, meta }` | Server-generated message |
| `trap:reveal` | `{ caught, description, correction, ... }` | Trap resolution |
| `blind-mode:trigger` | `{ concept, message }` | Mastery detected |
| `assistance:level-change` | `{ oldLevel, newLevel, direction }` | AI mode changed |
| `behavior:warning` | `{ type, message, delta }` | Immediate feedback |
| `peer:escalation` | `{ anonymousSummary, ... }` | Peer ping data |
| `session:joined` | `{ sessionId, status, ... }` | Session room joined |
| `server:pong` | `{ timestamp }` | Heartbeat response |

---

## 🎮 Demo Controls (Development Only)

On the **Dashboard** page, a **Demo Controls** panel is visible in development mode. Use it to simulate score events for live demonstrations:

**Positive events** (boost scores):
- `ELI5_EXCELLENT` — simulate a perfect ELI5 summary
- `TRAP_CAUGHT` — simulate catching an AI error
- `BLIND_MODE_PASS` — simulate passing a blind mode challenge
- `RUBBER_DUCK_EXCELLENT` — simulate deep pre-thinking

**Negative events** (reduce scores):
- `COPY_FAST` — simulate a 3-second copy
- `TRAP_MISSED` — simulate missing a planted error
- `RAPID_FIRE` — simulate rapid-fire prompting

You can also trigger these directly via the API:

```bash
# Boost
curl -X POST http://localhost:5000/api/score/demo/boost \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"event": "TRAP_CAUGHT"}'

# Penalty
curl -X POST http://localhost:5000/api/score/demo/penalty \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"event": "COPY_FAST"}'
```

---

## 📊 Score Engine Deep Dive

### Score Weights

```
score_reel = transfert × 0.30
           + causal × 0.25
           + error_detection × 0.25
           + question_quality × 0.20
```

### Key Delta Values

| Event | Autonomie | Other Sub-scores |
|-------|-----------|-----------------|
| ELI5 Excellent (≥80) | +12 | +15 transfert |
| ELI5 Good (60–79) | +4 | +8 transfert |
| ELI5 Poor (<40) | −3 | −6 transfert |
| Trap Caught | +5 | +20 error_detection, +11 qualite_processus |
| Trap Missed | −3 | −8 error_detection |
| Fast Copy (<3s) | −10 | −6 qualite_processus |
| Blind Mode Pass | +16 | +18 transfert |
| Rubber Duck Excellent | +12 | +8.4 causal |
| Slow Read (>60s) | +5 | +2.5 qualite_processus |
| Rapid Prompting | −8 | −4 qualite_processus |

### Assistance Level Thresholds

```
autonomie_cognitive ≥ 75 → Level 3 (Full Assistance)
autonomie_cognitive ≥ 50 → Level 2 (Pseudocode Only)
autonomie_cognitive ≥ 25 → Level 1 (Documentation Guide)
autonomie_cognitive  < 25 → Level 0 (Socratic Mode)
```

---

## 🪤 AI Trap Types

The trap service cycles through 6 categories of injected errors:

| Type | Description | Example |
|------|-------------|---------|
| `logic` | Wrong complexity claim | Saying O(n²) is O(n) |
| `syntax` | Subtle code error | `=` instead of `==` |
| `concept` | Inverted relationship | Effect described as cause |
| `off_by_one` | Index/loop boundary error | `< n` instead of `<= n` |
| `naming` | Misleading identifier | Calling `max` function "min" |
| `causality` | Backwards causal claim | "returns early BECAUSE false" when it's "returns early WHEN true" |

Traps are **resolved on the student's NEXT message**. The AI analyses whether the student caught the error. Confidence threshold: **65%**.

---

## 🎨 Design System

The UI uses a custom dark theme built on Tailwind CSS 3.

### Color Palette

| Token | Hex | Usage |
|-------|-----|-------|
| `base` | `#0a0a0f` | Page background |
| `surface` | `#12121a` | Cards, panels |
| `surface-light` | `#1a1a2e` | Elevated surfaces |
| `primary` | `#6366f1` | Indigo — main accent |
| `success` | `#10b981` | High scores, positive events |
| `warning` | `#f59e0b` | Medium scores, caution |
| `danger` | `#ef4444` | Low scores, penalties |
| `autonomy-peak` | `#06d6a0` | Independent Thinker tier |

### Autonomy Tiers

| Score | Tier | Color |
|-------|------|-------|
| 90–100 | Independent Thinker | `#06d6a0` |
| 60–89 | Active Learner | `#10b981` |
| 40–59 | Guided Learner | `#f59e0b` |
| 20–39 | At Risk of Dependency | `#f97316` |
| 0–19 | Cognitive Autopilot | `#ef4444` |

---

## 🛠️ Development Notes

### Data Persistence

This project uses an **in-memory store** — all data is lost when the backend server restarts. This is intentional for the hackathon (no database setup required). For production, replace `backend/src/data/store.js` with MongoDB/Mongoose models.

### OpenAI Model

The default model is `gpt-4o`. You can change this in `backend/.env`:

```env
OPENAI_MODEL=gpt-4o-mini  # Faster and cheaper for development
```

### Trap Frequency

Traps are injected every 5th AI message by default. Adjust in `.env`:

```env
TRAP_FREQUENCY=3   # More frequent (every 3 messages)
TRAP_FREQUENCY=10  # Less frequent (every 10 messages)
```

### Running Both Servers Together

You can use a split terminal or install `concurrently`:

```bash
# From the hackton/ root directory
npm install -g concurrently

concurrently \
  "cd backend && npm run dev" \
  "cd frontend && npm run dev"
```

---

## 🧪 Testing the Pipeline (Manual)

Here's a complete flow to verify everything works:

1. **Register** at `http://localhost:5173/login`
2. Go to **Chat** → click a suggested topic
3. **First message**: Type a question → Rubber Duck modal appears → fill both fields → Submit
4. **After AI responds**: ELI5 Gate appears → summarise in one sentence → Submit
5. Check the **sidebar score** — `score_reel` and `autonomie_cognitive` should have changed
6. **Dashboard** → verify radar chart, score bars, and coaching tips updated
7. **Dashboard** → Demo Controls → click **"Caught a Trap"** → watch score jump in real time
8. **Dashboard** → Demo Controls → click **"Fast Copy"** → watch autonomie drop
9. After enough interactions, watch the **Assistance Level badge** change in the header
10. **Progress** → Behavior Feed → see every event logged with timestamps

---

## 🏅 Judges' Demo Script (5 minutes)

**Minute 1 — Problem statement**
> "Students use AI to get answers, not to learn. We don't block AI. We make it a better teacher."

**Minute 2 — Register and start a session**
- Show the Login page → register → auto-redirect to Chat
- Create a session on *"Recursion in Python"*
- Show the welcome message and explain the session mechanics

**Minute 3 — Core mechanics live**
- Type a question → show Rubber Duck modal → fill it → submit
- AI responds → ELI5 Gate locks the chat → summarise → unlock
- Point out the score changing in real time in the sidebar

**Minute 4 — Trap system**
- Go to Dashboard → Demo Controls → click "Caught a Trap"
- Watch the score jump with animation and the toast notification
- Click "Fast Copy" → watch autonomie drop → assistance level badge may change
- Show the radar chart and the 4 proof dimensions

**Minute 5 — Progress & closing**
- Switch to Progress page → show Behavior Feed with timestamped events
- Show the Leaderboard on Dashboard
- Close: *"This isn't just an AI chat. It's a cognitive training system with measurable outcomes."*

---

## 📝 Environment Variables Reference

### Backend (`backend/.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `5000` | Express server port |
| `NODE_ENV` | `development` | Environment mode |
| `JWT_SECRET` | *(set one)* | Secret for signing JWTs |
| `JWT_EXPIRES_IN` | `7d` | JWT expiry duration |
| `OPENAI_API_KEY` | *(required)* | Your OpenAI API key |
| `OPENAI_MODEL` | `gpt-4o` | OpenAI model to use |
| `CLIENT_URL` | `http://localhost:5173` | Frontend URL for CORS |
| `TRAP_FREQUENCY` | `5` | Inject trap every N AI messages |
| `STUCK_THRESHOLD_MINUTES` | `10` | Minutes before peer escalation |
| `RATE_LIMIT_MAX` | `200` | Max requests per 15-minute window |

---

## 🤝 Contributing

This is a hackathon project — pull requests welcome! The key areas for improvement:

- **Real database** (MongoDB with Mongoose)
- **Voice analysis** for hesitation/confidence detection
- **Browser extension** for copy-paste tracking outside the app
- **Teacher dashboard** showing all students' autonomy scores in real time
- **Peer matching system** based on mastered concepts
- **Multi-language support** (the backend already handles French terminology)
- **Offline-first mode** with local score caching

---

## 👥 Team

- Mohamed Yassine Ajmi – [@Mohamed-Yassine-Ajmi](https://github.com/Mohamed-Yassine-Ajmi)
- Seif El Islam El Anes – [@Seif675](https://github.com/Seif675)

---

## 📄 License

MIT — use, fork, and build on this freely.

---

<div align="center">

**Built for the hackathon** · Powered by OpenAI GPT-4o · Real-time via Socket.IO

*"The goal of education is not to fill a bucket but to light a fire." — W.B. Yeats*

</div>