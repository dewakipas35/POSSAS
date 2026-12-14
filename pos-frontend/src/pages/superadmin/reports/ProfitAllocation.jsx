import React, { useState, useEffect } from 'react';
import CurrencyInput from '../../../components/CurrencyInput';
import CustomSelect from '../../../components/CustomSelect';
import Pagination from '../../../components/Pagination';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../../components/ui/DataTableUI';
import {
    TrendingUp,
    Wallet,
    Landmark,
    RefreshCw,
    ShieldCheck,
    ArrowRight,
    AlertTriangle,
    CheckCircle2,
    History,
    ArrowUpRight,
    Sparkles,
    Banknote,
    Search
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import useOpenCashierSessions from '../../../hooks/useOpenCashierSessions';
import Cash1101LockBanner from '../../../components/Cash1101LockBanner';

const ProfitAllocation = () => {
    // Data State
    const [accounts, setAccounts] = useState([]);
    const [historyList, setHistoryList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    // History table filter & pagination
    const [historySearch, setHistorySearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);

    // Form State
    const [actionType, setActionType] = useState('tarik_tunai'); // 'tarik_tunai' | 'tabung_bank' | 'reinvestasi' | 'tarik_bank'
    const [targetBankId, setTargetBankId] = useState('');
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');

    const fetchData = async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [accountsRes, historyRes] = await Promise.all([
                api.get('/accounts'),
                api.get('/profits/history').catch(() => ({ data: [] }))
            ]);

            const accountsData = accountsRes.data?.data || accountsRes.data || [];
            setAccounts(Array.isArray(accountsData) ? accountsData : []);

            const historyData = historyRes.data?.data || historyRes.data || [];
            setHistoryList(Array.isArray(historyData) ? historyData : []);
        } catch (error) {
            console.error('Error fetching profit allocation data:', error);
            if (!silent) toast.error('Gagal memuat data akun');
        } finally {
            if (!silent) setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    useAutoRefresh(fetchData, 15000);

    const { openSessionsCount, hasOpenSession, refreshOpenSessions } = useOpenCashierSessions();
    const isCash1101OutflowLocked = hasOpenSession && (actionType === 'tarik_tunai' || actionType === 'tabung_bank');
    const cash1101LockMessage = `🔒 Ada ${openSessionsCount} sesi kasir sedang aktif — penarikan/penyetoran dari Kas Fisik (1101) dikunci sampai seluruh sesi kasir ditutup (atau pilih mode Cairkan dari Bank / Reinvestasi).`;

    // Accounts helper
    const profitAccount = accounts.find(a => String(a.code) === '3102');
    const kasFisikAccount = accounts.find(a => String(a.code) === '1101');
    const equityAccount = accounts.find(a => String(a.code) === '3101');
    const bankAccounts = accounts.filter(a => Boolean(a.is_cash_account) && String(a.code) !== '1101');

    const availableProfit = Number(profitAccount?.balance || 0);
    const cashBalance = Number(kasFisikAccount?.balance || 0);
    const capitalBalance = Number(equityAccount?.balance || 0);
    const totalBankBalance = bankAccounts.reduce((sum, b) => sum + Number(b.balance || 0), 0);

    // Sync target bank selection when bank accounts list changes
    useEffect(() => {
        if (bankAccounts.length === 0) {
            if (targetBankId !== '') {
                setTargetBankId('');
            }
            return;
        }
        const hasValidSelection = bankAccounts.some(b => String(b.id) === String(targetBankId));
        if (!hasValidSelection) {
            setTargetBankId(bankAccounts[0].id);
        }
    }, [bankAccounts, targetBankId]);

    const activeBank = bankAccounts.find(b => String(b.id) === String(targetBankId)) || bankAccounts[0];
    const numericAmount = amount === '' || amount === null || amount === undefined ? NaN : Number(amount);
    const amountNum = Number.isFinite(numericAmount) ? numericAmount : 0;
    const totalEquityAvailable = Math.max(0, availableProfit) + Math.max(0, capitalBalance);

    // Maximum calculation based on action
    let maxAllowed = 0;
    if (actionType === 'tarik_tunai') {
        maxAllowed = Math.max(0, Math.min(availableProfit, cashBalance));
    } else if (actionType === 'tabung_bank') {
        maxAllowed = Math.max(0, Math.min(availableProfit, cashBalance));
    } else if (actionType === 'tarik_bank') {
        // Cairkan dari bank bisa mencairkan saldo bank yang ada (didukung laba positif & modal positif)
        maxAllowed = Math.max(0, Math.min(Number(activeBank?.balance || 0), totalEquityAvailable));
    } else if (actionType === 'reinvestasi') {
        maxAllowed = Math.max(0, availableProfit);
    }

    // Overdraft / limit warnings
    let validationError = null;
    if (amountNum > 999999999999) {
        validationError = 'Nominal alokasi maksimal Rp 999.999.999.999.';
    } else if (amountNum > 0) {
        if (actionType === 'tarik_tunai') {
            if (amountNum > availableProfit) {
                validationError = `Nominal melebihi keuntungan toko yang tersedia (${formatCurrency(availableProfit)}).`;
            } else if (amountNum > cashBalance) {
                validationError = `Uang tunai di laci kasir tidak mencukupi (Tersedia: ${formatCurrency(cashBalance)}).`;
            }
        } else if (actionType === 'tabung_bank') {
            if (amountNum > availableProfit) {
                validationError = `Nominal melebihi keuntungan toko yang tersedia (${formatCurrency(availableProfit)}).`;
            } else if (amountNum > cashBalance) {
                validationError = `Uang tunai di laci kasir tidak mencukupi untuk disetor ke bank (Tersedia: ${formatCurrency(cashBalance)}).`;
            } else if (bankAccounts.length === 0) {
                validationError = 'Belum ada rekening bank toko yang terdaftar.';
            }
        } else if (actionType === 'tarik_bank') {
            if (bankAccounts.length === 0) {
                validationError = 'Belum ada rekening bank toko yang terdaftar.';
            } else if (amountNum > (activeBank?.balance || 0)) {
                validationError = `Saldo di ${activeBank?.name || 'Bank'} tidak mencukupi (Tersedia: ${formatCurrency(activeBank?.balance || 0)}).`;
            } else if (amountNum > totalEquityAvailable) {
                validationError = `Nominal pencairan melebihi total modal dan laba yang tersedia (${formatCurrency(totalEquityAvailable)}).`;
            }
        } else if (actionType === 'reinvestasi') {
            if (amountNum > availableProfit) {
                validationError = `Nominal melebihi sisa keuntungan toko (${formatCurrency(availableProfit)}).`;
            }
        }
    }

    // Quick fill handlers
    const handleQuickFill = (percentage) => {
        if (submitting || maxAllowed <= 0) return;
        const calculated = Math.floor(maxAllowed * (percentage / 100));
        setAmount(calculated);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submitting) return;

        if (isCash1101OutflowLocked) {
            toast.error(cash1101LockMessage);
            return;
        }

        if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 999999999999) {
            toast.error('Nominal alokasi harus antara Rp 1 hingga Rp 999.999.999.999');
            return;
        }

        const trimmedDescription = description.trim();
        if (trimmedDescription.length > 255) {
            toast.error('Catatan / keterangan maksimal 255 karakter');
            return;
        }

        if (validationError) {
            toast.error(validationError);
            return;
        }

        if (['tarik_bank', 'tabung_bank'].includes(actionType) && !activeBank?.id) {
            toast.error(actionType === 'tabung_bank' ? 'Pilih rekening bank toko tujuan tabungan' : 'Pilih rekening bank sumber dana');
            return;
        }

        setSubmitting(true);
        try {
            const payload = {
                action_type: actionType,
                amount: numericAmount,
                account_id: ['tarik_bank', 'tabung_bank'].includes(actionType) ? activeBank?.id : undefined,
                description: trimmedDescription || undefined
            };

            await api.post('/profits/allocate', payload);
            toast.success('Alokasi keuntungan berhasil diproses!');

            // Reset form
            setAmount('');
            setDescription('');
            fetchData();
        } catch (error) {
            console.error('Error allocating profit:', error);
            const msg = error.response?.data?.message ||
                (error.response?.data?.errors ? Object.values(error.response.data.errors).flat().join(', ') : null) ||
                'Gagal memproses alokasi keuntungan';
            toast.error(msg);
        } finally {
            setSubmitting(false);
        }
    };

    function formatCurrency(val) {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);
    }

    function formatDate(dateStr) {
        if (!dateStr) return '-';
        try {
            return new Intl.DateTimeFormat('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            }).format(new Date(dateStr));
        } catch (e) {
            return dateStr;
        }
    }

    const filteredHistory = historyList.filter((item) => {
        if (!historySearch) return true;
        const q = historySearch.toLowerCase();
        return (
            (item.type || '').toLowerCase().includes(q) ||
            (item.description || '').toLowerCase().includes(q) ||
            (item.account_name || '').toLowerCase().includes(q)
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

    const renderHistoryBadge = (type) => {
        if (type === 'Tabung ke Bank') {
            return <StatusBadge variant="info" icon={Landmark} size="sm">{type}</StatusBadge>;
        }
        if (type === 'Reinvestasi Modal') {
            return <StatusBadge variant="purple" icon={RefreshCw} size="sm">{type}</StatusBadge>;
        }
        if (type === 'Ambil via Bank' || type === 'Cairkan dari Bank') {
            return <StatusBadge variant="warning" icon={ArrowUpRight} size="sm">{type}</StatusBadge>;
        }
        return <StatusBadge variant="success" icon={Wallet} size="sm">{type}</StatusBadge>;
    };

    return (
        <div className="animate-fade-in" style={{ color: 'var(--text-main)' }}>
            {/* Page Header */}
            <PageHeader
                title="Kelola & Tarik Keuntungan Usaha"
                description="Bagi hasil laba untuk pemilik, setor uang laci ke rekening bank toko, atau reinvestasikan menjadi modal usaha."
                actions={
                    <button
                        type="button"
                        onClick={() => {
                            fetchData();
                            refreshOpenSessions();
                        }}
                        className="btn-outline"
                        disabled={loading}
                    >
                        <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                        <span>Segarkan Data</span>
                    </button>
                }
            />

            {/* 4 Financial Health Overview Cards */}
            <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span>Keuntungan Bersih Toko</span>
                            <span className="dt-code">3102</span>
                        </span>
                        <TrendingUp size={16} style={{ color: 'var(--success)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(availableProfit)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Akumulasi laba bersih penjualan siap dialokasikan
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span>Kas Laci Kasir</span>
                            <span className="dt-code">1101</span>
                        </span>
                        <Wallet size={16} style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(cashBalance)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Batas maksimal penarikan tunai &amp; setor bank
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Rekening Bank Toko</span>
                        <Landmark size={16} style={{ color: 'var(--purple)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalBankBalance)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Saldo non-tunai ({bankAccounts.length} rekening terdaftar)
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span>Modal Pokok</span>
                            <span className="dt-code">3101</span>
                        </span>
                        <ShieldCheck size={16} style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(capitalBalance)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Modal usaha tetap. <strong style={{ color: 'var(--success)' }}>Aman</strong> saat bagi laba.
                    </div>
                </div>
            </div>

            {/* Main Content: 2-Column Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem', alignItems: 'start' }}>
                {/* Left Panel: Form Alokasi */}
                <div className="ui-card" style={{ padding: '20px' }}>
                    <div style={{ marginBottom: '16px' }}>
                        <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                            <span>Pilih Bentuk Alokasi Keuntungan</span>
                        </h2>
                        <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                            Pilih salah satu opsi pembagian atau alokasi keuntungan sesuai kebutuhan:
                        </p>
                    </div>

                    {/* 4 Action Cards */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px', marginBottom: '18px' }}>
                        {/* Aksi 1: Tarik Laba Tunai */}
                        <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setActionType('tarik_tunai')}
                            style={{
                                textAlign: 'left',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                border: actionType === 'tarik_tunai' ? '2px solid var(--success)' : '1px solid var(--border)',
                                backgroundColor: actionType === 'tarik_tunai' ? 'var(--success-soft)' : 'var(--bg-subtle)',
                                cursor: submitting ? 'not-allowed' : 'pointer',
                                opacity: submitting ? 0.65 : 1,
                                transition: 'border-color 150ms ease, background-color 150ms ease',
                                color: 'var(--text-main)'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '6px' }}>
                                <Wallet size={16} style={{ color: 'var(--success)' }} />
                                <StatusBadge variant="success" size="sm">Dividen Kasir</StatusBadge>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '13px', marginBottom: '3px' }}>Ambil Tunai dari Kasir</div>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                                Ambil uang fisik dari laci kasir untuk keperluan pribadi pemilik.
                            </div>
                        </button>

                        {/* Aksi 2: Tabung Laba ke Bank Toko */}
                        <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setActionType('tabung_bank')}
                            style={{
                                textAlign: 'left',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                border: actionType === 'tabung_bank' ? '2px solid var(--accent)' : '1px solid var(--border)',
                                backgroundColor: actionType === 'tabung_bank' ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                                cursor: submitting ? 'not-allowed' : 'pointer',
                                opacity: submitting ? 0.65 : 1,
                                transition: 'border-color 150ms ease, background-color 150ms ease',
                                color: 'var(--text-main)'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '6px' }}>
                                <Landmark size={16} style={{ color: 'var(--accent)' }} />
                                <StatusBadge variant="info" size="sm">Kasir ke Bank</StatusBadge>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '13px', marginBottom: '3px' }}>Tabung Laba ke Bank</div>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                                Pindahkan uang laba dari laci kasir ke rekening bank toko.
                            </div>
                        </button>

                        {/* Aksi 3: Cairkan Uang Bank Toko */}
                        <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setActionType('tarik_bank')}
                            style={{
                                textAlign: 'left',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                border: actionType === 'tarik_bank' ? '2px solid var(--warning)' : '1px solid var(--border)',
                                backgroundColor: actionType === 'tarik_bank' ? 'var(--warning-soft)' : 'var(--bg-subtle)',
                                cursor: submitting ? 'not-allowed' : 'pointer',
                                opacity: submitting ? 0.65 : 1,
                                transition: 'border-color 150ms ease, background-color 150ms ease',
                                color: 'var(--text-main)'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '6px' }}>
                                <ArrowUpRight size={16} style={{ color: 'var(--warning)' }} />
                                <StatusBadge variant="warning" size="sm">Cairkan Bank</StatusBadge>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '13px', marginBottom: '3px' }}>Cairkan Uang Bank Toko</div>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                                Tarik dana dari rekening bank toko ke rekening pribadi pemilik.
                            </div>
                        </button>

                        {/* Aksi 4: Reinvestasi Jadi Modal Usaha */}
                        <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setActionType('reinvestasi')}
                            style={{
                                textAlign: 'left',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                border: actionType === 'reinvestasi' ? '2px solid var(--purple)' : '1px solid var(--border)',
                                backgroundColor: actionType === 'reinvestasi' ? 'var(--purple-soft)' : 'var(--bg-subtle)',
                                cursor: submitting ? 'not-allowed' : 'pointer',
                                opacity: submitting ? 0.65 : 1,
                                transition: 'border-color 150ms ease, background-color 150ms ease',
                                color: 'var(--text-main)'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '6px' }}>
                                <RefreshCw size={16} style={{ color: 'var(--purple)' }} />
                                <StatusBadge variant="purple" size="sm">Perbesar Modal</StatusBadge>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '13px', marginBottom: '3px' }}>Putar Jadi Modal Usaha</div>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                                Biarkan keuntungan mengendap untuk memperkuat modal usaha toko.
                            </div>
                        </button>
                    </div>

                    {/* Form Controls */}
                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        {isCash1101OutflowLocked && (
                            <Cash1101LockBanner message={cash1101LockMessage} />
                        )}
                        {/* If Bank Involved: Show Bank Selector */}
                        {['tarik_bank', 'tabung_bank'].includes(actionType) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                    {actionType === 'tabung_bank'
                                        ? 'Pilih Rekening Bank Toko Tujuan Tabungan'
                                        : 'Rekening Bank Toko Sumber Dana'}
                                </label>
                                {bankAccounts.length > 0 ? (
                                    <CustomSelect
                                        value={targetBankId}
                                        onChange={(e) => setTargetBankId(e.target.value)}
                                        options={bankAccounts.map(b => ({
                                            value: b.id,
                                            label: `${b.name} (Saldo saat ini: ${formatCurrency(b.balance)})`,
                                            sublabel: b.code
                                        }))}
                                        placeholder="-- Pilih Rekening Bank --"
                                        disabled={submitting}
                                        required
                                    />
                                ) : (
                                    <div
                                        style={{
                                            padding: '10px 12px',
                                            backgroundColor: 'var(--danger-bg)',
                                            border: '1px solid var(--danger-border)',
                                            color: 'var(--danger)',
                                            borderRadius: '8px',
                                            fontSize: '12.5px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px'
                                        }}
                                    >
                                        <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                                        <span>Belum ada rekening bank yang terdaftar di sistem. Daftarkan di menu Daftar Kas &amp; Akun terlebih dahulu.</span>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Nominal Input with Quick Fill Chips */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>Nominal Alokasi (Rp)</label>
                                <span className="tabular-nums" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                    Maksimal: <strong style={{ color: maxAllowed > 0 ? 'var(--text-main)' : 'var(--danger)' }}>{formatCurrency(maxAllowed)}</strong>
                                </span>
                            </div>

                            <CurrencyInput
                                value={amount}
                                onChange={(val) => setAmount(val)}
                                placeholder="Contoh: 500.000"
                                disabled={submitting}
                                required
                            />

                            {maxAllowed > 0 && (
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                                    <button
                                        type="button"
                                        disabled={submitting}
                                        onClick={() => handleQuickFill(25)}
                                        className="dt-action-btn tabular-nums"
                                    >
                                        25% ({formatCurrency(maxAllowed * 0.25)})
                                    </button>
                                    <button
                                        type="button"
                                        disabled={submitting}
                                        onClick={() => handleQuickFill(50)}
                                        className="dt-action-btn tabular-nums"
                                    >
                                        50% ({formatCurrency(maxAllowed * 0.5)})
                                    </button>
                                    <button
                                        type="button"
                                        disabled={submitting}
                                        onClick={() => handleQuickFill(100)}
                                        className="dt-action-btn primary"
                                    >
                                        Maksimal (100%)
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Catatan / Keterangan */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>Catatan / Keterangan (Opsional)</label>
                            <input
                                type="text"
                                className="premium-input"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                maxLength={255}
                                disabled={submitting}
                                placeholder={
                                    actionType === 'tarik_tunai' ? 'Contoh: Uang saku pemilik bulan ini' :
                                    actionType === 'tabung_bank' ? `Contoh: Setor tabungan laba kasir ke ${activeBank?.name || 'Bank'}` :
                                    actionType === 'tarik_bank' ? `Contoh: Cairkan uang dari ${activeBank?.name || 'Bank'} ke rekening pribadi` :
                                    'Contoh: Putar untung untuk modal beli etalase'
                                }
                            />
                        </div>

                        {/* Live Impact Simulation Card */}
                        <div
                            style={{
                                padding: '14px',
                                borderRadius: '10px',
                                backgroundColor: validationError ? 'var(--danger-bg)' : 'var(--bg-subtle)',
                                border: validationError ? '1px solid var(--danger-border)' : '1px solid var(--border)'
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                                {validationError ? (
                                    <AlertTriangle size={16} style={{ color: 'var(--danger)' }} />
                                ) : (
                                    <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
                                )}
                                <span style={{ fontWeight: 700, fontSize: '12.5px', color: validationError ? 'var(--danger)' : 'var(--text-main)' }}>
                                    {validationError ? 'Peringatan Validasi' : 'Simulasi Efek Setelah Transaksi'}
                                </span>
                            </div>

                            {validationError ? (
                                <div style={{ fontSize: '12.5px', color: 'var(--danger)', lineHeight: 1.45 }}>
                                    {validationError}
                                </div>
                            ) : (
                                <div className="tabular-nums" style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
                                    {actionType === 'tarik_tunai' && (
                                        <>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <Wallet size={13} /> Kas Laci Kasir:
                                                </span>
                                                <span>
                                                    {formatCurrency(cashBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--accent)' }}>{formatCurrency(Math.max(0, cashBalance - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <TrendingUp size={13} /> Laba Ditahan Toko:
                                                </span>
                                                <span>
                                                    {formatCurrency(availableProfit)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--success)' }}>{formatCurrency(Math.max(0, availableProfit - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <ShieldCheck size={13} /> Modal Pokok Pemilik:
                                                </span>
                                                <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                                                    {formatCurrency(capitalBalance)} (Aman, Tidak Berkurang)
                                                </span>
                                            </div>
                                        </>
                                    )}

                                    {actionType === 'tabung_bank' && (
                                        <>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <Wallet size={13} /> Kas Laci Kasir:
                                                </span>
                                                <span>
                                                    {formatCurrency(cashBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--accent)' }}>{formatCurrency(Math.max(0, cashBalance - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <Landmark size={13} /> {activeBank?.name || 'Rekening Bank Toko'} (Saldo Masuk):
                                                </span>
                                                <span>
                                                    {formatCurrency(activeBank?.balance || 0)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--accent)' }}>{formatCurrency((activeBank?.balance || 0) + amountNum)}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--success)', marginLeft: '4px' }}>(+{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <TrendingUp size={13} /> Laba Ditahan Toko:
                                                </span>
                                                <span>
                                                    {formatCurrency(availableProfit)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--success)' }}>{formatCurrency(Math.max(0, availableProfit - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <ShieldCheck size={13} /> Modal Pokok Pemilik:
                                                </span>
                                                <span>
                                                    {formatCurrency(capitalBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--purple)' }}>{formatCurrency(capitalBalance + amountNum)}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--success)', marginLeft: '4px' }}>(+{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                        </>
                                    )}

                                    {actionType === 'reinvestasi' && (
                                        <>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <TrendingUp size={13} /> Laba Ditahan Toko:
                                                </span>
                                                <span>
                                                    {formatCurrency(availableProfit)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--success)' }}>{formatCurrency(Math.max(0, availableProfit - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <ShieldCheck size={13} /> Modal Pokok Pemilik:
                                                </span>
                                                <span>
                                                    {formatCurrency(capitalBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--purple)' }}>{formatCurrency(capitalBalance + amountNum)}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--success)', marginLeft: '4px' }}>(+{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <Wallet size={13} /> Kas Laci / Bank:
                                                </span>
                                                <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>
                                                    Uang tetap ada di toko untuk operasional belanja stok.
                                                </span>
                                            </div>
                                        </>
                                    )}

                                    {actionType === 'tarik_bank' && (() => {
                                        const fromProfit = Math.min(Math.max(0, availableProfit), amountNum);
                                        const fromCapital = amountNum - fromProfit;
                                        return (
                                            <>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                    <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                        <Landmark size={13} /> {activeBank?.name || 'Bank Toko'} (Saldo Berkurang):
                                                    </span>
                                                    <span>
                                                        {formatCurrency(activeBank?.balance || 0)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                        <strong style={{ color: 'var(--warning)' }}>{formatCurrency(Math.max(0, (activeBank?.balance || 0) - amountNum))}</strong>
                                                        {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                    </span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                    <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                        <TrendingUp size={13} /> Laba Ditahan Toko:
                                                    </span>
                                                    <span>
                                                        {availableProfit > 0 ? (
                                                            <>
                                                                {formatCurrency(availableProfit)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                                <strong style={{ color: 'var(--success)' }}>{formatCurrency(Math.max(0, availableProfit - fromProfit))}</strong>
                                                                {fromProfit > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(fromProfit)})</span>}
                                                            </>
                                                        ) : (
                                                            <span style={{ color: 'var(--text-muted)' }}>
                                                                {formatCurrency(availableProfit)} (Rp 0 - sudah disetor ke modal)
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                    <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                        <ShieldCheck size={13} /> Modal Pokok Pemilik:
                                                    </span>
                                                    <span>
                                                        {fromCapital > 0 ? (
                                                            <>
                                                                {formatCurrency(capitalBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                                <strong style={{ color: 'var(--purple)' }}>{formatCurrency(Math.max(0, capitalBalance - fromCapital))}</strong>
                                                                <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(fromCapital)} penarikan modal)</span>
                                                            </>
                                                        ) : (
                                                            <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                                                                {formatCurrency(capitalBalance)} (Aman, dipotong dari laba)
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>
                                            </>
                                        );
                                    })()}
                                </div>
                            )}
                        </div>

                        {/* Submit Button */}
                        <button
                            type="submit"
                            disabled={submitting || !!validationError || amountNum < 1 || isCash1101OutflowLocked}
                            className="btn-primary"
                            style={{ minHeight: '42px', width: '100%' }}
                        >
                            {submitting ? (
                                <>
                                    <RefreshCw size={16} className="animate-spin" />
                                    <span>Memproses Transaksi...</span>
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 size={16} />
                                    <span>
                                        {actionType === 'tarik_tunai' ? 'Konfirmasi Tarik Tunai Kasir' :
                                         actionType === 'tabung_bank' ? `Konfirmasi Setor Laba ke ${activeBank?.name || 'Bank'}` :
                                         actionType === 'tarik_bank' ? `Konfirmasi Cairkan dari ${activeBank?.name || 'Bank'}` :
                                         'Konfirmasi Putar Jadi Modal Usaha'}
                                    </span>
                                </>
                            )}
                        </button>
                    </form>
                </div>

                {/* Right Panel: Riwayat Alokasi Keuntungan (DataTable Card) */}
                <div className="dt-card">
                    <div className="dt-toolbar">
                        <div className="dt-toolbar-left">
                            <History size={16} style={{ color: 'var(--accent)' }} />
                            <h2 className="section-title">Riwayat Alokasi Keuntungan</h2>
                            <StatusBadge variant="neutral" size="sm">
                                {filteredHistory.length} Transaksi
                            </StatusBadge>
                        </div>

                        <div className="dt-toolbar-right" style={{ flex: '1 1 200px', justifyContent: 'flex-end' }}>
                            <div className="dt-search" style={{ minWidth: '180px', maxWidth: '240px' }}>
                                <span className="dt-search-icon"><Search size={14} /></span>
                                <input
                                    type="text"
                                    placeholder="Cari riwayat alokasi..."
                                    value={historySearch}
                                    onChange={(e) => {
                                        setHistorySearch(e.target.value);
                                        setCurrentPage(1);
                                    }}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="dt-table-wrap">
                        <table className="dt-table">
                            <thead>
                                <tr>
                                    <th style={{ width: '140px' }}>Tanggal</th>
                                    <th style={{ width: '155px' }}>Jenis Alokasi</th>
                                    <th>Keterangan</th>
                                    <th className="dt-num" style={{ width: '130px' }}>Nominal</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <TableSkeleton rows={5} cols={4} />
                                ) : paginatedHistory.length > 0 ? (
                                    paginatedHistory.map((item) => (
                                        <tr key={item.id}>
                                            <td style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                                {formatDate(item.date)}
                                            </td>
                                            <td>
                                                {renderHistoryBadge(item.type)}
                                            </td>
                                            <td>
                                                <div className="dt-cell-title" style={{ fontWeight: 500 }}>
                                                    {item.description || '-'}
                                                </div>
                                                {item.account_name && (
                                                    <div className="dt-cell-sub">
                                                        Saluran: {item.account_name}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="dt-num">
                                                {formatCurrency(item.amount)}
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <EmptyState
                                        icon={Banknote}
                                        colSpan={4}
                                        title="Belum ada riwayat alokasi"
                                        description={
                                            historySearch
                                                ? 'Tidak ada riwayat yang cocok dengan kata kunci pencarian.'
                                                : 'Saat Anda melakukan penarikan keuntungan tunai, setoran bank, atau reinvestasi modal, catatannya akan muncul di sini.'
                                        }
                                    />
                                )}
                            </tbody>
                        </table>
                    </div>

                    <Pagination
                        position="bottom"
                        currentPage={currentPage}
                        totalItems={filteredHistory.length}
                        itemsPerPage={itemsPerPage}
                        onPageChange={setCurrentPage}
                        onItemsPerPageChange={setItemsPerPage}
                        label="transaksi"
                    />
                </div>
            </div>
        </div>
    );
};

export default ProfitAllocation;
