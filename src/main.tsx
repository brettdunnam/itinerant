import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './styles/app.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    // Auto-recover once if a lazy-loaded JS chunk was invalidated by a fresh deploy
    const msg = error?.message || '';
    const isChunkError =
      msg.includes('dynamically imported module') ||
      msg.includes('Loading chunk') ||
      msg.includes('Importing a module script failed');
    if (isChunkError && typeof sessionStorage !== 'undefined') {
      const key = 'itinerant_chunk_reloaded';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
        return;
      }
      sessionStorage.removeItem(key);
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            textAlign: 'center',
            gap: '12px',
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
            background: 'var(--bg-canvas, #ffffff)',
            color: 'var(--ink-primary, #111111)',
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: 'var(--type-title, 22px)',
              fontWeight: 700,
              letterSpacing: '-0.02em',
            }}
          >
            Something went wrong
          </h1>
          <p
            style={{
              margin: 0,
              maxWidth: '40ch',
              fontSize: 'var(--type-subhead, 14px)',
              lineHeight: 1.5,
              color: 'var(--ink-secondary, #555555)',
            }}
          >
            An update may have refreshed in the background. Reload to restore your trips
            — your saved data is safe.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 8,
              padding: '10px 20px',
              borderRadius: 'var(--radius-pill, 999px)',
              border: 'none',
              background: 'var(--btn-primary-bg, #111111)',
              color: 'var(--ink-inverse, #ffffff)',
              fontSize: 'var(--type-subhead, 14px)',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload Itinerant
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function dismissLaunchSplash() {
  const splash = document.getElementById('launch-splash');
  if (!splash || splash.dataset.dismissing === '1') return;
  splash.dataset.dismissing = '1';
  splash.classList.add('is-hidden');
  window.setTimeout(() => splash.remove(), 260);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);

// Keep the branded launch screen visible for at least 1.0s so it never flashes past unreadably,
// then smoothly cross-fade once React has painted its first frame underneath.
window.requestAnimationFrame(() => {
  window.requestAnimationFrame(() => {
    const shownAt =
      (window as unknown as { __itinerantSplashAt?: number }).__itinerantSplashAt ??
      Date.now();
    const remainingMs = Math.max(0, 1000 - (Date.now() - shownAt));
    if (remainingMs === 0) {
      dismissLaunchSplash();
    } else {
      window.setTimeout(dismissLaunchSplash, remainingMs);
    }
  });
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal if service worker registration is blocked
    });
  });
}
