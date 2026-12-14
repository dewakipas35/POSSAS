import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Pagination from '../../components/Pagination';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import ModalPortal from '../../components/ui/ModalPortal';
import {
    BookOpen, Plus, Search, Edit2, Trash2, FileText, X, Lock, Info,
    Calendar, TrendingUp, TrendingDown, Loader2, Wallet, RotateCcw,
    Landmark, Receipt, Package, Scale, ChevronDown, ChevronUp, Layers,
    HelpCircle, ArrowRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import useOpenCashierSessions from '../../hooks/useOpenCashierSessions';
import Cash1101LockBanner from '../../components/Cash1101LockBanner';
import { getLocalDateString } from '../../utils/date';
import { useSettings } from '../../SettingsContext';

const formatDateTime = (dateString) => {
    if (!dateString) return { datePart: '-', timePart: '' };
    try {
        const safeDateStr = String(dateString).includes(' ') 
            ? String(dateString).replace(' ', 'T') 
            : String(dateString);
        const d = new Date(safeDateStr);
        if (isNaN(d.getTime())) return { datePart: String(dateString), timePart: '' };
        const datePart = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
        const timePart = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        return { datePart, timePart };
    } catch (e) {
        return { datePart: String(dateString), timePart: '' };
    }
};

const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0
    }).format(amount || 0);
};

const Accounts = () => {
    const navigate = useNavigate();
    const { settings } = useSettings();
    const accountsRequestIdRef = useRef(0);
    const ledgerRequestIdRef = useRef(0);
    const taxModalRequestIdRef = useRef(0);
    const [accounts, setAccounts] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeTab, setActiveTab] = useState('all'); // 'all', 'cash_bank', 'inventory', 'liabilities', 'equity', 'income_expense'
    const [showDateFilter, setShowDateFilter] = useState(false);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [dismissedNegativeHint, setDismissedNegativeHint] = useState(false);

    // State untuk Modal Histori / Mutasi Saldo Akun
    const [selectedAccountLedger, setSelectedAccountLedger] = useState(null);
    const [isLedgerOpen, setIsLedgerOpen] = useState(false);
    const [ledgerData, setLedgerData] = useState(null);
    const [isLedgerLoading, setIsLedgerLoading] = useState(false);
    const [ledgerSearch, setLedgerSearch] = useState('');
    const [ledgerStartDate, setLedgerStartDate] = useState('');
    const [ledgerEndDate, setLedgerEndDate] = useState('');
    const [ledgerPage, setLedgerPage] = useState(1);

    // Tax Payment Modal State (Penyetoran PPN 2102)
    const [isTaxModalOpen, setIsTaxModalOpen] = useState(false);
    const [taxTargetAccount, setTaxTargetAccount] = useState(null);
    const [taxCashAccounts, setTaxCashAccounts] = useState([]);
    const [taxAmount, setTaxAmount] = useState('');
    const [taxAccountId, setTaxAccountId] = useState('');
    const [taxDate, setTaxDate] = useState(() => getLocalDateString());
    const [taxReferenceNo, setTaxReferenceNo] = useState('');
    const [taxNotes, setTaxNotes] = useState('');
    const [isTaxSubmitting, setIsTaxSubmitting] = useState(false);
    const { openSessionsCount, hasOpenSession, refreshOpenSessions } = useOpenCashierSessions();
    const availableTaxCashAccounts = taxCashAccounts.length > 0
        ? taxCashAccounts
        : accounts.filter(acc => Boolean(acc.is_cash_account));
    const selectedTaxCashAccount = availableTaxCashAccounts.find(acc => String(acc.id) === String(taxAccountId));
    const isTaxCash1101OutflowLocked = hasOpenSession && String(selectedTaxCashAccount?.code) === '1101';
    const taxCash1101LockMessage = `🔒 Ada ${openSessionsCount} sesi kasir sedang aktif — penyetoran pajak dari Kas Fisik (1101) dikunci sampai seluruh sesi kasir ditutup (atau pilih rekening Bank).`;
    
    const [formData, setFormData] = useState({
        id: null,
        name: '',
        type: 'Aset',
        code: ''
    });

    const accountTypes = [
        { value: 'Aset', label: 'Harta / Kas' },
        { value: 'Liabilitas', label: 'Hutang' },
        { value: 'Ekuitas', label: 'Modal' },
        { value: 'Pendapatan', label: 'Pemasukan' },
        { value: 'Biaya', label: 'Pengeluaran' }
    ];

    const typeLabels = {
        'Aset': 'Harta / Kas',
        'Liabilitas': 'Hutang',
        'Ekuitas': 'Modal',
        'Pendapatan': 'Pemasukan',
        'Biaya': 'Pengeluaran'
    };

    const accountDescriptions = {
        '1101': 'Menyimpan uang kas berjalan. Bertambah saat ada penjualan/setoran modal, berkurang saat pengeluaran/retur.',
        '1103': 'Nilai modal dari persediaan barang jadi/produk di toko. Bertambah saat produksi, berkurang saat terjual.',
        '2101': 'Kewajiban atau tagihan dari supplier yang belum dibayar lunas.',
        '2102': 'Pajak PPN dari pelanggan yang nantinya harus disetorkan ke negara.',
        '3101': 'Modal disetor pemilik dikurangi penarikan pribadi (prive). Jika minus, total penarikan melebihi modal & laba bersih.',
        '3102': 'Akumulasi keuntungan bersih bisnis yang ditahan/belum ditarik pemilik.',
        '4101': 'Omzet kotor dari penjualan ke pelanggan, sebelum dikurangi modal/HPP.',
        '4102': 'Pendapatan tambahan dari sumber lain di luar penjualan produk utama.',
        '5101': 'Harga Pokok Penjualan (HPP). Merupakan nilai modal asli dari produk yang laku terjual.',
        '5102': 'Seluruh biaya yang dikeluarkan selama proses produksi barang.',
        '5103': 'Total nilai diskon atau voucher promo yang Anda berikan kepada pelanggan.'
    };

    const fetchAccounts = async (silent = false) => {
        if (startDate && endDate && startDate > endDate) return;
        const reqId = ++accountsRequestIdRef.current;
        if (!silent) setIsLoading(true);
        try {
            const params = {};
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;
            const response = await api.get('/accounts', { params });
            if (reqId !== accountsRequestIdRef.current) return;
            setAccounts(response.data.data || response.data);
        } catch (error) {
            if (reqId !== accountsRequestIdRef.current) return;
            if (!silent) toast.error('Gagal mengambil data akun');
            console.error('Error fetching accounts:', error);
        } finally {
            if (!silent && reqId === accountsRequestIdRef.current) setIsLoading(false);
        }
    };

    const fetchLedger = async (account, page = 1, search = '', start = '', end = '') => {
        if (!account) return;
        if (start && end && start > end) {
            toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
            return;
        }
        const reqId = ++ledgerRequestIdRef.current;
        setIsLedgerLoading(true);
        try {
            const params = { page, _t: Date.now() };
            if (search) params.search = search;
            if (start) params.start_date = start;
            if (end) params.end_date = end;
            const res = await api.get(`/accounts/${account.id}/transactions`, { params });
            if (reqId !== ledgerRequestIdRef.current) return;
            setLedgerData(res.data);
            if (res.data?.account) {
                setSelectedAccountLedger((prev) =>
                    prev && String(prev.id) === String(account.id)
                        ? { ...prev, ...res.data.account }
                        : prev
                );
            }
            setLedgerPage(page);
        } catch (error) {
            if (reqId !== ledgerRequestIdRef.current) return;
            toast.error('Gagal mengambil histori transaksi akun');
            console.error('Error fetching ledger:', error);
        } finally {
            if (reqId === ledgerRequestIdRef.current) setIsLedgerLoading(false);
        }
    };

    const handleOpenLedger = (account) => {
        setSelectedAccountLedger(account);
        setLedgerData(null);
        setLedgerSearch('');
        setLedgerStartDate('');
        setLedgerEndDate('');
        setLedgerPage(1);
        setIsLedgerOpen(true);
        fetchLedger(account, 1, '', '', '');
    };

    const handleCloseTaxModal = () => {
        if (isTaxSubmitting) return;
        taxModalRequestIdRef.current += 1;
        setIsTaxModalOpen(false);
    };

    const handleOpenTaxModal = async (account) => {
        const reqId = ++taxModalRequestIdRef.current;
        const isLedgerUnfiltered =
            !ledgerStartDate &&
            !ledgerEndDate &&
            ledgerData?.account &&
            String(ledgerData.account.id) === String(account?.id);
        const fallbackBalance = isLedgerUnfiltered
            ? Number(ledgerData.account.balance) || 0
            : Number(account?.balance) || 0;
        const initialTarget = account ? { ...account, balance: fallbackBalance } : null;

        setTaxTargetAccount(initialTarget);
        setTaxAmount(fallbackBalance > 0 ? fallbackBalance : '');
        setTaxDate(getLocalDateString());
        setTaxReferenceNo('');
        setTaxNotes('Penyetoran PPN ke Kas Negara');

        const fallbackCashAccounts = accounts.filter(acc => Boolean(acc.is_cash_account));
        setTaxCashAccounts(fallbackCashAccounts);
        const firstCash = fallbackCashAccounts.find(acc => String(acc.code) === '1101') || fallbackCashAccounts[0];
        setTaxAccountId(firstCash ? firstCash.id : '');
        refreshOpenSessions();
        setIsTaxModalOpen(true);

        try {
            const res = await api.get('/tax-payments');
            if (reqId !== taxModalRequestIdRef.current) return;
            const freshUnpaid = Number(res.data?.summary?.unpaid_tax_balance);
            if (Number.isFinite(freshUnpaid)) {
                setTaxTargetAccount((prev) => (prev ? { ...prev, balance: freshUnpaid } : prev));
                setTaxAmount(freshUnpaid > 0 ? freshUnpaid : '');
            }
            if (Array.isArray(res.data?.cash_accounts) && res.data.cash_accounts.length > 0) {
                const freshCash = res.data.cash_accounts.filter(acc => String(acc.code) !== '1103');
                setTaxCashAccounts(freshCash);
                const freshFirstCash = freshCash.find(acc => String(acc.code) === '1101') || freshCash[0];
                setTaxAccountId((prev) => {
                    if (prev && freshCash.some(acc => String(acc.id) === String(prev))) return prev;
                    return freshFirstCash ? freshFirstCash.id : '';
                });
            }
        } catch (error) {
            console.error('Error fetching fresh tax balance:', error);
        }
    };

    const handleTaxSubmit = async (e) => {
        e.preventDefault();
        if (isTaxSubmitting) return;
        const numAmount = Number(taxAmount);
        if (!Number.isFinite(numAmount) || numAmount < 1) {
            return toast.error('Masukkan nominal penyetoran yang valid (minimal Rp 1)');
        }
        if (numAmount > 999999999999) {
            return toast.error('Nominal penyetoran melebihi batas maksimal yang diizinkan');
        }
        if (!taxAccountId) {
            return toast.error('Pilih akun pembayaran (Kas / Bank)');
        }
        if (taxTargetAccount && numAmount > (Number(taxTargetAccount.balance) || 0)) {
            return toast.error(`Nominal melebihi saldo kewajiban PPN (${formatCurrency(taxTargetAccount.balance)})`);
        }

        const availableCashAccounts = taxCashAccounts.length > 0
            ? taxCashAccounts
            : accounts.filter(acc => Boolean(acc.is_cash_account));
        const selectedCashAccount = availableCashAccounts.find(acc => String(acc.id) === String(taxAccountId));
        if (hasOpenSession && String(selectedCashAccount?.code) === '1101') {
            return toast.error(taxCash1101LockMessage);
        }
        if (selectedCashAccount && numAmount > (Number(selectedCashAccount.balance) || 0)) {
            return toast.error(`Saldo ${selectedCashAccount.name} (${formatCurrency(selectedCashAccount.balance)}) tidak mencukupi`);
        }

        const trimmedRef = String(taxReferenceNo || '').trim();
        const trimmedNotes = String(taxNotes || '').trim();
        if (trimmedRef.length > 100) {
            return toast.error('No. Bukti / NTPN maksimal 100 karakter');
        }
        if (trimmedNotes.length > 255) {
            return toast.error('Keterangan / Catatan maksimal 255 karakter');
        }

        setIsTaxSubmitting(true);
        try {
            const res = await api.post('/tax-payments', {
                amount: numAmount,
                account_id: taxAccountId,
                date: taxDate,
                reference_no: trimmedRef,
                notes: trimmedNotes,
            });
            toast.success(res.data?.message || 'Penyetoran PPN berhasil dibukukan');
            taxModalRequestIdRef.current += 1;
            setIsTaxModalOpen(false);
            fetchAccounts(true);
            if (isLedgerOpen && selectedAccountLedger?.code === '2102') {
                fetchLedger(selectedAccountLedger, ledgerPage, ledgerSearch, ledgerStartDate, ledgerEndDate);
            }
        } catch (error) {
            console.error('Error submitting tax payment:', error);
            const msg = error.response?.data?.message || error.response?.data?.errors?.amount?.[0] || 'Gagal memproses penyetoran pajak';
            toast.error(msg);
        } finally {
            setIsTaxSubmitting(false);
        }
    };

    useEffect(() => {
        if (startDate && endDate && startDate > endDate) {
            toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
            return;
        }
        fetchAccounts();
    }, [startDate, endDate]);

    useAutoRefresh(fetchAccounts, 15000);

    const handleOpenModal = (account = null) => {
        if (account) {
            setFormData({
                id: account.id,
                code: account.code,
                name: account.name,
                type: account.type,
                is_cash_account: Boolean(account.is_cash_account),
            });
        } else {
            setFormData({
                id: null,
                code: '',
                name: '',
                type: 'Aset',
                is_cash_account: true,
            });
        }
        setIsModalOpen(true);
    };

    const resetAndCloseModal = () => {
        setIsModalOpen(false);
        setFormData({ id: null, code: '', name: '', type: 'Aset', is_cash_account: true });
    };

    const handleCloseModal = () => {
        if (isSubmitting) return;
        resetAndCloseModal();
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        const trimmedName = String(formData.name || '').trim();
        if (!trimmedName) {
            return toast.error('Nama akun wajib diisi');
        }
        if (trimmedName.length > 255) {
            return toast.error('Nama akun maksimal 255 karakter');
        }

        const trimmedCode = String(formData.code || '').trim();
        if (formData.id) {
            if (!trimmedCode) {
                return toast.error('Kode akun wajib diisi');
            }
            if (trimmedCode.length > 50) {
                return toast.error('Kode akun maksimal 50 karakter');
            }
        }

        setIsSubmitting(true);
        try {
            const normalizedPayload = {
                ...formData,
                name: trimmedName,
                code: trimmedCode,
                is_cash_account:
                    formData.type === 'Aset' && trimmedCode !== '1103'
                        ? Boolean(formData.is_cash_account)
                        : false,
            };
            if (formData.id) {
                await api.put(`/accounts/${formData.id}`, normalizedPayload);
                toast.success('Akun berhasil diperbarui');
            } else {
                await api.post('/accounts', normalizedPayload);
                toast.success('Akun berhasil ditambahkan');
            }
            fetchAccounts();
            resetAndCloseModal();
        } catch (error) {
            const errorMsg = error.response?.data?.message || (formData.id ? 'Gagal memperbarui akun' : 'Gagal menambahkan akun');
            toast.error(errorMsg);
            console.error('Submit error:', error.response?.data || error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = (account) => {
        setDeleteTarget(account);
    };

    const confirmDelete = async () => {
        if (!deleteTarget || isDeleting) return;
        setIsDeleting(true);
        try {
            await api.delete(`/accounts/${deleteTarget.id}`);
            toast.success('Akun berhasil dihapus');
            setDeleteTarget(null);
            fetchAccounts();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Gagal menghapus akun');
            setDeleteTarget(null);
        } finally {
            setIsDeleting(false);
        }
    };

    const taxRateLabel =
        settings?.tax_rate_percent !== undefined && settings?.tax_rate_percent !== ''
            ? `PPN ${settings.tax_rate_percent}%`
            : 'PPN';

    const accountSubtitles = {
        '1101': 'Uang kas fisik (kertas & koin) yang ada di mesin/laci kasir toko',
        '1102': 'Rekening penampung transfer bank / pembayaran non-tunai',
        '1103': 'Total nilai modal persediaan barang dagang di toko & gudang',
        '2101': 'Tagihan pembelian barang/bahan dari supplier yang belum lunas',
        '2102': `Titipan pajak ${taxRateLabel} dari pembeli kasir (wajib disetor ke DJP)`,
        '3101': 'Modal disetor dikurangi penarikan pribadi (prive) pemilik. Minus = penarikan melebihi modal & laba',
        '3102': 'Akumulasi laba bersih penjualan yang belum ditarik pemilik',
        '4101': 'Omzet kotor dari transaksi penjualan produk ke pelanggan',
        '4102': 'Pendapatan tambahan di luar transaksi penjualan produk utama',
        '5101': 'Harga Pokok Penjualan (HPP) - modal dasar produk yang terjual',
        '5102': 'Biaya operasional toko (listrik, gaji karyawan, sewa, perlengkapan)',
        '5103': 'Total potongan harga atau voucher promo yang diberikan ke pelanggan'
    };

    const cashBankAccounts = accounts.filter(acc => Boolean(acc.is_cash_account));
    const inventoryAccounts = accounts.filter(acc => String(acc.code) === '1103');
    const liabilityAccounts = accounts.filter(acc => acc.type === 'Liabilitas');
    const equityAccounts = accounts.filter(acc => acc.type === 'Ekuitas');
    const incomeExpenseAccounts = accounts.filter(acc => acc.type === 'Pendapatan' || acc.type === 'Biaya');

    const totalCashBank = cashBankAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);
    const totalInventory = inventoryAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);
    const totalLiabilities = liabilityAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);
    const totalEquity = equityAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);
    const equity3101Account = accounts.find(acc => String(acc.code) === '3101');
    const equity3101Balance = equity3101Account
        ? (Number(equity3101Account.calculated_balance !== undefined ? equity3101Account.calculated_balance : equity3101Account.balance) || 0)
        : 0;

    const filteredAccounts = accounts.filter(acc => {
        // 1. Filter Tab Kategori
        if (activeTab === 'cash_bank' && !Boolean(acc.is_cash_account)) return false;
        if (activeTab === 'inventory' && String(acc.code) !== '1103') return false;
        if (activeTab === 'liabilities' && acc.type !== 'Liabilitas') return false;
        if (activeTab === 'equity' && acc.type !== 'Ekuitas') return false;
        if (activeTab === 'income_expense' && acc.type !== 'Pendapatan' && acc.type !== 'Biaya') return false;

        // 2. Filter Pencarian Teks
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase();
        return (
            acc.name?.toLowerCase().includes(q) || 
            acc.code?.toLowerCase().includes(q) ||
            (typeLabels[acc.type] || acc.type)?.toLowerCase().includes(q) ||
            (accountSubtitles[acc.code] || '').toLowerCase().includes(q)
        );
    });

    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / itemsPerPage));

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedData = filteredAccounts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    const handleResetDateFilter = () => {
        setStartDate('');
        setEndDate('');
        setShowDateFilter(false);
        setCurrentPage(1);
    };

    const renderAccountTypeBadge = (account) => {
        if (String(account.code) === '1103') {
            return <StatusBadge variant="info" icon={Package}>Stok Barang</StatusBadge>;
        }
        if (account.type === 'Aset') {
            return account.is_cash_account
                ? <StatusBadge variant="success" icon={Wallet}>Kas & Bank</StatusBadge>
                : <StatusBadge variant="neutral" icon={Layers}>Aset Non-Kas</StatusBadge>;
        }
        if (account.type === 'Liabilitas') {
            return <StatusBadge variant="warning" icon={Scale}>Hutang / Titipan</StatusBadge>;
        }
        if (account.type === 'Ekuitas') {
            return <StatusBadge variant="purple" icon={Landmark}>Modal Pemilik</StatusBadge>;
        }
        if (account.type === 'Pendapatan') {
            return <StatusBadge variant="info" icon={TrendingUp}>Pemasukan Toko</StatusBadge>;
        }
        if (account.type === 'Biaya') {
            return <StatusBadge variant="danger" icon={Receipt}>Biaya Operasional</StatusBadge>;
        }
        return <StatusBadge variant="neutral">{typeLabels[account.type] || account.type}</StatusBadge>;
    };

    const showChartOfAccountsInfo = () => {
        setIsInfoModalOpen(true);
    };

    const categoryTabs = [
        { id: 'all', label: 'Semua', count: accounts.length, icon: Layers },
        { id: 'cash_bank', label: 'Kas & Bank', count: cashBankAccounts.length, icon: Wallet },
        { id: 'inventory', label: 'Stok Barang', count: inventoryAccounts.length, icon: Package },
        { id: 'liabilities', label: 'Hutang & Pajak', count: liabilityAccounts.length, icon: Scale },
        { id: 'equity', label: 'Modal & Laba', count: equityAccounts.length, icon: Landmark },
        { id: 'income_expense', label: 'Penjualan & Biaya', count: incomeExpenseAccounts.length, icon: TrendingUp },
    ];

    return (
        <div className="animate-fade-in" style={{ color: 'var(--text-main)' }}>
            {/* Header Halaman & Aksi Cepat */}
            <PageHeader
                title="Daftar Kas & Akun"
                description="Pantau posisi uang tunai, rekening bank, nilai stok barang, hutang, dan modal toko Anda secara real-time."
                badge={
                    <button
                        type="button"
                        onClick={showChartOfAccountsInfo}
                        className="btn-icon"
                        style={{ width: '28px', height: '28px', borderRadius: '9999px' }}
                        title="Penjelasan Daftar Kas & Akun"
                        aria-label="Penjelasan Daftar Kas & Akun"
                    >
                        <Info size={14} />
                    </button>
                }
                actions={
                    <>
                        <button
                            type="button"
                            onClick={() => navigate('/superadmin/capital-deposits')}
                            className="btn-outline"
                        >
                            <Wallet size={15} style={{ color: 'var(--accent)' }} />
                            <span>Suntik & Tarik Modal</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/superadmin/tax-payments')}
                            className="btn-outline"
                        >
                            <Landmark size={15} style={{ color: 'var(--success)' }} />
                            <span>Setor Pajak (PPN)</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => handleOpenModal()}
                            className="btn-primary"
                        >
                            <Plus size={15} />
                            <span>Tambah Akun</span>
                        </button>
                    </>
                }
            />

            {/* 4 Kartu Ringkasan Finansial Utama (KPI) */}
            <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
                <button
                    type="button"
                    onClick={() => { setActiveTab('cash_bank'); setCurrentPage(1); }}
                    className="kpi-card"
                    style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: activeTab === 'cash_bank' ? 'var(--success)' : 'var(--border)',
                        boxShadow: activeTab === 'cash_bank' ? '0 0 0 1px var(--success)' : 'var(--shadow-sm)',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Uang Kas & Bank (Cair)</span>
                        <Wallet size={16} style={{ color: 'var(--success)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalCashBank)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Laci kasir & bank ({cashBankAccounts.length} akun)
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => { setActiveTab('inventory'); setCurrentPage(1); }}
                    className="kpi-card"
                    style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: activeTab === 'inventory' ? 'var(--accent)' : 'var(--border)',
                        boxShadow: activeTab === 'inventory' ? '0 0 0 1px var(--accent)' : 'var(--shadow-sm)',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Nilai Stok Barang</span>
                        <Package size={16} style={{ color: 'var(--accent)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalInventory)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Modal di etalase & gudang (1103)
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => { setActiveTab('liabilities'); setCurrentPage(1); }}
                    className="kpi-card"
                    style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: activeTab === 'liabilities' ? 'var(--warning)' : 'var(--border)',
                        boxShadow: activeTab === 'liabilities' ? '0 0 0 1px var(--warning)' : 'var(--shadow-sm)',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Hutang & Titipan PPN</span>
                        <Scale size={16} style={{ color: 'var(--warning)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: totalLiabilities > 0 ? 'var(--warning)' : 'var(--success)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalLiabilities)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        {totalLiabilities > 0 ? 'Kewajiban supplier & DJP' : 'Tidak ada tunggakan'}
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => { setActiveTab('equity'); setCurrentPage(1); }}
                    className="kpi-card"
                    style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: activeTab === 'equity' ? 'var(--purple)' : 'var(--border)',
                        boxShadow: activeTab === 'equity' ? '0 0 0 1px var(--purple)' : 'var(--shadow-sm)',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Modal & Keuntungan</span>
                        <Landmark size={16} style={{ color: 'var(--purple)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--purple)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalEquity)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Modal disetor & laba ditahan
                    </div>
                </button>
            </div>

            {/* Contextual UX Helper: Penjelasan saat Modal Awal Pemilik (3101) minus */}
            {!isLoading && equity3101Account && equity3101Balance < 0 && !dismissedNegativeHint && (
                <div
                    className="animate-fade-in"
                    style={{
                        marginBottom: '1.25rem',
                        padding: '14px 18px',
                        borderRadius: '14px',
                        background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.06) 0%, rgba(245, 158, 11, 0.05) 100%)',
                        border: '1px solid rgba(239, 68, 68, 0.22)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: '14px',
                        flexWrap: 'wrap',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: '1 1 360px', minWidth: 0 }}>
                        <div
                            style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '10px',
                                background: 'rgba(239, 68, 68, 0.12)',
                                border: '1px solid rgba(239, 68, 68, 0.22)',
                                color: 'var(--danger)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                marginTop: '1px',
                            }}
                        >
                            <HelpCircle size={18} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span>Kenapa Modal Awal Pemilik (3101) bertanda minus?</span>
                                <span
                                    className="tabular-nums"
                                    style={{
                                        fontSize: '0.78rem',
                                        fontWeight: 700,
                                        padding: '2px 8px',
                                        borderRadius: '9999px',
                                        background: 'rgba(239, 68, 68, 0.12)',
                                        color: 'var(--danger)',
                                    }}
                                >
                                    {formatCurrency(equity3101Balance)}
                                </span>
                            </div>
                            <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                                Ini <strong style={{ color: 'var(--text-main)' }}>bukan error pembukuan</strong>. Saldo minus berarti total penarikan pribadi (termasuk pencairan saldo QRIS) melebihi modal disetor + laba bersih sebesar{' '}
                                <strong className="tabular-nums" style={{ color: 'var(--danger)' }}>
                                    {formatCurrency(Math.abs(equity3101Balance))}
                                </strong>
                                , misalnya karena ikut mencairkan uang modal barang (HPP) atau titipan PPN.
                            </p>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, alignSelf: 'center' }}>
                        <button
                            type="button"
                            onClick={() => handleOpenLedger(equity3101Account)}
                            className="dt-action-btn primary"
                            style={{ height: '32px', padding: '0 12px', fontSize: '12px' }}
                        >
                            <BookOpen size={13} />
                            <span>Lihat Mutasi 3101</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/superadmin/capital-deposits')}
                            className="dt-action-btn"
                            style={{ height: '32px', padding: '0 12px', fontSize: '12px' }}
                        >
                            <span>Suntik Modal</span>
                            <ArrowRight size={13} />
                        </button>
                        <button
                            type="button"
                            onClick={() => setDismissedNegativeHint(true)}
                            className="dt-action-btn icon-only"
                            style={{ width: '30px', height: '30px' }}
                            title="Sembunyikan penjelasan ini"
                            aria-label="Sembunyikan penjelasan"
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>
            )}

            {/* Tabel Akun & Saldo (tablecn DataTable Card) */}
            <div className="dt-card">
                {/* Toolbar Utama: Search + Filter Kategori + Filter Periode */}
                <div className="dt-toolbar">
                    <div className="dt-toolbar-left" style={{ flex: '1 1 320px' }}>
                        <div className="dt-search">
                            <span className="dt-search-icon"><Search size={14} /></span>
                            <input
                                type="text"
                                placeholder="Cari nama akun, kode, atau keterangan..."
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setCurrentPage(1);
                                }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {categoryTabs.map((tab) => {
                                const TabIcon = tab.icon;
                                const isSelected = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => {
                                            setActiveTab(tab.id);
                                            setCurrentPage(1);
                                        }}
                                        className={`dt-action-btn ${isSelected ? 'primary' : ''}`}
                                        style={{ height: '32px', padding: '0 10px', fontSize: '12px' }}
                                    >
                                        <TabIcon size={13} />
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
                        {(searchQuery || activeTab !== 'all' || startDate || endDate) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setActiveTab('all');
                                    setStartDate('');
                                    setEndDate('');
                                    setShowDateFilter(false);
                                    setCurrentPage(1);
                                }}
                                className="dt-action-btn"
                                style={{ height: '32px' }}
                            >
                                <RotateCcw size={13} />
                                <span>Reset</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowDateFilter(!showDateFilter)}
                            className={`dt-action-btn ${startDate || endDate ? 'primary' : ''}`}
                            style={{ height: '32px' }}
                        >
                            <Calendar size={13} />
                            <span>{startDate && endDate ? `${startDate} s/d ${endDate}` : 'Periode'}</span>
                            {showDateFilter ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                    </div>
                </div>

                {/* Panel Filter Tanggal Opsional */}
                {showDateFilter && (
                    <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div style={{ flex: '1', minWidth: '170px', maxWidth: '220px' }}>
                                <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>Tanggal Mulai</label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                    <DatePicker
                                        selected={startDate ? new Date(`${startDate}T00:00:00`) : null}
                                        onChange={(date) => {
                                            const nextStart = date ? getLocalDateString(date) : '';
                                            if (nextStart && endDate && nextStart > endDate) {
                                                toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
                                                return;
                                            }
                                            setStartDate(nextStart);
                                            setCurrentPage(1);
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={id}
                                        isClearable
                                        placeholderText="Pilih tanggal mulai..."
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                    />
                                </div>
                            </div>

                            <div style={{ flex: '1', minWidth: '170px', maxWidth: '220px' }}>
                                <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>Tanggal Akhir</label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                    <DatePicker
                                        selected={endDate ? new Date(`${endDate}T00:00:00`) : null}
                                        onChange={(date) => {
                                            const nextEnd = date ? getLocalDateString(date) : '';
                                            if (startDate && nextEnd && startDate > nextEnd) {
                                                toast.error('Tanggal Akhir tidak boleh lebih awal dari Tanggal Mulai');
                                                return;
                                            }
                                            setEndDate(nextEnd);
                                            setCurrentPage(1);
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={id}
                                        isClearable
                                        placeholderText="Pilih tanggal akhir..."
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                    />
                                </div>
                            </div>

                            {(startDate || endDate) && (
                                <button type="button" onClick={handleResetDateFilter} className="btn-outline" style={{ minHeight: '36px' }}>
                                    Reset Tanggal
                                </button>
                            )}
                        </div>

                        <div style={{ marginTop: '10px' }}>
                            <DateShortcutButtons
                                startDate={startDate}
                                endDate={endDate}
                                onSelectRange={(start, end) => {
                                    setStartDate(start);
                                    setEndDate(end);
                                    setCurrentPage(1);
                                }}
                            />
                        </div>
                    </div>
                )}

                <div className="dt-table-wrap">
                    <table className="dt-table">
                        <thead>
                            <tr>
                                <th style={{ width: '90px' }}>Kode</th>
                                <th>Nama Akun & Fungsi</th>
                                <th style={{ width: '175px' }}>Kategori Bisnis</th>
                                <th className="dt-num" style={{ width: '170px' }}>Saldo Saat Ini</th>
                                <th className="text-right" style={{ width: '170px' }}>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <TableSkeleton rows={8} cols={5} />
                            ) : paginatedData.length > 0 ? (
                                paginatedData.map((account) => {
                                    const currentBal = Number(account.calculated_balance !== undefined ? account.calculated_balance : account.balance) || 0;
                                    const subtitle = accountSubtitles[account.code] || account.description || 'Akun pembukuan operasional toko';
                                    const balClass =
                                        currentBal < 0
                                            ? 'dt-num dt-num-neg'
                                            : currentBal === 0
                                            ? 'dt-num dt-num-muted'
                                            : account.type === 'Aset' && String(account.code) !== '1103'
                                            ? 'dt-num dt-num-pos'
                                            : 'dt-num';

                                    return (
                                        <tr
                                            key={account.id}
                                            onClick={() => handleOpenLedger(account)}
                                            style={{ cursor: 'pointer' }}
                                            title="Klik untuk melihat histori mutasi saldo akun ini"
                                        >
                                            <td>
                                                <span className="dt-code">{account.code}</span>
                                            </td>
                                            <td style={{ minWidth: '240px', maxWidth: '400px' }}>
                                                <div className="dt-cell-title" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                    <span>{account.name}</span>
                                                    {account.is_system && (
                                                        <StatusBadge
                                                            variant="neutral"
                                                            icon={Lock}
                                                            size="sm"
                                                            title="Akun inti pembukuan toko otomatis (tidak bisa dihapus)"
                                                        >
                                                            Sistem
                                                        </StatusBadge>
                                                    )}
                                                </div>
                                                <div className="dt-cell-sub" title={subtitle}>
                                                    {subtitle}
                                                </div>
                                            </td>
                                            <td>{renderAccountTypeBadge(account)}</td>
                                            <td className={balClass}>
                                                <div>{formatCurrency(currentBal)}</div>
                                                {String(account.code) === '3101' && currentBal < 0 && (
                                                    <div style={{ marginTop: '4px', display: 'flex', justifyContent: 'flex-end' }}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleOpenLedger(account);
                                                            }}
                                                            title="Total penarikan pribadi / pencairan QRIS melebihi modal disetor + laba bersih. Klik untuk melihat rincian mutasi."
                                                            style={{
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '4px',
                                                                padding: '2px 8px',
                                                                borderRadius: '9999px',
                                                                fontSize: '10.5px',
                                                                fontWeight: 600,
                                                                background: 'rgba(239, 68, 68, 0.1)',
                                                                color: 'var(--danger)',
                                                                border: '1px solid rgba(239, 68, 68, 0.24)',
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            <HelpCircle size={11} />
                                                            <span>Penarikan &gt; Modal</span>
                                                        </button>
                                                    </div>
                                                )}
                                                {Boolean(account.is_cash_account) && currentBal < 0 && (
                                                    <div style={{ marginTop: '4px', display: 'flex', justifyContent: 'flex-end' }}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleOpenLedger(account);
                                                            }}
                                                            title="Pengeluaran atau penarikan tercatat lebih besar daripada dana masuk di akun ini. Klik untuk cek mutasi."
                                                            style={{
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '4px',
                                                                padding: '2px 8px',
                                                                borderRadius: '9999px',
                                                                fontSize: '10.5px',
                                                                fontWeight: 600,
                                                                background: 'rgba(245, 158, 11, 0.12)',
                                                                color: 'var(--warning)',
                                                                border: '1px solid rgba(245, 158, 11, 0.3)',
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            <HelpCircle size={11} />
                                                            <span>Saldo Kurang</span>
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ textAlign: 'right' }}>
                                                <div className="dt-actions">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleOpenLedger(account);
                                                        }}
                                                        className="dt-action-btn primary"
                                                        title="Lihat Histori Mutasi Transaksi (Buku Besar)"
                                                    >
                                                        <BookOpen size={13} />
                                                        <span>Mutasi</span>
                                                    </button>

                                                    {!account.is_system && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleOpenModal(account);
                                                                }}
                                                                className="dt-action-btn icon-only"
                                                                title="Edit Nama Akun"
                                                                aria-label="Edit Nama Akun"
                                                            >
                                                                <Edit2 size={13} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleDelete(account);
                                                                }}
                                                                className="dt-action-btn icon-only danger"
                                                                title="Hapus Akun"
                                                                aria-label="Hapus Akun"
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            ) : (
                                <EmptyState
                                    icon={Wallet}
                                    colSpan={5}
                                    title={searchQuery || startDate || endDate ? 'Akun tidak ditemukan' : 'Belum ada akun di kategori ini'}
                                    description={
                                        searchQuery || startDate || endDate
                                            ? 'Coba ubah kata kunci pencarian atau reset filter periode.'
                                            : 'Tambahkan akun kas atau bank baru untuk mulai mencatat saldo.'
                                    }
                                />
                            )}
                        </tbody>
                    </table>
                </div>

                <Pagination
                    currentPage={currentPage}
                    totalItems={filteredAccounts.length}
                    itemsPerPage={itemsPerPage}
                    onPageChange={setCurrentPage}
                    onItemsPerPageChange={setItemsPerPage}
                    label="akun"
                />
            </div>

            {/* Modal Tambah/Edit Akun */}
            {isModalOpen && (
                <ModalPortal>
                <div className="modal-overlay" style={{
                    position: 'fixed',
                    inset: 0,
                    backgroundColor: 'rgba(9, 9, 11, 0.55)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    overflowY: 'auto',
                    zIndex: 1050,
                    padding: '1.25rem'
                }}>
                    <div className="glass animate-slide-up" style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '16px',
                        width: '100%',
                        maxWidth: '450px',
                        boxShadow: 'var(--shadow-lg)'
                    }}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '1.5rem',
                            borderBottom: '1px solid var(--border)'
                        }}>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-main)', margin: 0 }}>
                                <FileText size={24} style={{ color: 'var(--accent)' }} />
                                {formData.id ? 'Edit Akun' : 'Tambah Akun'}
                            </h2>
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={handleCloseModal}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.5 : 1 }}
                            >
                                <X size={24} />
                            </button>
                        </div>
                        <form onSubmit={handleSubmit} style={{ padding: '1.5rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                                {formData.id && (
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Kode Akun</label>
                                        <input
                                            type="text"
                                            required
                                            maxLength={50}
                                            disabled={isSubmitting}
                                            value={formData.code}
                                            onChange={(e) => {
                                                const nextCode = e.target.value;
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    code: nextCode,
                                                    is_cash_account:
                                                        String(nextCode).trim() === '1103' || prev.type !== 'Aset'
                                                            ? false
                                                            : prev.is_cash_account,
                                                }));
                                            }}
                                            className="premium-input"
                                            style={{
                                                width: '100%',
                                                padding: '0.75rem 1rem',
                                                borderRadius: '12px',
                                                backgroundColor: 'var(--bg-input)',
                                                color: 'var(--text-main)',
                                                border: '1px solid var(--border)',
                                                outline: 'none'
                                            }}
                                        />
                                    </div>
                                )}
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Nama Akun</label>
                                    <input
                                        type="text"
                                        required
                                        maxLength={255}
                                        disabled={isSubmitting}
                                        value={formData.name}
                                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                                        className="premium-input"
                                        style={{
                                            width: '100%',
                                            padding: '0.75rem 1rem',
                                            borderRadius: '12px',
                                            backgroundColor: 'var(--bg-input)',
                                            color: 'var(--text-main)',
                                            border: '1px solid var(--border)',
                                            outline: 'none'
                                        }}
                                        placeholder="Contoh: Kas Kecil"
                                    />
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Tipe Akun</label>
                                    <div style={{
                                        width: '100%',
                                        padding: '0.75rem 1rem',
                                        borderRadius: '12px',
                                        backgroundColor: 'var(--bg-hover)',
                                        color: 'var(--text-muted)',
                                        border: '1px solid var(--border)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.5rem'
                                    }}>
                                        <Lock size={16} />
                                        <span>
                                            {formData.id
                                                ? (typeLabels[formData.type] || formData.type)
                                                : 'Harta / Kas (Khusus Penyimpanan Uang)'}
                                        </span>
                                    </div>
                                    {!formData.id && (
                                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
                                            *Penambahan akun baru dibatasi khusus untuk tempat penyimpanan uang (Kas/Bank/E-Wallet).
                                        </p>
                                    )}
                                </div>
                                {formData.type === 'Aset' && String(formData.code) !== '1103' && (
                                    <label
                                        style={{
                                            display: 'flex',
                                            alignItems: 'flex-start',
                                            gap: '10px',
                                            padding: '0.75rem 0.9rem',
                                            borderRadius: '10px',
                                            border: '1px solid var(--border)',
                                            backgroundColor: 'var(--bg-subtle)',
                                            cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                            opacity: isSubmitting ? 0.65 : 1,
                                        }}
                                    >
                                        <input
                                            type="checkbox"
                                            disabled={isSubmitting}
                                            checked={Boolean(formData.is_cash_account)}
                                            onChange={(e) =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    is_cash_account: e.target.checked,
                                                }))
                                            }
                                            style={{ marginTop: '2px' }}
                                        />
                                        <span style={{ fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: 1.4 }}>
                                            <strong>Tandai sebagai Akun Kas / Bank Likuid</strong>
                                            <br />
                                            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                                Izinkan akun ini dipilih sebagai sumber/tujuan pembayaran kas, pajak, pengeluaran, dan mutasi modal.
                                            </span>
                                        </span>
                                    </label>
                                )}
                            </div>
                            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    className="btn-outline hover-bg"
                                    style={{
                                        padding: '0.75rem 1.5rem',
                                        borderRadius: '12px',
                                        fontWeight: '600',
                                        backgroundColor: 'transparent',
                                        border: '1px solid var(--border)',
                                        color: 'var(--text-main)',
                                        cursor: 'pointer'
                                    }}
                                    disabled={isSubmitting}
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    className="hover-scale"
                                    style={{
                                        padding: '0.75rem 1.5rem',
                                        borderRadius: '12px',
                                        fontWeight: '600',
                                        backgroundColor: 'var(--accent)',
                                        color: '#ffffff',
                                        border: 'none',
                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                        opacity: isSubmitting ? 0.7 : 1
                                    }}
                                    disabled={isSubmitting}
                                >
                                    <span>Simpan</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
                </ModalPortal>
            )}

            {/* Modal Histori & Mutasi Saldo Akun (Ledger Breakdown) */}
            {isLedgerOpen && (
                <ModalPortal>
                <div className="modal-overlay" style={{
                    position: 'fixed',
                    inset: 0,
                    backgroundColor: 'rgba(9, 9, 11, 0.6)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    overflowY: 'auto',
                    zIndex: 1050,
                    padding: '1.25rem'
                }}>
                    <div className="glass animate-slide-up" style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '20px',
                        width: '100%',
                        maxWidth: '960px',
                        maxHeight: '90vh',
                        display: 'flex',
                        flexDirection: 'column',
                        boxShadow: 'var(--shadow-xl)',
                        border: '1px solid var(--border)',
                        overflow: 'hidden'
                    }}>
                        {/* Header Modal */}
                        <div style={{
                            padding: '20px 24px',
                            borderBottom: '1px solid var(--border)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: 'var(--bg-hover)'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <div style={{
                                    width: '44px',
                                    height: '44px',
                                    borderRadius: '12px',
                                    background: 'rgba(59, 130, 246, 0.15)',
                                    color: 'var(--accent)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}>
                                    <BookOpen size={24} />
                                </div>
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
                                            {selectedAccountLedger?.name}
                                        </h3>
                                        <span className="badge badge-neutral" style={{ fontWeight: '700', fontSize: '0.75rem' }}>
                                            Kode: {selectedAccountLedger?.code}
                                        </span>
                                        <span className="badge badge-info" style={{ fontWeight: '700', fontSize: '0.75rem' }}>
                                            {typeLabels[selectedAccountLedger?.type] || selectedAccountLedger?.type}
                                        </span>
                                    </div>
                                    <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                        Histori transaksi dan rincian mutasi pembentuk saldo akun ini.
                                    </p>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                {selectedAccountLedger?.code === '2102' && (
                                    <button
                                        onClick={() => handleOpenTaxModal(selectedAccountLedger)}
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            padding: '7px 14px',
                                            borderRadius: '10px',
                                            fontSize: '12.5px',
                                            fontWeight: '700',
                                            backgroundColor: '#10b981',
                                            border: 'none',
                                            color: '#ffffff',
                                            cursor: 'pointer',
                                            boxShadow: '0 2px 6px -1px rgba(16, 185, 129, 0.4)'
                                        }}
                                        title="Setor Pajak PPN ke Kas Negara"
                                    >
                                        <Landmark size={15} />
                                        <span>Setor Pajak PPN</span>
                                    </button>
                                )}
                                <button
                                    onClick={() => setIsLedgerOpen(false)}
                                    style={{
                                        background: 'none',
                                        border: 'none',
                                        color: 'var(--text-muted)',
                                        cursor: 'pointer',
                                        padding: '6px',
                                        borderRadius: '8px',
                                        display: 'flex',
                                        transition: 'all 0.2s'
                                    }}
                                    className="hover-bg"
                                >
                                    <X size={22} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body (Scrollable) */}
                        <div style={{ padding: '24px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
                            {/* Filter Bar Inside Modal */}
                            <div style={{
                                display: 'flex',
                                gap: '12px',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                background: 'var(--bg-hover)',
                                padding: '14px 16px',
                                borderRadius: '14px',
                                border: '1px solid var(--border)',
                                marginBottom: '20px'
                            }}>
                                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flex: '1 1 200px', background: 'var(--bg-panel)', padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                                    <Search size={16} color="var(--text-muted)" />
                                    <input
                                        type="text"
                                        placeholder="Cari keterangan transaksi..."
                                        value={ledgerSearch}
                                        onChange={(e) => setLedgerSearch(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                fetchLedger(selectedAccountLedger, 1, ledgerSearch, ledgerStartDate, ledgerEndDate);
                                            }
                                        }}
                                        style={{
                                            border: 'none',
                                            background: 'transparent',
                                            color: 'var(--text-main)',
                                            fontSize: '0.85rem',
                                            outline: 'none',
                                            width: '100%'
                                        }}
                                    />
                                </div>

                                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                    <div style={{ width: '135px' }}>
                                        <DatePicker
                                            selected={ledgerStartDate ? new Date(`${ledgerStartDate}T00:00:00`) : null}
                                            onChange={(date) => {
                                                const nextStart = date ? getLocalDateString(date) : '';
                                                if (nextStart && ledgerEndDate && nextStart > ledgerEndDate) {
                                                    toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
                                                    return;
                                                }
                                                setLedgerStartDate(nextStart);
                                            }}
                                            dateFormat="dd/MM/yyyy"
                                            locale={id}
                                            isClearable
                                            placeholderText="Dari tgl..."
                                            className="premium-input"
                                            wrapperClassName="w-full"
                                        />
                                    </div>
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>s/d</span>
                                    <div style={{ width: '135px' }}>
                                        <DatePicker
                                            selected={ledgerEndDate ? new Date(`${ledgerEndDate}T00:00:00`) : null}
                                            onChange={(date) => {
                                                const nextEnd = date ? getLocalDateString(date) : '';
                                                if (ledgerStartDate && nextEnd && ledgerStartDate > nextEnd) {
                                                    toast.error('Tanggal Akhir tidak boleh lebih awal dari Tanggal Mulai');
                                                    return;
                                                }
                                                setLedgerEndDate(nextEnd);
                                            }}
                                            dateFormat="dd/MM/yyyy"
                                            locale={id}
                                            isClearable
                                            placeholderText="Sampai tgl..."
                                            className="premium-input"
                                            wrapperClassName="w-full"
                                        />
                                    </div>
                                    <button
                                        onClick={() => fetchLedger(selectedAccountLedger, 1, ledgerSearch, ledgerStartDate, ledgerEndDate)}
                                        style={{
                                            background: 'var(--accent)',
                                            color: '#ffffff',
                                            border: 'none',
                                            padding: '8px 16px',
                                            borderRadius: '8px',
                                            fontSize: '0.82rem',
                                            fontWeight: '700',
                                            cursor: 'pointer'
                                        }}
                                        className="hover-scale"
                                    >
                                        Filter
                                    </button>
                                    <button
                                        onClick={() => {
                                            setLedgerSearch('');
                                            setLedgerStartDate('');
                                            setLedgerEndDate('');
                                            fetchLedger(selectedAccountLedger, 1, '', '', '');
                                        }}
                                        style={{
                                            background: (ledgerSearch || ledgerStartDate || ledgerEndDate) ? 'var(--bg-panel)' : 'var(--bg-hover)',
                                            color: 'var(--text-main)',
                                            border: '1px solid var(--border)',
                                            padding: '8px 14px',
                                            borderRadius: '8px',
                                            fontSize: '0.82rem',
                                            fontWeight: '700',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px'
                                        }}
                                        className="hover-bg"
                                        title="Tampilkan semua riwayat mutasi tanpa filter tanggal"
                                    >
                                        <RotateCcw size={13} color="var(--accent)" />
                                        Semua Waktu
                                    </button>
                                </div>
                            </div>


                            {/* Summary Cards */}
                            {ledgerData?.summary && (
                                <div style={{ marginBottom: '20px' }}>
                                    {selectedAccountLedger?.code === '3102' ? (
                                        /* Khusus Akun 3102: Total Keuntungan Bersih */
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
                                            <div style={{ background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(5, 150, 105, 0.05) 100%)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: '700' }}>Sisa Keuntungan Bersih</div>
                                                <div style={{ fontSize: '1.4rem', fontWeight: '900', color: '#059669', marginTop: '2px' }}>
                                                    Rp {Number(ledgerData.account.balance || 0).toLocaleString('id-ID')}
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Siap Ditarik / Ditahan</div>
                                            </div>

                                            <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600' }}>Total Pemasukan Bersih</div>
                                                <div style={{ fontSize: '1.2rem', fontWeight: '800', color: '#10b981', marginTop: '2px' }}>
                                                    Rp {Number(ledgerData.summary.total_revenue || 0).toLocaleString('id-ID')}
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Pendapatan Kasir & Pemasukan</div>
                                            </div>

                                            <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600' }}>Total Biaya & HPP</div>
                                                <div style={{ fontSize: '1.2rem', fontWeight: '800', color: '#ef4444', marginTop: '2px' }}>
                                                    Rp {Number(ledgerData.summary.total_expense || 0).toLocaleString('id-ID')}
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>HPP + Biaya Operasional</div>
                                            </div>

                                            <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600' }}>Sudah Ditarik (Owner)</div>
                                                <div style={{ fontSize: '1.2rem', fontWeight: '800', color: '#6366f1', marginTop: '2px' }}>
                                                    Rp {Number(ledgerData.summary.total_allocated || 0).toLocaleString('id-ID')}
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>Tarik Laba Bersih</div>
                                            </div>
                                        </div>
                                    ) : selectedAccountLedger?.code === '3101' ? (
                                        /* Khusus Akun 3101: Modal Disetor vs Penarikan / Prive */
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                                                <div
                                                    style={{
                                                        background: Number(ledgerData.account.balance || 0) < 0
                                                            ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.1) 0%, rgba(220, 38, 38, 0.04) 100%)'
                                                            : 'linear-gradient(135deg, rgba(124, 58, 237, 0.1) 0%, rgba(99, 102, 241, 0.05) 100%)',
                                                        border: Number(ledgerData.account.balance || 0) < 0
                                                            ? '1px solid rgba(239, 68, 68, 0.3)'
                                                            : '1px solid rgba(124, 58, 237, 0.3)',
                                                        borderRadius: '14px',
                                                        padding: '14px',
                                                    }}
                                                >
                                                    <div style={{ fontSize: '0.75rem', color: Number(ledgerData.account.balance || 0) < 0 ? 'var(--danger)' : 'var(--purple)', fontWeight: '700' }}>
                                                        Posisi Modal Bersih
                                                    </div>
                                                    <div className="tabular-nums" style={{ fontSize: '1.45rem', fontWeight: '900', color: Number(ledgerData.account.balance || 0) < 0 ? 'var(--danger)' : 'var(--purple)', marginTop: '2px' }}>
                                                        {formatCurrency(ledgerData.account.balance || 0)}
                                                    </div>
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                        {Number(ledgerData.account.balance || 0) < 0
                                                            ? 'Defisit Modal / Penarikan > Modal'
                                                            : 'Sisa Modal Pemilik di Toko'}
                                                    </div>
                                                </div>

                                                <div style={{ background: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.22)', borderRadius: '14px', padding: '14px' }}>
                                                    <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: '700' }}>Total Modal Disetor (+)</div>
                                                    <div className="tabular-nums" style={{ fontSize: '1.3rem', fontWeight: '800', color: '#059669', marginTop: '2px' }}>
                                                        {formatCurrency(ledgerData.summary.total_credit || 0)}
                                                    </div>
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                        Suntikan modal awal &amp; tambahan (Kredit)
                                                    </div>
                                                </div>

                                                <div style={{ background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.22)', borderRadius: '14px', padding: '14px' }}>
                                                    <div style={{ fontSize: '0.75rem', color: '#dc2626', fontWeight: '700' }}>Total Ditarik / Prive (-)</div>
                                                    <div className="tabular-nums" style={{ fontSize: '1.3rem', fontWeight: '800', color: '#dc2626', marginTop: '2px' }}>
                                                        {formatCurrency(ledgerData.summary.total_debit || 0)}
                                                    </div>
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                        Penarikan pribadi &amp; pencairan di atas laba (Debit)
                                                    </div>
                                                </div>
                                            </div>

                                            {Number(ledgerData.account.balance || 0) < 0 && (
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'flex-start',
                                                        gap: '10px',
                                                        padding: '12px 14px',
                                                        borderRadius: '12px',
                                                        background: 'rgba(245, 158, 11, 0.08)',
                                                        border: '1px solid rgba(245, 158, 11, 0.28)',
                                                        fontSize: '0.79rem',
                                                        color: 'var(--text-main)',
                                                        lineHeight: 1.5,
                                                    }}
                                                >
                                                    <Info size={16} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: '2px' }} />
                                                    <div>
                                                        <strong>Kenapa saldo minus?</strong> Total modal disetor{' '}
                                                        <strong className="tabular-nums">{formatCurrency(ledgerData.summary.total_credit || 0)}</strong> dikurangi total penarikan/prive{' '}
                                                        <strong className="tabular-nums">{formatCurrency(ledgerData.summary.total_debit || 0)}</strong> menghasilkan selisih{' '}
                                                        <strong className="tabular-nums" style={{ color: 'var(--danger)' }}>{formatCurrency(ledgerData.account.balance || 0)}</strong>.
                                                        {' '}Ini pencatatan akuntansi yang normal ketika pencairan QRIS / penarikan dana melebihi laba bersih (ikut menarik uang modal barang/HPP atau titipan PPN). Saldo akan kembali positif saat Anda menyetor modal atau menahan laba berikutnya.
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        /* Akun Standar — warna hijau selalu menandakan Penambahan (+) dan merah menandakan Pengurangan (-) */
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                                            <div style={{ background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.1) 0%, rgba(37, 99, 235, 0.05) 100%)', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--accent)', fontWeight: '700' }}>Saldo Akun Saat Ini</div>
                                                <div className="tabular-nums" style={{ fontSize: '1.5rem', fontWeight: '900', color: ledgerData.account.balance < 0 ? 'var(--danger)' : 'var(--accent)', marginTop: '2px' }}>
                                                    {formatCurrency(ledgerData.account.balance || 0)}
                                                </div>
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                    {ledgerData.summary.normal_balance_side}
                                                </div>
                                            </div>

                                            <div
                                                style={{
                                                    background: ledgerData.account.is_debit_normal ? 'rgba(16, 185, 129, 0.06)' : 'rgba(239, 68, 68, 0.06)',
                                                    border: ledgerData.account.is_debit_normal ? '1px solid rgba(16, 185, 129, 0.2)' : '1px solid rgba(239, 68, 68, 0.2)',
                                                    borderRadius: '14px',
                                                    padding: '14px',
                                                }}
                                            >
                                                <div style={{ fontSize: '0.75rem', color: ledgerData.account.is_debit_normal ? '#059669' : '#dc2626', fontWeight: '600' }}>Total Debit (Sisi Kiri)</div>
                                                <div className="tabular-nums" style={{ fontSize: '1.3rem', fontWeight: '800', color: ledgerData.account.is_debit_normal ? '#059669' : '#dc2626', marginTop: '2px' }}>
                                                    {formatCurrency(ledgerData.summary.total_debit || 0)}
                                                </div>
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                    {ledgerData.account.is_debit_normal ? 'Penambahan Saldo (+)' : 'Pengurangan Saldo (-)'}
                                                </div>
                                            </div>

                                            <div
                                                style={{
                                                    background: ledgerData.account.is_debit_normal ? 'rgba(239, 68, 68, 0.06)' : 'rgba(16, 185, 129, 0.06)',
                                                    border: ledgerData.account.is_debit_normal ? '1px solid rgba(239, 68, 68, 0.2)' : '1px solid rgba(16, 185, 129, 0.2)',
                                                    borderRadius: '14px',
                                                    padding: '14px',
                                                }}
                                            >
                                                <div style={{ fontSize: '0.75rem', color: ledgerData.account.is_debit_normal ? '#dc2626' : '#059669', fontWeight: '600' }}>Total Kredit (Sisi Kanan)</div>
                                                <div className="tabular-nums" style={{ fontSize: '1.3rem', fontWeight: '800', color: ledgerData.account.is_debit_normal ? '#dc2626' : '#059669', marginTop: '2px' }}>
                                                    {formatCurrency(ledgerData.summary.total_credit || 0)}
                                                </div>
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                    {ledgerData.account.is_debit_normal ? 'Pengurangan Saldo (-)' : 'Penambahan Saldo (+)'}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Mutasi Table */}
                            <div className="table-card" style={{ padding: 0, border: '1px solid var(--border)' }}>
                                <div style={{ padding: '12px 16px', background: 'var(--bg-hover)', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <FileText size={16} color="var(--accent)" />
                                        Rincian Buku Besar / Mutasi Transaksi
                                    </div>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                        Total {ledgerData?.entries?.total || 0} mutasi
                                    </span>
                                </div>

                                <div className="table-responsive">
                                    <table className="modern-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: '130px' }}>Tanggal</th>
                                                <th>Keterangan Transaksi</th>
                                                {selectedAccountLedger?.code === '3102' && <th>Kategori</th>}
                                                <th style={{ textAlign: 'right', width: '110px' }}>Debit (Rp)</th>
                                                <th style={{ textAlign: 'right', width: '110px' }}>Kredit (Rp)</th>
                                                <th style={{ textAlign: 'right', width: '120px' }}>Dampak Saldo</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(() => {
                                                const rawData = ledgerData?.entries?.data;
                                                const entriesList = Array.isArray(rawData) ? rawData : (rawData ? Object.values(rawData) : []);

                                                if (isLedgerLoading) {
                                                    return (
                                                        <tr>
                                                            <td colSpan={selectedAccountLedger?.code === '3102' ? 6 : 5} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                                                                    <Loader2 size={20} className="animate-spin" color="var(--accent)" />
                                                                    <span>Memuat mutasi transaksi...</span>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                }

                                                if (entriesList.length > 0) {
                                                    return entriesList.map((item, idx) => {
                                                        const dt = formatDateTime(item.date);
                                                        return (
                                                            <tr key={`mutation-${item.id || idx}-${idx}`}>
                                                                <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                                                    {dt.datePart}
                                                                    {dt.timePart && (
                                                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                                            {dt.timePart}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                                <td>
                                                                    <div style={{ fontWeight: '600', color: 'var(--text-main)', fontSize: '0.85rem' }}>
                                                                        {item.description}
                                                                    </div>
                                                                    {item.account_name && selectedAccountLedger?.code === '3102' && (
                                                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                                            Akun: {item.account_code} - {item.account_name}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                                {selectedAccountLedger?.code === '3102' && (
                                                                    <td>
                                                                        <span className={`badge ${
                                                                            item.category === 'Pemasukan' ? 'badge-success' : 
                                                                            item.category === 'Penarikan Keuntungan' ? 'badge-neutral' : 'badge-danger'
                                                                        }`} style={{ fontSize: '0.7rem' }}>
                                                                            {item.category}
                                                                        </span>
                                                                    </td>
                                                                )}
                                                                <td style={{ textAlign: 'right', fontSize: '0.85rem', color: item.debit > 0 ? 'var(--text-main)' : 'var(--text-muted)' }}>
                                                                    {item.debit > 0 ? Number(item.debit).toLocaleString('id-ID') : '-'}
                                                                </td>
                                                                <td style={{ textAlign: 'right', fontSize: '0.85rem', color: item.credit > 0 ? 'var(--text-main)' : 'var(--text-muted)' }}>
                                                                    {item.credit > 0 ? Number(item.credit).toLocaleString('id-ID') : '-'}
                                                                </td>
                                                                <td style={{ textAlign: 'right', fontWeight: '800', fontSize: '0.85rem' }}>
                                                                    <span style={{
                                                                        color: item.is_positive ? '#10b981' : '#ef4444',
                                                                        display: 'inline-flex',
                                                                        alignItems: 'center',
                                                                        gap: '2px'
                                                                    }}>
                                                                        {item.is_positive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                                                                        {item.is_positive ? '+' : '-'}Rp {Math.abs(item.impact).toLocaleString('id-ID')}
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        );
                                                    });
                                                }

                                                return (
                                                    <tr>
                                                        <td colSpan={selectedAccountLedger?.code === '3102' ? 6 : 5} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                            Belum ada histori transaksi untuk akun ini.
                                                        </td>
                                                    </tr>
                                                );
                                            })()}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Pagination in Modal */}
                                {ledgerData?.entries?.last_page > 1 && (
                                    <div style={{ padding: '10px 16px', background: 'var(--bg-hover)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <button
                                            disabled={ledgerPage <= 1 || isLedgerLoading}
                                            onClick={() => fetchLedger(selectedAccountLedger, ledgerPage - 1, ledgerSearch, ledgerStartDate, ledgerEndDate)}
                                            style={{
                                                padding: '4px 12px',
                                                borderRadius: '6px',
                                                border: '1px solid var(--border)',
                                                background: 'transparent',
                                                color: 'var(--text-main)',
                                                fontSize: '0.78rem',
                                                fontWeight: '600',
                                                cursor: ledgerPage <= 1 ? 'not-allowed' : 'pointer'
                                            }}
                                        >
                                            Sebelumnya
                                        </button>
                                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            Halaman {ledgerPage} dari {ledgerData.entries.last_page}
                                        </span>
                                        <button
                                            disabled={ledgerPage >= ledgerData.entries.last_page || isLedgerLoading}
                                            onClick={() => fetchLedger(selectedAccountLedger, ledgerPage + 1, ledgerSearch, ledgerStartDate, ledgerEndDate)}
                                            style={{
                                                padding: '4px 12px',
                                                borderRadius: '6px',
                                                border: '1px solid var(--border)',
                                                background: 'transparent',
                                                color: 'var(--text-main)',
                                                fontSize: '0.78rem',
                                                fontWeight: '600',
                                                cursor: ledgerPage >= ledgerData.entries.last_page ? 'not-allowed' : 'pointer'
                                            }}
                                        >
                                            Selanjutnya
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Footer Modal */}
                        <div style={{
                            padding: '14px 24px',
                            borderTop: '1px solid var(--border)',
                            display: 'flex',
                            justifyContent: 'flex-end',
                            background: 'var(--bg-hover)'
                        }}>
                            <button
                                onClick={() => setIsLedgerOpen(false)}
                                style={{
                                    padding: '8px 20px',
                                    borderRadius: '10px',
                                    border: '1px solid var(--border)',
                                    background: 'var(--accent)',
                                    color: '#ffffff',
                                    fontWeight: '700',
                                    fontSize: '0.85rem',
                                    cursor: 'pointer'
                                }}
                                className="hover-scale"
                            >
                                Tutup Histori
                            </button>
                        </div>
                    </div>
                </div>
                </ModalPortal>
            )}

            {/* Modal Setor Pajak PPN (Akun 2102) */}
            {isTaxModalOpen && (
                <ModalPortal>
                <div className="modal-overlay" onClick={handleCloseTaxModal} style={{
                    position: 'fixed',
                    inset: 0,
                    backgroundColor: 'rgba(9, 9, 11, 0.6)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    overflowY: 'auto',
                    zIndex: 1100,
                    padding: '1.25rem'
                }}>
                    <div className="glass animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '20px',
                        width: '100%',
                        maxWidth: '520px',
                        boxShadow: 'var(--shadow-xl)',
                        border: '1px solid var(--border)',
                        overflow: 'hidden'
                    }}>
                        {/* Header Modal */}
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '18px 24px',
                            borderBottom: '1px solid var(--border)',
                            background: 'var(--bg-hover)'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{
                                    width: '38px',
                                    height: '38px',
                                    borderRadius: '10px',
                                    background: 'rgba(16, 185, 129, 0.15)',
                                    color: '#10b981',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}>
                                    <Landmark size={20} />
                                </div>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-main)' }}>
                                        Setor Pajak PPN ke Kas Negara
                                    </h3>
                                    <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                        Akun: 2102 - Titipan Pajak (PPN)
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                disabled={isTaxSubmitting}
                                onClick={handleCloseTaxModal}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: isTaxSubmitting ? 'not-allowed' : 'pointer', opacity: isTaxSubmitting ? 0.5 : 1, padding: '6px', borderRadius: '8px', display: 'flex' }}
                                className="hover-bg"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Form */}
                        <form onSubmit={handleTaxSubmit} style={{ padding: '24px' }}>
                            {/* Card Saldo Kewajiban Saat Ini */}
                            <div style={{
                                padding: '14px 18px',
                                borderRadius: '12px',
                                backgroundColor: 'rgba(239, 68, 68, 0.08)',
                                border: '1px solid rgba(239, 68, 68, 0.2)',
                                marginBottom: '20px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}>
                                <div>
                                    <div style={{ fontSize: '12px', color: 'var(--danger)', fontWeight: '600', marginBottom: '2px' }}>
                                        Saldo Titipan Pajak Saat Ini
                                    </div>
                                    <div style={{ fontSize: '20px', fontWeight: '800', color: 'var(--danger)' }}>
                                        {formatCurrency(taxTargetAccount?.balance || 0)}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={isTaxSubmitting}
                                    onClick={() => setTaxAmount(taxTargetAccount?.balance > 0 ? taxTargetAccount.balance : '')}
                                    style={{
                                        fontSize: '11.5px',
                                        fontWeight: '700',
                                        padding: '5px 10px',
                                        borderRadius: '8px',
                                        backgroundColor: '#fff',
                                        color: 'var(--danger)',
                                        border: '1px solid rgba(239, 68, 68, 0.3)',
                                        cursor: isTaxSubmitting ? 'not-allowed' : 'pointer',
                                        opacity: isTaxSubmitting ? 0.6 : 1
                                    }}
                                    className="hover-scale"
                                >
                                    Setor Penuh (100%)
                                </button>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {/* Nominal Setoran */}
                                <div>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                        Nominal Penyetoran (Rp) <span style={{ color: 'var(--danger)' }}>*</span>
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        max={taxTargetAccount?.balance > 0 ? Math.min(taxTargetAccount.balance, 999999999999) : 999999999999}
                                        required
                                        disabled={isTaxSubmitting}
                                        placeholder="0"
                                        value={taxAmount}
                                        onChange={(e) => setTaxAmount(e.target.value)}
                                        onKeyDown={(e) => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                                        className="premium-input"
                                        style={{ width: '100%', height: '42px', fontSize: '15px', fontWeight: '700' }}
                                    />
                                </div>

                                {/* Sumber Dana (Kas / Bank) */}
                                <div>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                        Sumber Dana Pembayaran <span style={{ color: 'var(--danger)' }}>*</span>
                                    </label>
                                    <select
                                        required
                                        disabled={isTaxSubmitting}
                                        value={taxAccountId}
                                        onChange={(e) => setTaxAccountId(e.target.value)}
                                        className="premium-input"
                                        style={{ width: '100%', height: '42px', fontSize: '13px' }}
                                    >
                                        <option value="" disabled>-- Pilih Akun Kas / Bank --</option>
                                        {(taxCashAccounts.length > 0 ? taxCashAccounts : accounts.filter(acc => Boolean(acc.is_cash_account)))
                                            .map(acc => (
                                                <option key={acc.id} value={acc.id}>
                                                    [{acc.code}] {acc.name} (Saldo: {formatCurrency(acc.balance)})
                                                </option>
                                            ))
                                        }
                                    </select>
                                    {isTaxCash1101OutflowLocked && (
                                        <Cash1101LockBanner message={taxCash1101LockMessage} style={{ marginTop: '10px' }} />
                                    )}
                                </div>

                                {/* Tanggal Setor */}
                                <div>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                        Tanggal Penyetoran <span style={{ color: 'var(--danger)' }}>*</span>
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        disabled={isTaxSubmitting}
                                        value={taxDate}
                                        onChange={(e) => setTaxDate(e.target.value)}
                                        className="premium-input"
                                        style={{ width: '100%', height: '42px', fontSize: '13px' }}
                                    />
                                </div>

                                {/* Nomor Referensi / NTPN */}
                                <div>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                        No. Bukti / NTPN / Kode Billing <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>(Opsional)</span>
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={100}
                                        disabled={isTaxSubmitting}
                                        placeholder="Contoh: NTPN 1234567890 / Bukti Setor"
                                        value={taxReferenceNo}
                                        onChange={(e) => setTaxReferenceNo(e.target.value)}
                                        className="premium-input"
                                        style={{ width: '100%', height: '42px', fontSize: '13px' }}
                                    />
                                </div>

                                {/* Catatan */}
                                <div>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                        Keterangan / Catatan
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={255}
                                        disabled={isTaxSubmitting}
                                        placeholder="Penyetoran PPN ke Kas Negara"
                                        value={taxNotes}
                                        onChange={(e) => setTaxNotes(e.target.value)}
                                        className="premium-input"
                                        style={{ width: '100%', height: '42px', fontSize: '13px' }}
                                    />
                                </div>
                            </div>

                            {/* Tombol Aksi */}
                            <div style={{ display: 'flex', gap: '12px', marginTop: '24px', justifyContent: 'flex-end' }}>
                                <button
                                    type="button"
                                    disabled={isTaxSubmitting}
                                    onClick={handleCloseTaxModal}
                                    className="btn-outline"
                                    style={{ padding: '10px 20px', borderRadius: '12px', fontWeight: '600', cursor: isTaxSubmitting ? 'not-allowed' : 'pointer', opacity: isTaxSubmitting ? 0.6 : 1 }}
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={isTaxSubmitting || isTaxCash1101OutflowLocked}
                                    style={{
                                        padding: '10px 24px',
                                        borderRadius: '12px',
                                        backgroundColor: '#10b981',
                                        color: '#ffffff',
                                        border: 'none',
                                        fontWeight: '700',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        cursor: (isTaxSubmitting || isTaxCash1101OutflowLocked) ? 'not-allowed' : 'pointer',
                                        opacity: (isTaxSubmitting || isTaxCash1101OutflowLocked) ? 0.6 : 1,
                                        boxShadow: '0 2px 8px -1px rgba(16, 185, 129, 0.4)'
                                    }}
                                >
                                    {isTaxSubmitting ? (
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
                    </div>
                </div>
                </ModalPortal>
            )}

            <ConfirmModal
                isOpen={Boolean(deleteTarget)}
                title="Hapus Akun"
                message={
                    deleteTarget?.name ? (
                        <>
                            Yakin ingin menghapus akun{' '}
                            <strong style={{ color: 'var(--text-main)' }}>&ldquo;{deleteTarget.name}&rdquo;</strong>?
                        </>
                    ) : (
                        'Yakin ingin menghapus akun ini?'
                    )
                }
                confirmText="Ya, Hapus"
                cancelText="Batal"
                confirmVariant="danger"
                onConfirm={confirmDelete}
                onCancel={() => !isDeleting && setDeleteTarget(null)}
                loading={isDeleting}
            />

            <ConfirmModal
                isOpen={isInfoModalOpen}
                title="Apa itu Daftar Kas & Akun?"
                message={
                    <>
                        <p style={{ margin: '0 0 0.65rem 0' }}>
                            Daftar Kas &amp; Akun memisahkan seluruh kantong uang dan aset bisnis Anda:
                        </p>
                        <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <li>
                                <strong style={{ color: 'var(--text-main)' }}>Kas &amp; Bank:</strong> Uang tunai di kasir &amp; saldo rekening bank yang siap dipakai.
                            </li>
                            <li>
                                <strong style={{ color: 'var(--text-main)' }}>Stok Barang:</strong> Modal toko yang saat ini berupa persediaan barang dagangan.
                            </li>
                            <li>
                                <strong style={{ color: 'var(--text-main)' }}>Hutang &amp; Titipan:</strong> Kewajiban yang harus dibayarkan (hutang supplier &amp; titipan PPN kasir).
                            </li>
                            <li>
                                <strong style={{ color: 'var(--text-main)' }}>Modal &amp; Keuntungan:</strong> Modal yang ditanam serta akumulasi laba toko.
                            </li>
                        </ul>
                    </>
                }
                confirmText="Oke, Saya Paham"
                cancelText="Tutup"
                confirmVariant="primary"
                onConfirm={() => setIsInfoModalOpen(false)}
                onCancel={() => setIsInfoModalOpen(false)}
            />
        </div>
    );
};

export default Accounts;
