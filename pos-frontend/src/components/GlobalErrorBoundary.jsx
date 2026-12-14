import React from 'react';

class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error', error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      const isDev = Boolean(import.meta.env.DEV);
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            backgroundColor: 'var(--bg-app, #f8fafc)',
            color: 'var(--text-main, #0f172a)',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '520px',
              backgroundColor: 'var(--bg-panel, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              borderRadius: '14px',
              padding: '2rem',
              boxShadow: 'var(--shadow-xl, 0 20px 25px -5px rgba(0, 0, 0, 0.1))',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '14px',
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem',
                fontSize: '1.5rem',
                fontWeight: 800,
              }}
            >
              !
            </div>
            <h1 style={{ margin: '0 0 0.5rem 0', fontSize: '1.3rem', fontWeight: 700 }}>
              Terjadi Kesalahan Tak Terduga
            </h1>
            <p
              style={{
                margin: '0 0 1.5rem 0',
                fontSize: '0.9rem',
                color: 'var(--text-muted, #64748b)',
                lineHeight: 1.55,
              }}
            >
              Maaf, halaman mengalami kendala teknis saat ditampilkan. Silakan muat ulang halaman atau kembali ke beranda.
            </p>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="btn-primary"
                style={{ minWidth: '170px', justifyContent: 'center' }}
              >
                Muat Ulang Halaman
              </button>
              <button
                type="button"
                onClick={() => window.location.assign('/')}
                className="btn-outline"
                style={{ minWidth: '170px', justifyContent: 'center' }}
              >
                Kembali ke Beranda
              </button>
            </div>

            {isDev && (this.state.error || this.state.errorInfo) && (
              <details
                style={{
                  marginTop: '1.5rem',
                  textAlign: 'left',
                  backgroundColor: 'var(--bg-subtle, #f1f5f9)',
                  border: '1px solid var(--border, #e2e8f0)',
                  borderRadius: '10px',
                  padding: '0.85rem 1rem',
                  fontSize: '0.78rem',
                }}
              >
                <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#dc2626' }}>
                  Detail Teknis (Mode Pengembangan)
                </summary>
                <pre
                  style={{
                    marginTop: '0.75rem',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    overflowX: 'auto',
                    color: 'var(--text-main, #0f172a)',
                  }}
                >
                  {this.state.error && this.state.error.toString()}
                  {this.state.errorInfo && this.state.errorInfo.componentStack}
                </pre>
              </details>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default GlobalErrorBoundary;
