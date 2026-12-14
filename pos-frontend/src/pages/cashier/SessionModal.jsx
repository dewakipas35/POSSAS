import toast from 'react-hot-toast';
import React, { useState, useEffect } from 'react';
import { Play, Wallet, Loader2 } from 'lucide-react';
import api from '../../api';

const MAX_BALANCE = 999999999999;

const SessionModal = ({ isOpen, onClose, onSessionOpened }) => {
  const [openingBalance, setOpeningBalance] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setOpeningBalance('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleOpenSession = (e) => {
    e.preventDefault();
    if (isLoading) return;
    if (openingBalance === '') {
      return toast.error('Nominal saldo awal kasir wajib diisi.');
    }
    const balance = Number(openingBalance);

    if (Number.isNaN(balance) || balance < 0) {
      return toast.error('Saldo awal tidak boleh negatif');
    }
    if (balance > MAX_BALANCE) {
      return toast.error('Nominal saldo awal maksimal Rp 999.999.999.999');
    }

    executeOpenSession(balance);
  };

  const executeOpenSession = async (balance) => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      await api.post('/cashier-sessions/open', {
        opening_balance: balance,
      });
      toast.success('Sesi kasir berhasil dibuka!');
      if (onSessionOpened) onSessionOpened();
      if (onClose) onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal membuka sesi kasir.');
      if (error.response?.status === 409) {
        if (onSessionOpened) onSessionOpened();
        if (onClose) onClose();
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(9, 9, 11, 0.55)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '1rem',
        paddingTop: 'clamp(3rem, 10vh, 5rem)',
        overflowY: 'auto',
        zIndex: 1050,
      }}
    >
      <div
        className="animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '420px',
          borderRadius: '14px',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              color: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Wallet size={20} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
              Mulai Shift Kasir
            </h2>
            <p style={{ margin: '2px 0 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Masukkan saldo awal laci uang tunai sebelum melayani pelanggan.
            </p>
          </div>
        </div>

        <form onSubmit={handleOpenSession}>
          <div style={{ padding: '1.25rem 1.5rem' }}>
            <label
              style={{
                display: 'block',
                marginBottom: '0.45rem',
                fontWeight: 600,
                color: 'var(--text-main)',
                fontSize: '0.85rem',
              }}
            >
              Uang Fisik di Laci Sekarang (Rp)
            </label>
            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  fontWeight: 700,
                }}
              >
                Rp
              </span>
              <input
                type="text"
                className="premium-input tabular-nums"
                value={openingBalance !== '' ? Number(openingBalance).toLocaleString('id-ID') : ''}
                onChange={(e) => setOpeningBalance(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="0"
                autoFocus
                required
                style={{ paddingLeft: '38px', fontSize: '1.05rem', fontWeight: 700, height: '44px' }}
              />
            </div>
          </div>

          <div
            style={{
              padding: '0.9rem 1.5rem',
              borderTop: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          >
            <button type="submit" disabled={isLoading} className="checkout-btn" style={{ height: '42px' }}>
              {isLoading ? (
                <>
                  <Loader2 size={17} className="animate-spin" />
                  <span>Membuka Sesi...</span>
                </>
              ) : (
                <>
                  <Play size={16} />
                  <span>Buka Sesi Kasir</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default SessionModal;
