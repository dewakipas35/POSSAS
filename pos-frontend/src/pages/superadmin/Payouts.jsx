import React, { useState, useEffect } from 'react';
import { 
  Banknote, 
  ArrowUpRight, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  Building2, 
  CreditCard, 
  AlertCircle, 
  Loader2, 
  ExternalLink,
  History,
  Coins,
  Percent,
  Zap
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import CurrencyInput from '../../components/CurrencyInput';

const Payouts = () => {
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');

  // Custom Direct Store Payout state
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [customWithdrawAmount, setCustomWithdrawAmount] = useState('');
  
  const [summary, setSummary] = useState({
    store: {
      name: '',
      payout_bank_name: '',
      payout_account_number: '',
      payout_account_holder: '',
      is_bank_ready: false,
    },
    financials: {
      gross_qris_sales: 0,
      qris_returns: 0,
      net_sales_gross: 0,
      mdr_fee_percent: 0.7,
      mdr_fee_total: 0,
      platform_fee_percent: 0.3,
      platform_fee_total: 0,
      net_qris_earned: 0,
      available_balance: 0,
      pending_amount: 0,
      completed_amount: 0,
      min_payout_threshold: 50000,
      store_custom_gross: 0,
      store_custom_net: 0,
    }
  });

  const [history, setHistory] = useState([]);

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sumRes, histRes] = await Promise.all([
        api.get('/payouts/summary'),
        api.get('/payouts/history')
      ]);

      if (sumRes.data) setSummary(sumRes.data);
      if (histRes.data?.data) setHistory(histRes.data.data);
    } catch (e) {
      toast.error('Gagal memuat data pencairan dana');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, 15000);

  const handleOpenModal = () => {
    if (!summary.store.is_bank_ready) {
      toast.error('Silakan lengkapi informasi rekening pencairan bank di menu Pengaturan Toko terlebih dahulu.');
      return;
    }
    if (summary.financials.available_balance < summary.financials.min_payout_threshold) {
      toast.error(`Saldo QRIS minimal untuk penarikan adalah Rp ${summary.financials.min_payout_threshold.toLocaleString('id-ID')}`);
      return;
    }
    const maxAmount = Math.floor(summary.financials.available_balance || 0);
    setWithdrawAmount(maxAmount.toString());
    setIsModalOpen(true);
  };

  const handleWithdrawSubmit = async (e) => {
    e.preventDefault();
    const amount = parseFloat(withdrawAmount);

    if (!amount || amount < summary.financials.min_payout_threshold) {
      toast.error(`Nominal minimal penarikan adalah Rp ${summary.financials.min_payout_threshold.toLocaleString('id-ID')}`);
      return;
    }

    if (amount > summary.financials.available_balance) {
      toast.error('Nominal melebihi saldo QRIS yang tersedia.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post('/payouts/request', { amount });
      toast.success(res.data?.message || 'Permintaan penarikan berhasil diajukan!');
      setIsModalOpen(false);
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal mengajukan penarikan');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenCustomModal = () => {
    if (!summary.store.is_bank_ready) {
      toast.error('Silakan lengkapi informasi rekening pencairan bank di menu Pengaturan Toko terlebih dahulu.');
      return;
    }
    const maxAmount = Math.floor(summary.financials.store_custom_net || 0);
    if (maxAmount < 10000) {
      toast.error('Saldo Midtrans Mandiri minimal untuk pencairan adalah Rp 10.000');
      return;
    }
    setCustomWithdrawAmount(maxAmount.toString());
    setIsCustomModalOpen(true);
  };

  const handleCustomWithdrawSubmit = async (e) => {
    e.preventDefault();
    const amount = parseFloat(customWithdrawAmount);

    if (!amount || amount < 10000) {
      toast.error('Nominal minimal pencairan adalah Rp 10.000');
      return;
    }

    if (amount > (summary.financials.store_custom_net || 0)) {
      toast.error('Nominal melebihi Saldo Midtrans Mandiri yang tersedia.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post('/payouts/direct-custom', { amount });
      toast.success(res.data?.message || 'Pencairan saldo Midtrans Mandiri berhasil dieksekusi!');
      setIsCustomModalOpen(false);
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal mengeksekusi pencairan mandiri');
    } finally {
      setIsSubmitting(false);
    }
  };

  const cardStyle = {
    background: 'var(--bg-panel, #ffffff)',
    border: '1px solid var(--border, #e2e8f0)',
    borderRadius: '16px',
    padding: '1.5rem',
    boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.1))',
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'completed':
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(22, 163, 74, 0.12)', color: '#16a34a', padding: '4px 10px', borderRadius: '20px', fontWeight: '700', fontSize: '0.8rem' }}>
            <CheckCircle2 size={14} /> Ditransfer
          </span>
        );
      case 'rejected':
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(239, 68, 68, 0.12)', color: '#ef4444', padding: '4px 10px', borderRadius: '20px', fontWeight: '700', fontSize: '0.8rem' }}>
            <XCircle size={14} /> Ditolak
          </span>
        );
      default:
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(245, 158, 11, 0.12)', color: '#d97706', padding: '4px 10px', borderRadius: '20px', fontWeight: '700', fontSize: '0.8rem' }}>
            <Clock size={14} /> Menunggu Proses
          </span>
        );
    }
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      {/* Header */}
      <div style={{ marginBottom: '1.75rem' }}>
        <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>
          Pencairan Saldo QRIS
        </h1>
        <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>
          Tarik hasil penjualan kasir via QRIS / Midtrans langsung ke rekening bank pribadi Anda (otomatis diakui sebagai penarikan laba/dividen).
        </p>
      </div>

      {/* Warning if bank account is not set */}
      {!summary.store.is_bank_ready && (
        <div style={{
          background: 'rgba(245, 158, 11, 0.08)',
          border: '1px solid rgba(245, 158, 11, 0.3)',
          borderRadius: '14px',
          padding: '1rem 1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <AlertCircle size={24} color="#d97706" />
            <div>
              <div style={{ fontWeight: '700', color: 'var(--text-main)', fontSize: '0.92rem' }}>
                Rekening Pencairan Bank Belum Diisi
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Mohon lengkapi nama bank, nomor rekening, dan nama pemilik rekening Anda agar dana bisa ditransfer.
              </div>
            </div>
          </div>
          <Link
            to="/superadmin/settings"
            style={{
              background: '#d97706',
              color: 'white',
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: '700',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            Lengkapi di Pengaturan <ExternalLink size={14} />
          </Link>
        </div>
      )}

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
        {/* Card 1: Saldo QRIS Platform Developer */}
        <div style={{ ...cardStyle, background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.08) 0%, rgba(147, 51, 234, 0.04) 100%)', borderColor: 'rgba(168, 85, 247, 0.3)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.85rem', color: '#a855f7', fontWeight: '700' }}>🟣 Saldo Platform Developer</span>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(168, 85, 247, 0.15)', color: '#a855f7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Coins size={20} />
              </div>
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#9333ea' }}>
              Rp {summary.financials.available_balance.toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Dapat ditarik ke Developer (Min. Rp {summary.financials.min_payout_threshold.toLocaleString('id-ID')})
            </div>
          </div>

          <button
            onClick={handleOpenModal}
            disabled={!summary.store.is_bank_ready || summary.financials.available_balance < summary.financials.min_payout_threshold}
            style={{
              marginTop: '12px',
              width: '100%',
              background: summary.store.is_bank_ready && summary.financials.available_balance >= summary.financials.min_payout_threshold
                ? 'linear-gradient(135deg, #a855f7 0%, #9333ea 100%)'
                : 'var(--border)',
              color: summary.store.is_bank_ready && summary.financials.available_balance >= summary.financials.min_payout_threshold ? 'white' : 'var(--text-muted)',
              border: 'none',
              padding: '6px 12px',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: '700',
              cursor: summary.store.is_bank_ready && summary.financials.available_balance >= summary.financials.min_payout_threshold ? 'pointer' : 'not-allowed',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              transition: 'all 0.2s',
              boxShadow: summary.store.is_bank_ready && summary.financials.available_balance >= summary.financials.min_payout_threshold ? '0 2px 8px rgba(168, 85, 247, 0.3)' : 'none'
            }}
          >
            <ArrowUpRight size={15} />
            Tarik Saldo Platform
          </button>
        </div>

        {/* Card 2: Saldo Midtrans Mandiri Toko */}
        <div style={{ ...cardStyle, background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.04) 100%)', borderColor: 'rgba(16, 185, 129, 0.3)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.85rem', color: '#059669', fontWeight: '700' }}>🟢 Saldo Midtrans Mandiri</span>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Banknote size={20} />
              </div>
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#059669' }}>
              Rp {(summary.financials.store_custom_net || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Dana di akun Midtrans Anda (Tarik mandiri)
            </div>
          </div>

          <button
            onClick={handleOpenCustomModal}
            disabled={!summary.store.is_bank_ready || (summary.financials.store_custom_net || 0) < 10000}
            style={{
              marginTop: '12px',
              width: '100%',
              background: summary.store.is_bank_ready && (summary.financials.store_custom_net || 0) >= 10000
                ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                : 'var(--border)',
              color: summary.store.is_bank_ready && (summary.financials.store_custom_net || 0) >= 10000 ? 'white' : 'var(--text-muted)',
              border: 'none',
              padding: '6px 12px',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: '700',
              cursor: summary.store.is_bank_ready && (summary.financials.store_custom_net || 0) >= 10000 ? 'pointer' : 'not-allowed',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              transition: 'all 0.2s',
              boxShadow: summary.store.is_bank_ready && (summary.financials.store_custom_net || 0) >= 10000 ? '0 2px 8px rgba(16, 185, 129, 0.3)' : 'none'
            }}
          >
            <Zap size={14} />
            Cairkan Saldo Mandiri
          </button>
        </div>

        {/* Card 3: Sedang Diproses */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600' }}>Sedang Diproses (Pending)</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Clock size={20} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#d97706' }}>
            Rp {summary.financials.pending_amount.toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Menunggu transfer dari Developer
          </div>
        </div>

        {/* Card 4: Total Sudah Ditransfer */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600' }}>Total Dicairkan</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.1)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CheckCircle2 size={20} />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: '800', color: 'var(--text-main)' }}>
            Rp {summary.financials.completed_amount.toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Akumulasi payout berhasil
          </div>
        </div>

        {/* Card 5: Rekening Tujuan */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600' }}>Rekening Tujuan</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(168, 85, 247, 0.1)', color: '#a855f7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CreditCard size={20} />
            </div>
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-main)' }}>
            {summary.store.payout_bank_name || '-'}
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: '600', fontFamily: 'monospace' }}>
            {summary.store.payout_account_number || 'Belum diisi'}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            a.n. {summary.store.payout_account_holder || '-'}
          </div>
        </div>
      </div>

      {/* Box Transparansi Rincian Fee QRIS Jalur Platform Developer */}
      <div style={{
        background: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        borderRadius: '16px',
        padding: '16px 20px',
        marginBottom: '2rem',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(168, 85, 247, 0.12)', color: '#a855f7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Percent size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--text-main)' }}>
                Transparansi Potongan QRIS (Khusus Jalur Platform Developer)
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Rincian potongan untuk transaksi QRIS yang diproses via gateway platform developer.
              </div>
            </div>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(168, 85, 247, 0.1)', color: '#9333ea', padding: '4px 10px', borderRadius: '20px', fontSize: '0.75rem', fontWeight: '700' }}>
            <CheckCircle2 size={13} />
            Diterima Toko: {(100 - (summary.financials.mdr_fee_percent || 0.7) - (summary.financials.platform_fee_percent || 0.3)).toFixed(1)}% Bersih
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
          <div style={{ background: 'var(--bg-hover)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Omzet QRIS Platform (Kotor)</div>
            <div style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '2px' }}>
              Rp {(summary.financials.gross_qris_sales || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Total Transaksi Masuk</div>
          </div>

          {(summary.financials.qris_returns > 0) && (
            <div style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '10px 14px', borderRadius: '10px' }}>
              <div style={{ fontSize: '0.75rem', color: '#dc2626', fontWeight: '600' }}>Retur Penjualan</div>
              <div style={{ fontSize: '1rem', fontWeight: '800', color: '#dc2626', marginTop: '2px' }}>
                -Rp {(summary.financials.qris_returns || 0).toLocaleString('id-ID')}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Refund / Dibatalkan Kasir</div>
            </div>
          )}

          <div style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.15)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.75rem', color: '#dc2626', fontWeight: '600' }}>MDR Midtrans / BI ({summary.financials.mdr_fee_percent || 0.7}%)</div>
            <div style={{ fontSize: '1rem', fontWeight: '800', color: '#dc2626', marginTop: '2px' }}>
              -Rp {(summary.financials.mdr_fee_total ?? Math.round(((summary.financials.gross_qris_sales || 0) - (summary.financials.qris_returns || 0)) * (summary.financials.mdr_fee_percent || 0.7) / 100)).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Jaringan Bank Indonesia</div>
          </div>

          <div style={{ background: 'rgba(168, 85, 247, 0.05)', border: '1px solid rgba(168, 85, 247, 0.15)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.75rem', color: '#9333ea', fontWeight: '600' }}>Layanan POS ({summary.financials.platform_fee_percent || 0.3}%)</div>
            <div style={{ fontSize: '1rem', fontWeight: '800', color: '#9333ea', marginTop: '2px' }}>
              -Rp {(summary.financials.platform_fee_total ?? Math.round(((summary.financials.gross_qris_sales || 0) - (summary.financials.qris_returns || 0)) * (summary.financials.platform_fee_percent || 0.3) / 100)).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Server & Sistem Kasir</div>
          </div>

          <div style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: '700' }}>Bersih Milik Toko ({(100 - (summary.financials.mdr_fee_percent || 0.7) - (summary.financials.platform_fee_percent || 0.3)).toFixed(1)}%)</div>
            <div style={{ fontSize: '1.05rem', fontWeight: '900', color: '#059669', marginTop: '2px' }}>
              Rp {(summary.financials.net_qris_earned || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#059669', marginTop: '2px' }}>Siap Ditransfer ke Bank</div>
          </div>
        </div>

        {/* Info Pembebasan Biaya untuk Midtrans Mandiri Toko */}
        <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#059669' }}>
            <CheckCircle2 size={16} />
            <span><b>Midtrans Mandiri Toko:</b> Seluruh transaksi via akun Midtrans toko Anda <b>100% BEBAS BIAYA PLATFORM (Fee Platform Rp 0)</b>.</span>
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
            Omzet Mandiri Anda: <b style={{ color: '#059669' }}>Rp {(summary.financials.store_custom_net || 0).toLocaleString('id-ID')}</b>
          </div>
        </div>
      </div>

      {/* History Table */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <History size={20} color="var(--accent)" />
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700' }}>Riwayat Penarikan Dana</h3>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{history.length} Catatan</span>
        </div>

        {history.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
            <Banknote size={48} style={{ opacity: 0.3, marginBottom: '0.75rem' }} />
            <p style={{ margin: 0, fontWeight: '600' }}>Belum ada riwayat penarikan saldo QRIS.</p>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem' }}>
              Saldo dari transaksi QRIS kasir akan otomatis terakumulasi di sini dan siap Anda cairkan.
            </p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="modern-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Tanggal Pengajuan</th>
                  <th>Nominal Ditarik</th>
                  <th>Rekening Bank Penerima</th>
                  <th>Status</th>
                  <th>Catatan / No. Referensi</th>
                </tr>
              </thead>
              <tbody>
                {history.map(item => (
                  <tr key={item.id}>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                      {new Date(item.created_at).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td>
                      <div style={{ fontWeight: '800', color: 'var(--text-main)', fontSize: '0.95rem' }}>
                        Rp {parseFloat(item.amount).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: '600', marginTop: '2px' }}>
                        Diterima: Rp {parseFloat(item.net_amount || (item.amount - (item.fee_amount || 0))).toLocaleString('id-ID')}
                        {parseFloat(item.fee_amount || 0) > 0 && (
                          <span style={{ color: 'var(--text-muted)', fontWeight: 'normal', marginLeft: '4px' }}>
                            (Admin: Rp {parseFloat(item.fee_amount).toLocaleString('id-ID')})
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: '600' }}>{item.bank_name} - {item.account_number}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>a.n. {item.account_holder}</div>
                    </td>
                    <td>{getStatusBadge(item.status)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                      {item.reference_note || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Tarik Saldo */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModalOpen(false)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '480px', position: 'relative' }}>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ArrowUpRight size={24} color="#10b981" />
              Tarik Saldo QRIS
            </h2>

            <form onSubmit={handleWithdrawSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Rekening Tujuan Box */}
              <div style={{ background: 'var(--bg-hover)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600', marginBottom: '4px' }}>
                  Dana akan ditransfer ke:
                </div>
                <div style={{ fontWeight: '800', fontSize: '1rem', color: 'var(--text-main)' }}>
                  Bank {summary.store.payout_bank_name} - {summary.store.payout_account_number}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  a.n. {summary.store.payout_account_holder}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#059669', marginTop: '6px', fontWeight: '600' }}>
                  💡 Dana masuk ke rekening pribadi Anda & otomatis memotong Laba Ditahan toko (Dividen).
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Jumlah Penarikan (Rp) *
                </label>
                <input
                  type="number"
                  required
                  step="1"
                  min={Math.floor(summary.financials.min_payout_threshold)}
                  max={Math.floor(summary.financials.available_balance)}
                  value={withdrawAmount}
                  onChange={e => setWithdrawAmount(e.target.value)}
                  className="premium-input"
                  style={{ fontSize: '1.2rem', fontWeight: '800' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <span>Min: Rp {Math.floor(summary.financials.min_payout_threshold).toLocaleString('id-ID')}</span>
                  <span 
                    style={{ cursor: 'pointer', color: 'var(--accent)', fontWeight: '700' }} 
                    onClick={() => setWithdrawAmount(Math.floor(summary.financials.available_balance).toString())}
                  >
                    Tarik Semua (Rp {Math.floor(summary.financials.available_balance).toLocaleString('id-ID')})
                  </span>
                </div>
              </div>

              {/* Rincian Penerimaan Dana Box */}
              <div style={{
                background: 'var(--bg-hover)',
                padding: '14px 16px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-main)', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                  Rincian Penerimaan Dana:
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Nominal yang Ditarik:</span>
                  <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                    Rp {Number(withdrawAmount || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Biaya Admin Transfer Bank:</span>
                  <span style={{ fontWeight: '700', color: '#ef4444' }}>
                    -Rp {(summary.financials.payout_admin_fee || 2500).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', paddingTop: '6px', borderTop: '1px dashed var(--border)' }}>
                  <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>Total Bersih Masuk Rekening:</span>
                  <span style={{ fontWeight: '800', color: '#10b981', fontSize: '1.05rem' }}>
                    Rp {Math.max(0, Number(withdrawAmount || 0) - (summary.financials.payout_admin_fee || 2500)).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: '1.4' }}>
                  * Biaya admin transfer bank sebesar Rp {(summary.financials.payout_admin_fee || 2500).toLocaleString('id-ID')} per transaksi penarikan.
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" style={{ flex: 1, background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: isSubmitting ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <ArrowUpRight size={18} />}
                  {isSubmitting ? 'Memproses...' : 'Konfirmasi Tarik'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pencairan Saldo Midtrans Mandiri */}
      {isCustomModalOpen && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(8px)', zIndex: 10000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass" style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '480px', position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Zap size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
                  Pencairan Midtrans Mandiri
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Eksekusi penarikan saldo akun Midtrans toko Anda
                </span>
              </div>
            </div>

            <form onSubmit={handleCustomWithdrawSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Target Bank Card */}
              <div style={{
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                borderRadius: '14px',
                padding: '12px 16px'
              }}>
                <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Rekening Penerima Dana:
                </div>
                <div style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '2px' }}>
                  {summary.store.payout_bank_name} – {summary.store.payout_account_number}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  a.n. {summary.store.payout_account_holder}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#059669', marginTop: '6px', fontWeight: '600' }}>
                  💡 Dana masuk ke rekening pribadi Anda & otomatis memotong Laba Ditahan toko (Dividen).
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Jumlah Pencairan (Rp) *
                </label>
                <input
                  type="number"
                  required
                  step="1"
                  min={10000}
                  max={Math.floor(summary.financials.store_custom_net || 0)}
                  value={customWithdrawAmount}
                  onChange={e => setCustomWithdrawAmount(e.target.value)}
                  className="premium-input"
                  style={{ fontSize: '1.2rem', fontWeight: '800' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <span>Min: Rp 10.000</span>
                  <span 
                    style={{ cursor: 'pointer', color: '#059669', fontWeight: '700' }} 
                    onClick={() => setCustomWithdrawAmount(Math.floor(summary.financials.store_custom_net || 0).toString())}
                  >
                    Cairkan Semua (Rp {Math.floor(summary.financials.store_custom_net || 0).toLocaleString('id-ID')})
                  </span>
                </div>
              </div>

              {/* Rincian Penerimaan Dana Box */}
              <div style={{
                background: 'var(--bg-hover)',
                padding: '14px 16px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-main)', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                  Rincian Penerimaan Dana Mandiri:
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Nominal yang Dicairkan:</span>
                  <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                    Rp {Number(customWithdrawAmount || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Biaya Admin Platform:</span>
                  <span style={{ fontWeight: '700', color: '#10b981' }}>
                    Rp 0 (GRATIS)
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', paddingTop: '6px', borderTop: '1px dashed var(--border)' }}>
                  <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>Total Masuk Rekening:</span>
                  <span style={{ fontWeight: '800', color: '#10b981', fontSize: '1.05rem' }}>
                    Rp {Number(customWithdrawAmount || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: '1.4' }}>
                  * Dana langsung ditransfer dari saldo akun Midtrans toko Anda dan pembukuan kas toko otomatis disinkronkan.
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsCustomModalOpen(false)} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" style={{ flex: 1, background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: isSubmitting ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
                  {isSubmitting ? 'Mengeksekusi...' : 'Konfirmasi Pencairan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Payouts;
