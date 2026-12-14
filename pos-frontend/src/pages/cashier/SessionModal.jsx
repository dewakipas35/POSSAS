import toast from 'react-hot-toast';
import React, { useState, useEffect } from 'react';
import { Play, Wallet, Loader2, AlertTriangle, Info } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../AuthContext';

const MAX_BALANCE = 999999999999;

const SessionModal = ({ isOpen, onClose, onSessionOpened }) => {
  const { user } = useAuth();
  const [openingBalance, setOpeningBalance] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [cashInfo, setCashInfo] = useState(null);
  const [loadingCashInfo, setLoadingCashInfo] = useState(false);

  const isPrivilegedViewer = Boolean(
    user?.roles?.includes('Superadmin') || user?.roles?.includes('Developer')
  );

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setOpeningBalance('');
    if (!isPrivilegedViewer) {
      setCashInfo(null);
      setLoadingCashInfo(false);
      return () => {
        active = false;
      };
    }
    setLoadingCashInfo(true);
    api.get('/cashier-sessions/available-cash', { skipDedup: true })
      .then((res) => {
        if (!active) return;
        setCashInfo(res.data || null);
      })
      .catch(() => {
        if (!active) return;
        setCashInfo(null);
      })
      .finally(() => {
        if (active) setLoadingCashInfo(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, isPrivilegedViewer]);

  if (!isOpen) return null;

  const canViewCashBalance = isPrivilegedViewer && Boolean(cashInfo?.can_view_cash_balance);
  const maxAllowedOpening = canViewCashBalance ? Math.max(0, Number(cashInfo?.max_opening_balance ?? 0)) : null;
  const parsedOpening = openingBalance !== '' ? Number(openingBalance) : 0;
  const exceedsAvailableCash =
    openingBalance !== '' &&
    maxAllowedOpening !== null &&
    parsedOpening > 0 &&
    parsedOpening > maxAllowedOpening;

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
    if (maxAllowedOpening !== null && balance > 0 && balance > maxAllowedOpening) {
      return toast.error(
        `Saldo awal melebihi saldo Kas Fisik (1101) yang tersedia (Rp ${maxAllowedOpening.toLocaleString('id-ID')}). Isi Rp 0 atau minta Admin Suntik Modal terlebih dahulu.`
      );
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
          <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {isPrivilegedViewer && (
              <div
                className="tabular-nums"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0.75rem 0.9rem',
                  fontSize: '0.82rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Info size={14} /> Saldo Kas Fisik (1101) Toko
                  </span>
                  <strong style={{ color: 'var(--text-main)' }}>
                    {loadingCashInfo ? 'Memuat...' : `Rp ${Number(cashInfo?.cash_1101_balance ?? 0).toLocaleString('id-ID')}`}
                  </strong>
                </div>
                {Number(cashInfo?.open_sessions_opening_total ?? 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: 'var(--text-muted)' }}>
                      Terpakai di {cashInfo.open_sessions_count} shift aktif lain
                    </span>
                    <strong style={{ color: 'var(--warning)' }}>
                      - Rp {Number(cashInfo.open_sessions_opening_total).toLocaleString('id-ID')}
                    </strong>
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderTop: '1px dashed var(--border-hover)',
                    paddingTop: '0.4rem',
                    marginTop: '0.15rem',
                  }}
                >
                  <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>Maks. Saldo Awal Laci</span>
                  <strong style={{ color: (maxAllowedOpening ?? 0) > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {loadingCashInfo ? '...' : `Rp ${Number(maxAllowedOpening ?? 0).toLocaleString('id-ID')}`}
                  </strong>
                </div>
              </div>
            )}

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', gap: '0.5rem' }}>
                <label
                  style={{
                    fontWeight: 600,
                    color: 'var(--text-main)',
                    fontSize: '0.85rem',
                  }}
                >
                  Uang Fisik di Laci Sekarang (Rp)
                </label>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => setOpeningBalance('0')}
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '2px 8px',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: isLoading ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Isi Rp 0
                  </button>
                  {maxAllowedOpening !== null && maxAllowedOpening > 0 && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setOpeningBalance(String(Math.floor(maxAllowedOpening)))}
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        border: '1px solid var(--accent-border)',
                        borderRadius: '6px',
                        padding: '2px 8px',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: isLoading ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Isi Maks
                    </button>
                  )}
                </div>
              </div>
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

              {exceedsAvailableCash && (
                <div
                  style={{
                    marginTop: '0.6rem',
                    fontSize: '0.78rem',
                    color: 'var(--danger)',
                    background: 'var(--danger-bg)',
                    border: '1px solid var(--danger-border)',
                    borderRadius: '8px',
                    padding: '0.55rem 0.7rem',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.45rem',
                    lineHeight: 1.45,
                  }}
                >
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>
                    Saldo awal melebihi saldo Kas Fisik (1101) tersedia (<strong>Rp {maxAllowedOpening.toLocaleString('id-ID')}</strong>). Isi <strong>Rp 0</strong> jika laci tanpa uang kembalian, atau minta Admin <strong>Suntik Modal ke Kas 1101</strong> terlebih dahulu.
                  </span>
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              padding: '0.9rem 1.5rem',
              borderTop: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          >
            <button type="submit" disabled={isLoading || loadingCashInfo || exceedsAvailableCash} className="checkout-btn" style={{ height: '42px' }}>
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
