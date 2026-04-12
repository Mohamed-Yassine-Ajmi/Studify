import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import App from './App.jsx'
import './index.css'

// ---------------------------------------------------------------------------
// Mount React
// ---------------------------------------------------------------------------
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
      <Toaster
        position="top-right"
        gutter={12}
        containerStyle={{ top: 20, right: 20 }}
        toastOptions={{
          duration: 4000,
          style: {
            background:  '#1a1a2e',
            color:       '#e2e8f0',
            border:      '1px solid #2a2a40',
            borderRadius: '0.75rem',
            fontSize:    '0.875rem',
            fontFamily:  'Inter, ui-sans-serif, sans-serif',
            padding:     '0.75rem 1rem',
            boxShadow:   '0 8px 32px rgba(0,0,0,0.4)',
            maxWidth:    '400px',
          },
          success: {
            duration: 3500,
            style: {
              borderColor: 'rgba(16, 185, 129, 0.4)',
            },
            iconTheme: {
              primary:    '#10b981',
              secondary:  '#0a0a0f',
            },
          },
          error: {
            duration: 5000,
            style: {
              borderColor: 'rgba(239, 68, 68, 0.4)',
            },
            iconTheme: {
              primary:    '#ef4444',
              secondary:  '#0a0a0f',
            },
          },
          loading: {
            style: {
              borderColor: 'rgba(99, 102, 241, 0.4)',
            },
            iconTheme: {
              primary:    '#6366f1',
              secondary:  '#0a0a0f',
            },
          },
        }}
      />
    </BrowserRouter>
  </React.StrictMode>
)

// ---------------------------------------------------------------------------
// Signal to index.html that React has mounted — hides the loading shell
// ---------------------------------------------------------------------------
window.dispatchEvent(new Event('socratic:ready'))
