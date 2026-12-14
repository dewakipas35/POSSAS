import toast from 'react-hot-toast';
import React, { useState, useEffect } from 'react';
import CustomSelect from '../../components/CustomSelect';
import ConfirmModal from '../../components/ConfirmModal';
import { X, Receipt, Loader2 } from 'lucide-react';
import api from '../../api';

const ExpenseModal = ({ isOpen, onClose }) => {
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  useEffect(() => {
    if (isOpen) {
      fetchInitialData();
      setCategoryId('');
      setAccountId('');
      setAmount('');
      setDescription('');
      setIsConfirmOpen(false);
    }
  }, [isOpen]);

  const fetchInitialData = async () => {
    try {
      const [catRes, accRes] = await Promise.all([
        api.get('/expense-categories'),
        api.get('/accounts'),
      ]);
      setCategories(catRes.data.data || catRes.data || []);
      const accList = accRes.data.data || accRes.data || [];
      setAccounts(accList);
      const validAccounts = accList.filter((a) => Boolean(a.is_cash_account));
      if (validAccounts.length > 0) {
        const defaultCash = validAccounts.find((a) => String(a.code) === '1101') || validAccounts[0];
        setAccountId(defaultCash.id);
      } else {
        setAccountId('');
      }
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Gagal memuat daftar akun dan kategori biaya.');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (loading) return;
    const expenseAmount = Number(amount);

    if (!accountId) {
      return toast.error('Pilih akun pembayaran terlebih dahulu');
    }
    if (!categoryId) {
      return toast.error('Pilih kategori biaya terlebih dahulu');
    }
    if (!amount || !Number.isFinite(expenseAmount) || expenseAmount < 1 || expenseAmount > 999999999999) {
      return toast.error('Nominal biaya harus antara Rp 1 hingga Rp 999.999.999.999');
    }
    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      return toast.error('Keterangan / catatan biaya wajib diisi');
    }
    if (trimmedDesc.length > 255) {
      return toast.error('Keterangan / catatan biaya maksimal 255 karakter');
    }

    const selectedAccount = accounts.find((a) => String(a.id) === String(accountId));
    if (
      selectedAccount &&
      selectedAccount.balance !== undefined &&
      selectedAccount.balance !== null &&
      Number(selectedAccount.balance) < expenseAmount
    ) {
      return toast.error(
        `Saldo akun "${selectedAccount.name}" tidak mencukupi (tersedia Rp ${Number(selectedAccount.balance || 0).toLocaleString('id-ID')}).`
      );
    }

    setIsConfirmOpen(true);
  };

  const executeSubmit = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await api.post('/expenses', {
        expense_category_id: categoryId,
        account_id: accountId,
        amount: parseFloat(amount),
        description: description.trim(),
      });
      toast.success('Biaya berhasil dicatat!');
      setIsConfirmOpen(false);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mencatat biaya.');
      setIsConfirmOpen(false);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
    <div
      className="modal-overlay"
      onClick={() => {
        if (!loading) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(9, 9, 11, 0.55)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        zIndex: 1050,
        padding: '1rem',
        paddingTop: 'clamp(2.5rem, 8vh, 4.5rem)',
        overflowY: 'auto',
      }}
    >
      <div
        className="animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '450px',
          borderRadius: '14px',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-xl)',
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
            borderTopLeftRadius: '14px',
            borderTopRightRadius: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '9px',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                color: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Receipt size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Catat Biaya Operasional
              </h2>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Pengeluaran kas toko selama shift kasir berjalan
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

        {/* Form Body */}
        <form onSubmit={handleSubmit}>
          <div style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.84rem' }}>
                Akun Pembayaran
              </label>
              <CustomSelect
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                options={accounts
                  .filter((a) => Boolean(a.is_cash_account))
                  .map((a) => ({
                    value: a.id,
                    label: `${String(a.code) === '1101' ? '💵' : '🏦'} ${a.name}`,
                    sublabel: `${a.code} • Saldo: Rp ${Number(a.balance || 0).toLocaleString('id-ID')}`,
                  }))}
                placeholder="-- Pilih Akun (Kas / Bank) --"
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.84rem' }}>
                Kategori Biaya
              </label>
              <CustomSelect
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
                placeholder="-- Pilih Kategori --"
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.84rem' }}>
                Nominal (Rp)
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
                  className="premium-input tabular-nums"
                  type="text"
                  value={amount !== '' ? Number(amount).toLocaleString('id-ID') : ''}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  required
                  style={{ paddingLeft: '38px', fontSize: '1rem', fontWeight: 700 }}
                  placeholder="0"
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.84rem' }}>
                Keterangan / Catatan
              </label>
              <textarea
                className="premium-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows="3"
                maxLength={255}
                required
                placeholder="Contoh: Beli es batu, plastik kemasan..."
                style={{ resize: 'none' }}
              />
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
              borderBottomLeftRadius: '14px',
              borderBottomRightRadius: '14px',
            }}
          >
            <button
              type="button"
              className="btn-outline"
              onClick={() => {
                if (!loading) onClose();
              }}
              disabled={loading}
            >
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                'Simpan Biaya'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
    <ConfirmModal
      isOpen={isConfirmOpen}
      title="Konfirmasi Catat Biaya"
      message={
        <>
          Yakin ingin mencatat biaya pengeluaran sebesar{' '}
          <strong style={{ color: 'var(--text-main)' }}>
            Rp {Number(amount || 0).toLocaleString('id-ID')}
          </strong>
          ?
        </>
      }
      confirmText="Ya, Simpan"
      cancelText="Batal"
      confirmVariant="primary"
      onConfirm={executeSubmit}
      onCancel={() => !loading && setIsConfirmOpen(false)}
      loading={loading}
    />
    </>
  );
};

export default ExpenseModal;
