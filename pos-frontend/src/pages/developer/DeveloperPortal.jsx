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
  Users, 
  QrCode,
  Loader2,
  Sparkles,
  Image as ImageIcon,
  Upload,
  Trash2,
  Globe,
  Store,
  Palette,
  Banknote,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowUpRight,
  Zap
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import CustomSelect from '../../components/CustomSelect';
import { useSettings } from '../../SettingsContext';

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
  
  // Auto Disburse IRIS modal state
  const [autoDisburseModalOpen, setAutoDisburseModalOpen] = useState(false);
  const [disbursePayoutTarget, setDisbursePayoutTarget] = useState(null);
  const [isDisbursing, setIsDisbursing] = useState(false);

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

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [settingsRes, statsRes, payoutsRes] = await Promise.all([
        api.get('/developer/settings'),
        api.get('/developer/platform-stats'),
        api.get('/developer/payouts')
      ]);

      if (settingsRes.data) {
        setSettings(prev => ({ ...prev, ...settingsRes.data }));
      }
      if (statsRes.data) {
        setStats(statsRes.data);
      }
      if (payoutsRes.data?.data) {
        setPayouts(payoutsRes.data.data);
      }
    } catch (e) {
      toast.error('Gagal memuat data Developer Portal');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, 15000);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran file logo maksimal 2MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setSettings(prev => ({ ...prev, app_logo: reader.result }));
      toast.success('Logo berhasil dipilih. Klik "Simpan Pengaturan" untuk menerapkan.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setSettings(prev => ({ ...prev, app_logo: '' }));
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success('Logo dihapus. Sistem akan menggunakan ikon default.');
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      await api.post('/developer/settings', settings);
      
      updateSettingsState({
        app_name: settings.app_name,
        app_logo: settings.app_logo,
      });

      toast.success('Pengaturan Branding & Master Gateway berhasil disimpan!');
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menyimpan pengaturan Developer');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenProcessModal = (payout, defaultStatus = 'completed') => {
    setSelectedPayout(payout);
    setProcessStatus(defaultStatus);
    setReferenceNote(defaultStatus === 'completed' ? `Transfer via Bank ${payout.bank_name} - No. Ref ${Date.now()}` : '');
    setProcessModalOpen(true);
  };

  const handleProcessSubmit = async (e) => {
    e.preventDefault();
    if (!selectedPayout) return;
    setIsProcessingPayout(true);
    try {
      const res = await api.post(`/developer/payouts/${selectedPayout.id}/process`, {
        status: processStatus,
        reference_note: referenceNote,
      });
      toast.success(res.data?.message || 'Status penarikan berhasil diperbarui!');
      setProcessModalOpen(false);
      fetchData(true);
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
    if (!disbursePayoutTarget) return;
    setIsDisbursing(true);
    try {
      const res = await api.post(`/developer/payouts/${disbursePayoutTarget.id}/disburse-iris`);
      toast.dismiss();
      toast.success(res.data?.message || 'Transfer otomatis berhasil dieksekusi!');
      setAutoDisburseModalOpen(false);
      setDisbursePayoutTarget(null);
      fetchData(true);
    } catch (err) {
      toast.dismiss();
      toast.error(err.response?.data?.message || 'Gagal mengeksekusi transfer otomatis.');
    } finally {
      setIsDisbursing(false);
    }
  };

  const webhookUrl = `${window.location.origin.replace('5173', '8000')}/api/midtrans/callback`;

  const copyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    toast.success('URL Webhook berhasil disalin!');
    setTimeout(() => setCopiedWebhook(false), 2500);
  };

  const cardStyle = {
    background: 'var(--bg-panel, #ffffff)',
    border: '1px solid var(--border, #e2e8f0)',
    borderRadius: '16px',
    padding: '1.5rem',
    boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.1))',
  };

  const statCardStyle = {
    ...cardStyle,
    display: 'flex',
    alignItems: 'center',
    gap: '1.25rem',
    flex: 1,
    minWidth: '220px',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.85rem',
    fontWeight: '600',
    color: 'var(--text-secondary)',
    marginBottom: '0.4rem'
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
            <Clock size={14} /> Menunggu Transfer
          </span>
        );
    }
  };

  const pendingPayoutsCount = payouts.filter(p => p.status === 'pending').length;

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      {/* 1. Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
        borderRadius: '20px',
        padding: '2rem',
        color: 'white',
        marginBottom: '2rem',
        boxShadow: '0 10px 25px rgba(15, 23, 42, 0.25)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: '700', marginBottom: '0.75rem', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
              <ShieldCheck size={16} />
              PLATFORM OWNER CONTROLLER
            </div>
            <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: '800', letterSpacing: '-0.5px' }}>
              Developer Portal
            </h1>
            <p style={{ margin: '0.5rem 0 0 0', color: '#94a3b8', fontSize: '0.95rem', maxWidth: '650px' }}>
              Pusat kendali branding aplikasi, favicon tab browser, Master Gateway Midtrans, dan pencairan dana toko se-platform.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              onClick={handleSaveSettings}
              disabled={isSaving}
              style={{
                background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                color: 'white',
                border: 'none',
                padding: '0.8rem 1.4rem',
                borderRadius: '12px',
                fontWeight: '700',
                fontSize: '0.95rem',
                cursor: isSaving ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                boxShadow: '0 4px 14px rgba(245, 158, 11, 0.4)'
              }}
            >
              {isSaving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
              {isSaving ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}
            </button>
          </div>
        </div>
      </div>

      {/* 2. Platform Summary Metrics */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        <div style={statCardStyle}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(2, 132, 199, 0.1)', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Total Toko Terdaftar</div>
            <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--text-main)' }}>{stats.total_stores}</div>
            <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: '600' }}>● Terhubung Otomatis</div>
          </div>
        </div>

        <div style={statCardStyle}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <QrCode size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Total Transaksi QRIS</div>
            <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--text-main)' }}>{stats.total_qris_transactions}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Di Seluruh Toko</div>
          </div>
        </div>

        <div style={statCardStyle}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(99, 102, 241, 0.1)', color: '#6366f1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <TrendingUp size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Total Volume QRIS</div>
            <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Rp {(stats.total_qris_volume || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Gross Payment Volume</div>
          </div>
        </div>
      </div>

      {/* 2.1 Akumulasi Keseluruhan Cuan Platform Developer */}
      <div style={{
        ...cardStyle,
        marginBottom: '2rem',
        background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, rgba(16, 185, 129, 0.05) 100%)',
        border: '1px solid rgba(245, 158, 11, 0.25)',
        boxShadow: 'var(--shadow-md)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'linear-gradient(135deg, #f59e0b 0%, #10b981 100%)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Coins size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-main)' }}>
                Akumulasi Keseluruhan Cuan Platform Developer
              </h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Rincian seluruh sumber pendapatan pasif platform: Komisi QRIS + Biaya Admin Penarikan Toko.
              </p>
            </div>
          </div>
          <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#10b981', background: 'rgba(16, 185, 129, 0.1)', padding: '4px 12px', borderRadius: '20px' }}>
            ● Mengendap di Akun Midtrans Anda
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
          {/* Stream 1: Komisi QRIS */}
          <div style={{ background: 'var(--bg-panel)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border)', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: '600' }}>1. Cuan Komisi QRIS ({stats.fee_percent}%)</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(99, 102, 241, 0.1)', color: '#6366f1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Percent size={16} />
              </div>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#6366f1' }}>
              Rp {(stats.total_qris_commission || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Dipanen dari transaksi kasir seluruh toko
            </div>
          </div>

          {/* Stream 2: Biaya Admin Penarikan */}
          <div style={{ background: 'var(--bg-panel)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border)', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: '600' }}>2. Cuan Admin Penarikan Toko</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CreditCard size={16} />
              </div>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#d97706' }}>
              Rp {(stats.total_payout_admin_fees || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Rp {Number(settings.platform_payout_fee ?? 2500).toLocaleString('id-ID')} per transaksi penarikan toko
            </div>
          </div>

          {/* Stream 3: Total Cuan Bersih Platform */}
          <div style={{ background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: 'white', padding: '1.25rem', borderRadius: '14px', boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.82rem', color: 'rgba(255,255,255,0.85)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Total Cuan Platform</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(255,255,255,0.2)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Coins size={18} />
              </div>
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: '900', color: 'white' }}>
              Rp {(stats.total_platform_revenue || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.85)', marginTop: '4px' }}>
              Total seluruh keuntungan bersih Developer
            </div>
          </div>
        </div>
      </div>

      {/* 3. Permintaan Pencairan Saldo Toko (Payout Requests) */}
      <div style={{ ...cardStyle, marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Banknote size={22} color="#10b981" />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-main)' }}>
                Permintaan Pencairan Saldo QRIS Toko (Payout Settlement)
              </h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Daftar toko yang meminta pencairan saldo hasil penjualan kasir ke rekening bank mereka.
              </p>
            </div>
          </div>
          {pendingPayoutsCount > 0 && (
            <span style={{ background: '#f59e0b', color: 'white', padding: '4px 10px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: '800' }}>
              {pendingPayoutsCount} Menunggu Ditransfer
            </span>
          )}
        </div>

        {payouts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 0', color: 'var(--text-muted)' }}>
            <Banknote size={40} style={{ opacity: 0.3, marginBottom: '0.5rem' }} />
            <p style={{ margin: 0, fontSize: '0.9rem' }}>Belum ada permintaan pencairan dana dari toko.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="modern-table" style={{ width: '100%', fontSize: '0.88rem' }}>
              <thead>
                <tr>
                  <th>Toko / Merchant</th>
                  <th>Waktu Pengajuan</th>
                  <th>Nominal Penarikan</th>
                  <th>Rekening Bank Penerima</th>
                  <th>Status</th>
                  <th>No. Referensi / Bukti</th>
                  <th style={{ textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map(p => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                        {p.store?.name || 'Toko'}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Kode: {p.store?.code || '-'}
                      </div>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>
                      {new Date(p.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td>
                      <div style={{ fontWeight: '800', color: 'var(--text-main)', fontSize: '0.95rem' }}>
                        Rp {parseFloat(p.amount).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: '700', marginTop: '2px' }}>
                        Transfer: Rp {parseFloat(p.net_amount || (p.amount - (p.fee_amount || 0))).toLocaleString('id-ID')}
                      </div>
                      {parseFloat(p.fee_amount || 0) > 0 && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          Fee Admin: Rp {parseFloat(p.fee_amount).toLocaleString('id-ID')}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: '700' }}>{p.bank_name} - {p.account_number}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>a.n. {p.account_holder}</div>
                    </td>
                    <td>{getStatusBadge(p.status)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                      {p.reference_note || '-'}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {p.status === 'pending' ? (
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', flexWrap: 'wrap' }}>
                          <button
                            onClick={() => handleAutoDisburseIris(p)}
                            style={{
                              background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                              color: 'white',
                              border: 'none',
                              padding: '6px 11px',
                              borderRadius: '8px',
                              fontWeight: '700',
                              fontSize: '0.78rem',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              boxShadow: '0 2px 6px rgba(99, 102, 241, 0.3)'
                            }}
                            title="Transfer otomatis instan dari saldo Midtrans ke rekening toko"
                          >
                            <Zap size={13} /> ⚡ Transfer Otomatis
                          </button>
                          <button
                            onClick={() => handleOpenProcessModal(p, 'completed')}
                            className="btn-outline"
                            style={{
                              padding: '5px 8px',
                              borderRadius: '8px',
                              fontWeight: '600',
                              fontSize: '0.78rem',
                              cursor: 'pointer'
                            }}
                            title="Tandai sudah ditransfer manual"
                          >
                            Manual
                          </button>
                          <button
                            onClick={() => handleOpenProcessModal(p, 'rejected')}
                            style={{
                              background: 'rgba(239, 68, 68, 0.1)',
                              color: '#ef4444',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              padding: '5px 8px',
                              borderRadius: '8px',
                              fontWeight: '600',
                              fontSize: '0.78rem',
                              cursor: 'pointer'
                            }}
                          >
                            Tolak
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          Selesai ({p.processed_at ? new Date(p.processed_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) : '-'})
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Branding & Logo Settings Card */}
      <div style={{ ...cardStyle, marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
          <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Palette size={20} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Branding Aplikasi & Logo (Title Tab, Favicon & Layar Login)
            </h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Ubah logo ikon di tab browser dan nama platform yang tampil di halaman login seluruh toko.
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', alignItems: 'start' }}>
          {/* Form Branding */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <label style={labelStyle}>Nama Aplikasi / Brand Platform *</label>
              <input
                type="text"
                required
                value={settings.app_name}
                onChange={e => setSettings({ ...settings, app_name: e.target.value })}
                className="premium-input"
                placeholder="Contoh: POS Kasir Pintar / KasirKu"
              />
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Nama ini akan muncul di Title Tab browser dan halaman login aplikasi.
              </span>
            </div>

            <div>
              <label style={labelStyle}>Logo / Ikon Aplikasi (Favicon & Login)</label>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleLogoUpload}
                accept="image/*,.ico,.svg"
                style={{ display: 'none' }}
              />
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    background: 'var(--accent)',
                    color: 'white',
                    border: 'none',
                    padding: '0.65rem 1.1rem',
                    borderRadius: '10px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.88rem'
                  }}
                >
                  <Upload size={16} />
                  Unggah Logo Baru
                </button>

                {settings.app_logo && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    style={{
                      background: 'rgba(239, 68, 68, 0.1)',
                      color: '#ef4444',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      padding: '0.65rem 1rem',
                      borderRadius: '10px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.85rem'
                    }}
                  >
                    <Trash2 size={16} />
                    Hapus Logo
                  </button>
                )}
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '6px' }}>
                Format didukung: PNG, JPG, SVG, ICO (Maksimal 2MB, rasio persegi 1:1 direkomendasikan).
              </span>
            </div>
          </div>

          {/* Live Preview Box */}
          <div style={{ background: 'var(--bg-hover, #f8fafc)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border)' }}>
            <div style={{ fontWeight: '700', fontSize: '0.85rem', color: 'var(--text-main)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Globe size={16} color="var(--accent)" />
              Pratinjau Langsung (Live Preview)
            </div>

            {/* 1. Mockup Tab Browser */}
            <div style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Tampilan Tab Browser:</div>
              <div style={{ background: '#e2e8f0', borderRadius: '8px 8px 0 0', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '8px', border: '1px solid #cbd5e1' }}>
                {settings.app_logo ? (
                  <img src={settings.app_logo} alt="Favicon" style={{ width: '16px', height: '16px', objectFit: 'contain' }} />
                ) : (
                  <Store size={16} color="#3b82f6" />
                )}
                <span style={{ fontSize: '0.8rem', fontWeight: '600', color: '#1e293b' }}>
                  {settings.app_name || 'POS Kasir Pintar'}
                </span>
              </div>
            </div>

            {/* 2. Mockup Login Header */}
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Tampilan Header Login:</div>
              <div style={{ background: 'var(--bg-panel)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px' }}>
                {settings.app_logo ? (
                  <img src={settings.app_logo} alt="Logo" style={{ width: '44px', height: '44px', borderRadius: '10px', objectFit: 'contain', background: 'var(--bg-hover)', padding: '2px', border: '1px solid var(--border)' }} />
                ) : (
                  <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: 'linear-gradient(135deg, #3b82f6 0%, #a855f7 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                    <Store size={22} />
                  </div>
                )}
                <div>
                  <div style={{ fontWeight: '800', fontSize: '1rem', color: 'var(--text-main)' }}>
                    {settings.app_name || 'POS Kasir Pintar'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Sistem Kasir & Manajemen Toko Multi-Tenant
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Configuration Forms Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        {/* Form 1: Master Payment Gateway Configuration */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: '#0284c7', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CreditCard size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700' }}>Master Gateway (Midtrans)</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Kunci pusat yang digunakan seluruh toko Play Store.</p>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Mode Lingkungan */}
            <div>
              <label style={labelStyle}>Mode Lingkungan Gateway</label>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <label style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: !settings.midtrans_is_production ? '2px solid #0284c7' : '1px solid var(--border)',
                  background: !settings.midtrans_is_production ? 'rgba(2, 132, 199, 0.1)' : 'transparent',
                  color: !settings.midtrans_is_production ? '#0284c7' : 'var(--text-main)',
                  fontWeight: '600',
                  cursor: 'pointer',
                  fontSize: '0.85rem'
                }}>
                  <input
                    type="radio"
                    name="dev_env"
                    checked={!settings.midtrans_is_production}
                    onChange={() => setSettings({ ...settings, midtrans_is_production: false })}
                  />
                  <span>🧪 Sandbox (Uji Coba)</span>
                </label>

                <label style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: settings.midtrans_is_production ? '2px solid #16a34a' : '1px solid var(--border)',
                  background: settings.midtrans_is_production ? 'rgba(22, 163, 74, 0.1)' : 'transparent',
                  color: settings.midtrans_is_production ? '#16a34a' : 'var(--text-main)',
                  fontWeight: '600',
                  cursor: 'pointer',
                  fontSize: '0.85rem'
                }}>
                  <input
                    type="radio"
                    name="dev_env"
                    checked={settings.midtrans_is_production}
                    onChange={() => setSettings({ ...settings, midtrans_is_production: true })}
                  />
                  <span>🚀 Production (Live)</span>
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
                  onChange={e => setSettings({ ...settings, midtrans_server_key: e.target.value })}
                  className="premium-input"
                  placeholder={settings.midtrans_is_production ? "Mid-server-xxxxxxxx" : "SB-Mid-server-xxxxxxxx"}
                  style={{ paddingRight: '2.5rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowServerKey(!showServerKey)}
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  {showServerKey ? <EyeOff size={16} /> : <Eye size={16} />}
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
                onChange={e => setSettings({ ...settings, midtrans_client_key: e.target.value })}
                className="premium-input"
                placeholder={settings.midtrans_is_production ? "Mid-client-xxxxxxxx" : "SB-Mid-client-xxxxxxxx"}
              />
            </div>

            {/* Merchant ID */}
            <div>
              <label style={labelStyle}>Master Merchant ID (Opsional)</label>
              <input
                type="text"
                value={settings.midtrans_merchant_id}
                onChange={e => setSettings({ ...settings, midtrans_merchant_id: e.target.value })}
                className="premium-input"
                placeholder="Contoh: G123456789"
              />
            </div>

            {/* Webhook Box */}
            <div style={{
              background: 'var(--bg-hover, #f8fafc)',
              borderRadius: '10px',
              padding: '0.85rem',
              border: '1px solid var(--border)',
              fontSize: '0.8rem'
            }}>
              <div style={{ fontWeight: '600', color: 'var(--text-main)', marginBottom: '0.3rem' }}>
                Payment Notification URL (Webhook):
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <code style={{
                  flex: 1,
                  background: 'rgba(0,0,0,0.06)',
                  padding: '6px 8px',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  wordBreak: 'break-all',
                  color: '#0284c7',
                  fontWeight: '600'
                }}>
                  {webhookUrl}
                </code>
                <button
                  type="button"
                  onClick={copyWebhook}
                  style={{
                    background: copiedWebhook ? '#16a34a' : 'var(--bg-panel)',
                    color: copiedWebhook ? 'white' : 'var(--text-main)',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.75rem',
                    fontWeight: '600'
                  }}
                >
                  {copiedWebhook ? <Check size={14} /> : <Copy size={14} />}
                  {copiedWebhook ? 'Tersalin' : 'Salin'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              style={{
                background: '#0284c7',
                color: 'white',
                border: 'none',
                padding: '0.8rem',
                borderRadius: '10px',
                fontWeight: '700',
                fontSize: '0.95rem',
                cursor: isSaving ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <Save size={18} />
              {isSaving ? 'Menyimpan...' : 'Simpan Kunci Gateway'}
            </button>
          </form>
        </div>

        {/* Form 2: Platform Markup & Commission Configuration */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: '#f59e0b', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Percent size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700' }}>Komisi & Tarif Platform</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Aturan bagi hasil per transaksi QRIS se-aplikasi.</p>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <label style={labelStyle}>Biaya Komisi Platform per QRIS (%)</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="10"
                  value={settings.platform_fee_percent}
                  onChange={e => setSettings({ ...settings, platform_fee_percent: parseFloat(e.target.value) || 0 })}
                  className="premium-input"
                  placeholder="0.3"
                  style={{ paddingRight: '2.5rem' }}
                />
                <span style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', fontWeight: '700', color: 'var(--text-muted)' }}>%</span>
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Contoh: Midtrans potong 0,7% + Komisi Anda 0,3% = Total fee toko 1,0%. Selisih 0,3% masuk ke kantong Anda.
              </span>
            </div>

            <div>
              <label style={labelStyle}>Minimal Saldo Pencairan Toko (Rp)</label>
              <input
                type="number"
                step="5000"
                min="10000"
                value={settings.platform_min_payout}
                onChange={e => setSettings({ ...settings, platform_min_payout: parseFloat(e.target.value) || 0 })}
                className="premium-input"
                placeholder="50000"
              />
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Batas minimal uang hasil penjualan di kasir sebelum toko dapat melakukan penarikan/payout.
              </span>
            </div>

            <div>
              <label style={labelStyle}>Biaya Admin Transfer Penarikan Toko (Rp)</label>
              <input
                type="number"
                step="500"
                min="0"
                value={settings.platform_payout_fee ?? 2500}
                onChange={e => setSettings({ ...settings, platform_payout_fee: parseFloat(e.target.value) || 0 })}
                className="premium-input"
                placeholder="2500"
              />
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Biaya admin transfer per transaksi penarikan dana ke rekening bank toko (misal Rp 2.500). Uang ini menjadi hak platform developer.
              </span>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              style={{
                background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                color: 'white',
                border: 'none',
                padding: '0.8rem',
                borderRadius: '10px',
                fontWeight: '700',
                fontSize: '0.95rem',
                cursor: isSaving ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <Save size={18} />
              {isSaving ? 'Menyimpan...' : 'Simpan Aturan Komisi'}
            </button>
          </form>

          {/* Quick Info Box */}
          <div style={{
            ...cardStyle,
            marginTop: '1.25rem',
            background: 'linear-gradient(135deg, rgba(2, 132, 199, 0.05) 0%, rgba(99, 102, 241, 0.05) 100%)',
            border: '1px solid rgba(2, 132, 199, 0.2)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: '700', color: '#0284c7', marginBottom: '0.5rem' }}>
              <Sparkles size={18} />
              Tips Publikasi Play Store:
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
              Kredensial Master di atas adalah kunci utama platform Anda. Semua pengguna yang mendownload aplikasi dari Play Store akan langsung memakai gateway ini secara otomatis (*Zero-Config*). Uang seluruh penjualan QRIS akan terkumpul di akun Midtrans Anda dan siap dicairkan ke rekening toko masing-masing.
            </p>
          </div>
        </div>
      </div>

      {/* 6. Recent QRIS Transactions Across All Stores */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Activity size={20} color="#0284c7" />
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700' }}>Transaksi QRIS Terkini (Platform Wide)</h3>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>10 Transaksi Terakhir</span>
        </div>

        {stats.recent_qris_sales && stats.recent_qris_sales.length > 0 ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '8px 12px' }}>Order ID</th>
                  <th style={{ padding: '8px 12px' }}>Kasir / Toko</th>
                  <th style={{ padding: '8px 12px' }}>Metode</th>
                  <th style={{ padding: '8px 12px' }}>Nominal</th>
                  <th style={{ padding: '8px 12px' }}>Estimasi Fee Platform</th>
                  <th style={{ padding: '8px 12px' }}>Status</th>
                  <th style={{ padding: '8px 12px' }}>Waktu</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent_qris_sales.map((sale) => {
                  const fee = (sale.final_amount * stats.fee_percent) / 100;
                  return (
                    <tr key={sale.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '700', color: 'var(--text-main)', fontFamily: 'monospace' }}>
                        {sale.invoice_number || `#INV-${sale.id}`}
                      </td>
                      <td style={{ padding: '10px 12px', color: 'var(--text-muted)' }}>
                        {sale.user?.name || 'Kasir'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ background: 'rgba(2, 132, 199, 0.1)', color: '#0284c7', padding: '3px 8px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '700' }}>
                          {sale.payment_method?.name || 'QRIS'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: '700', color: 'var(--text-main)' }}>
                        Rp {parseFloat(sale.final_amount).toLocaleString('id-ID')}
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: '700', color: '#d97706' }}>
                        + Rp {Math.round(fee).toLocaleString('id-ID')}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ background: 'rgba(22, 163, 74, 0.1)', color: '#16a34a', padding: '3px 8px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '700' }}>
                          Lunas
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        {sale.created_at ? new Date(sale.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Belum ada transaksi QRIS platform yang tercatat.
          </div>
        )}
      </div>

      {/* Modal Proses Penarikan Toko (Developer Only) */}
      {processModalOpen && selectedPayout && (
        <div className="modal-overlay" onClick={() => setProcessModalOpen(false)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '480px', position: 'relative' }}>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.3rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Proses Pencairan Dana Toko
            </h2>

            <form onSubmit={handleProcessSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ background: 'var(--bg-hover)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Toko / Merchant:</div>
                <div style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--text-main)' }}>
                  {selectedPayout.store?.name}
                </div>
                <div style={{ fontSize: '0.85rem', color: '#059669', fontWeight: '800', marginTop: '4px' }}>
                  Nominal: Rp {parseFloat(selectedPayout.amount).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Bank: {selectedPayout.bank_name} - {selectedPayout.account_number} (a.n. {selectedPayout.account_holder})
                </div>
              </div>

              <div>
                <label style={labelStyle}>Status Tindakan *</label>
                <CustomSelect
                  value={processStatus}
                  onChange={e => setProcessStatus(e.target.value)}
                  options={[
                    { value: 'completed', label: '✅ Selesai (Sudah Ditransfer ke Bank Toko)' },
                    { value: 'rejected', label: '❌ Tolak Penarikan' }
                  ]}
                />
              </div>

              <div>
                <label style={labelStyle}>No. Referensi Transfer / Catatan</label>
                <input
                  type="text"
                  value={referenceNote}
                  onChange={e => setReferenceNote(e.target.value)}
                  className="premium-input"
                  placeholder="Contoh: No. Ref BCA 8839210"
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setProcessModalOpen(false)} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} disabled={isProcessingPayout}>Batal</button>
                <button type="submit" style={{ flex: 1, background: processStatus === 'completed' ? '#10b981' : '#ef4444', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: isProcessingPayout ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} disabled={isProcessingPayout}>
                  {isProcessingPayout ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
                  {isProcessingPayout ? 'Menyimpan...' : 'Simpan Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Transfer Otomatis IRIS */}
      {autoDisburseModalOpen && disbursePayoutTarget && (
        <div className="modal-overlay" onClick={() => !isDisbursing && setAutoDisburseModalOpen(false)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '440px', position: 'relative', textAlign: 'center' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', margin: '0 auto 16px auto', boxShadow: '0 8px 20px rgba(99, 102, 241, 0.35)' }}>
              <Zap size={28} />
            </div>

            <h3 style={{ margin: '0 0 8px 0', fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Transfer Otomatis Midtrans IRIS
            </h3>
            
            <p style={{ margin: '0 0 16px 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Konfirmasi pengiriman dana instan langsung ke rekening bank tujuan toko:
            </p>

            <div style={{ background: 'var(--bg-hover)', padding: '16px', borderRadius: '14px', border: '1px solid var(--border)', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Toko / Merchant:</span>
                <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>{disbursePayoutTarget.store?.name}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Rekening Tujuan:</span>
                <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>{disbursePayoutTarget.bank_name} - {disbursePayoutTarget.account_number}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Nama Pemilik Rekening:</span>
                <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>{disbursePayoutTarget.account_holder}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', borderTop: '1px dashed var(--border)', paddingTop: '8px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Nominal Ditarik:</span>
                <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>Rp {parseFloat(disbursePayoutTarget.amount).toLocaleString('id-ID')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Biaya Admin Platform:</span>
                <span style={{ fontWeight: '700', color: '#ef4444' }}>-Rp {parseFloat(disbursePayoutTarget.fee_amount || 0).toLocaleString('id-ID')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.95rem', borderTop: '1px solid var(--border)', paddingTop: '8px' }}>
                <span style={{ fontWeight: '800', color: 'var(--text-main)' }}>Dana Ditransfer:</span>
                <span style={{ fontWeight: '800', color: '#10b981', fontSize: '1.1rem' }}>
                  Rp {parseFloat(disbursePayoutTarget.net_amount || (disbursePayoutTarget.amount - (disbursePayoutTarget.fee_amount || 0))).toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button 
                type="button" 
                onClick={() => setAutoDisburseModalOpen(false)} 
                className="btn-outline" 
                style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} 
                disabled={isDisbursing}
              >
                Batal
              </button>
              <button 
                type="button" 
                onClick={handleConfirmDisburse}
                style={{ 
                  flex: 1.4, 
                  background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)', 
                  color: 'white', 
                  border: 'none', 
                  padding: '0.75rem', 
                  borderRadius: '12px', 
                  fontWeight: 'bold', 
                  cursor: isDisbursing ? 'not-allowed' : 'pointer', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  gap: '6px',
                  boxShadow: '0 4px 14px rgba(99, 102, 241, 0.35)'
                }} 
                disabled={isDisbursing}
              >
                {isDisbursing ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
                {isDisbursing ? 'Mentransfer...' : '⚡ Eksekusi Transfer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DeveloperPortal;
