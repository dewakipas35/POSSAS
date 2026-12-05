import toast from 'react-hot-toast';
import React, { useState, useEffect } from 'react';
import CustomSelect from '../../components/CustomSelect';
import { X, Receipt } from 'lucide-react';
import api from '../../api';

const ExpenseModal = ({ isOpen, onClose }) => {
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      fetchCategories();
      fetchAccounts();
      setCategoryId('');
      setAccountId('');
      setAmount('');
      setDescription('');
    }
  }, [isOpen]);

  const fetchCategories = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/expense-categories');
      setCategories(res.data.data || res.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAccounts = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/accounts');
      setAccounts(res.data.data || res.data || []);
      // Set default to first account if available
      const accList = res.data.data || res.data || [];
      if (accList.length > 0) setAccountId(accList[0].id);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (loading) return;
    const expenseAmount = parseFloat(amount);
    
    if (isNaN(expenseAmount) || expenseAmount <= 0) {
      return toast.error('Nominal biaya harus lebih besar dari 0');
    }
    if (!accountId) {
      return toast.error('Pilih akun pembayaran');
    }
    
    toast((t) => (
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 'bold', marginBottom: '1rem', fontSize: '1rem' }}>Yakin ingin mencatat biaya pengeluaran ini?</p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button className="btn-outline" onClick={() => toast.dismiss('confirm-expense')} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
          <button onClick={() => { toast.dismiss('confirm-expense'); executeSubmit(); }} style={{ background: 'var(--accent)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}>Simpan</button>
        </div>
      </div>
    ), { duration: Infinity, id: 'confirm-expense' });
  };

  const executeSubmit = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await api.post('/expenses', {
        expense_category_id: categoryId,
        account_id: accountId,
        amount: parseFloat(amount),
        description
      });
      toast.success('Biaya berhasil dicatat!');
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mencatat biaya.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={() => { if (!loading) onClose(); }} style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(15, 23, 42, 0.65)', 
      backdropFilter: 'blur(12px)',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1000,
      padding: '1rem', paddingTop: 'clamp(2rem, 6vh, 4rem)', overflowY: 'auto'
    }}>
      <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '450px', padding: '2.5rem', borderRadius: '24px', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
              <Receipt size={22} />
            </div>
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)' }}>Catat Biaya</h2>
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

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>Akun Pembayaran</label>
            <CustomSelect
              value={accountId}
              onChange={e => setAccountId(e.target.value)}
              options={accounts.filter(a => a.type === 'Aset' && !['1102', '1103'].includes(String(a.code))).map(a => ({
                value: a.id,
                label: `${String(a.code) === '1101' ? '💵' : '🏦'} ${a.name}`,
                sublabel: `${a.code} • Saldo: Rp ${Number(a.balance || 0).toLocaleString('id-ID')}`
              }))}
              placeholder="-- Pilih Akun (Kas / Bank) --"
              required
            />
          </div>
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>Kategori Biaya</label>
            <CustomSelect
              value={categoryId}
              onChange={e => setCategoryId(e.target.value)}
              options={categories.map(c => ({ value: c.id, label: c.name }))}
              placeholder="-- Pilih Kategori --"
              searchable={true}
              required
            />
          </div>
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>Nominal (Rp)</label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 'bold' }}>Rp</span>
              <input className="premium-input" type="text" value={amount ? Number(amount).toLocaleString('id-ID') : ''} onChange={e => setAmount(e.target.value.replace(/\D/g, ''))} required style={{ paddingLeft: '3rem', width: '100%', fontSize: '1.1rem', fontWeight: 'bold' }} placeholder="0" />
            </div>
          </div>
          <div style={{ marginBottom: '2rem' }}>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>Keterangan / Catatan</label>
            <textarea className="premium-input" value={description} onChange={e => setDescription(e.target.value)} rows="3" required placeholder="Contoh: Beli es batu..." style={{ width: '100%', fontSize: '0.95rem', resize: 'none' }} />
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <button 
              type="button" 
              className="btn-outline" 
              onClick={() => { if (!loading) onClose(); }} 
              disabled={loading} 
              style={{ flex: 1, padding: '1.1rem', borderRadius: '12px', fontWeight: 'bold', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1 }}
            >
              Batal
            </button>
            <button 
              type="submit" 
              className="checkout-btn" 
              disabled={loading} 
              style={{ flex: 1, padding: '1.1rem', borderRadius: '12px', background: 'linear-gradient(135deg, var(--accent) 0%, #2563eb 100%)', color: '#fff', border: 'none', fontWeight: 'bold', fontSize: '1rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1, boxShadow: '0 8px 20px rgba(59, 130, 246, 0.3)' }}
            >
              {loading ? 'Menyimpan...' : 'Simpan Biaya'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ExpenseModal;
