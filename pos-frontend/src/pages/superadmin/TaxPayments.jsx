import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { 
    Landmark, Receipt, Plus, Search, CheckCircle, 
    AlertCircle, AlertTriangle, FileText, X, Loader2, Info, ShieldCheck, 
    Wallet, ArrowRight, RotateCcw
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import useOpenCashierSessions from '../../hooks/useOpenCashierSessions';
import Cash1101LockBanner from '../../components/Cash1101LockBanner';
import { getLocalToday } from '../../utils/date';
import { useSettings } from '../../SettingsContext';

const TaxPayments = () => {
    const { settings } = useSettings();
    const [summary, setSummary] = useState({
        unpaid_tax_balance: 0,
        total_tax_collected: 0,
        total_tax_paid: 0,
        tax_account: null
    });
    const [history, setHistory] = useState([]);
    const [cashAccounts, setCashAccounts] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [formData, setFormData] = useState({
        amount: '',
        account_id: '',
        date: getLocalToday(),
        reference_no: '',
        notes: 'Penyetoran PPN ke Kas Negara'
    });

    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);

    const fetchData = async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const res = await api.get('/tax-payments');
            if (res.data) {
                setSummary(res.data.summary || {});
                setHistory(res.data.history || []);
                setCashAccounts(res.data.cash_accounts || []);
            }
        } catch (error) {
            console.error('Error fetching tax payment data:', error);
            if (!silent) toast.error('Gagal memuat data kewajiban pajak');
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    useAutoRefresh(fetchData, 15000);

    const { openSessionsCount, hasOpenSession, refreshOpenSessions } = useOpenCashierSessions();
    const cash1101LockMessage = `🔒 Ada ${openSessionsCount} sesi kasir sedang aktif — penyetoran pajak dari Kas Fisik (1101) dikunci sampai seluruh sesi kasir ditutup (atau pilih rekening Bank).`;

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            maximumFractionDigits: 0
        }).format(amount || 0);
    };

    const formatDate = (dateString) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return dateString;
        return new Intl.DateTimeFormat('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }).format(date);
    };

    const unpaidBalance = Number(summary.unpaid_tax_balance) || 0;

    const handleOpenModal = () => {
        const validCashAccounts = cashAccounts.filter(a => String(a.code) !== '1103');
        const defaultCash = validCashAccounts.find(a => String(a.code) === '1101') || validCashAccounts[0];

        setFormData({
            amount: unpaidBalance > 0 ? unpaidBalance : '',
            account_id: defaultCash ? defaultCash.id : '',
            date: getLocalToday(),
            reference_no: '',
            notes: 'Penyetoran PPN ke Kas Negara'
        });
        refreshOpenSessions();
        setIsModalOpen(true);
    };

    const resetAndCloseModal = () => {
        setIsModalOpen(false);
    };

    const handleCloseModal = () => {
        if (isSubmitting) return;
        resetAndCloseModal();
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        const numAmount = Number(formData.amount);
        if (!Number.isFinite(numAmount) || numAmount < 1) {
            return toast.error('Masukkan nominal penyetoran yang valid (minimal Rp 1)');
        }
        if (numAmount > 999999999999) {
            return toast.error('Nominal penyetoran melebihi batas maksimal yang diizinkan');
        }
        if (!formData.account_id) {
            return toast.error('Pilih akun kas / bank pembayaran');
        }
        if (numAmount > unpaidBalance) {
            return toast.error(`Nominal melebihi kewajiban PPN yang belum disetor (${formatCurrency(unpaidBalance)})`);
        }

        const selectedAccount = cashAccounts.find(a => String(a.id) === String(formData.account_id));
        if (hasOpenSession && String(selectedAccount?.code) === '1101') {
            return toast.error(cash1101LockMessage);
        }
        if (selectedAccount && numAmount > (Number(selectedAccount.balance) || 0)) {
            return toast.error(`Saldo ${selectedAccount.name} (${formatCurrency(selectedAccount.balance)}) tidak mencukupi`);
        }

        const trimmedRef = String(formData.reference_no || '').trim();
        const trimmedNotes = String(formData.notes || '').trim();
        if (trimmedRef.length > 100) {
            return toast.error('No. Bukti / NTPN maksimal 100 karakter');
        }
        if (trimmedNotes.length > 255) {
            return toast.error('Keterangan tambahan maksimal 255 karakter');
        }

        setIsSubmitting(true);
        try {
            const res = await api.post('/tax-payments', {
                amount: numAmount,
                account_id: formData.account_id,
                date: formData.date,
                reference_no: trimmedRef,
                notes: trimmedNotes
            });
            toast.success(res.data?.message || 'Penyetoran PPN berhasil dibukukan');
            resetAndCloseModal();
            fetchData();
        } catch (error) {
            console.error('Submit tax payment error:', error);
            const msg = error.response?.data?.message || error.response?.data?.errors?.amount?.[0] || 'Gagal memproses penyetoran pajak';
            toast.error(msg);
        } finally {
            setIsSubmitting(false);
        }
    };

    const filteredHistory = history.filter(item => 
        (item.description || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.cash_account_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.reference_no || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(item.amount).includes(searchQuery)
    );

    const totalPages = Math.max(1, Math.ceil(filteredHistory.length / itemsPerPage));

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedData = filteredHistory.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    const selectedAccount = cashAccounts.find(a => String(a.id) === String(formData.account_id));
    const isCash1101OutflowLocked = hasOpenSession && String(selectedAccount?.code) === '1101';
    const selectedAccountBalance = selectedAccount ? Number(selectedAccount.balance) || 0 : 0;
    const inputAmountNum = Number(formData.amount) || 0;
    const isBalanceInsufficient = selectedAccount && inputAmountNum > selectedAccountBalance;
    const isOverTax = inputAmountNum > unpaidBalance;
    const isOverMaxAmount = inputAmountNum > 999999999999;
    const taxRateText =
        settings?.tax_rate_percent !== undefined && settings?.tax_rate_percent !== ''
            ? `PPN (${settings.tax_rate_percent}%)`
            : 'PPN';

    return (
        <div className="animate-fade-in" style={{ paddingBottom: '2rem', color: 'var(--text-main)' }}>
            {/* Header Halaman */}
            <PageHeader
                title="Setor Pajak (PPN)"
                description="Kelola dan catat penyetoran titipan pajak PPN ke kas negara (Akun 2102)."
                actions={
                    <button
                        type="button"
                        onClick={handleOpenModal}
                        className={unpaidBalance > 0 ? 'btn-primary' : 'btn-outline'}
                        style={unpaidBalance > 0 ? { backgroundColor: 'var(--success)', borderColor: 'var(--success)' } : undefined}
                    >
                        {unpaidBalance > 0 ? (
                            <>
                                <Plus size={15} />
                                <span>Setor Pajak Sekarang ({formatCurrency(unpaidBalance)})</span>
                            </>
                        ) : (
                            <>
                                <ShieldCheck size={15} style={{ color: 'var(--success)' }} />
                                <span>Status PPN Lunas (Rp 0)</span>
                            </>
                        )}
                    </button>
                }
            />

            {/* Hero Summary Cards (3 Kartu Ringkasan) */}
            <div className="kpi-grid" style={{ marginBottom: '1rem' }}>
                <div className="kpi-card" style={{ borderColor: unpaidBalance > 0 ? 'var(--danger-border)' : 'var(--success-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>PPN Belum Disetor (Kewajiban)</span>
                        {unpaidBalance > 0
                            ? <AlertCircle size={16} style={{ color: 'var(--danger)' }} />
                            : <ShieldCheck size={16} style={{ color: 'var(--success)' }} />}
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: unpaidBalance > 0 ? 'var(--danger)' : 'var(--success)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(unpaidBalance)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: unpaidBalance > 0 ? 'var(--danger)' : 'var(--success)', fontWeight: 600 }}>
                        {unpaidBalance > 0 ? 'Perlu disetor ke DJP / Kas Negara' : 'Nihil / Lunas (Tidak ada tunggakan)'}
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total PPN Terkumpul</span>
                        <Receipt size={16} style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(summary.total_tax_collected)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Akumulasi titipan pajak dari kasir
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total PPN Sudah Disetor</span>
                        <CheckCircle size={16} style={{ color: 'var(--success)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(summary.total_tax_paid)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Telah disetor resmi ke kas negara
                    </div>
                </div>
            </div>

            {/* Edukasi PPN Singkat & Jelas */}
            <div style={{
                backgroundColor: 'var(--bg-panel)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '12px 16px',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                fontSize: '12.5px',
                boxShadow: 'var(--shadow-sm)'
            }}>
                <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: '1px'
                }}>
                    <Info size={16} />
                </div>
                <div style={{ flex: 1, lineHeight: '1.5', color: 'var(--text-muted)' }}>
                    <strong style={{ color: 'var(--text-main)' }}>Alur Pajak PPN:</strong> {taxRateText} adalah titipan uang dari pembeli saat transaksi kasir. Uang ini bukan pendapatan toko, melainkan ditampung sementara di <strong>Akun 2102 (Titipan Pajak)</strong>. Saat menyetor pajak, saldo kas/bank toko akan berkurang dan kewajiban PPN akan otomatis lunas tanpa mengurangi modal disetor toko.
                </div>
            </div>

            {/* DataTable Card: Riwayat Penyetoran Pajak PPN */}
            <div className="dt-card">
                <div className="dt-toolbar">
                    <div className="dt-toolbar-left" style={{ flex: '1 1 280px' }}>
                        <div className="dt-search">
                            <span className="dt-search-icon"><Search size={14} /></span>
                            <input
                                type="text"
                                placeholder="Cari keterangan, akun kas, no bukti..."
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
                    </div>
                </div>

                <div className="dt-table-wrap">
                    <table className="dt-table">
                        <thead>
                            <tr>
                                <th style={{ width: '165px' }}>Tanggal & Waktu</th>
                                <th>Keterangan / NTPN</th>
                                <th>Sumber Dana</th>
                                <th className="dt-num" style={{ width: '170px' }}>Nominal Disetor</th>
                                <th style={{ textAlign: 'center', width: '120px' }}>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <TableSkeleton rows={5} cols={5} />
                            ) : paginatedData.length > 0 ? (
                                paginatedData.map((item, idx) => (
                                    <tr key={item.id || idx}>
                                        <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                                            {formatDate(item.date)}
                                        </td>
                                        <td>
                                            <div className="dt-cell-title" style={{ fontWeight: 500 }}>
                                                {item.description}
                                            </div>
                                            {item.reference_no && (
                                                <div style={{ marginTop: '3px' }}>
                                                    <span className="dt-code">{item.reference_no}</span>
                                                </div>
                                            )}
                                        </td>
                                        <td>
                                            <StatusBadge variant="neutral">
                                                {item.cash_account_name}
                                            </StatusBadge>
                                        </td>
                                        <td className="dt-num dt-num-pos">
                                            {formatCurrency(item.amount)}
                                        </td>
                                        <td style={{ textAlign: 'center' }}>
                                            <StatusBadge variant="success" icon={CheckCircle}>
                                                Disetor
                                            </StatusBadge>
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <EmptyState
                                    colSpan={5}
                                    icon={FileText}
                                    title={searchQuery ? 'Tidak ada riwayat yang cocok' : 'Belum ada riwayat penyetoran pajak'}
                                    description={searchQuery ? 'Coba kata kunci pencarian lain.' : 'Riwayat penyetoran PPN ke kas negara akan tampil di sini.'}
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
                    label="penyetoran"
                />
            </div>

            {/* Modal Setor Pajak PPN */}
            {isModalOpen && (
                <div onClick={handleCloseModal} style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(9, 9, 11, 0.55)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    paddingTop: 'clamp(2rem, 5vh, 4rem)',
                    overflowY: 'auto',
                    zIndex: 1100,
                    padding: '16px'
                }}>
                    <div className="animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '16px',
                        width: '100%',
                        maxWidth: '540px',
                        maxHeight: 'min(90vh, 720px)',
                        display: 'flex',
                        flexDirection: 'column',
                        boxShadow: 'var(--shadow-xl)',
                        border: '1px solid var(--border)',
                        overflow: 'hidden'
                    }}>
                        {/* Header Modal */}
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '16px 22px',
                            borderBottom: '1px solid var(--border)',
                            background: 'var(--bg-subtle)',
                            flexShrink: 0
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{
                                    width: '36px',
                                    height: '36px',
                                    borderRadius: '10px',
                                    background: unpaidBalance > 0 ? 'var(--success-soft)' : 'var(--accent-soft)',
                                    color: unpaidBalance > 0 ? 'var(--success)' : 'var(--accent)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0
                                }}>
                                    <Landmark size={18} />
                                </div>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                                        Setor Pajak PPN ke Kas Negara
                                    </h3>
                                    <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                        Akun: 2102 - Titipan Pajak (PPN)
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={handleCloseModal}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.5 : 1, padding: '6px', borderRadius: '8px', display: 'flex' }}
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Modal Body & Content */}
                        {unpaidBalance <= 0 ? (
                            <div style={{ padding: '32px 24px', textAlign: 'center', overflowY: 'auto' }}>
                                <div style={{
                                    width: '60px',
                                    height: '60px',
                                    borderRadius: '50%',
                                    backgroundColor: 'var(--success-soft)',
                                    color: 'var(--success)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    margin: '0 auto 16px auto'
                                }}>
                                    <CheckCircle size={32} />
                                </div>
                                <h4 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--success)', margin: '0 0 8px 0' }}>
                                    Semua Kewajiban PPN Lunas!
                                </h4>
                                <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: '1.6', margin: '0 0 24px 0' }}>
                                    Toko Anda saat ini tidak memiliki saldo titipan PPN yang tertunggak (Saldo Akun 2102 = <strong>Rp 0</strong>). Penyetoran baru dapat dilakukan setelah ada transaksi penjualan kasir yang memungut PPN.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    className="btn-primary"
                                    style={{ width: '100%', backgroundColor: 'var(--success)', borderColor: 'var(--success)' }}
                                >
                                    Tutup
                                </button>
                            </div>
                        ) : (
                            /* Form dengan Scrollable Body & Sticky Footer */
                            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden', margin: 0 }}>
                                <div style={{
                                    padding: '20px 22px',
                                    overflowY: 'auto',
                                    flex: 1,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '16px'
                                }}>
                                    {/* Card Saldo Kewajiban Saat Ini */}
                                    <div style={{
                                        padding: '14px 16px',
                                        borderRadius: '12px',
                                        backgroundColor: 'var(--danger-bg)',
                                        border: '1px solid var(--danger-border)'
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                            <div style={{ fontSize: '12px', color: 'var(--danger)', fontWeight: 600 }}>
                                                Total Kewajiban PPN Belum Disetor:
                                            </div>
                                            <div className="tabular-nums" style={{ fontSize: '18px', fontWeight: 800, color: 'var(--danger)' }}>
                                                {formatCurrency(unpaidBalance)}
                                            </div>
                                        </div>

                                        {/* Quick Chips Preset */}
                                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Pilihan cepat:</span>
                                            <button
                                                type="button"
                                                disabled={isSubmitting}
                                                onClick={() => setFormData({ ...formData, amount: unpaidBalance })}
                                                className="dt-action-btn"
                                                style={{ height: '26px', minHeight: '26px', fontSize: '11.5px', color: 'var(--danger)', borderColor: 'var(--danger-border)' }}
                                            >
                                                100% (Setor Penuh)
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isSubmitting}
                                                onClick={() => setFormData({ ...formData, amount: Math.floor(unpaidBalance * 0.5) })}
                                                className="dt-action-btn"
                                                style={{ height: '26px', minHeight: '26px', fontSize: '11.5px' }}
                                            >
                                                50%
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isSubmitting}
                                                onClick={() => setFormData({ ...formData, amount: Math.floor(unpaidBalance * 0.25) })}
                                                className="dt-action-btn"
                                                style={{ height: '26px', minHeight: '26px', fontSize: '11.5px' }}
                                            >
                                                25%
                                            </button>
                                        </div>
                                    </div>

                                    {/* Nominal Setoran dengan CurrencyInput */}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '6px' }}>
                                            Nominal Penyetoran <span style={{ color: 'var(--danger)' }}>*</span>
                                        </label>
                                        <CurrencyInput
                                            value={formData.amount}
                                            onChange={(val) => setFormData({ ...formData, amount: val })}
                                            placeholder="0"
                                            required
                                            disabled={isSubmitting}
                                            style={{ height: '42px', fontSize: '15px', fontWeight: 700 }}
                                        />
                                        {isOverTax && (
                                            <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '4px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                                                <span>Nominal melebihi sisa kewajiban PPN ({formatCurrency(unpaidBalance)})</span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Sumber Dana (Kas / Bank) */}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '6px' }}>
                                            Sumber Dana Kas / Bank <span style={{ color: 'var(--danger)' }}>*</span>
                                        </label>
                                        <select
                                            required
                                            disabled={isSubmitting}
                                            value={formData.account_id}
                                            onChange={(e) => setFormData({ ...formData, account_id: e.target.value })}
                                            className="premium-input"
                                            style={{ width: '100%', height: '42px', fontSize: '13px' }}
                                        >
                                            <option value="" disabled>-- Pilih Kas atau Rekening Bank --</option>
                                            {cashAccounts
                                                .filter(acc => String(acc.code) !== '1103')
                                                .map(acc => (
                                                    <option key={acc.id} value={acc.id}>
                                                        {acc.code} - {acc.name} (Saldo: {formatCurrency(acc.balance)})
                                                    </option>
                                                ))
                                            }
                                        </select>
                                        {isBalanceInsufficient && (
                                            <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '4px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                                                <span>Saldo akun {selectedAccount?.name} ({formatCurrency(selectedAccountBalance)}) tidak mencukupi untuk setor {formatCurrency(inputAmountNum)}</span>
                                            </div>
                                        )}
                                        {isCash1101OutflowLocked && (
                                            <Cash1101LockBanner message={cash1101LockMessage} style={{ marginTop: '10px' }} />
                                        )}
                                    </div>

                                    {/* Simulasi Dampak Penyetoran Real-time */}
                                    {inputAmountNum > 0 && selectedAccount && (
                                        <div style={{
                                            backgroundColor: 'var(--bg-hover)',
                                            borderRadius: '12px',
                                            padding: '12px 16px',
                                            border: '1px dashed var(--border)',
                                            fontSize: '12px',
                                            color: 'var(--text-muted)'
                                        }}>
                                            <div style={{ fontWeight: '700', color: 'var(--text-main)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <Wallet size={14} color="var(--accent)" />
                                                Simulasi Dampak Buku Kas & Pajak:
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                                                <span>Saldo {selectedAccount.name}:</span>
                                                <span>
                                                    {formatCurrency(selectedAccountBalance)} <ArrowRight size={11} style={{ display: 'inline', margin: '0 2px' }} /> <strong style={{ color: isBalanceInsufficient ? 'var(--danger)' : '#10b981' }}>{formatCurrency(Math.max(0, selectedAccountBalance - inputAmountNum))}</strong>
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                                                <span>Sisa Kewajiban PPN (Akun 2102):</span>
                                                <span>
                                                    {formatCurrency(unpaidBalance)} <ArrowRight size={11} style={{ display: 'inline', margin: '0 2px' }} /> <strong style={{ color: '#10b981' }}>{formatCurrency(Math.max(0, unpaidBalance - inputAmountNum))}</strong>
                                                </span>
                                            </div>
                                            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '6px', fontSize: '11px', color: '#10b981', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                <ShieldCheck size={13} />
                                                <span><strong>Modal Disetor Toko (Akun 3101)</strong> tetap utuh 100% dan tidak berkurang.</span>
                                            </div>
                                        </div>
                                    )}

                                    {/* Tanggal Setor & No NTPN */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                                Tanggal Setor <span style={{ color: 'var(--danger)' }}>*</span>
                                            </label>
                                            <input
                                                type="date"
                                                required
                                                disabled={isSubmitting}
                                                value={formData.date}
                                                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                                                className="premium-input"
                                                style={{ width: '100%', height: '40px', fontSize: '13px' }}
                                            />
                                        </div>

                                        <div>
                                            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                                No. Bukti / NTPN <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>(Opsional)</span>
                                            </label>
                                            <input
                                                type="text"
                                                maxLength={100}
                                                disabled={isSubmitting}
                                                placeholder="Contoh: 12345678"
                                                value={formData.reference_no}
                                                onChange={(e) => setFormData({ ...formData, reference_no: e.target.value })}
                                                className="premium-input"
                                                style={{ width: '100%', height: '40px', fontSize: '13px' }}
                                            />
                                        </div>
                                    </div>

                                    {/* Catatan */}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '12.5px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                            Keterangan Tambahan
                                        </label>
                                        <input
                                            type="text"
                                            maxLength={255}
                                            disabled={isSubmitting}
                                            placeholder="Penyetoran PPN ke Kas Negara"
                                            value={formData.notes}
                                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                            className="premium-input"
                                            style={{ width: '100%', height: '40px', fontSize: '13px' }}
                                        />
                                    </div>
                                </div>

                                {/* Tombol Aksi - Sticky di bagian bawah modal */}
                                <div style={{
                                    padding: '14px 24px',
                                    borderTop: '1px solid var(--border)',
                                    background: 'var(--bg-hover)',
                                    display: 'flex',
                                    gap: '12px',
                                    justifyContent: 'flex-end',
                                    alignItems: 'center',
                                    flexShrink: 0
                                }}>
                                    <button
                                        type="button"
                                        disabled={isSubmitting}
                                        onClick={handleCloseModal}
                                        className="btn-outline"
                                        style={{ padding: '9px 18px', borderRadius: '10px', fontWeight: '600', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.6 : 1 }}
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || isBalanceInsufficient || isOverTax || isOverMaxAmount || inputAmountNum < 1 || isCash1101OutflowLocked}
                                        style={{
                                            padding: '9px 22px',
                                            borderRadius: '10px',
                                            backgroundColor: '#10b981',
                                            color: '#ffffff',
                                            border: 'none',
                                            fontWeight: '700',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                            cursor: (isSubmitting || isBalanceInsufficient || isOverTax || isOverMaxAmount || inputAmountNum < 1 || isCash1101OutflowLocked) ? 'not-allowed' : 'pointer',
                                            opacity: (isSubmitting || isBalanceInsufficient || isOverTax || isOverMaxAmount || inputAmountNum < 1 || isCash1101OutflowLocked) ? 0.6 : 1,
                                            boxShadow: '0 2px 8px -1px rgba(16, 185, 129, 0.4)'
                                        }}
                                    >
                                        {isSubmitting ? (
                                            <>
                                                <Loader2 size={16} className="animate-spin" />
                                                <span>Memproses...</span>
                                            </>
                                        ) : (
                                            <>
                                                <Landmark size={16} />
                                                <span>Konfirmasi Setor Pajak</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default TaxPayments;
