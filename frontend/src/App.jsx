// =============================================================================
// SocraticAI - App.jsx
// Root component: routes, auth guard, socket initialisation, global listeners
// =============================================================================

import { useEffect, useRef } from "react";
import {
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import toast from "react-hot-toast";

// ── Stores ────────────────────────────────────────────────────────────────────
import useAuthStore from "./store/authStore";
import useScoreStore from "./store/scoreStore";
import useChatStore from "./store/chatStore";

// ── Socket service ────────────────────────────────────────────────────────────
import {
  createSocket,
  connectSocket,
  disconnectSocket,
  isConnected,
  injectStores,
  wireEventHandlers,
} from "./services/socket";

// ── Pages ─────────────────────────────────────────────────────────────────────
import LoginPage from "./pages/Login";
import DashboardPage from "./pages/Dashboard";
import ChatPage from "./pages/Chat";
import ProgressPage from "./pages/Progress";

// ── Layout ────────────────────────────────────────────────────────────────────
import Layout from "./components/Layout/Layout";

// =============================================================================
// Route-level page transition config
// =============================================================================
const PAGE_TRANSITION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.2, ease: "easeOut" },
};

// =============================================================================
// AnimatedPage wrapper — wraps each route with Framer Motion transitions
// =============================================================================
function AnimatedPage({ children }) {
  return (
    <motion.div
      className="h-full"
      initial={PAGE_TRANSITION.initial}
      animate={PAGE_TRANSITION.animate}
      exit={PAGE_TRANSITION.exit}
      transition={PAGE_TRANSITION.transition}
    >
      {children}
    </motion.div>
  );
}

// =============================================================================
// ProtectedRoute — redirects to /login if not authenticated
// =============================================================================
function ProtectedRoute({ children }) {
  const { user, token, isInitialised } = useAuthStore();

  // While the auth store is hydrating from localStorage, show nothing
  // (the loading shell in index.html covers this gap)
  if (!isInitialised) return null;

  if (!user || !token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

// =============================================================================
// PublicRoute — redirects authenticated users away from login/register
// =============================================================================
function PublicRoute({ children }) {
  const { user, token, isInitialised } = useAuthStore();

  if (!isInitialised) return null;

  if (user && token) {
    return <Navigate to="/chat" replace />;
  }

  return children;
}

// =============================================================================
// AppInitialiser — handles auth rehydration, socket connection, and global events
// Runs once on mount and whenever the auth token changes.
// =============================================================================
function AppInitialiser() {
  const navigate = useNavigate();
  const socketReady = useRef(false);

  const { token, init: initAuth, logout } = useAuthStore();

  // ── 1. Initialise the socket singleton + wire event handlers ───────────────
  useEffect(() => {
    if (socketReady.current) return;
    socketReady.current = true;

    // Create the singleton socket instance (not yet connected)
    createSocket();

    // Inject store getter references so the socket service can call store
    // actions without creating circular imports
    injectStores({
      score: { getState: () => useScoreStore.getState() },
      chat: { getState: () => useChatStore.getState() },
      auth: { getState: () => useAuthStore.getState() },
    });

    // Attach all SERVER → CLIENT event handlers
    wireEventHandlers();
  }, []);

  // ── 2. Rehydrate auth state from localStorage on first mount ───────────────
  useEffect(() => {
    initAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 3. Connect / disconnect socket whenever the token changes ──────────────
  useEffect(() => {
    if (token) {
      connectSocket(token);
    } else {
      disconnectSocket();
    }
  }, [token]);

  // ── 4. Global event listeners ──────────────────────────────────────────────
  useEffect(() => {
    // Auth token expired — log the user out and redirect to login
    const handleAuthExpired = () => {
      toast.error("Your session has expired. Please log in again.", {
        id: "auth-expired",
        duration: 5000,
      });
      logout();
      navigate("/login", { replace: true });
    };

    // Rate limited — notify the user
    const handleRateLimited = () => {
      toast.error("You are sending requests too quickly. Please slow down.", {
        id: "rate-limited",
        duration: 4000,
      });
    };

    window.addEventListener("socratic:auth-expired", handleAuthExpired);
    window.addEventListener("socratic:rate-limited", handleRateLimited);

    return () => {
      window.removeEventListener("socratic:auth-expired", handleAuthExpired);
      window.removeEventListener("socratic:rate-limited", handleRateLimited);
    };
  }, [logout, navigate]);

  // ── 5. Tab visibility — reconnect socket when tab becomes visible ───────────
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && token) {
        // Re-establish connection if it dropped while the tab was hidden
        if (!isConnected()) {
          connectSocket(token);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [token]);

  return null;
}

// =============================================================================
// Main App component
// =============================================================================
export default function App() {
  const location = useLocation();

  return (
    <>
      {/* Global initialiser — no UI, just effects */}
      <AppInitialiser />

      {/* Route definitions */}
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          {/* ── Public routes ─────────────────────────────────────────────── */}
          <Route
            path="/login"
            element={
              <PublicRoute>
                <AnimatedPage>
                  <LoginPage />
                </AnimatedPage>
              </PublicRoute>
            }
          />

          {/* ── Protected routes (require auth) ───────────────────────────── */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            {/* Default redirect: / → /chat */}
            <Route index element={<Navigate to="/chat" replace />} />

            {/* Dashboard — score overview, coaching, leaderboard */}
            <Route
              path="dashboard"
              element={
                <AnimatedPage>
                  <DashboardPage />
                </AnimatedPage>
              }
            />

            {/* Chat — the main SocraticAI interaction surface */}
            <Route
              path="chat"
              element={
                <AnimatedPage>
                  <ChatPage />
                </AnimatedPage>
              }
            />

            {/* Progress — score history, radar chart, behavior feed */}
            <Route
              path="progress"
              element={
                <AnimatedPage>
                  <ProgressPage />
                </AnimatedPage>
              }
            />
          </Route>

          {/* ── 404 catch-all ─────────────────────────────────────────────── */}
          <Route
            path="*"
            element={
              <AnimatedPage>
                <NotFoundPage />
              </AnimatedPage>
            }
          />
        </Routes>
      </AnimatePresence>
    </>
  );
}

// =============================================================================
// Inline 404 page — keeps the bundle lean
// =============================================================================
function NotFoundPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 px-4">
      {/* Decorative background grid */}
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(rgba(99,102,241,1) 1px, transparent 1px),
            linear-gradient(90deg, rgba(99,102,241,1) 1px, transparent 1px)
          `,
          backgroundSize: "48px 48px",
        }}
      />

      <div className="relative text-center max-w-md">
        {/* Large 404 */}
        <div
          className="text-[8rem] font-black leading-none mb-4"
          style={{
            background:
              "linear-gradient(135deg, #6366f1 0%, #818cf8 50%, #06d6a0 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}
        >
          404
        </div>

        <h1 className="text-2xl font-bold text-text mb-2">Page not found</h1>

        <p className="text-text-muted text-sm mb-8 leading-relaxed">
          The Socratic method works best when you know what you're looking for.
          This page doesn't exist — but your curiosity brought you here, and
          that counts for something. 🧠
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="btn btn-secondary w-full sm:w-auto"
          >
            ← Go back
          </button>

          <button
            onClick={() =>
              navigate(user ? "/chat" : "/login", { replace: true })
            }
            className="btn btn-primary w-full sm:w-auto"
          >
            {user ? "→ Back to Chat" : "→ Sign In"}
          </button>
        </div>
      </div>

      {/* Footer hint */}
      <p className="absolute bottom-6 text-text-faint text-xs">
        SocraticAI • The AI that makes you think
      </p>
    </div>
  );
}
