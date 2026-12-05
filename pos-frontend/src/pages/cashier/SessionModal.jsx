import toast from 'react-hot-toast';
import React, { useState } from 'react';
import { Play, Wallet } from 'lucide-react';
import api from '../../api';

const SessionModal = ({ isOpen, onClose, onSessionOpened }) => {
  const [openingBalance, setOpeningBalance] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleOpenSession = (e) => {
    e.preventDefault();
    if (isLoading) return;
    const balance = parseFloat(openingBalance);
    
    if (isNaN(balance) || balance < 0) {
      return toast.error('Saldo awal tidak boleh negatif');
    }
    
    executeOpenSession();
  };

  const executeOpenSession = async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      await api.post('/cashier-sessions/open', {
        opening_balance: parseFloat(openingBalance) || 0
      });
      toast.success('Sesi kasir berhasil dibuka!');
      if (onSessionOpened) onSessionOpened();
      if (onClose) onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal membuka sesi. Mungkin sesi sudah aktif?');
      if (onSessionOpened) onSessionOpened(); 
      if (onClose) onClose();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => { if (!isLoading && onClose) onClose(); }} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(12px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 6vh, 4rem)', overflowY: 'auto', zIndex: 9999 }}>
      <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2.5rem', width: '100%', maxWidth: '420px', borderRadius: '24px', border: '1px solid rgba(255, 255, 255, 0.1)', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent) 0%, #2563eb 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', boxShadow: '0 10px 25px rgba(59, 130, 246, 0.5)' }}>
            <Wallet size={32} />
          </div>
        </div>
        <h2 style={{ marginTop: 0, fontSize: '1.6rem', marginBottom: '0.5rem', color: 'var(--text-main)', textAlign: 'center', fontWeight: '800' }}>Mulai Shift Anda</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: '2rem', lineHeight: '1.5', textAlign: 'center' }}>
          Masukkan saldo awal laci uang tunai sebelum melayani pelanggan.
        </p>
        
        <form onSubmit={handleOpenSession} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={{ fontWeight: '600', color: 'var(--text-main)', fontSize: '0.9rem' }}>Uang Fisik di Laci Sekarang (Rp)</label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 'bold' }}>Rp</span>
              <input 
                type="text" 
                className="premium-input"
                value={openingBalance ? Number(openingBalance).toLocaleString('id-ID') : ''}
                onChange={(e) => setOpeningBalance(e.target.value.replace(/\D/g, ''))}
                placeholder="0"
                autoFocus
                required
                style={{ paddingLeft: '3rem', fontSize: '1.1rem', fontWeight: 'bold', width: '100%' }}
              />
            </div>
          </div>
          
          <button type="submit" disabled={isLoading} className="checkout-btn" style={{ background: 'linear-gradient(135deg, var(--accent) 0%, #2563eb 100%)', color: '#fff', border: 'none', padding: '1.1rem', borderRadius: '14px', fontWeight: 'bold', fontSize: '1.05rem', cursor: isLoading ? 'not-allowed' : 'pointer', opacity: isLoading ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginTop: '0.5rem', boxShadow: '0 8px 20px rgba(59, 130, 246, 0.3)', transition: 'all 0.3s' }}>
            {isLoading ? 'Membuka...' : (
              <>
                <Play size={20} /> Buka Sesi Kasir
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default SessionModal;
