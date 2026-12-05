import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Pagination from '../../components/Pagination';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import { 
    BookOpen, Plus, Search, Edit2, Trash2, FileText, X, Lock, Info, 
    HelpCircle, Calendar, Eye, ArrowUpRight, ArrowDownLeft, TrendingUp, 
    TrendingDown, Loader2, DollarSign, Wallet, RotateCcw, Landmark, Receipt,
    Package, Boxes, ShieldCheck, ChevronDown, ChevronUp, Layers, CreditCard,
    CheckCircle, AlertCircle
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../hooks/useAutoRefresh';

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
    const [accounts, setAccounts] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeTab, setActiveTab] = useState('all'); // 'all', 'cash_bank', 'inventory', 'liabilities', 'equity', 'income_expense'
    const [showDateFilter, setShowDateFilter] = useState(false);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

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
    const [taxAmount, setTaxAmount] = useState('');
    const [taxAccountId, setTaxAccountId] = useState('');
    const [taxDate, setTaxDate] = useState(new Date().toISOString().split('T')[0]);
    const [taxReferenceNo, setTaxReferenceNo] = useState('');
    const [taxNotes, setTaxNotes] = useState('');
    const [isTaxSubmitting, setIsTaxSubmitting] = useState(false);
    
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
        '3101': 'Modal awal atau tambahan suntikan dana dari pemilik bisnis.',
        '3102': 'Akumulasi keuntungan bersih bisnis yang ditahan/belum ditarik pemilik.',
        '4101': 'Omzet kotor dari penjualan ke pelanggan, sebelum dikurangi modal/HPP.',
        '4102': 'Pendapatan tambahan dari sumber lain di luar penjualan produk utama.',
        '5101': 'Harga Pokok Penjualan (HPP). Merupakan nilai modal asli dari produk yang laku terjual.',
        '5102': 'Seluruh biaya yang dikeluarkan selama proses produksi barang.',
        '5103': 'Total nilai diskon atau voucher promo yang Anda berikan kepada pelanggan.'
    };

    const fetchAccounts = async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const params = {};
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;
            const response = await api.get('/accounts', { params });
            setAccounts(response.data.data || response.data);
        } catch (error) {
            toast.error('Gagal mengambil data akun');
            console.error('Error fetching accounts:', error);
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    const fetchLedger = async (account, page = 1, search = '', start = '', end = '') => {
        if (!account) return;
        setIsLedgerLoading(true);
        try {
            const params = { page, _t: Date.now() };
            if (search) params.search = search;
            if (start) params.start_date = start;
            if (end) params.end_date = end;
            const res = await api.get(`/accounts/${account.id}/transactions`, { params });
            setLedgerData(res.data);
            setLedgerPage(page);
        } catch (error) {
            toast.error('Gagal mengambil histori transaksi akun');
            console.error('Error fetching ledger:', error);
        } finally {
            setIsLedgerLoading(false);
        }
    };

    const handleOpenLedger = (account) => {
        setSelectedAccountLedger(account);
        setLedgerSearch('');
        setLedgerStartDate('');
        setLedgerEndDate('');
        setLedgerPage(1);
        setIsLedgerOpen(true);
        fetchLedger(account, 1, '', '', '');
    };

    const handleOpenTaxModal = (account) => {
        setTaxTargetAccount(account);
        setTaxAmount(account?.balance > 0 ? account.balance : '');
        setTaxDate(new Date().toISOString().split('T')[0]);
        setTaxReferenceNo('');
        setTaxNotes('Penyetoran PPN ke Kas Negara');
        const firstCash = accounts.find(acc => String(acc.code) === '1101') || accounts.find(acc => acc.type === 'Aset' && !['1102', '1103'].includes(String(acc.code)));
        if (firstCash) {
            setTaxAccountId(firstCash.id);
        }
        setIsTaxModalOpen(true);
    };

    const handleTaxSubmit = async (e) => {
        e.preventDefault();
        if (isTaxSubmitting) return;
        const numAmount = Number(taxAmount);
        if (!numAmount || numAmount <= 0) {
            return toast.error('Masukkan nominal penyetoran yang valid');
        }
        if (!taxAccountId) {
            return toast.error('Pilih akun pembayaran (Kas / Bank)');
        }
        if (taxTargetAccount && numAmount > taxTargetAccount.balance) {
            return toast.error(`Nominal melebihi saldo kewajiban PPN (${formatCurrency(taxTargetAccount.balance)})`);
        }

        setIsTaxSubmitting(true);
        try {
            const res = await api.post('/tax-payments', {
                amount: numAmount,
                account_id: taxAccountId,
                date: taxDate,
                reference_no: taxReferenceNo,
                notes: taxNotes,
            });
            toast.success(res.data?.message || 'Penyetoran PPN berhasil dibukukan');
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
        fetchAccounts();
    }, [startDate, endDate]);

    useAutoRefresh(fetchAccounts, 15000);

    const handleOpenModal = (account = null) => {
        if (account) {
            setFormData({
                id: account.id,
                code: account.code,
                name: account.name,
                type: account.type
            });
        } else {
            setFormData({
                id: null,
                code: '',
                name: '',
                type: 'Aset'
            });
        }
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setFormData({ id: null, code: '', name: '', type: 'Aset' });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        setIsSubmitting(true);
        try {
            if (formData.id) {
                await api.put(`/accounts/${formData.id}`, formData);
                toast.success('Akun berhasil diperbarui');
            } else {
                await api.post('/accounts', formData);
                toast.success('Akun berhasil ditambahkan');
            }
            fetchAccounts();
            handleCloseModal();
        } catch (error) {
            const errorMsg = error.response?.data?.message || (formData.id ? 'Gagal memperbarui akun' : 'Gagal menambahkan akun');
            toast.error(errorMsg);
            console.error('Submit error:', error.response?.data || error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = async (id) => {
        toast((t) => (
            <div style={{ textAlign: 'center' }}>
                <p style={{ fontWeight: 'bold', marginBottom: '1rem' }}>Yakin ingin menghapus akun ini?</p>
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                    <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
                    <button onClick={async () => {
                        toast.dismiss(t.id);
                        try {
                            await api.delete(`/accounts/${id}`);
                            toast.success('Akun berhasil dihapus');
                            fetchAccounts();
                        } catch (error) {
                            toast.error('Gagal menghapus akun');
                        }
                    }} style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}>Ya, Hapus</button>
                </div>
            </div>
        ), { duration: Infinity, id: 'delete-account' });
    };

    const accountSubtitles = {
        '1101': 'Uang kas fisik (kertas & koin) yang ada di mesin/laci kasir toko',
        '1102': 'Rekening penampung transfer bank / pembayaran non-tunai',
        '1103': 'Total nilai modal persediaan barang dagang di toko & gudang',
        '2101': 'Tagihan pembelian barang/bahan dari supplier yang belum lunas',
        '2102': 'Titipan pajak PPN 11% dari pembeli kasir (wajib disetor ke DJP)',
        '3101': 'Total modal awal & suntikan dana tambahan dari pemilik toko',
        '3102': 'Akumulasi laba bersih penjualan yang belum ditarik pemilik',
        '4101': 'Omzet kotor dari transaksi penjualan produk ke pelanggan',
        '4102': 'Pendapatan tambahan di luar transaksi penjualan produk utama',
        '5101': 'Harga Pokok Penjualan (HPP) - modal dasar produk yang terjual',
        '5102': 'Biaya operasional toko (listrik, gaji karyawan, sewa, perlengkapan)',
        '5103': 'Total potongan harga atau voucher promo yang diberikan ke pelanggan'
    };

    const cashBankAccounts = accounts.filter(acc => acc.type === 'Aset' && String(acc.code) !== '1103');
    const inventoryAccounts = accounts.filter(acc => String(acc.code) === '1103');
    const liabilityAccounts = accounts.filter(acc => acc.type === 'Liabilitas');
    const equityAccounts = accounts.filter(acc => acc.type === 'Ekuitas');
    const incomeExpenseAccounts = accounts.filter(acc => acc.type === 'Pendapatan' || acc.type === 'Biaya');

    const totalCashBank = cashBankAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);
    const totalInventory = inventoryAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);
    const totalLiabilities = liabilityAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);
    const totalEquity = equityAccounts.reduce((sum, a) => sum + (Number(a.calculated_balance !== undefined ? a.calculated_balance : a.balance) || 0), 0);

    const filteredAccounts = accounts.filter(acc => {
        // 1. Filter Tab Kategori
        if (activeTab === 'cash_bank' && (acc.type !== 'Aset' || String(acc.code) === '1103')) return false;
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
    const paginatedData = filteredAccounts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    useEffect(() => { 
        setCurrentPage(1); 
    }, [searchQuery, activeTab, startDate, endDate]);

    const handleResetDateFilter = () => {
        setStartDate('');
        setEndDate('');
        setShowDateFilter(false);
    };

    const renderAccountTypeBadge = (account) => {
        if (String(account.code) === '1103') {
            return (
                <span className="badge" style={{ backgroundColor: 'rgba(59, 130, 246, 0.12)', color: 'var(--accent)', border: '1px solid rgba(59, 130, 246, 0.25)', fontWeight: '700', fontSize: '11px' }}>
                    📦 Stok Barang
                </span>
            );
        }
        if (account.type === 'Aset') {
            return (
                <span className="badge" style={{ backgroundColor: 'rgba(16, 185, 129, 0.12)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.25)', fontWeight: '700', fontSize: '11px' }}>
                    💵 Kas & Bank
                </span>
            );
        }
        if (account.type === 'Liabilitas') {
            return (
                <span className="badge" style={{ backgroundColor: 'rgba(245, 158, 11, 0.12)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.25)', fontWeight: '700', fontSize: '11px' }}>
                    ⚖️ Hutang / Titipan
                </span>
            );
        }
        if (account.type === 'Ekuitas') {
            return (
                <span className="badge" style={{ backgroundColor: 'rgba(139, 92, 246, 0.12)', color: '#8b5cf6', border: '1px solid rgba(139, 92, 246, 0.25)', fontWeight: '700', fontSize: '11px' }}>
                    🏛️ Modal Pemilik
                </span>
            );
        }
        if (account.type === 'Pendapatan') {
            return (
                <span className="badge" style={{ backgroundColor: 'rgba(6, 182, 212, 0.12)', color: '#06b6d4', border: '1px solid rgba(6, 182, 212, 0.25)', fontWeight: '700', fontSize: '11px' }}>
                    💰 Pemasukan Toko
                </span>
            );
        }
        if (account.type === 'Biaya') {
            return (
                <span className="badge" style={{ backgroundColor: 'rgba(244, 63, 94, 0.12)', color: '#f43f5e', border: '1px solid rgba(244, 63, 94, 0.25)', fontWeight: '700', fontSize: '11px' }}>
                    🏷️ Biaya Operasional
                </span>
            );
        }
        return (
            <span className="badge badge-neutral">{typeLabels[account.type] || account.type}</span>
        );
    };

    const showChartOfAccountsInfo = () => {
        toast.custom((t) => (
            <div style={{
                background: 'var(--bg-panel)',
                padding: '24px',
                borderRadius: '16px',
                boxShadow: '0 10px 40px -10px rgba(0,0,0,0.2)',
                border: '1px solid var(--border)',
                maxWidth: '460px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
                animation: t.visible ? 'fade-in 0.3s ease-out' : 'fade-out 0.3s ease-in forwards'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '8px', borderRadius: '50%', color: '#3b82f6', display: 'flex' }}>
                        <Info size={24} />
                    </div>
                    <h4 style={{ margin: 0, fontWeight: '800', fontSize: '1.2rem', color: 'var(--text-main)' }}>Apa itu Daftar Kas & Akun?</h4>
                </div>
                <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: '1.6', color: 'var(--text-muted)' }}>
                    Daftar Kas & Akun adalah tempat memisahkan seluruh kantong uang dan aset bisnis Anda:
                    <br /><br />
                    • <strong>💵 Kas & Bank:</strong> Uang tunai yang ada di kasir & saldo rekening bank yang siap dipakai.<br />
                    • <strong>📦 Stok Barang:</strong> Modal toko yang saat ini masih berupa barang dagangan.<br />
                    • <strong>⚖️ Hutang & Titipan:</strong> Kewajiban yang harus dibayarkan (seperti hutang suplier & titipan PPN kasir).<br />
                    • <strong>🏛️ Modal & Keuntungan:</strong> Uang modal yang Anda tanam serta akumulasi laba toko.
                </p>
                <button 
                    onClick={() => toast.dismiss(t.id)}
                    style={{
                        padding: '10px 20px',
                        backgroundColor: 'var(--accent)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '10px',
                        fontWeight: '600',
                        cursor: 'pointer',
                        alignSelf: 'flex-end',
                        boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)'
                    }}
                >
                    Oke, Saya Paham
                </button>
            </div>
        ), {
            duration: Infinity,
            id: 'buku-rekening-info'
        });
    };

    return (
        <div className="animate-fade-in" style={{ paddingBottom: '3rem', color: 'var(--text-main)' }}>
            {/* Header Halaman & Aksi Cepat */}
            <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                    <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: '0 0 6px 0', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        Daftar Kas & Akun
                        <button 
                            onClick={showChartOfAccountsInfo}
                            style={{
                                background: 'rgba(59, 130, 246, 0.1)', border: 'none', 
                                padding: '6px', borderRadius: '50%',
                                color: '#3b82f6', cursor: 'pointer', display: 'flex',
                                transition: 'all 0.2s'
                            }}
                            title="Penjelasan Daftar Kas & Akun"
                        >
                            <Info size={18} />
                        </button>
                    </h1>
                    <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13.5px' }}>
                        Pantau posisi uang tunai, rekening bank, nilai stok barang, hutang, dan modal toko Anda secara real-time.
                    </p>
                </div>

                {/* Tombol Aksi Cepat Finansial */}
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                        onClick={() => handleOpenModal()}
                        className="btn-primary"
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '9px 16px',
                            borderRadius: '10px',
                            fontWeight: '700',
                            fontSize: '13px'
                        }}
                    >
                        <Plus size={16} />
                        <span>+ Tambah Rekening / Kas</span>
                    </button>
                    <button
                        onClick={() => navigate('/superadmin/capital-deposits')}
                        className="btn-outline"
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '8px 14px',
                            borderRadius: '10px',
                            fontWeight: '600',
                            fontSize: '13px'
                        }}
                    >
                        <Wallet size={15} color="var(--accent)" />
                        <span>Suntik & Tarik Modal</span>
                    </button>
                    <button
                        onClick={() => navigate('/superadmin/tax-payments')}
                        className="btn-outline"
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '8px 14px',
                            borderRadius: '10px',
                            fontWeight: '600',
                            fontSize: '13px'
                        }}
                    >
                        <Landmark size={15} color="#10b981" />
                        <span>Setor Pajak (PPN)</span>
                    </button>
                </div>
            </div>

            {/* 4 Kartu Ringkasan Finansial Utama (KPI) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', marginBottom: '20px' }}>
                {/* Card 1: Kas & Bank Siap Pakai */}
                <div 
                    onClick={() => { setActiveTab('cash_bank'); setCurrentPage(1); }}
                    className="glass hover-scale" 
                    style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '16px',
                        padding: '16px 18px',
                        border: activeTab === 'cash_bank' ? '2px solid #10b981' : '1px solid var(--border)',
                        boxShadow: 'var(--shadow-sm)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        transition: 'all 0.2s'
                    }}
                >
                    <div style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '12px',
                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                        color: '#10b981',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}>
                        <Wallet size={22} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Uang Kas & Bank (Cair)
                        </div>
                        <div style={{ fontSize: '19px', fontWeight: '800', color: '#10b981', margin: '2px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {formatCurrency(totalCashBank)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            Laci kasir + bank ({cashBankAccounts.length} akun)
                        </div>
                    </div>
                </div>

                {/* Card 2: Nilai Barang Gudang */}
                <div 
                    onClick={() => { setActiveTab('inventory'); setCurrentPage(1); }}
                    className="glass hover-scale" 
                    style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '16px',
                        padding: '16px 18px',
                        border: activeTab === 'inventory' ? '2px solid var(--accent)' : '1px solid var(--border)',
                        boxShadow: 'var(--shadow-sm)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        transition: 'all 0.2s'
                    }}
                >
                    <div style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '12px',
                        backgroundColor: 'rgba(59, 130, 246, 0.12)',
                        color: 'var(--accent)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}>
                        <Package size={22} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Nilai Stok Barang
                        </div>
                        <div style={{ fontSize: '19px', fontWeight: '800', color: 'var(--text-main)', margin: '2px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {formatCurrency(totalInventory)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            Modal di etalase & gudang (Akun 1103)
                        </div>
                    </div>
                </div>

                {/* Card 3: Hutang & Titipan Pajak */}
                <div 
                    onClick={() => { setActiveTab('liabilities'); setCurrentPage(1); }}
                    className="glass hover-scale" 
                    style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '16px',
                        padding: '16px 18px',
                        border: activeTab === 'liabilities' ? '2px solid #f59e0b' : '1px solid var(--border)',
                        boxShadow: 'var(--shadow-sm)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        transition: 'all 0.2s'
                    }}
                >
                    <div style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '12px',
                        backgroundColor: 'rgba(245, 158, 11, 0.12)',
                        color: '#f59e0b',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}>
                        <Receipt size={22} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Hutang & Titipan PPN
                        </div>
                        <div style={{ fontSize: '19px', fontWeight: '800', color: totalLiabilities > 0 ? '#f59e0b' : '#10b981', margin: '2px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {formatCurrency(totalLiabilities)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {totalLiabilities > 0 ? 'Kewajiban suplier & DJP' : 'Tidak ada tunggakan / Lunas'}
                        </div>
                    </div>
                </div>

                {/* Card 4: Modal & Keuntungan */}
                <div 
                    onClick={() => { setActiveTab('equity'); setCurrentPage(1); }}
                    className="glass hover-scale" 
                    style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '16px',
                        padding: '16px 18px',
                        border: activeTab === 'equity' ? '2px solid #8b5cf6' : '1px solid var(--border)',
                        boxShadow: 'var(--shadow-sm)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        transition: 'all 0.2s'
                    }}
                >
                    <div style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '12px',
                        backgroundColor: 'rgba(139, 92, 246, 0.12)',
                        color: '#8b5cf6',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}>
                        <Landmark size={22} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Modal & Keuntungan
                        </div>
                        <div style={{ fontSize: '19px', fontWeight: '800', color: '#8b5cf6', margin: '2px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {formatCurrency(totalEquity)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            Modal disetor + laba ditahan
                        </div>
                    </div>
                </div>
            </div>

            {/* Filter Tabs Kategori (Bahasa Awam) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
                <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px', flex: '1 1 auto' }}>
                    <button
                        type="button"
                        onClick={() => { setActiveTab('all'); setCurrentPage(1); }}
                        style={{
                            padding: '7px 13px',
                            borderRadius: '10px',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            border: activeTab === 'all' ? 'none' : '1px solid var(--border)',
                            backgroundColor: activeTab === 'all' ? 'var(--accent)' : 'var(--bg-panel)',
                            color: activeTab === 'all' ? '#ffffff' : 'var(--text-main)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        🌟 Semua ({accounts.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => { setActiveTab('cash_bank'); setCurrentPage(1); }}
                        style={{
                            padding: '7px 13px',
                            borderRadius: '10px',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            border: activeTab === 'cash_bank' ? 'none' : '1px solid var(--border)',
                            backgroundColor: activeTab === 'cash_bank' ? '#10b981' : 'var(--bg-panel)',
                            color: activeTab === 'cash_bank' ? '#ffffff' : 'var(--text-main)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        💵 Kas & Bank ({cashBankAccounts.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => { setActiveTab('inventory'); setCurrentPage(1); }}
                        style={{
                            padding: '7px 13px',
                            borderRadius: '10px',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            border: activeTab === 'inventory' ? 'none' : '1px solid var(--border)',
                            backgroundColor: activeTab === 'inventory' ? 'var(--accent)' : 'var(--bg-panel)',
                            color: activeTab === 'inventory' ? '#ffffff' : 'var(--text-main)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        📦 Stok Barang ({inventoryAccounts.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => { setActiveTab('liabilities'); setCurrentPage(1); }}
                        style={{
                            padding: '7px 13px',
                            borderRadius: '10px',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            border: activeTab === 'liabilities' ? 'none' : '1px solid var(--border)',
                            backgroundColor: activeTab === 'liabilities' ? '#f59e0b' : 'var(--bg-panel)',
                            color: activeTab === 'liabilities' ? '#ffffff' : 'var(--text-main)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        ⚖️ Hutang & Pajak ({liabilityAccounts.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => { setActiveTab('equity'); setCurrentPage(1); }}
                        style={{
                            padding: '7px 13px',
                            borderRadius: '10px',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            border: activeTab === 'equity' ? 'none' : '1px solid var(--border)',
                            backgroundColor: activeTab === 'equity' ? '#8b5cf6' : 'var(--bg-panel)',
                            color: activeTab === 'equity' ? '#ffffff' : 'var(--text-main)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        🏛️ Modal & Laba ({equityAccounts.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => { setActiveTab('income_expense'); setCurrentPage(1); }}
                        style={{
                            padding: '7px 13px',
                            borderRadius: '10px',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            border: activeTab === 'income_expense' ? 'none' : '1px solid var(--border)',
                            backgroundColor: activeTab === 'income_expense' ? '#06b6d4' : 'var(--bg-panel)',
                            color: activeTab === 'income_expense' ? '#ffffff' : 'var(--text-main)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        📊 Penjualan & Biaya ({incomeExpenseAccounts.length})
                    </button>
                </div>

                {/* Tombol Toggle Filter Tanggal Periode */}
                <button
                    type="button"
                    onClick={() => setShowDateFilter(!showDateFilter)}
                    className="btn-outline"
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 12px',
                        borderRadius: '9px',
                        fontSize: '12px',
                        backgroundColor: (startDate || endDate || showDateFilter) ? 'rgba(59, 130, 246, 0.08)' : 'transparent',
                        borderColor: (startDate || endDate) ? 'var(--accent)' : 'var(--border)',
                        color: (startDate || endDate) ? 'var(--accent)' : 'var(--text-main)',
                        fontWeight: (startDate || endDate) ? '700' : '500',
                        cursor: 'pointer'
                    }}
                >
                    <Calendar size={14} />
                    <span>Filter Periode {startDate && endDate ? `(${startDate} s/d ${endDate})` : ''}</span>
                    {showDateFilter ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
            </div>

            {/* Dropdown Filter Tanggal (Opsional) */}
            {showDateFilter && (
                <div className="glass animate-slide-up" style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderRadius: '16px',
                    padding: '1.25rem',
                    marginBottom: '1.25rem',
                    border: '1px solid var(--border)',
                    boxShadow: 'var(--shadow-sm)'
                }}>
                    <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1', minWidth: '170px' }}>
                            <label style={{ display: 'block', marginBottom: '6px', color: 'var(--text-main)', fontSize: '13px', fontWeight: '600' }}>Tanggal Mulai</label>
                            <div style={{ position: 'relative', display: 'flex' }}>
                                <Calendar size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                <DatePicker
                                    selected={startDate ? new Date(startDate) : null}
                                    onChange={(date) => {
                                        if (date) {
                                            const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                            setStartDate(localDate);
                                        } else {
                                            setStartDate('');
                                        }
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

                        <div style={{ flex: '1', minWidth: '170px' }}>
                            <label style={{ display: 'block', marginBottom: '6px', color: 'var(--text-main)', fontSize: '13px', fontWeight: '600' }}>Tanggal Akhir</label>
                            <div style={{ position: 'relative', display: 'flex' }}>
                                <Calendar size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                <DatePicker
                                    selected={endDate ? new Date(endDate) : null}
                                    onChange={(date) => {
                                        if (date) {
                                            const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                            setEndDate(localDate);
                                        } else {
                                            setEndDate('');
                                        }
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
                            <button
                                type="button"
                                onClick={handleResetDateFilter}
                                className="btn-outline"
                                style={{ height: '40px', padding: '0 14px', borderRadius: '10px', fontSize: '12.5px', fontWeight: '600' }}
                            >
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
                            }} 
                        />
                    </div>
                </div>
            )}

            {/* Search Bar & Informasi Rincian */}
            <div className="glass" style={{
                backgroundColor: 'var(--bg-panel)',
                borderRadius: '16px',
                padding: '14px 18px',
                marginBottom: '16px',
                border: '1px solid var(--border)',
                boxShadow: 'var(--shadow-sm)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px'
            }}>
                <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '420px' }}>
                    <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                        type="text"
                        placeholder="Cari nama akun, kode, atau keterangan..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="premium-input"
                        style={{ width: '100%', paddingLeft: '38px', height: '38px', fontSize: '13px' }}
                    />
                </div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Info size={15} color="var(--accent)" />
                    <span>Klik pada baris akun mana saja untuk melihat buku mutasi kas masuk/keluar.</span>
                </div>
            </div>

            {/* Tabel Akun & Saldo */}
            <div className="table-card">
                <Pagination 
                    position="top"
                    currentPage={currentPage} 
                    totalItems={filteredAccounts.length} 
                    itemsPerPage={itemsPerPage} 
                    onPageChange={setCurrentPage} 
                    onItemsPerPageChange={setItemsPerPage}
                    label="akun"
                />
                <div className="table-responsive">
                    <table className="modern-table">
                        <thead>
                            <tr>
                                <th style={{ width: '80px' }}>Kode</th>
                                <th>Nama Akun & Fungsi</th>
                                <th style={{ width: '160px' }}>Kategori Bisnis</th>
                                <th style={{ textAlign: 'right', width: '170px' }}>Saldo Saat Ini</th>
                                <th style={{ textAlign: 'center', width: '130px' }}>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <tr>
                                    <td colSpan="5" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                        <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px auto' }} />
                                        <div>Memuat data akun...</div>
                                    </td>
                                </tr>
                            ) : paginatedData.length > 0 ? (
                                paginatedData.map((account) => {
                                    const currentBal = account.calculated_balance !== undefined ? account.calculated_balance : account.balance;
                                    const subtitle = accountSubtitles[account.code] || account.description || 'Akun pembukuan operasional toko';

                                    return (
                                        <tr 
                                            key={account.id}
                                            onClick={() => handleOpenLedger(account)}
                                            style={{ cursor: 'pointer', transition: 'background-color 0.15s' }}
                                            className="hover-bg-muted"
                                            title="Klik untuk melihat histori mutasi saldo akun ini"
                                        >
                                            <td style={{ fontWeight: '800', color: 'var(--text-muted)', fontSize: '13px' }}>
                                                {account.code}
                                            </td>
                                            <td style={{ minWidth: '240px' }}>
                                                <div style={{ fontWeight: '700', color: 'var(--text-main)', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    {account.name}
                                                </div>
                                                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: '1.4' }}>
                                                    {subtitle}
                                                </div>
                                            </td>
                                            <td>
                                                {renderAccountTypeBadge(account)}
                                            </td>
                                            <td 
                                                style={{ textAlign: 'right', fontWeight: '800', fontSize: '14px' }}
                                                title="Klik untuk melihat histori pembentuk saldo ini"
                                            >
                                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                                                    <span style={{ 
                                                        color: currentBal < 0 
                                                            ? 'var(--danger)' 
                                                            : (account.type === 'Aset' && String(account.code) !== '1103') 
                                                                ? '#10b981' 
                                                                : 'var(--text-main)' 
                                                    }}>
                                                        {formatCurrency(currentBal)}
                                                    </span>
                                                    <Eye size={13} style={{ color: 'var(--accent)', opacity: 0.7 }} />
                                                </div>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '6px' }}>
                                                    {/* Tombol Lihat Mutasi Buku Besar */}
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleOpenLedger(account);
                                                        }}
                                                        style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '4px',
                                                            padding: '5px 10px',
                                                            borderRadius: '8px',
                                                            fontSize: '11.5px',
                                                            fontWeight: '700',
                                                            backgroundColor: 'rgba(59, 130, 246, 0.08)',
                                                            color: 'var(--accent)',
                                                            border: '1px solid rgba(59, 130, 246, 0.25)',
                                                            cursor: 'pointer',
                                                            transition: 'all 0.15s ease'
                                                        }}
                                                        className="hover-scale"
                                                        title="Lihat Histori Mutasi Transaksi (Buku Besar)"
                                                    >
                                                        <BookOpen size={13} />
                                                        <span>Mutasi</span>
                                                    </button>

                                                    {!account.is_system ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleOpenModal(account);
                                                                }}
                                                                className="table-action-btn edit"
                                                                title="Edit Nama Akun"
                                                            >
                                                                <Edit2 size={13} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleDelete(account.id);
                                                                }}
                                                                className="table-action-btn delete"
                                                                title="Hapus Akun"
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <span 
                                                            className="badge badge-neutral" 
                                                            style={{ fontSize: '10.5px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                                            title="Akun inti pembukuan toko otomatis (tidak bisa dihapus)"
                                                        >
                                                            <Lock size={10} /> Sistem
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            ) : (
                                <tr>
                                    <td colSpan="5" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                        {searchQuery || startDate || endDate ? 'Tidak ada akun yang cocok dengan pencarian atau filter.' : 'Belum ada akun di kategori ini.'}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <Pagination 
                    position="bottom"
                    currentPage={currentPage} 
                    totalItems={filteredAccounts.length} 
                    itemsPerPage={itemsPerPage} 
                    onPageChange={setCurrentPage} 
                />
            </div>

            {/* Modal Tambah/Edit Akun */}
            {isModalOpen && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(0, 0, 0, 0.5)',
                    backdropFilter: 'blur(4px)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    paddingTop: 'clamp(2rem, 5vh, 4rem)',
                    overflowY: 'auto',
                    zIndex: 50,
                    padding: '24px'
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
                            <button onClick={handleCloseModal} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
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
                                            value={formData.code}
                                            onChange={(e) => setFormData({...formData, code: e.target.value})}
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
                                        <span>Harta / Kas (Khusus Penyimpanan Uang)</span>
                                    </div>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
                                        *Penambahan akun baru dibatasi khusus untuk tempat penyimpanan uang (Kas/Bank/E-Wallet).
                                    </p>
                                </div>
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
            )}

            {/* Modal Histori & Mutasi Saldo Akun (Ledger Breakdown) */}
            {isLedgerOpen && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(15, 23, 42, 0.7)',
                    backdropFilter: 'blur(8px)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    paddingTop: 'clamp(2rem, 5vh, 4rem)',
                    overflowY: 'auto',
                    zIndex: 1000,
                    padding: '20px'
                }}>
                    <div className="glass animate-slide-up" style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '24px',
                        width: '100%',
                        maxWidth: '920px',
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
                                            selected={ledgerStartDate ? new Date(ledgerStartDate) : null}
                                            onChange={(date) => {
                                                if (date) {
                                                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                                    setLedgerStartDate(localDate);
                                                } else {
                                                    setLedgerStartDate('');
                                                }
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
                                            selected={ledgerEndDate ? new Date(ledgerEndDate) : null}
                                            onChange={(date) => {
                                                if (date) {
                                                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                                    setLedgerEndDate(localDate);
                                                } else {
                                                    setLedgerEndDate('');
                                                }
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
                                    ) : (
                                        /* Akun Standar */
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                                            <div style={{ background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.1) 0%, rgba(37, 99, 235, 0.05) 100%)', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--accent)', fontWeight: '700' }}>Saldo Akun Saat Ini</div>
                                                <div style={{ fontSize: '1.5rem', fontWeight: '900', color: ledgerData.account.balance < 0 ? 'var(--danger)' : 'var(--accent)', marginTop: '2px' }}>
                                                    Rp {Number(ledgerData.account.balance || 0).toLocaleString('id-ID')}
                                                </div>
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                    {ledgerData.summary.normal_balance_side}
                                                </div>
                                            </div>

                                            <div style={{ background: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: '600' }}>Total Debit (Sisi Kiri)</div>
                                                <div style={{ fontSize: '1.3rem', fontWeight: '800', color: '#059669', marginTop: '2px' }}>
                                                    Rp {Number(ledgerData.summary.total_debit || 0).toLocaleString('id-ID')}
                                                </div>
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                    {ledgerData.account.is_debit_normal ? 'Penambahan Saldo (+)' : 'Pengurangan Saldo (-)'}
                                                </div>
                                            </div>

                                            <div style={{ background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '14px', padding: '14px' }}>
                                                <div style={{ fontSize: '0.75rem', color: '#dc2626', fontWeight: '600' }}>Total Kredit (Sisi Kanan)</div>
                                                <div style={{ fontSize: '1.3rem', fontWeight: '800', color: '#dc2626', marginTop: '2px' }}>
                                                    Rp {Number(ledgerData.summary.total_credit || 0).toLocaleString('id-ID')}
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
            )}

            {/* Modal Setor Pajak PPN (Akun 2102) */}
            {isTaxModalOpen && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(15, 23, 42, 0.75)',
                    backdropFilter: 'blur(8px)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    paddingTop: 'clamp(2rem, 5vh, 4rem)',
                    overflowY: 'auto',
                    zIndex: 1100,
                    padding: '20px'
                }}>
                    <div className="glass animate-slide-up" style={{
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
                                onClick={() => setIsTaxModalOpen(false)}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '6px', borderRadius: '8px', display: 'flex' }}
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
                                    onClick={() => setTaxAmount(taxTargetAccount?.balance > 0 ? taxTargetAccount.balance : '')}
                                    style={{
                                        fontSize: '11.5px',
                                        fontWeight: '700',
                                        padding: '5px 10px',
                                        borderRadius: '8px',
                                        backgroundColor: '#fff',
                                        color: 'var(--danger)',
                                        border: '1px solid rgba(239, 68, 68, 0.3)',
                                        cursor: 'pointer'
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
                                        max={taxTargetAccount?.balance || undefined}
                                        required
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
                                        value={taxAccountId}
                                        onChange={(e) => setTaxAccountId(e.target.value)}
                                        className="premium-input"
                                        style={{ width: '100%', height: '42px', fontSize: '13px' }}
                                    >
                                        <option value="" disabled>-- Pilih Akun Kas / Bank --</option>
                                        {accounts
                                            .filter(acc => acc.type === 'Aset' && !['1102', '1103'].includes(String(acc.code)))
                                            .map(acc => (
                                                <option key={acc.id} value={acc.id}>
                                                    {String(acc.code) === '1101' ? '💵' : '🏦'} {acc.code} - {acc.name} (Saldo: {formatCurrency(acc.balance)})
                                                </option>
                                            ))
                                        }
                                    </select>
                                </div>

                                {/* Tanggal Setor */}
                                <div>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                        Tanggal Penyetoran <span style={{ color: 'var(--danger)' }}>*</span>
                                    </label>
                                    <input
                                        type="date"
                                        required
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
                                    onClick={() => setIsTaxModalOpen(false)}
                                    className="btn-outline"
                                    style={{ padding: '10px 20px', borderRadius: '12px', fontWeight: '600' }}
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={isTaxSubmitting}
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
                                        cursor: isTaxSubmitting ? 'not-allowed' : 'pointer',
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
            )}
        </div>
    );
};

export default Accounts;
