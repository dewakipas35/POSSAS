import React from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, X, Loader2 } from 'lucide-react';
import ModalPortal from './ui/ModalPortal';

export default function ConfirmModal({
  isOpen,
  title = 'Konfirmasi Tindakan',
  message = 'Apakah Anda yakin ingin melanjutkan tindakan ini?',
  confirmText = 'Ya, Lanjutkan',
  cancelText = 'Batal',
  confirmVariant = 'danger',
  onConfirm,
  onCancel,
  loading = false,
}) {
  if (!isOpen) return null;

  const getVariantStyles = () => {
    switch (confirmVariant) {
      case 'danger':
        return {
          icon: <AlertTriangle size={22} style={{ color: 'var(--danger)' }} />,
          iconBg: 'var(--danger-bg)',
          iconBorder: 'var(--danger-border)',
          buttonBg: 'var(--danger)',
          buttonColor: '#ffffff',
        };
      case 'success':
        return {
          icon: <CheckCircle2 size={22} style={{ color: 'var(--success)' }} />,
          iconBg: 'var(--success-soft)',
          iconBorder: 'var(--success-border)',
          buttonBg: 'var(--success)',
          buttonColor: '#ffffff',
        };
      case 'warning':
        return {
          icon: <AlertTriangle size={22} style={{ color: 'var(--warning)' }} />,
          iconBg: 'var(--warning-soft)',
          iconBorder: 'var(--warning-border)',
          buttonBg: 'var(--warning)',
          buttonColor: '#ffffff',
        };
      case 'primary':
      default:
        return {
          icon: <HelpCircle size={22} style={{ color: 'var(--accent)' }} />,
          iconBg: 'var(--accent-soft)',
          iconBorder: 'var(--accent-border)',
          buttonBg: 'var(--accent)',
          buttonColor: 'var(--accent-foreground)',
        };
    }
  };

  const currentVariant = getVariantStyles();

  return (
    <ModalPortal>
      <div
        className="modal-overlay"
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(9, 9, 11, 0.55)',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          zIndex: 1100,
          padding: '1rem',
          paddingTop: 'clamp(3rem, 12vh, 6rem)',
          overflowY: 'auto',
        }}
        onClick={() => !loading && onCancel?.()}
      >
      <div
        className="animate-slide-up"
        style={{
          background: 'var(--bg-panel)',
          color: 'var(--text-main)',
          borderRadius: '14px',
          width: '100%',
          maxWidth: '420px',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
          border: '1px solid var(--border)',
          position: 'relative',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.25rem 0.9rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.85rem',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: currentVariant.iconBg,
              border: `1px solid ${currentVariant.iconBorder}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {currentVariant.icon}
          </div>

          <div style={{ flex: 1, minWidth: 0, paddingRight: '1.5rem' }}>
            <h3
              style={{
                margin: '0 0 0.35rem 0',
                fontSize: '1.05rem',
                fontWeight: 700,
                color: 'var(--text-main)',
                lineHeight: 1.3,
              }}
            >
              {title}
            </h3>
            <div
              style={{
                fontSize: '0.86rem',
                color: 'var(--text-muted)',
                lineHeight: 1.5,
              }}
            >
              {message}
            </div>
          </div>

          {!loading && (
            <button
              type="button"
              onClick={onCancel}
              className="btn-ghost"
              style={{
                position: 'absolute',
                right: '0.75rem',
                top: '0.75rem',
                width: '30px',
                height: '30px',
                minHeight: '30px',
                padding: 0,
                borderRadius: '7px',
              }}
              aria-label="Tutup"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.6rem',
            padding: '0.9rem 1.25rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="btn-outline"
            style={{ minWidth: '88px' }}
          >
            {cancelText}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            style={{
              minHeight: '36px',
              padding: '0 1rem',
              borderRadius: '8px',
              border: 'none',
              background: currentVariant.buttonBg,
              color: currentVariant.buttonColor,
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              opacity: loading ? 0.65 : 1,
            }}
          >
            {loading ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              confirmText
            )}
          </button>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
}
