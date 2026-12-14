import React, { useState, useEffect } from 'react';
import { 
  Banknote, 
  ArrowUpRight, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  CreditCard, 
  AlertCircle, 
  Loader2, 
  ExternalLink,
  History,
  Coins,
  Percent,
  Zap,
  Search,
  Info,
  RotateCcw
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import Pagination from '../../components/Pagination';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';

const DEFAULT_SUMMARY = {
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
    payout_admin_fee: 2500,
    store_custom_gross: 0,
    store_custom_net: 0,
  }
};

const Payouts = () => {
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');

  // Custom Direct Store Payout state
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [customWithdrawAmount, setCustomWithdrawAmount] = useState('');
  
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);

  const [history, setHistory] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sumRes, histRes] = await Promise.all([
        api.get('/payouts/summary'),
        api.get('/payouts/history')
      ]);

      if (sumRes.data && typeof sumRes.data === 'object') {
        setSummary({
          store: { ...DEFAULT_SUMMARY.store, ...(sumRes.data.store || {}) },
          financials: { ...DEFAULT_SUMMARY.financials, ...(sumRes.data.financials || {}) },
        });
      }
      if (Array.isArray(histRes.data?.data)) setHistory(histRes.data.data);
    } catch (e) {
      if (!silent) toast.error('Gagal memuat data pencairan dana');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, 15000);

  const handleOpenModal = () => {
    const minThreshold = Number(summary.financials?.min_payout_threshold ?? 50000);
    const availableBalance = Number(summary.financials?.available_balance || 0);
    if (!summary.store?.is_bank_ready) {
      toast.error('Silakan lengkapi informasi rekening pencairan bank di menu Pengaturan Toko terlebih dahulu.');
      return;
    }
    if (availableBalance < minThreshold) {
      toast.error(`Saldo QRIS minimal untuk penarikan adalah Rp ${minThreshold.toLocaleString('id-ID')}`);
      return;
    }
    const maxAmount = Math.floor(availableBalance);
    setWithdrawAmount(maxAmount.toString());
    setIsModalOpen(true);
  };

  const handleWithdrawSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    const amount = parseFloat(withdrawAmount);
    const minThreshold = Number(summary.financials?.min_payout_threshold ?? 50000);
    const availableBalance = Number(summary.financials?.available_balance || 0);
    const adminFee = Number(summary.financials?.payout_admin_fee ?? 2500);

    if (!Number.isFinite(amount) || amount < minThreshold) {
      toast.error(`Nominal minimal penarikan adalah Rp ${minThreshold.toLocaleString('id-ID')}`);
      return;
    }

    if (amount <= adminFee) {
      toast.error(`Nominal penarikan harus lebih besar dari biaya admin (Rp ${adminFee.toLocaleString('id-ID')})`);
      return;
    }

    if (amount > availableBalance) {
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
    if (!summary.store?.is_bank_ready) {
      toast.error('Silakan lengkapi informasi rekening pencairan bank di menu Pengaturan Toko terlebih dahulu.');
      return;
    }
    const maxAmount = Math.floor(Number(summary.financials?.store_custom_net || 0));
    if (maxAmount < 10000) {
      toast.error('Saldo Midtrans Mandiri minimal untuk pencairan adalah Rp 10.000');
      return;
    }
    setCustomWithdrawAmount(maxAmount.toString());
    setIsCustomModalOpen(true);
  };

  const handleCustomWithdrawSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    const amount = parseFloat(customWithdrawAmount);
    const customNet = Number(summary.financials?.store_custom_net || 0);

    if (!Number.isFinite(amount) || amount < 10000) {
      toast.error('Nominal minimal pencairan adalah Rp 10.000');
      return;
    }

    if (amount > customNet) {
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

  const getStatusBadge = (status) => {
    switch (status) {
      case 'completed':
        return (
          <StatusBadge variant="success" icon={CheckCircle2}>
            Ditransfer
          </StatusBadge>
        );
      case 'rejected':
        return (
          <StatusBadge variant="danger" icon={XCircle}>
            Ditolak
          </StatusBadge>
        );
      case 'processing':
        return (
          <StatusBadge variant="info" icon={Clock}>
            Sedang Diproses Bank
          </StatusBadge>
        );
      case 'needs_reconciliation':
        return (
          <StatusBadge variant="danger" icon={AlertCircle}>
            Perlu Rekonsiliasi
          </StatusBadge>
        );
      default:
        return (
          <StatusBadge variant="warning" icon={Clock}>
            Menunggu Proses
          </StatusBadge>
        );
    }
  };

  const filteredHistory = history.filter((item) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      (item.bank_name || '').toLowerCase().includes(q) ||
      (item.account_number || '').toLowerCase().includes(q) ||
      (item.account_holder || '').toLowerCase().includes(q) ||
      (item.reference_note || '').toLowerCase().includes(q) ||
      (item.status || '').toLowerCase().includes(q) ||
      String(item.amount || '').includes(q)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredHistory.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedHistory = filteredHistory.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2rem', color: 'var(--text-main)' }}>
      {/* Header */}
      <PageHeader
        title="Pencairan Saldo QRIS"
        description="Tarik hasil penjualan kasir via QRIS / Midtrans langsung ke rekening bank pribadi Anda (otomatis diakui sebagai penarikan laba/dividen)."
      />

      {/* Warning if bank account is not set */}
      {!summary.store.is_bank_ready && (
        <div style={{
          background: 'var(--warning-soft)',
          border: '1px solid var(--warning-border)',
          borderRadius: '12px',
          padding: '12px 16px',
          marginBottom: '1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertCircle size={20} style={{ color: 'var(--warning)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.9rem' }}>
                Rekening Pencairan Bank Belum Diisi
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Mohon lengkapi nama bank, nomor rekening, dan nama pemilik rekening Anda agar dana bisa ditransfer.
              </div>
            </div>
          </div>
          <Link
            to="/superadmin/settings"
            className="btn-primary"
            style={{
              backgroundColor: 'var(--warning)',
              borderColor: 'var(--warning)',
              textDecoration: 'none',
            }}
          >
            <span>Lengkapi di Pengaturan</span>
            <ExternalLink size={14} />
          </Link>
        </div>
      )}

      {/* Summary Cards */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        {/* Card 1: Saldo QRIS Platform Developer */}
        <div className="kpi-card" style={{ borderColor: 'var(--purple-border)', justifyContent: 'space-between' }}>
          <div style={{ width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--purple)' }}>Saldo Platform Developer</span>
              <Coins size={16} style={{ color: 'var(--purple)' }} />
            </div>
            <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--purple)', letterSpacing: '-0.02em', marginTop: '4px' }}>
              Rp {Number(summary.financials.available_balance || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Min. tarik Rp {Number(summary.financials.min_payout_threshold || 0).toLocaleString('id-ID')}
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenModal}
            disabled={!summary.store.is_bank_ready || Number(summary.financials.available_balance || 0) < Number(summary.financials.min_payout_threshold || 0)}
            className="btn-primary"
            style={{
              marginTop: '10px',
              width: '100%',
              justifyContent: 'center',
              backgroundColor: summary.store.is_bank_ready && Number(summary.financials.available_balance || 0) >= Number(summary.financials.min_payout_threshold || 0) ? 'var(--purple)' : 'var(--bg-hover)',
              borderColor: summary.store.is_bank_ready && Number(summary.financials.available_balance || 0) >= Number(summary.financials.min_payout_threshold || 0) ? 'var(--purple)' : 'var(--border)',
              color: summary.store.is_bank_ready && Number(summary.financials.available_balance || 0) >= Number(summary.financials.min_payout_threshold || 0) ? '#ffffff' : 'var(--text-muted)',
              cursor: summary.store.is_bank_ready && Number(summary.financials.available_balance || 0) >= Number(summary.financials.min_payout_threshold || 0) ? 'pointer' : 'not-allowed',
              height: '32px',
              fontSize: '12px'
            }}
          >
            <ArrowUpRight size={14} />
            <span>Tarik Saldo Platform</span>
          </button>
        </div>

        {/* Card 2: Saldo Midtrans Mandiri Toko */}
        <div className="kpi-card" style={{ borderColor: 'var(--success-border)', justifyContent: 'space-between' }}>
          <div style={{ width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--success)' }}>Saldo Midtrans Mandiri</span>
              <Banknote size={16} style={{ color: 'var(--success)' }} />
            </div>
            <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em', marginTop: '4px' }}>
              Rp {Number(summary.financials.store_custom_net || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Dana di akun Midtrans Anda
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenCustomModal}
            disabled={!summary.store.is_bank_ready || Number(summary.financials.store_custom_net || 0) < 10000}
            className="btn-primary"
            style={{
              marginTop: '10px',
              width: '100%',
              justifyContent: 'center',
              backgroundColor: summary.store.is_bank_ready && Number(summary.financials.store_custom_net || 0) >= 10000 ? 'var(--success)' : 'var(--bg-hover)',
              borderColor: summary.store.is_bank_ready && Number(summary.financials.store_custom_net || 0) >= 10000 ? 'var(--success)' : 'var(--border)',
              color: summary.store.is_bank_ready && Number(summary.financials.store_custom_net || 0) >= 10000 ? '#ffffff' : 'var(--text-muted)',
              cursor: summary.store.is_bank_ready && Number(summary.financials.store_custom_net || 0) >= 10000 ? 'pointer' : 'not-allowed',
              height: '32px',
              fontSize: '12px'
            }}
          >
            <Zap size={14} />
            <span>Cairkan Saldo Mandiri</span>
          </button>
        </div>

        {/* Card 3: Sedang Diproses */}
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Sedang Diproses (Pending)</span>
            <Clock size={16} style={{ color: 'var(--warning)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--warning)', letterSpacing: '-0.02em' }}>
            Rp {Number(summary.financials.pending_amount || 0).toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Menunggu transfer dari Developer
          </div>
        </div>

        {/* Card 4: Total Sudah Ditransfer */}
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Dicairkan</span>
            <CheckCircle2 size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            Rp {Number(summary.financials.completed_amount || 0).toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Akumulasi payout berhasil
          </div>
        </div>

        {/* Card 5: Rekening Tujuan */}
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Rekening Tujuan</span>
            <CreditCard size={16} style={{ color: 'var(--purple)' }} />
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)' }}>
            {summary.store.payout_bank_name || '-'}
          </div>
          <div style={{ marginTop: '2px' }}>
            <span className="dt-code">{summary.store.payout_account_number || 'Belum diisi'}</span>
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            a.n. {summary.store.payout_account_holder || '-'}
          </div>
        </div>
      </div>

      {/* Box Transparansi Rincian Fee QRIS Jalur Platform Developer */}
      <div style={{
        background: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        borderRadius: '12px',
        padding: '16px 18px',
        marginBottom: '1.25rem',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: 'var(--purple-soft)', color: 'var(--purple)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Percent size={17} />
            </div>
            <div>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Transparansi Potongan QRIS (Khusus Jalur Platform Developer)
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Rincian potongan untuk transaksi QRIS yang diproses via gateway platform developer.
              </div>
            </div>
          </div>
          <StatusBadge variant="purple" icon={CheckCircle2}>
            Diterima Toko: {(100 - (summary.financials.mdr_fee_percent ?? 0.7) - (summary.financials.platform_fee_percent ?? 0.3)).toFixed(1)}% Bersih
          </StatusBadge>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
          <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Omzet QRIS Platform (Kotor)</div>
            <div className="tabular-nums" style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
              Rp {Number(summary.financials.gross_qris_sales || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Total Transaksi Masuk</div>
          </div>

          {(Number(summary.financials.qris_returns || 0) > 0) && (
            <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', padding: '10px 14px', borderRadius: '10px' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--danger)', fontWeight: 600 }}>Retur Penjualan</div>
              <div className="tabular-nums" style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--danger)', marginTop: '2px' }}>
                -Rp {Number(summary.financials.qris_returns || 0).toLocaleString('id-ID')}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Refund / Dibatalkan Kasir</div>
            </div>
          )}

          <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--danger)', fontWeight: 600 }}>MDR Midtrans / BI ({summary.financials.mdr_fee_percent ?? 0.7}%)</div>
            <div className="tabular-nums" style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--danger)', marginTop: '2px' }}>
              -Rp {Number(summary.financials.mdr_fee_total ?? Math.round((Number(summary.financials.gross_qris_sales || 0) - Number(summary.financials.qris_returns || 0)) * Number(summary.financials.mdr_fee_percent ?? 0.7) / 100)).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Jaringan Bank Indonesia</div>
          </div>

          <div style={{ background: 'var(--purple-soft)', border: '1px solid var(--purple-border)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--purple)', fontWeight: 600 }}>Layanan POS ({summary.financials.platform_fee_percent ?? 0.3}%)</div>
            <div className="tabular-nums" style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--purple)', marginTop: '2px' }}>
              -Rp {Number(summary.financials.platform_fee_total ?? Math.round((Number(summary.financials.gross_qris_sales || 0) - Number(summary.financials.qris_returns || 0)) * Number(summary.financials.platform_fee_percent ?? 0.3) / 100)).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Server & Sistem Kasir</div>
          </div>

          <div style={{ background: 'var(--success-soft)', border: '1px solid var(--success-border)', padding: '10px 14px', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--success)', fontWeight: 700 }}>Bersih Milik Toko ({(100 - Number(summary.financials.mdr_fee_percent ?? 0.7) - Number(summary.financials.platform_fee_percent ?? 0.3)).toFixed(1)}%)</div>
            <div className="tabular-nums" style={{ fontSize: '1.02rem', fontWeight: 800, color: 'var(--success)', marginTop: '2px' }}>
              Rp {Number(summary.financials.net_qris_earned || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--success)', marginTop: '2px' }}>Siap Ditransfer ke Bank</div>
          </div>
        </div>

        {/* Info Pembebasan Biaya untuk Midtrans Mandiri Toko */}
        <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--success)' }}>
            <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
            <span><b>Midtrans Mandiri Toko:</b> Seluruh transaksi via akun Midtrans toko Anda <b>100% BEBAS BIAYA PLATFORM (Fee Platform Rp 0)</b>.</span>
          </div>
          <div className="tabular-nums" style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
            Omzet Mandiri Anda: <b style={{ color: 'var(--success)' }}>Rp {Number(summary.financials.store_custom_net || 0).toLocaleString('id-ID')}</b>
          </div>
        </div>
      </div>

      {/* History DataTable Card */}
      <div className="dt-card">
        <div className="dt-toolbar">
          <div className="dt-toolbar-left" style={{ flex: '1 1 280px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginRight: '8px' }}>
              <History size={16} style={{ color: 'var(--accent)' }} />
              <span style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)' }}>Riwayat Penarikan Dana</span>
            </div>
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari bank, rekening, catatan..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>

          <div className="dt-toolbar-right">
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="dt-action-btn"
                style={{ height: '32px' }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
            <StatusBadge variant="neutral">{filteredHistory.length} Catatan</StatusBadge>
          </div>
        </div>

        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th>Tanggal Pengajuan</th>
                <th className="dt-num">Nominal Ditarik</th>
                <th>Rekening Bank Penerima</th>
                <th>Status</th>
                <th>Catatan / No. Referensi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={5} cols={5} />
              ) : paginatedHistory.length > 0 ? (
                paginatedHistory.map(item => (
                  <tr key={item.id}>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                      {new Date(item.created_at).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td className="dt-num">
                      <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                        Rp {Number(item.amount || 0).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--success)', fontWeight: 600, marginTop: '2px' }}>
                        Diterima: Rp {Number(item.net_amount ?? (Number(item.amount || 0) - Number(item.fee_amount || 0))).toLocaleString('id-ID')}
                        {Number(item.fee_amount || 0) > 0 && (
                          <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: '4px' }}>
                            (Admin: Rp {Number(item.fee_amount || 0).toLocaleString('id-ID')})
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className="dt-cell-title" style={{ fontSize: '13px' }}>{item.bank_name}</span>
                        <span className="dt-code">{item.account_number}</span>
                      </div>
                      <div className="dt-cell-sub">a.n. {item.account_holder}</div>
                    </td>
                    <td>{getStatusBadge(item.status)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12.5px' }}>
                      {item.reference_note || '-'}
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyState
                  colSpan={5}
                  icon={Banknote}
                  title={searchQuery ? 'Tidak ada riwayat yang cocok' : 'Belum ada riwayat penarikan saldo QRIS'}
                  description={searchQuery ? 'Coba kata kunci pencarian lain.' : 'Saldo dari transaksi QRIS kasir akan otomatis terakumulasi di sini dan siap Anda cairkan.'}
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredHistory.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="penarikan"
        />
      </div>

      {/* Modal Tarik Saldo */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={() => { if (!isSubmitting) setIsModalOpen(false); }} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(9, 9, 11, 0.55)', zIndex: 1050, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up" onClick={(e) => e.stopPropagation()} style={{ backgroundColor: 'var(--bg-panel)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-xl)', padding: '1.75rem', borderRadius: '16px', width: '100%', maxWidth: '480px', position: 'relative' }}>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ArrowUpRight size={20} style={{ color: 'var(--success)' }} />
              Tarik Saldo QRIS
            </h2>

            <form onSubmit={handleWithdrawSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              {/* Rekening Tujuan Box */}
              <div style={{ background: 'var(--bg-subtle)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '4px' }}>
                  Dana akan ditransfer ke:
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.98rem', color: 'var(--text-main)' }}>
                  Bank {summary.store.payout_bank_name} - {summary.store.payout_account_number}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  a.n. {summary.store.payout_account_holder}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--success)', marginTop: '6px', fontWeight: 600, display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                  <Info size={13} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>Dana masuk ke rekening pribadi Anda &amp; otomatis memotong Total Keuntungan Bersih (3102).</span>
                </div>
                <div
                  style={{
                    marginTop: '8px',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.25)',
                    fontSize: '0.72rem',
                    color: 'var(--text-muted)',
                    lineHeight: 1.45,
                  }}
                >
                  <strong style={{ color: 'var(--warning)' }}>Catatan Pembukuan:</strong> Jika nominal penarikan melebihi keuntungan bersih (mis. ikut mencairkan uang modal barang/HPP atau titipan PPN), selisihnya otomatis dicatat sebagai pengurangan <strong style={{ color: 'var(--text-main)' }}>Modal Awal Pemilik / Prive (3101)</strong>.
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Jumlah Penarikan (Rp) *
                </label>
                <input
                  type="number"
                  required
                  disabled={isSubmitting}
                  step="1"
                  min={Math.floor(Number(summary.financials.min_payout_threshold || 0))}
                  max={Math.floor(Number(summary.financials.available_balance || 0))}
                  value={withdrawAmount}
                  onChange={e => setWithdrawAmount(e.target.value)}
                  className="premium-input tabular-nums"
                  style={{ fontSize: '1.15rem', fontWeight: 700 }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <span>Min: Rp {Math.floor(Number(summary.financials.min_payout_threshold || 0)).toLocaleString('id-ID')}</span>
                  <span
                    style={{ cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.6 : 1, color: 'var(--accent)', fontWeight: 700 }}
                    onClick={() => { if (!isSubmitting) setWithdrawAmount(Math.floor(Number(summary.financials.available_balance || 0)).toString()); }}
                  >
                    Tarik Semua (Rp {Math.floor(Number(summary.financials.available_balance || 0)).toLocaleString('id-ID')})
                  </span>
                </div>
              </div>

              {/* Rincian Penerimaan Dana Box */}
              <div style={{
                background: 'var(--bg-subtle)',
                padding: '14px 16px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                  Rincian Penerimaan Dana:
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Nominal yang Ditarik:</span>
                  <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                    Rp {Number(withdrawAmount || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Biaya Admin Transfer Bank:</span>
                  <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--danger)' }}>
                    -Rp {Number(summary.financials.payout_admin_fee ?? 2500).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', paddingTop: '6px', borderTop: '1px dashed var(--border)' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>Total Bersih Masuk Rekening:</span>
                  <span className="tabular-nums" style={{ fontWeight: 800, color: 'var(--success)', fontSize: '1.02rem' }}>
                    Rp {Math.max(0, Number(withdrawAmount || 0) - Number(summary.financials.payout_admin_fee ?? 2500)).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: '1.4' }}>
                  * Biaya admin transfer bank sebesar Rp {Number(summary.financials.payout_admin_fee ?? 2500).toLocaleString('id-ID')} per transaksi penarikan.
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { if (!isSubmitting) setIsModalOpen(false); }} className="btn-outline" style={{ flex: 1, justifyContent: 'center' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" className="btn-primary" style={{ flex: 1, justifyContent: 'center', backgroundColor: 'var(--success)', borderColor: 'var(--success)' }} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <ArrowUpRight size={16} />}
                  <span>{isSubmitting ? 'Memproses...' : 'Konfirmasi Tarik'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pencairan Saldo Midtrans Mandiri */}
      {isCustomModalOpen && (
        <div className="modal-overlay" onClick={() => { if (!isSubmitting) setIsCustomModalOpen(false); }} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(9, 9, 11, 0.55)', zIndex: 1050, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up" onClick={(e) => e.stopPropagation()} style={{ backgroundColor: 'var(--bg-panel)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-xl)', padding: '1.75rem', borderRadius: '16px', width: '100%', maxWidth: '480px', position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem' }}>
              <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'var(--success-soft)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Zap size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  Pencairan Midtrans Mandiri
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Eksekusi penarikan saldo akun Midtrans toko Anda
                </span>
              </div>
            </div>

            <form onSubmit={handleCustomWithdrawSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              {/* Target Bank Card */}
              <div style={{
                background: 'var(--success-soft)',
                border: '1px solid var(--success-border)',
                borderRadius: '12px',
                padding: '12px 16px'
              }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--success)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Rekening Penerima Dana:
                </div>
                <div style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
                  {summary.store.payout_bank_name} – {summary.store.payout_account_number}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  a.n. {summary.store.payout_account_holder}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--success)', marginTop: '6px', fontWeight: 600, display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                  <Info size={13} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>Dana masuk ke rekening pribadi Anda &amp; otomatis memotong Total Keuntungan Bersih (3102).</span>
                </div>
                <div
                  style={{
                    marginTop: '8px',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.25)',
                    fontSize: '0.72rem',
                    color: 'var(--text-muted)',
                    lineHeight: 1.45,
                  }}
                >
                  <strong style={{ color: 'var(--warning)' }}>Catatan Pembukuan:</strong> Jika nominal penarikan melebihi keuntungan bersih (mis. ikut mencairkan uang modal barang/HPP atau titipan PPN), selisihnya otomatis dicatat sebagai pengurangan <strong style={{ color: 'var(--text-main)' }}>Modal Awal Pemilik / Prive (3101)</strong>.
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Jumlah Pencairan (Rp) *
                </label>
                <input
                  type="number"
                  required
                  disabled={isSubmitting}
                  step="1"
                  min={10000}
                  max={Math.floor(Number(summary.financials.store_custom_net || 0))}
                  value={customWithdrawAmount}
                  onChange={e => setCustomWithdrawAmount(e.target.value)}
                  className="premium-input tabular-nums"
                  style={{ fontSize: '1.15rem', fontWeight: 700 }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <span>Min: Rp 10.000</span>
                  <span
                    style={{ cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.6 : 1, color: 'var(--success)', fontWeight: 700 }}
                    onClick={() => { if (!isSubmitting) setCustomWithdrawAmount(Math.floor(Number(summary.financials.store_custom_net || 0)).toString()); }}
                  >
                    Cairkan Semua (Rp {Math.floor(Number(summary.financials.store_custom_net || 0)).toLocaleString('id-ID')})
                  </span>
                </div>
              </div>

              {/* Rincian Penerimaan Dana Box */}
              <div style={{
                background: 'var(--bg-subtle)',
                padding: '14px 16px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                  Rincian Penerimaan Dana Mandiri:
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Nominal yang Dicairkan:</span>
                  <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                    Rp {Number(customWithdrawAmount || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Biaya Admin Platform:</span>
                  <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--success)' }}>
                    Rp 0 (GRATIS)
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', paddingTop: '6px', borderTop: '1px dashed var(--border)' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>Total Masuk Rekening:</span>
                  <span className="tabular-nums" style={{ fontWeight: 800, color: 'var(--success)', fontSize: '1.02rem' }}>
                    Rp {Number(customWithdrawAmount || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: '1.4' }}>
                  * Dana langsung ditransfer dari saldo akun Midtrans toko Anda dan pembukuan kas toko otomatis disinkronkan.
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { if (!isSubmitting) setIsCustomModalOpen(false); }} className="btn-outline" style={{ flex: 1, justifyContent: 'center' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" className="btn-primary" style={{ flex: 1, justifyContent: 'center', backgroundColor: 'var(--success)', borderColor: 'var(--success)' }} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} />}
                  <span>{isSubmitting ? 'Mengeksekusi...' : 'Konfirmasi Pencairan'}</span>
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
