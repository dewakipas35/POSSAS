import toast from 'react-hot-toast';
import React, { useState, useEffect } from 'react';
import { X, AlertTriangle, ShieldCheck } from 'lucide-react';
import api from '../../api';

const CloseSessionModal = ({ isOpen, onClose, onSessionClosed }) => {
  const [summary, setSummary] = useState(null);
  const [closingBalance, setClosingBalance] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      fetchSummary();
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
    }
  };

  const handleClose = (e) => {
    e.preventDefault();
    if (loading) return;
    if (!closingBalance) return toast.error('Masukkan saldo akhir fisik laci kasir.');
    const balance = parseFloat(closingBalance);
    
    if (isNaN(balance) || balance < 0) {
      return toast.error('Saldo fisik tidak boleh negatif');
    }
    
    executeClose();
  };

  const executeClose = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await api.post('/cashier-sessions/close', { closing_balance: parseFloat(closingBalance) });
      toast.success('Sesi berhasil ditutup!');
      onSessionClosed();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menutup sesi.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !summary) return null;

  const diff = parseFloat(closingBalance || 0) - summary.expected_cash;

  return (
    <div className="modal-overlay" onClick={() => { if (!loading) onClose(); }} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(12px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 6vh, 4rem)', overflowY: 'auto' }}>
      <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2.5rem', borderRadius: '24px', width: '100%', maxWidth: '480px', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <ShieldCheck size={28} color="var(--danger)" />
            <h2 style={{ margin: 0, fontSize: '1.4rem', color: 'var(--text-main)', fontWeight: '800' }}>Tutup Sesi Kasir</h2>
          </div>
          <button 
            type="button"
            disabled={loading}
            onClick={() => { if (!loading) onClose(); }} 
            style={{ background: 'var(--bg-hover)', border: 'none', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.5 : 1, color: 'var(--text-muted)', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={20} />
          </button>
        </div>
        
        <div style={{ background: 'var(--bg-primary)', padding: '1.25rem', borderRadius: '16px', marginBottom: '1.5rem', fontSize: '0.95rem', border: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}><span style={{ color: 'var(--text-muted)' }}>Saldo Awal:</span> <strong style={{ color: 'var(--text-main)' }}>Rp {summary.opening_balance.toLocaleString()}</strong></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}><span style={{ color: 'var(--text-muted)' }}>Penjualan (Tunai):</span> <strong style={{ color: 'var(--success)' }}>+ Rp {summary.total_cash_sales.toLocaleString()}</strong></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}><span style={{ color: 'var(--text-muted)' }}>Penjualan (Non-Tunai):</span> <strong style={{ color: 'var(--text-main)' }}>Rp {summary.total_non_cash_sales.toLocaleString()}</strong></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}><span style={{ color: 'var(--text-muted)' }}>Pengeluaran (Biaya Laci):</span> <strong style={{ color: 'var(--danger)' }}>- Rp {summary.total_expenses.toLocaleString()}</strong></div>
          {summary.total_returns > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}><span style={{ color: 'var(--text-muted)' }}>Pengembalian Retur (Tunai):</span> <strong style={{ color: 'var(--danger)' }}>- Rp {summary.total_returns.toLocaleString()}</strong></div>
          )}
          <hr style={{ borderColor: 'var(--border-color)', margin: '1rem 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.15rem', alignItems: 'center' }}>
            <span style={{ fontWeight: '600', color: 'var(--text-main)' }}>Ekspektasi Fisik Laci:</span> 
            <strong style={{ color: 'var(--text-main)', background: 'var(--bg-panel)', padding: '0.5rem 1rem', borderRadius: '8px', boxShadow: 'var(--shadow-sm)' }}>Rp {summary.expected_cash.toLocaleString()}</strong>
          </div>
        </div>

        <form onSubmit={handleClose}>
          <div style={{ marginBottom: '2rem' }}>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 'bold', color: 'var(--text-main)', fontSize: '0.95rem' }}>Uang Fisik Aktual di Laci (Rp)</label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 'bold' }}>Rp</span>
              <input type="text" className="premium-input" value={closingBalance ? Number(closingBalance).toLocaleString('id-ID') : ''} onChange={e => setClosingBalance(e.target.value.replace(/\D/g, ''))} placeholder="0" autoFocus required style={{ paddingLeft: '3rem', fontSize: '1.2rem', fontWeight: 'bold', width: '100%', textAlign: 'left' }} />
            </div>
            {closingBalance && (
              <div style={{ marginTop: '0.75rem', fontSize: '0.9rem', color: diff === 0 ? 'var(--success)' : (diff < 0 ? 'var(--danger)' : 'var(--accent)'), display: 'flex', alignItems: 'center', gap: '0.5rem', background: diff === 0 ? 'rgba(16,185,129,0.1)' : (diff < 0 ? 'rgba(239,68,68,0.1)' : 'rgba(59,130,246,0.1)'), padding: '0.75rem', borderRadius: '8px', fontWeight: 'bold' }}>
                {diff !== 0 ? <AlertTriangle size={18} /> : <ShieldCheck size={18} />}
                Selisih: Rp {diff.toLocaleString()} {diff < 0 ? '(Uang Kurang)' : (diff > 0 ? '(Uang Lebih)' : '(Sesuai)')}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <button 
              type="button" 
              disabled={loading}
              onClick={() => { if (!loading) onClose(); }} 
              className="btn-outline" 
              style={{ flex: 1, padding: '1.1rem', borderRadius: '12px', fontWeight: 'bold', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1 }}
            >
              Batal
            </button>
            <button 
              type="submit" 
              disabled={loading} 
              style={{ 
                flex: 1, 
                background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)', 
                color: '#fff', 
                border: 'none', 
                borderRadius: '12px', 
                fontWeight: 'bold', 
                fontSize: '1rem', 
                cursor: loading ? 'not-allowed' : 'pointer', 
                opacity: loading ? 0.7 : 1,
                boxShadow: '0 8px 20px rgba(239, 68, 68, 0.3)' 
              }}
            >
              {loading ? 'Menutup Sesi...' : 'Tutup Sesi & Cetak'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CloseSessionModal;
