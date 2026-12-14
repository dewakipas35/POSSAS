import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import CustomSelect from '../../components/CustomSelect';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import {
    Plus, X, ArrowDownCircle, Search, ArrowDownLeft, ArrowUpRight,
    RefreshCw, Wallet, Building2, ShieldCheck, ArrowRight, ArrowLeftRight,
    ArrowUp, ArrowDown, AlertTriangle, Info, Landmark, RotateCcw
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import useOpenCashierSessions from '../../hooks/useOpenCashierSessions';
import Cash1101LockBanner from '../../components/Cash1101LockBanner';

const CapitalDeposits = () => {
    const [deposits, setDeposits] = useState([]);
    const [accounts, setAccounts] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    // Modal Form State (Konsep A: 3 Tindakan Nyata)
    const [actionType, setActionType] = useState('suntik'); // 'suntik' | 'tarik' | 'mutasi'
    const [capitalTargetAccountId, setCapitalTargetAccountId] = useState('');
    const [mutasiDirection, setMutasiDirection] = useState('bank_to_kas'); // 'bank_to_kas' | 'kas_to_bank'
    const [selectedBankId, setSelectedBankId] = useState('');
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [equityAccount, setEquityAccount] = useState(null);

    const fetchData = async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const [depositsRes, accountsRes] = await Promise.all([
                api.get('/capital-deposits'),
                api.get('/accounts')
            ]);
            setDeposits(depositsRes.data.data || depositsRes.data);
            const allAccounts = accountsRes.data.data || accountsRes.data;
            // Hanya akun kas/bank likuid sesuai flag eksplisit is_cash_account
            setAccounts(allAccounts.filter(acc => Boolean(acc.is_cash_account)));
            const eq = allAccounts.find(acc => String(acc.code) === '3101');
            if (eq) setEquityAccount(eq);
        } catch (error) {
            if (!silent) toast.error('Gagal mengambil data');
            console.error('Error fetching data:', error);
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    useAutoRefresh(fetchData, 15000);

    const { openSessionsCount, hasOpenSession, refreshOpenSessions } = useOpenCashierSessions();

    // Helpers untuk akun
    const kasFisikAccount = accounts.find(a => String(a.code) === '1101');
    const bankAccounts = accounts.filter(acc => Boolean(acc.is_cash_account) && String(acc.code) !== '1101');
    const activeBank = bankAccounts.find(b => String(b.id) === String(selectedBankId)) || bankAccounts[0];
    const capitalTargetAccount = accounts.find(a => String(a.id) === String(capitalTargetAccountId)) || kasFisikAccount;
    const isCash1101OutflowLocked = hasOpenSession && (
        (actionType === 'tarik' && String(capitalTargetAccount?.code) === '1101') ||
        (actionType === 'mutasi' && mutasiDirection === 'kas_to_bank')
    );
    const cash1101LockMessage = `🔒 Ada ${openSessionsCount} sesi kasir sedang aktif — penarikan/penyetoran dari Kas Fisik (1101) dikunci sampai seluruh sesi kasir ditutup (atau pilih rekening Bank).`;
    const amountNumber = parseFloat(amount) || 0;
    const totalBankBalance = bankAccounts.reduce((sum, b) => sum + (parseFloat(b.balance) || 0), 0);
    const kasBalance = parseFloat(kasFisikAccount?.balance) || 0;
    const modalBalance = parseFloat(equityAccount?.balance) || 0;

    const handleOpenModal = () => {
        setActionType('suntik');
        setCapitalTargetAccountId(kasFisikAccount?.id || '');
        const defaultBank = bankAccounts.length > 0 ? bankAccounts[0] : null;
        setSelectedBankId(defaultBank?.id || '');
        
        // Smart default: jika saldo bank 0, arahkan ke setor kas ke bank
        if (defaultBank && (defaultBank.balance || 0) <= 0 && (kasFisikAccount?.balance || 0) > 0) {
            setMutasiDirection('kas_to_bank');
        } else {
            setMutasiDirection('bank_to_kas');
        }
        setAmount('');
        setDescription('');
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

    const handleBankChange = (bankId) => {
        setSelectedBankId(bankId);
        const b = bankAccounts.find(x => String(x.id) === String(bankId));
        if (b && (b.balance || 0) <= 0 && (kasFisikAccount?.balance || 0) > 0) {
            setMutasiDirection('kas_to_bank');
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        
        if (isSubmitting) return;

        if (isCash1101OutflowLocked) {
            toast.error(cash1101LockMessage);
            return;
        }

        if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
            toast.error('Masukkan nominal yang valid');
            return;
        }

        if (amountNumber > 999999999999) {
            toast.error('Nominal melebihi batas maksimal yang diizinkan');
            return;
        }

        let targetAccountId = '';
        let finalAmount = 0;
        let desc = description.trim();
        let payloadType = 'capital';

        if (actionType === 'suntik') {
            const target = capitalTargetAccount || kasFisikAccount;
            if (!target) {
                toast.error('Akun tujuan suntik dana tidak ditemukan');
                return;
            }
            targetAccountId = target.id;
            finalAmount = amountNumber;
            payloadType = 'capital';
            if (!desc) desc = `Suntik Modal Pemilik ke ${target.name}`;
        } else if (actionType === 'tarik') {
            const source = capitalTargetAccount || kasFisikAccount;
            if (!source) {
                toast.error('Akun sumber penarikan modal tidak ditemukan');
                return;
            }
            if (amountNumber > (source.balance || 0)) {
                toast.error(`Nominal melebihi saldo ${source.name} yang tersedia (${formatCurrency(source.balance || 0)})`);
                return;
            }
            if (equityAccount && amountNumber > (equityAccount.balance || 0)) {
                toast.error(`Nominal melebihi modal pemilik yang tercatat di toko (${formatCurrency(equityAccount.balance || 0)})`);
                return;
            }
            targetAccountId = source.id;
            finalAmount = -amountNumber;
            payloadType = 'capital';
            if (!desc) desc = `Penarikan Modal Pemilik dari ${source.name} (Prive)`;
        } else if (actionType === 'mutasi') {
            if (!activeBank) {
                toast.error('Rekening bank belum dipilih');
                return;
            }
            targetAccountId = activeBank.id;
            payloadType = 'mutasi';

            if (mutasiDirection === 'bank_to_kas') {
                if (amountNumber > (activeBank.balance || 0)) {
                    toast.error(`Saldo ${activeBank.name} tidak mencukupi untuk dipindahkan ke kas laci`);
                    return;
                }
                finalAmount = amountNumber;
                if (!desc) desc = `Tarik Dana dari ${activeBank.name} ke Kas Laci`;
            } else {
                if (amountNumber > (kasFisikAccount?.balance || 0)) {
                    toast.error('Saldo kas fisik di laci tidak mencukupi untuk disetor ke bank');
                    return;
                }
                finalAmount = -amountNumber;
                if (!desc) desc = `Setor Kas Laci ke ${activeBank.name}`;
            }
        }

        setIsSubmitting(true);
        try {
            await api.post('/capital-deposits', {
                account_id: targetAccountId,
                amount: finalAmount,
                type: payloadType,
                description: desc,
                notes: desc
            });

            if (actionType === 'suntik') {
                const target = capitalTargetAccount || kasFisikAccount;
                toast.success(`Suntik modal berhasil disetor ke ${target?.name || 'kas'}`);
            } else if (actionType === 'tarik') {
                const source = capitalTargetAccount || kasFisikAccount;
                toast.success(`Penarikan modal dari ${source?.name || 'kas'} berhasil dicatat`);
            } else if (mutasiDirection === 'bank_to_kas') {
                toast.success(`Berhasil memindahkan uang dari ${activeBank?.name} ke Kas Laci`);
            } else {
                toast.success(`Berhasil menyetor uang kas laci ke ${activeBank?.name}`);
            }

            fetchData();
            resetAndCloseModal();
        } catch (error) {
            const errorMsg = error.response?.data?.message || 'Gagal memproses transaksi modal';
            toast.error(errorMsg, { duration: 4000 });
            console.error('Submit error:', error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0
        }).format(amount || 0);
    };

    const formatDate = (dateString) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return '-';
        return new Intl.DateTimeFormat('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }).format(date);
    };

    const filteredDeposits = deposits.filter(deposit => 
        (deposit.account?.name || deposit.account_name || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (deposit.description || deposit.notes || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (deposit.user?.name || deposit.created_by || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(deposit.amount).includes(searchQuery)
    );

    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const totalPages = Math.max(1, Math.ceil(filteredDeposits.length / itemsPerPage));

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedData = filteredDeposits.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    return (
        <div className="animate-fade-in" style={{ paddingBottom: '2rem', color: 'var(--text-main)' }}>
            <PageHeader
                title="Suntik & Tarik Dana"
                description="Kelola suntikan modal pemilik, penarikan prive pribadi, dan mutasi kas antar laci kasir & rekening bank toko."
                actions={
                    <button
                        type="button"
                        onClick={handleOpenModal}
                        className="btn-primary"
                    >
                        <Plus size={15} />
                        <span>Kelola Modal & Kas</span>
                    </button>
                }
            />

            {/* 4 Stat Cards Informasi Saldo Kantong Toko */}
            <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Kas Fisik di Laci</span>
                        <Wallet size={16} style={{ color: 'var(--success)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(kasBalance)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Uang tunai kasir siap pakai / disetor
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Saldo Bank Toko</span>
                        <Building2 size={16} style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalBankBalance)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        {bankAccounts.length > 0 ? bankAccounts.map(b => b.name).join(', ') : 'Tabungan resmi toko di bank'}
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Modal Pemilik Usaha</span>
                        <ShieldCheck size={16} style={{ color: 'var(--purple)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--purple)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(modalBalance)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Modal disetor yang tercatat di toko
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Transaksi</span>
                        <ArrowLeftRight size={16} style={{ color: 'var(--warning)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {deposits.length} Transaksi
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Riwayat mutasi & modal toko
                    </div>
                </div>
            </div>

            {/* DataTable Card */}
            <div className="dt-card">
                <div className="dt-toolbar">
                    <div className="dt-toolbar-left" style={{ flex: '1 1 280px' }}>
                        <div className="dt-search">
                            <span className="dt-search-icon"><Search size={14} /></span>
                            <input
                                type="text"
                                placeholder="Cari akun, keterangan, atau penginput..."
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
                                <th>Tanggal</th>
                                <th>Akun Terkait</th>
                                <th>Jenis Transaksi</th>
                                <th className="dt-num">Nominal</th>
                                <th>Keterangan</th>
                                <th>Diinput Oleh</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <TableSkeleton rows={6} cols={6} />
                            ) : paginatedData.length > 0 ? (
                                paginatedData.map((deposit) => {
                                    const isMutasi = deposit.type === 'mutasi';
                                    const isNegative = deposit.amount < 0;
                                    const badgeVariant = isMutasi
                                        ? (isNegative ? 'warning' : 'info')
                                        : (isNegative ? 'danger' : 'success');
                                    const badgeLabel = isMutasi
                                        ? (isNegative ? 'Setor ke Bank' : 'Pindah ke Kas')
                                        : (isNegative ? 'Tarik Modal' : 'Suntik Modal');
                                    const BadgeIcon = isMutasi
                                        ? ArrowLeftRight
                                        : (isNegative ? ArrowUpRight : ArrowDownLeft);
                                    const amountClass = isMutasi
                                        ? 'dt-num'
                                        : (isNegative ? 'dt-num dt-num-neg' : 'dt-num dt-num-pos');

                                    return (
                                        <tr key={deposit.id}>
                                            <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                                                {formatDate(deposit.created_at || deposit.date)}
                                            </td>
                                            <td>
                                                <StatusBadge variant="neutral">
                                                    {deposit.account?.name || deposit.account_name || '-'}
                                                </StatusBadge>
                                            </td>
                                            <td>
                                                <StatusBadge variant={badgeVariant} icon={BadgeIcon}>
                                                    {badgeLabel}
                                                </StatusBadge>
                                            </td>
                                            <td className={amountClass}>
                                                {!isMutasi && (isNegative ? '-' : '+')}{formatCurrency(Math.abs(deposit.amount))}
                                            </td>
                                            <td>
                                                <span className="dt-cell-title" style={{ fontWeight: 500 }}>
                                                    {deposit.description || deposit.notes || '-'}
                                                </span>
                                            </td>
                                            <td style={{ color: 'var(--text-muted)', fontSize: '12.5px' }}>
                                                {deposit.user?.name || deposit.created_by || '-'}
                                            </td>
                                        </tr>
                                    );
                                })
                            ) : (
                                <EmptyState
                                    colSpan={6}
                                    icon={ArrowDownCircle}
                                    title={searchQuery ? 'Tidak ada data yang cocok' : 'Belum ada transaksi modal'}
                                    description={searchQuery ? 'Coba kata kunci pencarian lain.' : 'Klik tombol Kelola Modal & Kas untuk mencatat suntikan modal, prive, atau mutasi kas.'}
                                />
                            )}
                        </tbody>
                    </table>
                </div>

                <Pagination
                    currentPage={currentPage}
                    totalItems={filteredDeposits.length}
                    itemsPerPage={itemsPerPage}
                    onPageChange={setCurrentPage}
                    onItemsPerPageChange={setItemsPerPage}
                    label="transaksi modal"
                />
            </div>

            {/* Modal Kelola Modal & Aliran Kas Toko */}
            {isModalOpen && (() => {
                // Tentukan batas saldo sumber untuk quick chips dan validasi
                let sourceAccountName = '';
                let sourceBalance = 0;
                let destAccountName = '';
                let destBalance = 0;
                let modalImpactText = '';
                let modalImpactBadge = '';
                let modalImpactBadgeColor = 'var(--text-muted)';
                let modalImpactBadgeBg = 'var(--bg-hover)';

                if (actionType === 'suntik') {
                    sourceAccountName = 'Dompet Pribadi Bos';
                    sourceBalance = 0;
                    destAccountName = capitalTargetAccount?.name || 'Kas Laci';
                    destBalance = capitalTargetAccount?.balance || 0;
                    modalImpactBadge = '+ Modal Bertambah';
                    modalImpactBadgeColor = 'var(--success)';
                    modalImpactBadgeBg = 'rgba(34, 197, 94, 0.12)';
                    modalImpactText = `Uang pribadi Bos masuk ke toko. Saldo ${destAccountName} bertambah dan Modal Usaha resmi toko juga ikut BERTAMBAH sebesar ${formatCurrency(amountNumber || 0)}.`;
                } else if (actionType === 'tarik') {
                    sourceAccountName = capitalTargetAccount?.name || 'Kas Laci';
                    sourceBalance = capitalTargetAccount?.balance || 0;
                    destAccountName = 'Dompet Pribadi Bos (Prive)';
                    destBalance = 0;
                    modalImpactBadge = '- Modal Berkurang';
                    modalImpactBadgeColor = 'var(--danger)';
                    modalImpactBadgeBg = 'rgba(239, 68, 68, 0.12)';
                    modalImpactText = `Bos mengambil uang toko untuk keperluan pribadi di luar usaha. Saldo ${sourceAccountName} berkurang dan Modal Usaha toko juga BERKURANG sebesar ${formatCurrency(amountNumber || 0)}.`;
                } else if (actionType === 'mutasi') {
                    if (mutasiDirection === 'kas_to_bank') {
                        sourceAccountName = 'Kas Laci Kasir';
                        sourceBalance = kasBalance;
                        destAccountName = activeBank?.name || 'Rekening Bank Toko';
                        destBalance = activeBank?.balance || 0;
                        modalImpactBadge = 'Modal TETAP (Tidak Berubah)';
                        modalImpactBadgeColor = 'var(--accent)';
                        modalImpactBadgeBg = 'var(--accent-soft)';
                        modalImpactText = `Uang fisik dari laci kasir disetor ke rekening bank toko. Ini adalah mutasi kas internal antar kantong toko. Modal pemilik toko TIDAK bertambah dan TIDAK berkurang.`;
                    } else {
                        sourceAccountName = activeBank?.name || 'Rekening Bank Toko';
                        sourceBalance = activeBank?.balance || 0;
                        destAccountName = 'Kas Laci Kasir';
                        destBalance = kasBalance;
                        modalImpactBadge = 'Modal TETAP (Tidak Berubah)';
                        modalImpactBadgeColor = 'var(--accent)';
                        modalImpactBadgeBg = 'var(--accent-soft)';
                        modalImpactText = `Tarik uang tunai di ATM rekening bank untuk modal kembalian kasir. Ini adalah mutasi kas internal antar kantong toko. Modal pemilik toko TIDAK bertambah dan TIDAK berkurang.`;
                    }
                }

                const maxQuickAmount =
                    actionType === 'tarik'
                        ? Math.max(0, Math.min(sourceBalance, modalBalance))
                        : sourceBalance;
                const isOverSource = (actionType === 'mutasi' || actionType === 'tarik') && amountNumber > sourceBalance;
                const isOverEquity = actionType === 'tarik' && Boolean(equityAccount) && amountNumber > modalBalance;
                const isOverMaxAmount = amountNumber > 999999999999;
                const isSubmitDisabled = isSubmitting || amountNumber <= 0 || isOverSource || isOverEquity || isOverMaxAmount || isCash1101OutflowLocked;

                return (
                    <div
                        className="modal-overlay"
                        onClick={() => { if (!isSubmitting) handleCloseModal(); }}
                        style={{
                            position: 'fixed',
                            inset: 0,
                            backgroundColor: 'rgba(9, 9, 11, 0.55)',
                            zIndex: 1050,
                        }}
                    >
                        <div className="animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
                            backgroundColor: 'var(--bg-panel)',
                            borderRadius: '16px',
                            width: '100%',
                            maxWidth: '560px',
                            boxShadow: 'var(--shadow-xl)',
                            maxHeight: '92vh',
                            display: 'flex',
                            flexDirection: 'column',
                            overflow: 'hidden',
                            border: '1px solid var(--border)'
                        }}>
                            {/* Pinned Sticky Modal Header */}
                            <div style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '1.25rem 1.5rem',
                                borderBottom: '1px solid var(--border)',
                                backgroundColor: 'var(--bg-panel)',
                                flexShrink: 0
                            }}>
                                <div>
                                    <h2 style={{ fontSize: '1.15rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-main)', margin: '0 0 2px 0' }}>
                                        <ArrowDownCircle size={22} style={{ color: 'var(--accent)' }} />
                                        Kelola Modal & Aliran Kas Toko
                                    </h2>
                                    <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                        Suntik modal baru, ambil prive pribadi, atau mutasi uang kas ⟷ bank toko.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => { if (!isSubmitting) handleCloseModal(); }}
                                    style={{
                                        background: 'none',
                                        border: 'none',
                                        color: 'var(--text-muted)',
                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                        opacity: isSubmitting ? 0.5 : 1,
                                        padding: '4px',
                                        borderRadius: '8px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center'
                                    }}
                                >
                                    <X size={22} />
                                </button>
                            </div>

                            {/* Scrollable Form Body */}
                            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
                                <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                                    
                                    {/* 1. Tiga Kartu Tindakan Nyata */}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.5rem', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                                            PILIH TINDAKAN
                                        </label>
                                        <div style={{
                                            display: 'grid',
                                            gridTemplateColumns: bankAccounts.length > 0 ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)',
                                            gap: '0.6rem'
                                        }}>
                                            {/* Kartu 1: Suntik Modal */}
                                            <button
                                                type="button"
                                                disabled={isSubmitting}
                                                onClick={() => setActionType('suntik')}
                                                style={{
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    alignItems: 'center',
                                                    textAlign: 'center',
                                                    padding: '0.85rem 0.6rem',
                                                    borderRadius: '12px',
                                                    border: actionType === 'suntik' ? '2px solid var(--success)' : '1px solid var(--border)',
                                                    backgroundColor: actionType === 'suntik' ? 'rgba(34, 197, 94, 0.08)' : 'var(--bg-main)',
                                                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                    opacity: isSubmitting ? 0.65 : 1,
                                                    transition: 'all 0.2s ease',
                                                }}
                                            >
                                                <div style={{
                                                    width: '36px',
                                                    height: '36px',
                                                    borderRadius: '50%',
                                                    backgroundColor: actionType === 'suntik' ? 'var(--success)' : 'var(--bg-input)',
                                                    color: actionType === 'suntik' ? '#ffffff' : 'var(--success)',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    marginBottom: '0.35rem'
                                                }}>
                                                    <ArrowDownLeft size={18} />
                                                </div>
                                                <span style={{ fontWeight: '700', fontSize: '0.82rem', color: actionType === 'suntik' ? 'var(--success)' : 'var(--text-main)', marginBottom: '2px' }}>
                                                    Suntik Modal
                                                </span>
                                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: '1.2' }}>
                                                    Uang bos ke toko (Kas & Modal +)
                                                </span>
                                            </button>

                                            {/* Kartu 2: Tarik Modal */}
                                            <button
                                                type="button"
                                                disabled={isSubmitting}
                                                onClick={() => setActionType('tarik')}
                                                style={{
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    alignItems: 'center',
                                                    textAlign: 'center',
                                                    padding: '0.85rem 0.6rem',
                                                    borderRadius: '12px',
                                                    border: actionType === 'tarik' ? '2px solid var(--danger)' : '1px solid var(--border)',
                                                    backgroundColor: actionType === 'tarik' ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-main)',
                                                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                    opacity: isSubmitting ? 0.65 : 1,
                                                    transition: 'all 0.2s ease',
                                                }}
                                            >
                                                <div style={{
                                                    width: '36px',
                                                    height: '36px',
                                                    borderRadius: '50%',
                                                    backgroundColor: actionType === 'tarik' ? 'var(--danger)' : 'var(--bg-input)',
                                                    color: actionType === 'tarik' ? '#ffffff' : 'var(--danger)',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    marginBottom: '0.35rem'
                                                }}>
                                                    <ArrowUpRight size={18} />
                                                </div>
                                                <span style={{ fontWeight: '700', fontSize: '0.82rem', color: actionType === 'tarik' ? 'var(--danger)' : 'var(--text-main)', marginBottom: '2px' }}>
                                                    Tarik Modal
                                                </span>
                                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: '1.2' }}>
                                                    Ambil uang toko (Kas & Modal -)
                                                </span>
                                            </button>

                                            {/* Kartu 3: Pindah Kas / Bank */}
                                            {bankAccounts.length > 0 && (
                                                <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => setActionType('mutasi')}
                                                    style={{
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        alignItems: 'center',
                                                        textAlign: 'center',
                                                        padding: '0.85rem 0.6rem',
                                                        borderRadius: '12px',
                                                        border: actionType === 'mutasi' ? '2px solid var(--accent)' : '1px solid var(--border)',
                                                        backgroundColor: actionType === 'mutasi' ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-main)',
                                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                        opacity: isSubmitting ? 0.65 : 1,
                                                        transition: 'all 0.2s ease',
                                                    }}
                                                >
                                                    <div style={{
                                                        width: '36px',
                                                        height: '36px',
                                                        borderRadius: '50%',
                                                        backgroundColor: actionType === 'mutasi' ? 'var(--accent)' : 'var(--bg-input)',
                                                        color: actionType === 'mutasi' ? '#ffffff' : 'var(--accent)',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        marginBottom: '0.35rem'
                                                    }}>
                                                        <RefreshCw size={18} />
                                                    </div>
                                                    <span style={{ fontWeight: '700', fontSize: '0.82rem', color: actionType === 'mutasi' ? 'var(--accent)' : 'var(--text-main)', marginBottom: '2px' }}>
                                                        Pindah Kas/Bank
                                                    </span>
                                                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: '1.2' }}>
                                                        Laci ⟷ Tabungan (Modal Tetap)
                                                    </span>
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* 2. Sub-Form: Jika Memilih "Suntik Modal" */}
                                    {actionType === 'suntik' && bankAccounts.length > 0 && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.875rem 1rem', backgroundColor: 'var(--bg-main)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                                                UANG MODAL DARI BOS DISETOR KE MANA?
                                            </label>
                                            <div style={{
                                                display: 'grid',
                                                gridTemplateColumns: `repeat(${Math.min(1 + bankAccounts.length, 3)}, 1fr)`,
                                                gap: '0.5rem'
                                            }}>
                                                {/* Kas Laci Kasir */}
                                                <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => setCapitalTargetAccountId(kasFisikAccount?.id)}
                                                    style={{
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        alignItems: 'center',
                                                        textAlign: 'center',
                                                        padding: '0.65rem 0.5rem',
                                                        borderRadius: '10px',
                                                        border: String(capitalTargetAccount?.id) === String(kasFisikAccount?.id) ? '2px solid var(--success)' : '1px solid var(--border)',
                                                        backgroundColor: String(capitalTargetAccount?.id) === String(kasFisikAccount?.id) ? 'rgba(34, 197, 94, 0.08)' : 'var(--bg-panel)',
                                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                        opacity: isSubmitting ? 0.65 : 1,
                                                        transition: 'all 0.2s ease'
                                                    }}
                                                >
                                                    <Wallet size={18} style={{ color: 'var(--success)', marginBottom: '4px' }} />
                                                    <span style={{ fontWeight: '700', fontSize: '0.8rem', color: String(capitalTargetAccount?.id) === String(kasFisikAccount?.id) ? 'var(--success)' : 'var(--text-main)' }}>
                                                        Kas Laci Kasir
                                                    </span>
                                                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                        {formatCurrency(kasFisikAccount?.balance || 0)}
                                                    </span>
                                                </button>

                                                {/* Rekening Bank */}
                                                {bankAccounts.map(b => (
                                                    <button
                                                        key={b.id}
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => setCapitalTargetAccountId(b.id)}
                                                        style={{
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            alignItems: 'center',
                                                            textAlign: 'center',
                                                            padding: '0.65rem 0.5rem',
                                                            borderRadius: '10px',
                                                            border: String(capitalTargetAccount?.id) === String(b.id) ? '2px solid var(--success)' : '1px solid var(--border)',
                                                            backgroundColor: String(capitalTargetAccount?.id) === String(b.id) ? 'rgba(34, 197, 94, 0.08)' : 'var(--bg-panel)',
                                                            cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                            opacity: isSubmitting ? 0.65 : 1,
                                                            transition: 'all 0.2s ease'
                                                        }}
                                                    >
                                                        <Building2 size={18} style={{ color: 'var(--accent)', marginBottom: '4px' }} />
                                                        <span style={{ fontWeight: '700', fontSize: '0.8rem', color: String(capitalTargetAccount?.id) === String(b.id) ? 'var(--success)' : 'var(--text-main)' }}>
                                                            {b.name}
                                                        </span>
                                                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                            {formatCurrency(b.balance || 0)}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* 2. Sub-Form: Jika Memilih "Tarik Modal (Prive)" */}
                                    {actionType === 'tarik' && bankAccounts.length > 0 && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.875rem 1rem', backgroundColor: 'var(--bg-main)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                                                BOS AMBIL UANG TOKO DARI MANA? (PRIVE)
                                            </label>
                                            <div style={{
                                                display: 'grid',
                                                gridTemplateColumns: `repeat(${Math.min(1 + bankAccounts.length, 3)}, 1fr)`,
                                                gap: '0.5rem'
                                            }}>
                                                {/* Kas Laci Kasir */}
                                                <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => setCapitalTargetAccountId(kasFisikAccount?.id)}
                                                    style={{
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        alignItems: 'center',
                                                        textAlign: 'center',
                                                        padding: '0.65rem 0.5rem',
                                                        borderRadius: '10px',
                                                        border: String(capitalTargetAccount?.id) === String(kasFisikAccount?.id) ? '2px solid var(--danger)' : '1px solid var(--border)',
                                                        backgroundColor: String(capitalTargetAccount?.id) === String(kasFisikAccount?.id) ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-panel)',
                                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                        opacity: isSubmitting ? 0.65 : 1,
                                                        transition: 'all 0.2s ease'
                                                    }}
                                                >
                                                    <Wallet size={18} style={{ color: 'var(--danger)', marginBottom: '4px' }} />
                                                    <span style={{ fontWeight: '700', fontSize: '0.8rem', color: String(capitalTargetAccount?.id) === String(kasFisikAccount?.id) ? 'var(--danger)' : 'var(--text-main)' }}>
                                                        Kas Laci Kasir
                                                    </span>
                                                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                        {formatCurrency(kasFisikAccount?.balance || 0)}
                                                    </span>
                                                </button>

                                                {/* Rekening Bank */}
                                                {bankAccounts.map(b => (
                                                    <button
                                                        key={b.id}
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => setCapitalTargetAccountId(b.id)}
                                                        style={{
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            alignItems: 'center',
                                                            textAlign: 'center',
                                                            padding: '0.65rem 0.5rem',
                                                            borderRadius: '10px',
                                                            border: String(capitalTargetAccount?.id) === String(b.id) ? '2px solid var(--danger)' : '1px solid var(--border)',
                                                            backgroundColor: String(capitalTargetAccount?.id) === String(b.id) ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-panel)',
                                                            cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                            opacity: isSubmitting ? 0.65 : 1,
                                                            transition: 'all 0.2s ease'
                                                        }}
                                                    >
                                                        <Building2 size={18} style={{ color: 'var(--danger)', marginBottom: '4px' }} />
                                                        <span style={{ fontWeight: '700', fontSize: '0.8rem', color: String(capitalTargetAccount?.id) === String(b.id) ? 'var(--danger)' : 'var(--text-main)' }}>
                                                            {b.name}
                                                        </span>
                                                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                            {formatCurrency(b.balance || 0)}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* 2. Sub-Form: Jika Memilih "Pindah Kas / Bank" */}
                                    {actionType === 'mutasi' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '1rem', backgroundColor: 'var(--bg-main)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                            
                                            {/* Pilihan Arah Mutasi yang Super Jelas & Anti-Bingung */}
                                            <div>
                                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>
                                                    PILIH ARAH PERPINDAHAN UANG TOKO:
                                                </label>
                                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                                                    
                                                    {/* Opsi A: Setor Kas Laci ke Bank */}
                                                    <button
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => setMutasiDirection('kas_to_bank')}
                                                        style={{
                                                            textAlign: 'left',
                                                            padding: '0.85rem 0.75rem',
                                                            borderRadius: '10px',
                                                            border: mutasiDirection === 'kas_to_bank' ? '2px solid var(--accent)' : '1px solid var(--border)',
                                                            backgroundColor: mutasiDirection === 'kas_to_bank' ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-panel)',
                                                            cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                            opacity: isSubmitting ? 0.65 : 1,
                                                            transition: 'all 0.2s ease'
                                                        }}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                                                            <ArrowUp size={15} style={{ color: 'var(--accent)' }} />
                                                            <span style={{ fontWeight: '700', fontSize: '0.82rem', color: mutasiDirection === 'kas_to_bank' ? 'var(--accent)' : 'var(--text-main)' }}>
                                                                Setor Laci ke Bank
                                                            </span>
                                                        </div>
                                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: '1.3' }}>
                                                            Bawa uang kas laci untuk ditabung ke rekening bank toko.
                                                        </div>
                                                        <div style={{ fontSize: '0.68rem', fontWeight: '600', color: 'var(--text-muted)', marginTop: '6px', paddingTop: '4px', borderTop: '1px dashed var(--border)' }}>
                                                            Dari: Laci ({formatCurrency(kasBalance)})
                                                        </div>
                                                    </button>

                                                    {/* Opsi B: Ambil Bank untuk Kasir Laci */}
                                                    <button
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => setMutasiDirection('bank_to_kas')}
                                                        style={{
                                                            textAlign: 'left',
                                                            padding: '0.85rem 0.75rem',
                                                            borderRadius: '10px',
                                                            border: mutasiDirection === 'bank_to_kas' ? '2px solid var(--accent)' : '1px solid var(--border)',
                                                            backgroundColor: mutasiDirection === 'bank_to_kas' ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-panel)',
                                                            cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                            opacity: isSubmitting ? 0.65 : 1,
                                                            transition: 'all 0.2s ease'
                                                        }}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                                                            <ArrowDown size={15} style={{ color: 'var(--accent)' }} />
                                                            <span style={{ fontWeight: '700', fontSize: '0.82rem', color: mutasiDirection === 'bank_to_kas' ? 'var(--accent)' : 'var(--text-main)' }}>
                                                                Tarik Bank ke Laci
                                                            </span>
                                                        </div>
                                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: '1.3' }}>
                                                            Ambil uang di ATM bank toko untuk modal kembalian kasir.
                                                        </div>
                                                        <div style={{ fontSize: '0.68rem', fontWeight: '600', color: (activeBank?.balance || 0) <= 0 ? 'var(--danger)' : 'var(--text-muted)', marginTop: '6px', paddingTop: '4px', borderTop: '1px dashed var(--border)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                            {(activeBank?.balance || 0) <= 0 ? (
                                                                <>
                                                                    <AlertTriangle size={12} style={{ flexShrink: 0 }} />
                                                                    <span>Saldo Bank Rp 0 (Kosong)</span>
                                                                </>
                                                            ) : `Dari: Bank (${formatCurrency(activeBank?.balance || 0)})`}
                                                        </div>
                                                    </button>

                                                </div>
                                            </div>

                                            {/* Dropdown Pemilihan Bank jika Rekening Bank Toko > 1 */}
                                            {bankAccounts.length > 1 && (
                                                <div>
                                                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '600', marginBottom: '0.4rem', color: 'var(--text-muted)' }}>
                                                        Rekening Bank Toko yang Terkait:
                                                    </label>
                                                    <CustomSelect
                                                        disabled={isSubmitting}
                                                        value={selectedBankId}
                                                        onChange={(e) => handleBankChange(e.target.value)}
                                                        options={bankAccounts.map(b => ({
                                                            value: b.id,
                                                            label: `${b.name} (Saldo: ${formatCurrency(b.balance || 0)})`,
                                                            sublabel: b.code
                                                        }))}
                                                    />
                                                </div>
                                            )}

                                        </div>
                                    )}

                                    {isCash1101OutflowLocked && (
                                        <Cash1101LockBanner message={cash1101LockMessage} />
                                    )}

                                    {/* 3. Input Nominal Transaksi & Quick Chips */}
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                                            <label style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-main)' }}>
                                                Nominal Uang (Rp) <span style={{ color: 'var(--danger)' }}>*</span>
                                            </label>
                                            {sourceBalance > 0 && (
                                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                    Tersedia di {sourceAccountName}: <strong>{formatCurrency(sourceBalance)}</strong>
                                                </span>
                                            )}
                                        </div>

                                        <CurrencyInput
                                            required
                                            disabled={isSubmitting}
                                            value={amount}
                                            onChange={(val) => setAmount(val)}
                                            placeholder="Contoh: 100000"
                                        />

                                        {/* Quick Amount Chips */}
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                                            {[50000, 100000, 500000].map(val => (
                                                <button
                                                    key={val}
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => setAmount(String(val))}
                                                    style={{
                                                        padding: '4px 10px',
                                                        borderRadius: '8px',
                                                        fontSize: '0.72rem',
                                                        fontWeight: '600',
                                                        backgroundColor: 'var(--bg-main)',
                                                        border: '1px solid var(--border)',
                                                        color: 'var(--text-main)',
                                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                        opacity: isSubmitting ? 0.6 : 1,
                                                        transition: 'all 0.15s ease'
                                                    }}
                                                >
                                                    +{formatCurrency(val)}
                                                </button>
                                            ))}
                                            {maxQuickAmount > 0 && (
                                                <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => setAmount(String(maxQuickAmount))}
                                                    style={{
                                                        padding: '4px 10px',
                                                        borderRadius: '8px',
                                                        fontSize: '0.72rem',
                                                        fontWeight: '700',
                                                        backgroundColor: 'rgba(59, 130, 246, 0.1)',
                                                        border: '1px solid rgba(59, 130, 246, 0.3)',
                                                        color: 'var(--accent)',
                                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                                        opacity: isSubmitting ? 0.6 : 1,
                                                        transition: 'all 0.15s ease'
                                                    }}
                                                >
                                                    Semua Saldo Tersedia ({formatCurrency(maxQuickAmount)})
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* 4. Visual Flow & Simulasi Dampak Saldo Real-Time */}
                                    <div style={{
                                        padding: '14px 16px',
                                        borderRadius: '12px',
                                        backgroundColor: actionType === 'suntik' ? 'rgba(34, 197, 94, 0.05)' : actionType === 'tarik' ? 'rgba(239, 68, 68, 0.05)' : 'rgba(59, 130, 246, 0.05)',
                                        border: `1px solid ${actionType === 'suntik' ? 'rgba(34, 197, 94, 0.25)' : actionType === 'tarik' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(59, 130, 246, 0.25)'}`
                                    }}>
                                        {/* Flow Diagram Bar */}
                                        <div style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            marginBottom: '10px',
                                            paddingBottom: '8px',
                                            borderBottom: '1px dashed var(--border)'
                                        }}>
                                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                <span>Alur:</span>
                                                <strong style={{ color: 'var(--text-main)' }}>{sourceAccountName}</strong>
                                                <ArrowRight size={13} />
                                                <strong style={{ color: 'var(--text-main)' }}>{destAccountName}</strong>
                                            </div>
                                            <span style={{
                                                fontSize: '0.72rem',
                                                fontWeight: '700',
                                                padding: '3px 8px',
                                                borderRadius: '8px',
                                                color: modalImpactBadgeColor,
                                                backgroundColor: modalImpactBadgeBg,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '4px'
                                            }}>
                                                {actionType === 'mutasi' && <ShieldCheck size={12} />}
                                                <span>{modalImpactBadge}</span>
                                            </span>
                                        </div>

                                        {/* Ending Balance Simulation */}
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem' }}>
                                            {actionType === 'mutasi' ? (
                                                <>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                        <span style={{ color: 'var(--text-muted)' }}>Saldo {sourceAccountName} (Sumber):</span>
                                                        <span className="tabular-nums">
                                                            {formatCurrency(sourceBalance)}
                                                            {amountNumber > 0 && (
                                                                <strong style={{ color: 'var(--danger)' }}> → {formatCurrency(Math.max(0, sourceBalance - amountNumber))}</strong>
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                        <span style={{ color: 'var(--text-muted)' }}>Saldo {destAccountName} (Tujuan):</span>
                                                        <span className="tabular-nums">
                                                            {formatCurrency(destBalance)}
                                                            {amountNumber > 0 && (
                                                                <strong style={{ color: 'var(--success)' }}> → {formatCurrency(destBalance + amountNumber)}</strong>
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                            <Landmark size={13} />
                                                            <span>Modal Pemilik Toko:</span>
                                                        </span>
                                                        <span className="tabular-nums" style={{ fontWeight: '700', color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                            <span>{formatCurrency(modalBalance)}</span>
                                                            <ShieldCheck size={13} />
                                                            <span>(TETAP TIDAK BERUBAH)</span>
                                                        </span>
                                                    </div>
                                                </>
                                            ) : actionType === 'suntik' ? (
                                                <>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                        <span style={{ color: 'var(--text-muted)' }}>Saldo {destAccountName}:</span>
                                                        <span className="tabular-nums">
                                                            {formatCurrency(destBalance)}
                                                            {amountNumber > 0 && (
                                                                <strong style={{ color: 'var(--success)' }}> → {formatCurrency(destBalance + amountNumber)}</strong>
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                            <Landmark size={13} />
                                                            <span>Modal Pemilik Usaha:</span>
                                                        </span>
                                                        <span className="tabular-nums">
                                                            {formatCurrency(modalBalance)}
                                                            {amountNumber > 0 && (
                                                                <strong style={{ color: 'var(--success)' }}> → {formatCurrency(modalBalance + amountNumber)}</strong>
                                                            )}
                                                        </span>
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                        <span style={{ color: 'var(--text-muted)' }}>Saldo {sourceAccountName}:</span>
                                                        <span className="tabular-nums">
                                                            {formatCurrency(sourceBalance)}
                                                            {amountNumber > 0 && (
                                                                <strong style={{ color: 'var(--danger)' }}> → {formatCurrency(Math.max(0, sourceBalance - amountNumber))}</strong>
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                            <Landmark size={13} />
                                                            <span>Modal Pemilik Usaha:</span>
                                                        </span>
                                                        <span className="tabular-nums">
                                                            {formatCurrency(modalBalance)}
                                                            {amountNumber > 0 && (
                                                                <strong style={{ color: 'var(--danger)' }}> → {formatCurrency(Math.max(0, modalBalance - amountNumber))}</strong>
                                                            )}
                                                        </span>
                                                    </div>
                                                </>
                                            )}
                                        </div>

                                        {/* Explanatory Layman Note */}
                                        <div style={{
                                            fontSize: '0.72rem',
                                            color: 'var(--text-muted)',
                                            marginTop: '8px',
                                            paddingTop: '6px',
                                            borderTop: '1px dashed var(--border)',
                                            lineHeight: '1.4',
                                            display: 'flex',
                                            alignItems: 'flex-start',
                                            gap: '6px'
                                        }}>
                                            <Info size={13} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--accent)' }} />
                                            <span>{modalImpactText}</span>
                                        </div>

                                        {/* Validation Warning Alert */}
                                        {actionType === 'mutasi' && amountNumber > sourceBalance && (
                                            <div style={{ fontSize: '0.72rem', color: 'var(--danger)', marginTop: '6px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                                                <span>Saldo {sourceAccountName} tidak mencukupi untuk dipindahkan (Tersedia: {formatCurrency(sourceBalance)})!</span>
                                            </div>
                                        )}
                                        {actionType === 'tarik' && amountNumber > sourceBalance && (
                                            <div style={{ fontSize: '0.72rem', color: 'var(--danger)', marginTop: '6px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                                                <span>Nominal melebihi saldo {sourceAccountName} yang tersedia ({formatCurrency(sourceBalance)})!</span>
                                            </div>
                                        )}
                                        {actionType === 'tarik' && amountNumber > modalBalance && (
                                            <div style={{ fontSize: '0.72rem', color: 'var(--danger)', marginTop: '4px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                                                <span>Nominal melebihi total modal pemilik yang tercatat di toko ({formatCurrency(modalBalance)})!</span>
                                            </div>
                                        )}
                                        {isOverMaxAmount && (
                                            <div style={{ fontSize: '0.72rem', color: 'var(--danger)', marginTop: '4px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                                                <span>Nominal melebihi batas maksimal yang diizinkan (Rp 999.999.999.999)!</span>
                                            </div>
                                        )}
                                    </div>

                                    {/* 5. Catatan / Keterangan */}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.4rem', color: 'var(--text-muted)' }}>
                                            Keterangan (Opsional)
                                        </label>
                                        <textarea
                                            disabled={isSubmitting}
                                            value={description}
                                            onChange={(e) => setDescription(e.target.value)}
                                            className="premium-input"
                                            style={{
                                                width: '100%',
                                                padding: '0.75rem 1rem',
                                                borderRadius: '12px',
                                                backgroundColor: 'var(--bg-input)',
                                                color: 'var(--text-main)',
                                                border: '1px solid var(--border)',
                                                outline: 'none',
                                                resize: 'none',
                                                height: '65px',
                                                fontSize: '0.82rem'
                                            }}
                                            placeholder={
                                                actionType === 'suntik'
                                                    ? 'Contoh: Tambahan modal kasir dari Bos'
                                                    : actionType === 'tarik'
                                                    ? 'Contoh: Keperluan pribadi pemilik toko'
                                                    : mutasiDirection === 'bank_to_kas'
                                                    ? 'Contoh: Tarik saldo tabungan ATM untuk modal kembalian'
                                                    : 'Contoh: Setor uang fisik laci kasir ke rekening bank'
                                            }
                                        ></textarea>
                                    </div>

                                </div>

                                {/* Pinned Sticky Modal Footer */}
                                <div style={{
                                    display: 'flex',
                                    gap: '0.75rem',
                                    justifyContent: 'flex-end',
                                    padding: '1rem 1.5rem',
                                    borderTop: '1px solid var(--border)',
                                    backgroundColor: 'var(--bg-panel)',
                                    flexShrink: 0
                                }}>
                                    <button
                                        type="button"
                                        onClick={handleCloseModal}
                                        className="btn-outline hover-bg"
                                        style={{
                                            padding: '0.7rem 1.5rem',
                                            borderRadius: '10px',
                                            fontWeight: '600',
                                            backgroundColor: 'transparent',
                                            border: '1px solid var(--border)',
                                            color: 'var(--text-main)',
                                            cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                            opacity: isSubmitting ? 0.6 : 1
                                        }}
                                        disabled={isSubmitting}
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        className="hover-scale"
                                        style={{
                                            padding: '0.7rem 1.75rem',
                                            borderRadius: '10px',
                                            fontWeight: '700',
                                            backgroundColor: 'var(--accent)',
                                            color: '#ffffff',
                                            border: 'none',
                                            cursor: isSubmitDisabled ? 'not-allowed' : 'pointer',
                                            opacity: isSubmitDisabled ? 0.6 : 1,
                                            boxShadow: '0 4px 12px rgba(59, 130, 246, 0.25)'
                                        }}
                                        disabled={isSubmitDisabled}
                                    >
                                        <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Transaksi'}</span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
};

export default CapitalDeposits;

