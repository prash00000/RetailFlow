import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[RetailFlow] Render error:', error, info);
  }

  render() {
    if (this.state.error) {
      const err = this.state.error;
      const msg = err?.message || String(err);
      const isChunkLoad =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('Loading chunk');

      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          background: 'var(--bg, #f8fafc)',
          color: 'var(--tx, #0f172a)',
          padding: 24,
          textAlign: 'center',
          fontFamily: 'var(--ff, sans-serif)',
        }}>
          <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>
            Retail<span style={{ color: 'var(--acc, #2563eb)' }}>Flow</span>
          </div>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            background: 'var(--rdb, #fef2f2)',
            color: 'var(--red, #dc2626)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--bor, #e2e8f0)'
          }}>
            <AlertTriangle size={22} strokeWidth={1.75} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>
            {isChunkLoad ? 'Module update or server disconnect detected' : 'Something went wrong'}
          </div>
          <div style={{
            fontSize: 12.5,
            color: 'var(--tx2, #64748b)',
            maxWidth: 480,
            fontFamily: 'var(--ffm, monospace)',
            background: 'var(--surf, #fff)',
            border: '1px solid var(--bor, #e2e8f0)',
            borderRadius: 8,
            padding: 12,
            wordBreak: 'break-word'
          }}>
            {msg}
          </div>
          {isChunkLoad && (
            <div style={{ fontSize: 12.5, color: 'var(--tx2, #64748b)', maxWidth: 440 }}>
              If the preview server restarted or a new build finished, reload the page to load the latest bundle.
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => { window.location.reload(); }}
              className="btn btn-pri"
              style={{ padding: '8px 16px', fontSize: 13 }}
            >
              <RotateCcw size={14} />
              <span>Reload Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => { this.setState({ error: null }); }}
              className="btn btn-ghost"
              style={{ padding: '8px 16px', fontSize: 13 }}
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('rf_dark');
                  indexedDB.deleteDatabase('RetailFlowDB');
                } catch { /* ignore */ }
                window.location.reload();
              }}
              className="btn btn-red"
              style={{ padding: '8px 16px', fontSize: 13 }}
            >
              Reset Local Data
            </button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--tx3, #94a3b8)', marginTop: 4 }}>
            Cloud-synced data (if signed in) remains safe on reset.
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
