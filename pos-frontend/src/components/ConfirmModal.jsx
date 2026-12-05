import React from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, X, Loader2 } from 'lucide-react';

export default function ConfirmModal({
  isOpen,
  title = 'Konfirmasi Tindakan',
  message = 'Apakah Anda yakin ingin melanjutkan tindakan ini?',
  confirmText = 'Ya, Lanjutkan',
  cancelText = 'Batal',
  confirmVariant = 'danger', // 'danger' | 'success' | 'primary' | 'warning'
  onConfirm,
  onCancel,
  loading = false,
}) {
  if (!isOpen) return null;

  const getVariantStyles = () => {
    switch (confirmVariant) {
      case 'danger':
        return {
          icon: <AlertTriangle size={28} color="#ef4444" />,
          iconBg: 'rgba(239, 68, 68, 0.12)',
          buttonBg: 'var(--danger, #ef4444)',
          buttonHover: '#dc2626',
        };
      case 'success':
        return {
          icon: <CheckCircle2 size={28} color="#10b981" />,
          iconBg: 'rgba(16, 185, 129, 0.12)',
          buttonBg: 'var(--success, #10b981)',
          buttonHover: '#059669',
        };
      case 'warning':
        return {
          icon: <AlertTriangle size={28} color="#f59e0b" />,
          iconBg: 'rgba(245, 158, 11, 0.12)',
          buttonBg: '#f59e0b',
          buttonHover: '#d97706',
        };
      case 'primary':
      default:
        return {
          icon: <HelpCircle size={28} color="#3b82f6" />,
          iconBg: 'rgba(59, 130, 246, 0.12)',
          buttonBg: 'var(--accent, #3b82f6)',
          buttonHover: '#2563eb',
        };
    }
  };

  const currentVariant = getVariantStyles();

  return (
    <div
      className="modal-overlay"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.7)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '1rem',
        paddingTop: '1.25rem',
        overflowY: 'auto',
      }}
      onClick={() => !loading && onCancel?.()}
    >
      <style>{`
        @keyframes modalSlideDown {
          0% {
            opacity: 0;
            transform: translateY(-36px) scale(0.96);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
      `}</style>
      <div
        className="glass custom-scrollbar"
        style={{
          background: 'var(--bg-panel)',
          color: 'var(--text-main)',
          borderRadius: '20px',
          width: '100%',
          maxWidth: '440px',
          boxShadow: '0 25px 60px -12px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08)',
          overflow: 'hidden',
          border: '1px solid var(--border)',
          padding: '1.75rem 1.5rem',
          textAlign: 'center',
          position: 'relative',
          animation: 'modalSlideDown 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Tombol Close silang */}
        {!loading && (
          <button
            onClick={onCancel}
            style={{
              position: 'absolute',
              right: '1rem',
              top: '1rem',
              background: 'var(--bg-hover)',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s',
            }}
            aria-label="Tutup"
          >
            <X size={18} />
          </button>
        )}

        {/* Icon Avatar */}
        <div
          style={{
            width: '52px',
            height: '52px',
            borderRadius: '50%',
            background: currentVariant.iconBg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1rem auto',
          }}
        >
          {currentVariant.icon}
        </div>

        {/* Title */}
        <h3
          style={{
            margin: '0 0 0.5rem 0',
            fontSize: '1.2rem',
            fontWeight: '800',
            color: 'var(--text-main)',
            lineHeight: 1.3,
          }}
        >
          {title}
        </h3>

        {/* Description / Message */}
        <div
          style={{
            fontSize: '0.9rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.5,
            marginBottom: '1.5rem',
          }}
        >
          {message}
        </div>

        {/* Tombol aksi (Berdampingan Horizontal sesuai standar modal POS) */}
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="btn-outline"
            style={{
              flex: 1,
              padding: '0.8rem 1rem',
              borderRadius: '12px',
              border: '1px solid var(--border)',
              background: 'var(--bg-hover)',
              color: 'var(--text-main)',
              fontSize: '0.9rem',
              fontWeight: '600',
              cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            {cancelText}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            style={{
              flex: 1,
              padding: '0.8rem 1rem',
              borderRadius: '12px',
              border: 'none',
              background: currentVariant.buttonBg,
              color: 'white',
              fontSize: '0.9rem',
              fontWeight: '700',
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              transition: 'all 0.2s ease',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.2)',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              confirmText
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
