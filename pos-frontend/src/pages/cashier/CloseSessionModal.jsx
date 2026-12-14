import toast from 'react-hot-toast';
import React, { useState, useEffect } from 'react';
import { X, AlertTriangle, ShieldCheck, Loader2 } from 'lucide-react';
import api from '../../api';

const MAX_CLOSING_BALANCE = 999999999999;

const CloseSessionModal = ({ isOpen, onClose, onSessionClosed }) => {
  const [summary, setSummary] = useState(null);
  const [closingBalance, setClosingBalance] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSummary(null);
      setClosingBalance('');
      fetchSummary();
    } else {
      setSummary(null);
      setClosingBalance('');
    }
  }, [isOpen]);

  const fetchSummary = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/cashier-sessions/current');
      setSummary(res.data.data);
    } catch (e) {
      toast.error('Gagal mengambil ringkasan sesi.');
      onClose();
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleClose = (e) => {
    e.preventDefault();
    if (loading) return;
    if (closingBalance === '') return toast.error('Masukkan saldo akhir fisik laci kasir.');
    const balance = Number(closingBalance);

    if (Number.isNaN(balance) || balance < 0) {
      return toast.error('Saldo fisik tidak boleh negatif');
    }
    if (balance > MAX_CLOSING_BALANCE) {
      return toast.error('Nominal saldo fisik maksimal Rp 999.999.999.999');
    }

    executeClose(balance);
  };

  const executeClose = async (balance) => {
    if (loading) return;
    setLoading(true);
    try {
      await api.post('/cashier-sessions/close', { closing_balance: balance });
      toast.success('Sesi berhasil ditutup!');
      onSessionClosed();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menutup sesi.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  if (loading && !summary) {
    return (
      <div
        className="modal-overlay"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(9, 9, 11, 0.55)',
          zIndex: 1050,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          padding: '1rem',
          paddingTop: 'clamp(2.5rem, 8vh, 4.5rem)',
          overflowY: 'auto',
        }}
      >
        <div
          className="animate-slide-up"
          style={{
            borderRadius: '14px',
            width: '100%',
            maxWidth: '470px',
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-xl)',
            padding: '2.25rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
            color: 'var(--text-muted)',
          }}
        >
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-main)' }}>
            Memuat ringkasan sesi kasir...
          </span>
        </div>
      </div>
    );
  }

  if (!summary) return null;

  const openingBalanceVal = Number(summary.opening_balance || 0);
  const cashSalesVal = Number(summary.total_cash_sales || 0);
  const nonCashSalesVal = Number(summary.total_non_cash_sales || 0);
  const expensesVal = Number(summary.total_expenses || 0);
  const returnsVal = Number(summary.total_returns || 0);
  const expectedCashVal = Number(summary.expected_cash || 0);
  const diff = Number(closingBalance || 0) - expectedCashVal;

  return (
    <div
      className="modal-overlay"
      onClick={() => {
        if (!loading) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(9, 9, 11, 0.55)',
        zIndex: 1050,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '1rem',
        paddingTop: 'clamp(2.5rem, 8vh, 4.5rem)',
        overflowY: 'auto',
      }}
    >
      <div
        className="animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          borderRadius: '14px',
          width: '100%',
          maxWidth: '470px',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '1.1rem 1.35rem',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '9px',
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger-border)',
                color: 'var(--danger)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ShieldCheck size={19} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-main)', fontWeight: 700 }}>
                Tutup Sesi Kasir
              </h2>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Rekonsiliasi uang fisik di laci sebelum keluar shift
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              if (!loading) onClose();
            }}
            className="btn-ghost"
            style={{ width: '32px', height: '32px', minHeight: '32px', padding: 0 }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleClose}>
          <div style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              className="tabular-nums"
              style={{
                background: 'var(--bg-subtle)',
                padding: '1rem',
                borderRadius: '10px',
                fontSize: '0.86rem',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Saldo Awal</span>
                <strong style={{ color: 'var(--text-main)' }}>Rp {openingBalanceVal.toLocaleString('id-ID')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Penjualan (Tunai)</span>
                <strong style={{ color: 'var(--success)' }}>+ Rp {cashSalesVal.toLocaleString('id-ID')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block' }}>Penjualan (Non-Tunai)</span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', opacity: 0.85, display: 'block', marginTop: '1px' }}>
                    Masuk Bank/QRIS, tidak dihitung di laci
                  </span>
                </div>
                <strong style={{ color: 'var(--text-main)', whiteSpace: 'nowrap' }}>Rp {nonCashSalesVal.toLocaleString('id-ID')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Pengeluaran (Biaya Laci)</span>
                <strong style={{ color: 'var(--danger)' }}>- Rp {expensesVal.toLocaleString('id-ID')}</strong>
              </div>
              {returnsVal > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Pengembalian Retur (Tunai)</span>
                  <strong style={{ color: 'var(--danger)' }}>- Rp {returnsVal.toLocaleString('id-ID')}</strong>
                </div>
              )}
              <div
                style={{
                  borderTop: '1px dashed var(--border-hover)',
                  paddingTop: '0.65rem',
                  marginTop: '0.2rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>Ekspektasi Fisik Laci</span>
                <strong
                  style={{
                    color: 'var(--text-main)',
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--border)',
                    padding: '4px 10px',
                    borderRadius: '7px',
                    fontSize: '0.98rem',
                  }}
                >
                  Rp {expectedCashVal.toLocaleString('id-ID')}
                </strong>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', gap: '0.5rem' }}>
                <label style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '0.85rem' }}>
                  Uang Fisik Aktual di Laci (Rp)
                </label>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setClosingBalance(String(Math.max(0, Math.round(expectedCashVal))))}
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    border: '1px solid var(--accent-border)',
                    borderRadius: '6px',
                    padding: '2px 8px',
                    fontSize: '0.73rem',
                    fontWeight: 600,
                    cursor: loading ? 'not-allowed' : 'pointer',
                  }}
                >
                  Isi Sesuai Ekspektasi
                </button>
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
                  value={closingBalance !== '' ? Number(closingBalance).toLocaleString('id-ID') : ''}
                  onChange={(e) => setClosingBalance(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="0"
                  autoFocus
                  required
                  style={{ paddingLeft: '38px', fontSize: '1.05rem', fontWeight: 700, height: '42px' }}
                />
              </div>

              {closingBalance !== '' && (
                <div
                  className="tabular-nums"
                  style={{
                    marginTop: '0.6rem',
                    fontSize: '0.84rem',
                    color: diff === 0 ? 'var(--success)' : diff < 0 ? 'var(--danger)' : 'var(--accent)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    background:
                      diff === 0 ? 'var(--success-soft)' : diff < 0 ? 'var(--danger-bg)' : 'var(--accent-soft)',
                    border: `1px solid ${
                      diff === 0 ? 'var(--success-border)' : diff < 0 ? 'var(--danger-border)' : 'var(--accent-border)'
                    }`,
                    padding: '0.6rem 0.75rem',
                    borderRadius: '8px',
                    fontWeight: 600,
                  }}
                >
                  <div style={{ flexShrink: 0, marginTop: '2px' }}>
                    {diff !== 0 ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span>
                      Selisih: Rp {diff.toLocaleString('id-ID')}{' '}
                      {diff < 0 ? '(Uang Kurang)' : diff > 0 ? '(Uang Lebih)' : '(Sesuai)'}
                    </span>
                    {diff < 0 && (
                      <span style={{ fontSize: '0.74rem', fontWeight: 500, opacity: 0.9, lineHeight: 1.4 }}>
                        Selisih kurang akan otomatis mengurangi saldo Kas Fisik (1101) dan dicatat sebagai Biaya Operasional (5102) di Buku Besar.
                      </span>
                    )}
                    {diff > 0 && (
                      <span style={{ fontSize: '0.74rem', fontWeight: 500, opacity: 0.9, lineHeight: 1.4 }}>
                        Selisih lebih akan otomatis menambah saldo Kas Fisik (1101) dan dicatat sebagai Pemasukan Lainnya (4102) di Buku Besar.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.6rem',
              padding: '0.9rem 1.35rem',
              borderTop: '1px solid var(--border)',
              background: 'var(--bg-subtle)',
            }}
          >
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                if (!loading) onClose();
              }}
              className="btn-outline"
            >
              Batal
            </button>
            <button type="submit" disabled={loading} className="btn-danger">
              {loading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Menutup Sesi...</span>
                </>
              ) : (
                'Tutup Sesi & Keluar'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CloseSessionModal;
