import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  CreditCard,
  Percent,
  Building2,
  Activity,
  Save,
  Eye,
  EyeOff,
  Copy,
  Check,
  Coins,
  TrendingUp,
  QrCode,
  Loader2,
  Sparkles,
  Upload,
  Trash2,
  Globe,
  Store,
  Palette,
  Banknote,
  CheckCircle2,
  XCircle,
  Clock,
  Zap,
  Search,
  RotateCcw,
  FlaskConical,
  Rocket,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import CustomSelect from '../../components/CustomSelect';
import Pagination from '../../components/Pagination';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { useSettings } from '../../SettingsContext';
import { copyTextToClipboard } from '../../utils/clipboard';

const ALLOWED_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const DeveloperPortal = () => {
  const { updateSettingsState } = useSettings();
  const fileInputRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showServerKey, setShowServerKey] = useState(false);

  // Payout processing state
  const [payouts, setPayouts] = useState([]);
  const [selectedPayout, setSelectedPayout] = useState(null);
  const [processModalOpen, setProcessModalOpen] = useState(false);
  const [processStatus, setProcessStatus] = useState('completed');
  const [referenceNote, setReferenceNote] = useState('');
  const [isProcessingPayout, setIsProcessingPayout] = useState(false);

  // Payout DataTable filter & pagination state
  const [payoutSearch, setPayoutSearch] = useState('');
  const [payoutStatusFilter, setPayoutStatusFilter] = useState('all');
  const [payoutPage, setPayoutPage] = useState(1);
  const [payoutPerPage, setPayoutPerPage] = useState(10);

  // Auto Disburse IRIS modal state
  const [autoDisburseModalOpen, setAutoDisburseModalOpen] = useState(false);
  const [disbursePayoutTarget, setDisbursePayoutTarget] = useState(null);
  const [isDisbursing, setIsDisbursing] = useState(false);
  const [syncingPayoutId, setSyncingPayoutId] = useState(null);

  // Reconciliation modal state
  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolveDecision, setResolveDecision] = useState('completed');
  const [resolveNote, setResolveNote] = useState('');
  const [isResolvingPayout, setIsResolvingPayout] = useState(false);

  // Settings State
  const [settings, setSettings] = useState({
    app_name: 'POS Kasir Pintar',
    app_logo: '',
    midtrans_server_key: '',
    midtrans_client_key: '',
    midtrans_is_production: false,
    midtrans_merchant_id: '',
    platform_fee_percent: 0.3,
    platform_fee_fixed: 0,
    platform_min_payout: 50000,
    platform_payout_fee: 2500,
  });

  // Stats State
  const [stats, setStats] = useState({
    total_stores: 0,
    total_cashiers: 0,
    total_qris_transactions: 0,
    total_qris_volume: 0,
    fee_percent: 0.3,
    total_qris_commission: 0,
    total_payout_admin_fees: 0,
    total_platform_revenue: 0,
    recent_qris_sales: [],
  });

  const fetchSettings = async () => {
    try {
      const settingsRes = await api.get('/developer/settings');
      if (settingsRes.data) {
        setSettings((prev) => ({ ...prev, ...settingsRes.data }));
      }
    } catch {
      // handled in initial loader
    }
  };

  const fetchStatsAndPayouts = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [statsRes, payoutsRes] = await Promise.all([
        api.get('/developer/platform-stats'),
        api.get('/developer/payouts'),
      ]);

      if (statsRes.data) {
        setStats(statsRes.data);
      }
      if (payoutsRes.data?.data) {
        setPayouts(payoutsRes.data.data);
      }
    } catch (e) {
      if (!silent) {
        toast.error(e.response?.data?.message || 'Gagal memuat data Developer Portal');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      await Promise.all([fetchSettings(), fetchStatsAndPayouts(true)]);
      setLoading(false);
    };
    loadAll();
  }, []);

  // Auto-refresh hanya memperbarui statistik & payout agar form Settings yang sedang diketik tidak pernah tertimpa
  useAutoRefresh(() => fetchStatsAndPayouts(true), 15000);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_LOGO_MIME_TYPES.includes(file.type)) {
      toast.error('Format logo harus berupa gambar PNG, JPG, WEBP, atau GIF.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran file logo maksimal 2MB');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setSettings((prev) => ({ ...prev, app_logo: reader.result }));
      toast.success('Logo berhasil dipilih. Klik "Simpan Pengaturan" untuk menerapkan.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setSettings((prev) => ({ ...prev, app_logo: '' }));
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success('Logo dihapus. Sistem akan menggunakan ikon default.');
  };

  const handleSaveSettings = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (isSaving) return;

    const trimmedAppName = String(settings.app_name ?? '').trim();
    if (!trimmedAppName) {
      toast.error('Nama aplikasi / brand platform wajib diisi.');
      return;
    }
    if (trimmedAppName.length > 100) {
      toast.error('Nama aplikasi maksimal 100 karakter.');
      return;
    }

    const rawFeePercent = String(settings.platform_fee_percent ?? '').trim();
    const feePercent = rawFeePercent === '' ? NaN : Number(rawFeePercent);
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 10) {
      toast.error('Biaya komisi platform per QRIS harus berupa angka antara 0 hingga 10%.');
      return;
    }

    const rawMinPayout = String(settings.platform_min_payout ?? '').trim();
    const minPayout = rawMinPayout === '' ? NaN : Number(rawMinPayout);
    if (!Number.isFinite(minPayout) || minPayout < 0 || minPayout > 999999999) {
      toast.error('Minimal saldo pencairan toko harus berupa angka antara Rp 0 hingga Rp 999.999.999.');
      return;
    }

    const rawPayoutFee = String(settings.platform_payout_fee ?? '').trim();
    const payoutFee = rawPayoutFee === '' ? NaN : Number(rawPayoutFee);
    if (!Number.isFinite(payoutFee) || payoutFee < 0 || payoutFee > 999999999) {
      toast.error('Biaya admin transfer penarikan harus berupa angka antara Rp 0 hingga Rp 999.999.999.');
      return;
    }

    if (minPayout > 0 && payoutFee >= minPayout) {
      toast.error('Biaya admin transfer penarikan harus lebih kecil dari minimal saldo pencairan toko.');
      return;
    }

    const payload = {
      ...settings,
      app_name: trimmedAppName,
      midtrans_server_key: String(settings.midtrans_server_key ?? '').trim(),
      midtrans_client_key: String(settings.midtrans_client_key ?? '').trim(),
      midtrans_merchant_id: String(settings.midtrans_merchant_id ?? '').trim(),
      platform_fee_percent: feePercent,
      platform_fee_fixed: Number.isFinite(Number(settings.platform_fee_fixed))
        ? Number(settings.platform_fee_fixed)
        : 0,
      platform_min_payout: minPayout,
      platform_payout_fee: payoutFee,
    };

    setIsSaving(true);
    try {
      await api.post('/developer/settings', payload);

      updateSettingsState({
        app_name: trimmedAppName,
        app_logo: settings.app_logo,
      });

      toast.success('Pengaturan Branding & Master Gateway berhasil disimpan!');
      await Promise.all([fetchSettings(), fetchStatsAndPayouts(true)]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan pengaturan Developer');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenProcessModal = (payout, defaultStatus = 'completed') => {
    setSelectedPayout(payout);
    setProcessStatus(defaultStatus);
    setReferenceNote(
      defaultStatus === 'completed'
        ? `Transfer via Bank ${payout.bank_name} - No. Ref ${Date.now()}`
        : ''
    );
    setProcessModalOpen(true);
  };

  const handleProcessSubmit = async (e) => {
    e.preventDefault();
    if (!selectedPayout || isProcessingPayout) return;
    setIsProcessingPayout(true);
    try {
      const res = await api.post(`/developer/payouts/${selectedPayout.id}/process`, {
        status: processStatus,
        reference_note: referenceNote,
      });
      toast.success(res.data?.message || 'Status penarikan berhasil diperbarui!');
      setProcessModalOpen(false);
      fetchStatsAndPayouts(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal memproses penarikan dana');
    } finally {
      setIsProcessingPayout(false);
    }
  };

  const handleAutoDisburseIris = (payout) => {
    if (!payout) return;
    setDisbursePayoutTarget(payout);
    setAutoDisburseModalOpen(true);
  };

  const handleConfirmDisburse = async () => {
    if (!disbursePayoutTarget || isDisbursing) return;
    setIsDisbursing(true);
    try {
      const res = await api.post(`/developer/payouts/${disbursePayoutTarget.id}/disburse-iris`);
      toast.dismiss();
      toast.success(res.data?.message || 'Transfer otomatis berhasil dieksekusi!');
      setAutoDisburseModalOpen(false);
      setDisbursePayoutTarget(null);
      fetchStatsAndPayouts(true);
    } catch (err) {
      toast.dismiss();
      toast.error(err.response?.data?.message || 'Gagal mengeksekusi transfer otomatis.');
      if (err.response?.data?.needs_reconciliation || err.response?.status >= 500) {
        setAutoDisburseModalOpen(false);
        setDisbursePayoutTarget(null);
        fetchStatsAndPayouts(true);
      }
    } finally {
      setIsDisbursing(false);
    }
  };

  const handleSyncIrisPayout = async (payout) => {
    if (!payout || syncingPayoutId) return;
    setSyncingPayoutId(payout.id);
    try {
      const res = await api.post(`/developer/payouts/${payout.id}/sync-iris`);
      toast.success(res.data?.message || 'Status IRIS berhasil disinkronkan.');
      fetchStatsAndPayouts(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyinkronkan status Midtrans IRIS.');
    } finally {
      setSyncingPayoutId(null);
    }
  };

  const handleOpenResolveModal = (payout) => {
    setResolveTarget(payout);
    setResolveDecision('completed');
    setResolveNote('');
    setResolveModalOpen(true);
  };

  const handleResolveSubmit = async (e) => {
    e.preventDefault();
    if (!resolveTarget || isResolvingPayout) return;
    const trimmedNote = resolveNote.trim();
    if (!trimmedNote || trimmedNote.length < 3) {
      toast.error('Catatan / nomor referensi rekonsiliasi wajib diisi (minimal 3 karakter).');
      return;
    }
    if (trimmedNote.length > 500) {
      toast.error('Catatan rekonsiliasi maksimal 500 karakter.');
      return;
    }
    setIsResolvingPayout(true);
    try {
      const res = await api.post(`/developer/payouts/${resolveTarget.id}/resolve`, {
        resolution: resolveDecision,
        reference_note: trimmedNote,
      });
      toast.success(res.data?.message || 'Rekonsiliasi pencairan berhasil diselesaikan!');
      setResolveModalOpen(false);
      setResolveTarget(null);
      fetchStatsAndPayouts(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyelesaikan rekonsiliasi pencairan.');
    } finally {
      setIsResolvingPayout(false);
    }
  };

  const backendApiBase = String(api.defaults.baseURL || '/api/v1').replace(/\/+$/, '');
  const webhookUrl = /^https?:\/\//i.test(backendApiBase)
    ? `${backendApiBase}/midtrans/callback`
    : `${window.location.origin.replace('5173', '8000')}${backendApiBase}/midtrans/callback`;

  const copyWebhook = async () => {
    const ok = await copyTextToClipboard(webhookUrl);
    if (ok) {
      setCopiedWebhook(true);
      toast.success('URL Webhook berhasil disalin!');
      setTimeout(() => setCopiedWebhook(false), 2500);
    } else {
      toast.error('Gagal menyalin URL Webhook.');
    }
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.82rem',
    fontWeight: 600,
    color: 'var(--text-secondary)',
    marginBottom: '6px',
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
            Sedang Diproses
          </StatusBadge>
        );
      case 'needs_reconciliation':
        return (
          <StatusBadge variant="danger" icon={Clock}>
            Perlu Rekonsiliasi
          </StatusBadge>
        );
      default:
        return (
          <StatusBadge variant="warning" icon={Clock}>
            Menunggu Transfer
          </StatusBadge>
        );
    }
  };

  const pendingPayoutsCount = payouts.filter((p) => p.status === 'pending').length;
  const reconciliationPayoutsCount = payouts.filter(
    (p) => p.status === 'needs_reconciliation' || p.status === 'processing'
  ).length;

  const filteredPayouts = payouts.filter((p) => {
    if (payoutStatusFilter === 'needs_reconciliation') {
      if (p.status !== 'needs_reconciliation' && p.status !== 'processing') return false;
    } else if (payoutStatusFilter !== 'all' && p.status !== payoutStatusFilter) {
      return false;
    }
    if (!payoutSearch) return true;
    const q = payoutSearch.toLowerCase();
    return (
      p.store?.name?.toLowerCase().includes(q) ||
      p.store?.code?.toLowerCase().includes(q) ||
      p.bank_name?.toLowerCase().includes(q) ||
      p.account_number?.toLowerCase().includes(q) ||
      p.account_holder?.toLowerCase().includes(q) ||
      p.reference_note?.toLowerCase().includes(q)
    );
  });

  const payoutTotalPages = Math.max(1, Math.ceil(filteredPayouts.length / payoutPerPage));
  const safePayoutPage = Math.min(payoutPage, payoutTotalPages);

  useEffect(() => {
    if (payoutPage > payoutTotalPages) {
      setPayoutPage(payoutTotalPages);
    }
  }, [payoutPage, payoutTotalPages]);

  const paginatedPayouts = filteredPayouts.slice(
    (safePayoutPage - 1) * payoutPerPage,
    safePayoutPage * payoutPerPage
  );

  const payoutStatusTabs = [
    { id: 'all', label: 'Semua', count: payouts.length },
    { id: 'pending', label: 'Menunggu', count: pendingPayoutsCount },
    { id: 'needs_reconciliation', label: 'Rekonsiliasi', count: reconciliationPayoutsCount },
    { id: 'completed', label: 'Ditransfer', count: payouts.filter((p) => p.status === 'completed').length },
    { id: 'rejected', label: 'Ditolak', count: payouts.filter((p) => p.status === 'rejected').length },
  ];

  const recentQrisSales = stats.recent_qris_sales || [];

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2.5rem', color: 'var(--text-main)' }}>
      {/* 1. Page Header */}
      <PageHeader
        title="Developer Portal"
        description="Pusat kendali branding aplikasi, favicon tab browser, Master Gateway Midtrans, dan pencairan dana toko se-platform."
        badge={
          <StatusBadge variant="warning" icon={ShieldCheck}>
            Platform Owner Controller
          </StatusBadge>
        }
        actions={
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={isSaving}
            className="btn-primary"
          >
            {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}</span>
          </button>
        }
      />

      {/* 2. Platform Summary Metrics */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              Total Toko Terdaftar
            </span>
            <Building2 size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {stats.total_stores}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--success)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <CheckCircle2 size={12} />
            <span>Terhubung Otomatis</span>
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              Total Transaksi QRIS
            </span>
            <QrCode size={16} style={{ color: 'var(--success)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {stats.total_qris_transactions}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Di seluruh toko terdaftar
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              Total Volume QRIS
            </span>
            <TrendingUp size={16} style={{ color: 'var(--purple)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            Rp {(stats.total_qris_volume || 0).toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Gross Payment Volume
          </div>
        </div>
      </div>

      {/* 2.1 Akumulasi Keseluruhan Cuan Platform Developer */}
      <div className="ui-card" style={{ padding: '1.25rem 1.5rem', marginBottom: '1.5rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
            paddingBottom: '0.85rem',
            borderBottom: '1px solid var(--border)',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: 'var(--warning-soft)',
                border: '1px solid var(--warning-border)',
                color: 'var(--warning)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Coins size={18} />
            </div>
            <div>
              <h3 className="section-title">Akumulasi Keseluruhan Cuan Platform Developer</h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                Rincian seluruh sumber pendapatan pasif platform: Komisi QRIS + Biaya Admin Penarikan Toko.
              </p>
            </div>
          </div>
          <StatusBadge variant="success" dot>
            Mengendap di Akun Midtrans Anda
          </StatusBadge>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
          {/* Stream 1: Komisi QRIS */}
          <div className="kpi-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                1. Cuan Komisi QRIS ({stats.fee_percent}%)
              </span>
              <Percent size={15} style={{ color: 'var(--purple)' }} />
            </div>
            <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--purple)', letterSpacing: '-0.02em' }}>
              Rp {(stats.total_qris_commission || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
              Dipanen dari transaksi kasir seluruh toko
            </div>
          </div>

          {/* Stream 2: Biaya Admin Penarikan */}
          <div className="kpi-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                2. Cuan Admin Penarikan Toko
              </span>
              <CreditCard size={15} style={{ color: 'var(--warning)' }} />
            </div>
            <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--warning)', letterSpacing: '-0.02em' }}>
              Rp {(stats.total_payout_admin_fees || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
              Rp {Number(settings.platform_payout_fee ?? 2500).toLocaleString('id-ID')} per transaksi penarikan toko
            </div>
          </div>

          {/* Stream 3: Total Cuan Bersih Platform */}
          <div
            className="kpi-card"
            style={{
              background: 'var(--success-soft)',
              borderColor: 'var(--success-border)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <span style={{ fontSize: '12px', color: 'var(--success)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                Total Cuan Platform
              </span>
              <Coins size={16} style={{ color: 'var(--success)' }} />
            </div>
            <div className="kpi-value" style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--success)', letterSpacing: '-0.02em' }}>
              Rp {(stats.total_platform_revenue || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
              Total seluruh keuntungan bersih Developer
            </div>
          </div>
        </div>
      </div>

      {/* 3. Permintaan Pencairan Saldo Toko (Payout Requests) — DataTable */}
      <div className="dt-card" style={{ marginBottom: '1.5rem' }}>
        <div
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: 'var(--success-soft)',
                border: '1px solid var(--success-border)',
                color: 'var(--success)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Banknote size={16} />
            </div>
            <div>
              <h3 className="section-title">
                Permintaan Pencairan Saldo QRIS Toko (Payout Settlement)
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                Daftar toko yang meminta pencairan saldo hasil penjualan kasir ke rekening bank mereka.
              </p>
            </div>
          </div>
          {pendingPayoutsCount > 0 && (
            <StatusBadge variant="warning" icon={Clock}>
              {pendingPayoutsCount} Menunggu Ditransfer
            </StatusBadge>
          )}
        </div>

        {/* DataTable Toolbar */}
        <div className="dt-toolbar">
          <div className="dt-toolbar-left" style={{ flex: '1 1 300px' }}>
            <div className="dt-search">
              <span className="dt-search-icon">
                <Search size={14} />
              </span>
              <input
                type="text"
                placeholder="Cari toko, kode, bank, rekening, atau referensi..."
                value={payoutSearch}
                onChange={(e) => {
                  setPayoutSearch(e.target.value);
                  setPayoutPage(1);
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {payoutStatusTabs.map((tab) => {
                const isSelected = payoutStatusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setPayoutStatusFilter(tab.id);
                      setPayoutPage(1);
                    }}
                    className={`dt-action-btn ${isSelected ? 'primary' : ''}`}
                    style={{ height: '32px', padding: '0 10px', fontSize: '12px' }}
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums" style={{ opacity: 0.75, fontSize: '11px' }}>
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="dt-toolbar-right">
            {(payoutSearch || payoutStatusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setPayoutSearch('');
                  setPayoutStatusFilter('all');
                  setPayoutPage(1);
                }}
                className="dt-action-btn"
                style={{ height: '32px' }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th>Toko / Merchant</th>
                <th>Waktu Pengajuan</th>
                <th className="dt-num">Nominal Penarikan</th>
                <th>Rekening Bank Penerima</th>
                <th>Status</th>
                <th>No. Referensi / Bukti</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={5} cols={7} />
              ) : paginatedPayouts.length > 0 ? (
                paginatedPayouts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="dt-cell-title">{p.store?.name || 'Toko'}</div>
                      <div style={{ marginTop: '3px' }}>
                        <span className="dt-code">{p.store?.code || '-'}</span>
                      </div>
                    </td>
                    <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap', fontSize: '12.5px' }}>
                      {new Date(p.created_at).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="dt-num">
                      <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                        Rp {parseFloat(p.amount).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--success)', fontWeight: 600, marginTop: '2px' }}>
                        Transfer: Rp{' '}
                        {parseFloat(p.net_amount || p.amount - (p.fee_amount || 0)).toLocaleString('id-ID')}
                      </div>
                      {parseFloat(p.fee_amount || 0) > 0 && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>
                          Fee Admin: Rp {parseFloat(p.fee_amount).toLocaleString('id-ID')}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <StatusBadge variant="info" size="sm">
                          {p.bank_name}
                        </StatusBadge>
                        <span className="dt-code">{p.account_number}</span>
                      </div>
                      <div className="dt-cell-sub">a.n. {p.account_holder}</div>
                    </td>
                    <td>{getStatusBadge(p.status)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', maxWidth: '220px' }}>
                      {p.reference_note ? (
                        <span className="dt-code" style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>
                          {p.reference_note}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {p.status === 'pending' ? (
                        <div className="dt-actions">
                          <button
                            type="button"
                            onClick={() => handleAutoDisburseIris(p)}
                            className="dt-action-btn primary"
                            title="Transfer otomatis instan dari saldo Midtrans ke rekening toko"
                          >
                            <Zap size={13} />
                            <span>Transfer Otomatis</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenProcessModal(p, 'completed')}
                            className="dt-action-btn"
                            title="Tandai sudah ditransfer manual"
                          >
                            <span>Manual</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenProcessModal(p, 'rejected')}
                            className="dt-action-btn danger"
                            title="Tolak permintaan penarikan"
                          >
                            <span>Tolak</span>
                          </button>
                        </div>
                      ) : p.status === 'needs_reconciliation' || p.status === 'processing' ? (
                        <div className="dt-actions">
                          {p.status === 'processing' && p.iris_reference_no && (
                            <button
                              type="button"
                              onClick={() => handleSyncIrisPayout(p)}
                              disabled={syncingPayoutId === p.id}
                              className="dt-action-btn"
                              title="Sinkronkan status transfer terkini langsung dari Midtrans IRIS"
                            >
                              {syncingPayoutId === p.id ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <RotateCcw size={13} />
                              )}
                              <span>{syncingPayoutId === p.id ? 'Menyinkronkan...' : 'Sinkronkan IRIS'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenResolveModal(p)}
                            className="dt-action-btn primary"
                            title="Selesaikan status rekonsiliasi pencairan"
                          >
                            <ShieldCheck size={13} />
                            <span>Rekonsiliasi</span>
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          Selesai (
                          {p.processed_at
                            ? new Date(p.processed_at).toLocaleDateString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                              })
                            : '-'}
                          )
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyState
                  colSpan={7}
                  icon={Banknote}
                  title="Belum ada permintaan pencairan"
                  description={
                    payoutSearch || payoutStatusFilter !== 'all'
                      ? 'Tidak ada permintaan pencairan yang cocok dengan filter saat ini.'
                      : 'Permintaan pencairan saldo QRIS dari toko akan muncul di sini.'
                  }
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={safePayoutPage}
          totalItems={filteredPayouts.length}
          itemsPerPage={payoutPerPage}
          onPageChange={setPayoutPage}
          onItemsPerPageChange={setPayoutPerPage}
          label="permintaan pencairan"
        />
      </div>

      {/* 4. Branding & Logo Settings Card */}
      <div className="ui-card" style={{ padding: '1.25rem 1.5rem', marginBottom: '1.5rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '1.25rem',
            paddingBottom: '0.85rem',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '9px',
              background: 'var(--purple-soft)',
              border: '1px solid var(--purple-border)',
              color: 'var(--purple)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Palette size={18} />
          </div>
          <div>
            <h3 className="section-title">
              Branding Aplikasi & Logo (Title Tab, Favicon & Layar Login)
            </h3>
            <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              Ubah logo ikon di tab browser dan nama platform yang tampil di halaman login seluruh toko.
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', alignItems: 'start' }}>
          {/* Form Branding */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            <div>
              <label style={labelStyle}>Nama Aplikasi / Brand Platform *</label>
              <input
                type="text"
                required
                maxLength={100}
                value={settings.app_name}
                onChange={(e) => setSettings({ ...settings, app_name: e.target.value })}
                className="premium-input"
                placeholder="Contoh: POS Kasir Pintar / KasirKu"
              />
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Nama ini akan muncul di Title Tab browser dan halaman login aplikasi.
              </span>
            </div>

            <div>
              <label style={labelStyle}>Logo / Ikon Aplikasi (Favicon & Login)</label>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleLogoUpload}
                accept="image/png,image/jpeg,image/webp,image/gif"
                style={{ display: 'none' }}
              />
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary"
                >
                  <Upload size={15} />
                  <span>Unggah Logo Baru</span>
                </button>

                {settings.app_logo && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="btn-outline"
                    style={{ color: 'var(--danger)', borderColor: 'var(--danger-border)' }}
                  >
                    <Trash2 size={15} />
                    <span>Hapus Logo</span>
                  </button>
                )}
              </div>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '6px' }}>
                Format didukung: PNG, JPG, WEBP, GIF (Maksimal 2MB, rasio persegi 1:1 direkomendasikan).
              </span>
            </div>
          </div>

          {/* Live Preview Box */}
          <div
            style={{
              background: 'var(--bg-subtle)',
              padding: '1.15rem',
              borderRadius: '12px',
              border: '1px solid var(--border)',
            }}
          >
            <div
              style={{
                fontWeight: 600,
                fontSize: '12.5px',
                color: 'var(--text-main)',
                marginBottom: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Globe size={15} style={{ color: 'var(--accent)' }} />
              <span>Pratinjau Langsung (Live Preview)</span>
            </div>

            {/* 1. Mockup Tab Browser */}
            <div style={{ marginBottom: '0.9rem' }}>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                Tampilan Tab Browser:
              </div>
              <div
                style={{
                  background: 'var(--bg-panel)',
                  borderRadius: '8px 8px 0 0',
                  padding: '6px 12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  border: '1px solid var(--border)',
                }}
              >
                {settings.app_logo ? (
                  <img
                    src={settings.app_logo}
                    alt="Favicon"
                    style={{ width: '16px', height: '16px', objectFit: 'contain' }}
                  />
                ) : (
                  <Store size={15} style={{ color: 'var(--accent)' }} />
                )}
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>
                  {settings.app_name || 'POS Kasir Pintar'}
                </span>
              </div>
            </div>

            {/* 2. Mockup Login Header */}
            <div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                Tampilan Header Login:
              </div>
              <div
                style={{
                  background: 'var(--bg-panel)',
                  padding: '0.9rem 1rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                {settings.app_logo ? (
                  <img
                    src={settings.app_logo}
                    alt="Logo"
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '9px',
                      objectFit: 'contain',
                      background: 'var(--bg-subtle)',
                      padding: '2px',
                      border: '1px solid var(--border)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '9px',
                      background: 'var(--accent-soft)',
                      border: '1px solid var(--accent-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--accent)',
                    }}
                  >
                    <Store size={20} />
                  </div>
                )}
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)' }}>
                    {settings.app_name || 'POS Kasir Pintar'}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Sistem Kasir & Manajemen Toko Multi-Tenant
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Configuration Forms Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
        {/* Form 1: Master Payment Gateway Configuration */}
        <div className="ui-card" style={{ padding: '1.25rem 1.5rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginBottom: '1.25rem',
              paddingBottom: '0.85rem',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                color: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <CreditCard size={18} />
            </div>
            <div>
              <h3 className="section-title">Master Gateway (Midtrans)</h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                Kunci pusat yang digunakan seluruh toko Play Store.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {/* Mode Lingkungan */}
            <div>
              <label style={labelStyle}>Mode Lingkungan Gateway</label>
              <div style={{ display: 'flex', gap: '10px' }}>
                <label
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: !settings.midtrans_is_production
                      ? '1px solid var(--accent)'
                      : '1px solid var(--border)',
                    background: !settings.midtrans_is_production
                      ? 'var(--accent-soft)'
                      : 'var(--bg-panel)',
                    color: !settings.midtrans_is_production ? 'var(--accent)' : 'var(--text-main)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontSize: '12.5px',
                  }}
                >
                  <input
                    type="radio"
                    name="dev_env"
                    checked={!settings.midtrans_is_production}
                    onChange={() => setSettings({ ...settings, midtrans_is_production: false })}
                  />
                  <FlaskConical size={14} />
                  <span>Sandbox (Uji Coba)</span>
                </label>

                <label
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: settings.midtrans_is_production
                      ? '1px solid var(--success)'
                      : '1px solid var(--border)',
                    background: settings.midtrans_is_production
                      ? 'var(--success-soft)'
                      : 'var(--bg-panel)',
                    color: settings.midtrans_is_production ? 'var(--success)' : 'var(--text-main)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontSize: '12.5px',
                  }}
                >
                  <input
                    type="radio"
                    name="dev_env"
                    checked={settings.midtrans_is_production}
                    onChange={() => setSettings({ ...settings, midtrans_is_production: true })}
                  />
                  <Rocket size={14} />
                  <span>Production (Live)</span>
                </label>
              </div>
            </div>

            {/* Server Key */}
            <div>
              <label style={labelStyle}>Master Server Key *</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showServerKey ? 'text' : 'password'}
                  required
                  value={settings.midtrans_server_key}
                  onChange={(e) => setSettings({ ...settings, midtrans_server_key: e.target.value })}
                  className="premium-input"
                  placeholder={
                    settings.midtrans_is_production
                      ? 'Mid-server-xxxxxxxx'
                      : 'SB-Mid-server-xxxxxxxx'
                  }
                  style={{ paddingRight: '2.5rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowServerKey(!showServerKey)}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                  }}
                >
                  {showServerKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {/* Client Key */}
            <div>
              <label style={labelStyle}>Master Client Key *</label>
              <input
                type="text"
                required
                value={settings.midtrans_client_key}
                onChange={(e) => setSettings({ ...settings, midtrans_client_key: e.target.value })}
                className="premium-input"
                placeholder={
                  settings.midtrans_is_production
                    ? 'Mid-client-xxxxxxxx'
                    : 'SB-Mid-client-xxxxxxxx'
                }
              />
            </div>

            {/* Merchant ID */}
            <div>
              <label style={labelStyle}>Master Merchant ID (Opsional)</label>
              <input
                type="text"
                value={settings.midtrans_merchant_id}
                onChange={(e) => setSettings({ ...settings, midtrans_merchant_id: e.target.value })}
                className="premium-input"
                placeholder="Contoh: G123456789"
              />
            </div>

            {/* Webhook Box */}
            <div
              style={{
                background: 'var(--bg-subtle)',
                borderRadius: '10px',
                padding: '0.85rem',
                border: '1px solid var(--border)',
                fontSize: '12px',
              }}
            >
              <div style={{ fontWeight: 600, color: 'var(--text-main)', marginBottom: '6px' }}>
                Payment Notification URL (Webhook):
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span
                  className="dt-code"
                  style={{
                    flex: 1,
                    whiteSpace: 'normal',
                    wordBreak: 'break-all',
                    color: 'var(--accent)',
                    padding: '5px 8px',
                  }}
                >
                  {webhookUrl}
                </span>
                <button
                  type="button"
                  onClick={copyWebhook}
                  className={`dt-action-btn ${copiedWebhook ? 'primary' : ''}`}
                >
                  {copiedWebhook ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedWebhook ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
            </div>

            <button type="submit" disabled={isSaving} className="btn-primary" style={{ width: '100%' }}>
              <Save size={15} />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Kunci Gateway'}</span>
            </button>
          </form>
        </div>

        {/* Form 2: Platform Markup & Commission Configuration */}
        <div className="ui-card" style={{ padding: '1.25rem 1.5rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginBottom: '1.25rem',
              paddingBottom: '0.85rem',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: 'var(--warning-soft)',
                border: '1px solid var(--warning-border)',
                color: 'var(--warning)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Percent size={18} />
            </div>
            <div>
              <h3 className="section-title">Komisi & Tarif Platform</h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                Aturan bagi hasil per transaksi QRIS se-aplikasi.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label style={labelStyle}>Biaya Komisi Platform per QRIS (%)</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="number"
                  step="any"
                  min="0"
                  max="10"
                  value={settings.platform_fee_percent ?? ''}
                  onChange={(e) =>
                    setSettings({ ...settings, platform_fee_percent: e.target.value })
                  }
                  className="premium-input tabular-nums"
                  placeholder="0.3"
                  style={{ paddingRight: '2.5rem' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    right: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontWeight: 700,
                    color: 'var(--text-muted)',
                  }}
                >
                  %
                </span>
              </div>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Contoh: Midtrans potong 0,7% + Komisi Anda 0,3% = Total fee toko 1,0%. Selisih 0,3% masuk ke kantong Anda.
              </span>
            </div>

            <div>
              <label style={labelStyle}>Minimal Saldo Pencairan Toko (Rp)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="999999999"
                value={settings.platform_min_payout ?? ''}
                onChange={(e) =>
                  setSettings({ ...settings, platform_min_payout: e.target.value })
                }
                className="premium-input tabular-nums"
                placeholder="50000"
              />
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Batas minimal uang hasil penjualan di kasir sebelum toko dapat melakukan penarikan/payout.
              </span>
            </div>

            <div>
              <label style={labelStyle}>Biaya Admin Transfer Penarikan Toko (Rp)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="999999999"
                value={settings.platform_payout_fee ?? ''}
                onChange={(e) =>
                  setSettings({ ...settings, platform_payout_fee: e.target.value })
                }
                className="premium-input tabular-nums"
                placeholder="2500"
              />
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Biaya admin transfer per transaksi penarikan dana ke rekening bank toko (misal Rp 2.500). Uang ini menjadi hak platform developer.
              </span>
            </div>

            <button type="submit" disabled={isSaving} className="btn-primary" style={{ width: '100%' }}>
              <Save size={15} />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Aturan Komisi'}</span>
            </button>
          </form>

          {/* Quick Info Box */}
          <div
            style={{
              marginTop: '1.15rem',
              padding: '0.9rem 1rem',
              borderRadius: '10px',
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontWeight: 700,
                fontSize: '12.5px',
                color: 'var(--accent)',
                marginBottom: '4px',
              }}
            >
              <Sparkles size={15} />
              <span>Tips Publikasi Play Store:</span>
            </div>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Kredensial Master di atas adalah kunci utama platform Anda. Semua pengguna yang mendownload aplikasi dari Play Store akan langsung memakai gateway ini secara otomatis (Zero-Config). Uang seluruh penjualan QRIS akan terkumpul di akun Midtrans Anda dan siap dicairkan ke rekening toko masing-masing.
            </p>
          </div>
        </div>
      </div>

      {/* 6. Recent QRIS Transactions Across All Stores — DataTable */}
      <div className="dt-card">
        <div className="dt-toolbar">
          <div className="dt-toolbar-left">
            <Activity size={16} style={{ color: 'var(--accent)' }} />
            <h3 className="section-title">Transaksi QRIS Terkini (Platform Wide)</h3>
          </div>
          <div className="dt-toolbar-right">
            <StatusBadge variant="neutral">10 Transaksi Terakhir</StatusBadge>
          </div>
        </div>

        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Kasir / Toko</th>
                <th>Metode</th>
                <th className="dt-num">Nominal</th>
                <th className="dt-num">Estimasi Fee Platform</th>
                <th>Status</th>
                <th>Waktu</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={5} cols={7} />
              ) : recentQrisSales.length > 0 ? (
                recentQrisSales.map((sale) => {
                  const isCustomGateway = sale.gateway_type === 'store_custom';
                  const fee = isCustomGateway
                    ? 0
                    : sale.platform_fee_amount !== null && sale.platform_fee_amount !== undefined
                      ? Number(sale.platform_fee_amount)
                      : (Number(sale.final_amount || 0) * Number(stats.fee_percent || 0)) / 100;
                  return (
                    <tr key={sale.id}>
                      <td>
                        <span className="dt-code">
                          {sale.midtrans_order_id || `#INV-${sale.id}`}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                        {sale.user?.name || 'Kasir'}
                      </td>
                      <td>
                        <StatusBadge variant="info" icon={QrCode} size="sm">
                          {sale.payment_method?.name || 'QRIS'}
                        </StatusBadge>
                      </td>
                      <td className="dt-num">
                        Rp {parseFloat(sale.final_amount).toLocaleString('id-ID')}
                      </td>
                      <td className="dt-num dt-num-pos">
                        + Rp {Math.round(fee).toLocaleString('id-ID')}
                      </td>
                      <td>
                        <StatusBadge variant="success" icon={CheckCircle2} size="sm">
                          Lunas
                        </StatusBadge>
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                        {sale.created_at
                          ? new Date(sale.created_at).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <EmptyState
                  colSpan={7}
                  icon={QrCode}
                  title="Belum ada transaksi QRIS"
                  description="Transaksi QRIS terbaru dari seluruh toko akan tercatat secara otomatis di sini."
                />
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Proses Penarikan Toko (Developer Only) */}
      {processModalOpen && selectedPayout && (
        <div
          className="modal-overlay"
          onClick={() => !isProcessingPayout && setProcessModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            zIndex: 1050,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2rem, 5vh, 4rem)',
            overflowY: 'auto',
          }}
        >
          <div
            className="animate-slide-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              boxShadow: 'var(--shadow-xl)',
              padding: '1.5rem',
              width: '100%',
              maxWidth: '480px',
              position: 'relative',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1.15rem',
                paddingBottom: '0.85rem',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Proses Pencairan Dana Toko
              </h2>
              <button
                type="button"
                disabled={isProcessingPayout}
                onClick={() => !isProcessingPayout && setProcessModalOpen(false)}
                className="btn-icon"
                style={{ width: '30px', height: '30px' }}
                aria-label="Tutup modal"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleProcessSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  padding: '0.9rem 1rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Toko / Merchant:</div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)' }}>
                  {selectedPayout.store?.name}
                </div>
                <div className="tabular-nums" style={{ fontSize: '0.88rem', color: 'var(--success)', fontWeight: 700, marginTop: '4px' }}>
                  Nominal: Rp {parseFloat(selectedPayout.amount).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Bank: {selectedPayout.bank_name} - {selectedPayout.account_number} (a.n. {selectedPayout.account_holder})
                </div>
              </div>

              <div>
                <label style={labelStyle}>Status Tindakan *</label>
                <CustomSelect
                  value={processStatus}
                  onChange={(e) => setProcessStatus(e.target.value)}
                  options={[
                    { value: 'completed', label: 'Selesai (Sudah Ditransfer ke Bank Toko)' },
                    { value: 'rejected', label: 'Tolak Penarikan' },
                  ]}
                />
              </div>

              <div>
                <label style={labelStyle}>No. Referensi Transfer / Catatan</label>
                <input
                  type="text"
                  maxLength={255}
                  value={referenceNote}
                  onChange={(e) => setReferenceNote(e.target.value)}
                  className="premium-input"
                  placeholder="Contoh: No. Ref BCA 8839210"
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => setProcessModalOpen(false)}
                  className="btn-outline"
                  style={{ flex: 1 }}
                  disabled={isProcessingPayout}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={processStatus === 'completed' ? 'btn-primary' : 'btn-danger'}
                  style={{ flex: 1 }}
                  disabled={isProcessingPayout}
                >
                  {isProcessingPayout ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                  <span>{isProcessingPayout ? 'Menyimpan...' : 'Simpan Status'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Transfer Otomatis IRIS */}
      {autoDisburseModalOpen && disbursePayoutTarget && (
        <div
          className="modal-overlay"
          onClick={() => !isDisbursing && setAutoDisburseModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            zIndex: 1050,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2rem, 5vh, 4rem)',
            overflowY: 'auto',
          }}
        >
          <div
            className="animate-slide-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              boxShadow: 'var(--shadow-xl)',
              padding: '1.5rem',
              width: '100%',
              maxWidth: '440px',
              position: 'relative',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent)',
                margin: '0 auto 12px auto',
              }}
            >
              <Zap size={24} />
            </div>

            <h3 style={{ margin: '0 0 6px 0', fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
              Transfer Otomatis Midtrans IRIS
            </h3>

            <p style={{ margin: '0 0 14px 0', fontSize: '12.5px', color: 'var(--text-muted)' }}>
              Konfirmasi pengiriman dana instan langsung ke rekening bank tujuan toko:
            </p>

            <div
              style={{
                background: 'var(--bg-subtle)',
                padding: '14px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                marginBottom: '1.25rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Toko / Merchant:</span>
                <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                  {disbursePayoutTarget.store?.name}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Rekening Tujuan:</span>
                <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                  {disbursePayoutTarget.bank_name} - {disbursePayoutTarget.account_number}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Nama Pemilik Rekening:</span>
                <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                  {disbursePayoutTarget.account_holder}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '12.5px',
                  borderTop: '1px dashed var(--border)',
                  paddingTop: '8px',
                }}
              >
                <span style={{ color: 'var(--text-muted)' }}>Nominal Ditarik:</span>
                <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                  Rp {parseFloat(disbursePayoutTarget.amount).toLocaleString('id-ID')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Biaya Admin Platform:</span>
                <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--danger)' }}>
                  -Rp {parseFloat(disbursePayoutTarget.fee_amount || 0).toLocaleString('id-ID')}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.9rem',
                  borderTop: '1px solid var(--border)',
                  paddingTop: '8px',
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>Dana Ditransfer:</span>
                <span className="tabular-nums" style={{ fontWeight: 800, color: 'var(--success)', fontSize: '1rem' }}>
                  Rp{' '}
                  {parseFloat(
                    disbursePayoutTarget.net_amount ||
                      disbursePayoutTarget.amount - (disbursePayoutTarget.fee_amount || 0)
                  ).toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setAutoDisburseModalOpen(false)}
                className="btn-outline"
                style={{ flex: 1 }}
                disabled={isDisbursing}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDisburse}
                className="btn-primary"
                style={{ flex: 1.4 }}
                disabled={isDisbursing}
              >
                {isDisbursing ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
                <span>{isDisbursing ? 'Mentransfer...' : 'Eksekusi Transfer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Resolusi Rekonsiliasi Payout (Developer Only) */}
      {resolveModalOpen && resolveTarget && (
        <div
          className="modal-overlay"
          onClick={() => !isResolvingPayout && setResolveModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            zIndex: 1050,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2rem, 5vh, 4rem)',
            overflowY: 'auto',
          }}
        >
          <div
            className="animate-slide-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              boxShadow: 'var(--shadow-xl)',
              padding: '1.5rem',
              width: '100%',
              maxWidth: '480px',
              position: 'relative',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1.15rem',
                paddingBottom: '0.85rem',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Selesaikan Rekonsiliasi Payout #{resolveTarget.id}
              </h2>
              <button
                type="button"
                disabled={isResolvingPayout}
                onClick={() => !isResolvingPayout && setResolveModalOpen(false)}
                className="btn-icon"
                style={{ width: '30px', height: '30px' }}
                aria-label="Tutup modal"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleResolveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  padding: '0.9rem 1rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)' }}>
                  {resolveTarget.store?.name}
                </div>
                <div className="tabular-nums" style={{ fontSize: '0.88rem', color: 'var(--success)', fontWeight: 700, marginTop: '4px' }}>
                  Nominal: Rp {parseFloat(resolveTarget.amount).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Status saat ini: <strong>{resolveTarget.status}</strong>
                </div>
              </div>

              <div>
                <label style={labelStyle}>Keputusan Rekonsiliasi *</label>
                <CustomSelect
                  value={resolveDecision}
                  onChange={(e) => setResolveDecision(e.target.value)}
                  options={[
                    { value: 'completed', label: 'Terkonfirmasi Berhasil (Completed + Catat Jurnal)' },
                    { value: 'failed', label: 'Gagal / Dibatalkan di IRIS (Rejected + Bebaskan Saldo)' },
                  ]}
                />
              </div>

              <div>
                <label style={labelStyle}>Catatan & No. Referensi Verifikasi *</label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={resolveNote}
                  onChange={(e) => setResolveNote(e.target.value)}
                  className="premium-input"
                  placeholder="Contoh: Terverifikasi di dashboard Midtrans IRIS Ref #IRIS-12345"
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => setResolveModalOpen(false)}
                  className="btn-outline"
                  style={{ flex: 1 }}
                  disabled={isResolvingPayout}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={resolveDecision === 'completed' ? 'btn-primary' : 'btn-danger'}
                  style={{ flex: 1 }}
                  disabled={isResolvingPayout}
                >
                  {isResolvingPayout ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                  <span>{isResolvingPayout ? 'Menyimpan...' : 'Simpan Keputusan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DeveloperPortal;
