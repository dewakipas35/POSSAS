import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import { 
    Landmark, Receipt, Plus, Search, CheckCircle, 
    AlertCircle, FileText, X, Loader2, Info, ShieldCheck, 
    Wallet, ArrowRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const TaxPayments = () => {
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
        date: new Date().toISOString().split('T')[0],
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
        const validCashAccounts = cashAccounts.filter(a => !['1102', '1103'].includes(String(a.code)));
        const defaultCash = validCashAccounts.find(a => String(a.code) === '1101') || validCashAccounts[0];

        setFormData({
            amount: unpaidBalance > 0 ? unpaidBalance : '',
            account_id: defaultCash ? defaultCash.id : '',
            date: new Date().toISOString().split('T')[0],
            reference_no: '',
            notes: 'Penyetoran PPN ke Kas Negara'
        });
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const numAmount = Number(formData.amount);
        if (!numAmount || numAmount <= 0) {
            return toast.error('Masukkan nominal penyetoran yang valid');
        }
        if (!formData.account_id) {
            return toast.error('Pilih akun kas / bank pembayaran');
        }
        if (numAmount > unpaidBalance) {
            return toast.error(`Nominal melebihi kewajiban PPN yang belum disetor (${formatCurrency(unpaidBalance)})`);
        }

        const selectedAccount = cashAccounts.find(a => String(a.id) === String(formData.account_id));
        if (selectedAccount && numAmount > (selectedAccount.balance || 0)) {
            return toast.error(`Saldo ${selectedAccount.name} (${formatCurrency(selectedAccount.balance)}) tidak mencukupi`);
        }

        setIsSubmitting(true);
        try {
            const res = await api.post('/tax-payments', {
                amount: numAmount,
                account_id: formData.account_id,
                date: formData.date,
                reference_no: formData.reference_no,
                notes: formData.notes
            });
            toast.success(res.data?.message || 'Penyetoran PPN berhasil dibukukan');
            handleCloseModal();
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

    const paginatedData = filteredHistory.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery]);

    const selectedAccount = cashAccounts.find(a => String(a.id) === String(formData.account_id));
    const selectedAccountBalance = selectedAccount ? Number(selectedAccount.balance) || 0 : 0;
    const inputAmountNum = Number(formData.amount) || 0;
    const isBalanceInsufficient = selectedAccount && inputAmountNum > selectedAccountBalance;
    const isOverTax = inputAmountNum > unpaidBalance;

    return (
        <div className="animate-fade-in" style={{ paddingBottom: '3rem', color: 'var(--text-main)' }}>
            {/* Header Halaman (Hanya 1 Tombol Utama di Sini) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
                <div>
                    <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Landmark size={28} color="var(--accent)" />
                        Setor Pajak (PPN)
                    </h1>
                    <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '14px' }}>
                        Kelola dan catat penyetoran titipan pajak PPN ke kas negara (Akun 2102).
                    </p>
                </div>

                {/* Tombol Aksi Tunggal yang Pintar */}
                <button
                    onClick={handleOpenModal}
                    className="btn-primary"
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '10px 20px',
                        borderRadius: '12px',
                        fontWeight: '700',
                        fontSize: '13.5px',
                        backgroundColor: unpaidBalance > 0 ? '#10b981' : 'var(--bg-panel)',
                        border: unpaidBalance > 0 ? 'none' : '1px solid var(--border)',
                        color: unpaidBalance > 0 ? '#ffffff' : 'var(--text-main)',
                        cursor: 'pointer',
                        boxShadow: unpaidBalance > 0 ? '0 4px 14px -2px rgba(16, 185, 129, 0.45)' : 'var(--shadow-sm)',
                        transition: 'all 0.2s ease'
                    }}
                >
                    {unpaidBalance > 0 ? (
                        <>
                            <Plus size={18} />
                            <span>Setor Pajak Sekarang ({formatCurrency(unpaidBalance)})</span>
                        </>
                    ) : (
                        <>
                            <ShieldCheck size={18} color="#10b981" />
                            <span>Status PPN Lunas (Rp 0)</span>
                        </>
                    )}
                </button>
            </div>

            {/* Hero Summary Cards (3 Kartu Ringkasan) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                {/* Card 1: Kewajiban Saat Ini (Belum Disetor) - Adaptif jika Rp 0 */}
                <div className="glass" style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '20px',
                    border: unpaidBalance > 0 ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid rgba(16, 185, 129, 0.3)',
                    boxShadow: 'var(--shadow-md)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px',
                    position: 'relative',
                    overflow: 'hidden'
                }}>
                    <div style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '14px',
                        backgroundColor: unpaidBalance > 0 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                        color: unpaidBalance > 0 ? 'var(--danger)' : '#10b981',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}>
                        {unpaidBalance > 0 ? <AlertCircle size={28} /> : <ShieldCheck size={28} />}
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            PPN Belum Disetor (Kewajiban)
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: '800', color: unpaidBalance > 0 ? 'var(--danger)' : '#10b981', margin: '4px 0 2px 0' }}>
                            {formatCurrency(unpaidBalance)}
                        </div>
                        <div style={{ fontSize: '12px', color: unpaidBalance > 0 ? 'var(--danger)' : '#10b981', fontWeight: '600' }}>
                            {unpaidBalance > 0 ? '⚠️ Perlu disetor ke DJP / Kas Negara' : '🛡️ Nihil / Lunas (Tidak ada tunggakan)'}
                        </div>
                    </div>
                </div>

                {/* Card 2: Total PPN Terkumpul */}
                <div className="glass" style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '20px',
                    border: '1px solid var(--border)',
                    boxShadow: 'var(--shadow-md)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px'
                }}>
                    <div style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '14px',
                        backgroundColor: 'rgba(59, 130, 246, 0.12)',
                        color: 'var(--accent)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}>
                        <Receipt size={28} />
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Total PPN Terkumpul
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: '800', color: 'var(--text-main)', margin: '4px 0 2px 0' }}>
                            {formatCurrency(summary.total_tax_collected)}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            Akumulasi titipan pajak dari kasir
                        </div>
                    </div>
                </div>

                {/* Card 3: Total PPN Sudah Disetor */}
                <div className="glass" style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '20px',
                    border: '1px solid var(--border)',
                    boxShadow: 'var(--shadow-md)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px'
                }}>
                    <div style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '14px',
                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                        color: '#10b981',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}>
                        <CheckCircle size={28} />
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Total PPN Sudah Disetor
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: '800', color: '#10b981', margin: '4px 0 2px 0' }}>
                            {formatCurrency(summary.total_tax_paid)}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            Telah disetor resmi ke kas negara
                        </div>
                    </div>
                </div>
            </div>

            {/* Edukasi PPN Singkat & Jelas */}
            <div style={{
                backgroundColor: 'var(--bg-panel)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 20px',
                marginBottom: '24px',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                fontSize: '13px',
                boxShadow: 'var(--shadow-sm)'
            }}>
                <div style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(59, 130, 246, 0.12)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                }}>
                    <Info size={20} />
                </div>
                <div style={{ flex: 1, lineHeight: '1.5', color: 'var(--text-muted)' }}>
                    <strong style={{ color: 'var(--text-main)' }}>💡 Bagaimana Alur Pajak PPN?</strong> PPN (11%) adalah titipan uang dari pembeli saat transaksi kasir. Uang ini bukan pendapatan toko, melainkan ditampung sementara di <strong>Akun 2102 (Titipan Pajak)</strong>. Saat menyetor pajak, saldo kas/bank toko akan berkurang dan kewajiban PPN akan otomatis lunas tanpa mengurangi modal disetor toko.
                </div>
            </div>

            {/* Filter Bar & Tabel Riwayat (Hanya Search Bar, Tanpa Tombol Duplikat) */}
            <div className="glass" style={{
                backgroundColor: 'var(--bg-panel)',
                borderRadius: 'var(--radius-lg)',
                padding: '16px 20px',
                boxShadow: 'var(--shadow-md)',
                marginBottom: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px'
            }}>
                <div style={{ fontWeight: '700', fontSize: '15px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FileText size={18} color="var(--accent)" />
                    Riwayat Penyetoran Pajak PPN
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 280px', justifyContent: 'flex-end' }}>
                    <div style={{ position: 'relative', width: '100%', maxWidth: '360px' }}>
                        <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                        <input
                            type="text"
                            placeholder="Cari keterangan, akun kas, no bukti..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="premium-input"
                            style={{ paddingLeft: '38px', width: '100%', height: '38px', fontSize: '13px' }}
                        />
                    </div>
                </div>
            </div>

            {/* Tabel Penyetoran */}
            <div className="table-card">
                <Pagination
                    position="top"
                    currentPage={currentPage}
                    totalItems={filteredHistory.length}
                    itemsPerPage={itemsPerPage}
                    onPageChange={setCurrentPage}
                    onItemsPerPageChange={setItemsPerPage}
                    label="penyetoran"
                />

                {isLoading ? (
                    <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px auto' }} />
                        <div>Memuat data penyetoran pajak...</div>
                    </div>
                ) : (
                    <div className="table-responsive">
                        <table className="modern-table">
                            <thead>
                                <tr>
                                    <th style={{ width: '160px' }}>Tanggal & Waktu</th>
                                    <th>Keterangan / NTPN</th>
                                    <th>Sumber Dana</th>
                                    <th style={{ textAlign: 'right', width: '180px' }}>Nominal Disetor</th>
                                    <th style={{ textAlign: 'center', width: '120px' }}>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedData.length > 0 ? (
                                    paginatedData.map((item, idx) => (
                                        <tr key={item.id || idx}>
                                            <td style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
                                                {formatDate(item.date)}
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: '600', color: 'var(--text-main)' }}>
                                                    {item.description}
                                                </div>
                                            </td>
                                            <td>
                                                <span className="badge badge-neutral" style={{ fontWeight: '600' }}>
                                                    {item.cash_account_name}
                                                </span>
                                            </td>
                                            <td style={{ textAlign: 'right', fontWeight: '800', color: '#10b981', fontSize: '14px' }}>
                                                {formatCurrency(item.amount)}
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                    <CheckCircle size={12} /> Disetor
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan="5" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                            {searchQuery ? 'Tidak ada riwayat penyetoran yang cocok dengan pencarian.' : 'Belum ada riwayat penyetoran pajak PPN yang tercatat.'}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                <Pagination
                    position="bottom"
                    currentPage={currentPage}
                    totalItems={filteredHistory.length}
                    itemsPerPage={itemsPerPage}
                    onPageChange={setCurrentPage}
                />
            </div>

            {/* Modal Setor Pajak PPN yang Ramah, Tidak Terpotong, & Bisa Di-scroll */}
            {isModalOpen && (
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
                    padding: '16px'
                }}>
                    <div className="glass animate-slide-up" style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '20px',
                        width: '100%',
                        maxWidth: '540px',
                        maxHeight: 'min(90vh, 720px)',
                        display: 'flex',
                        flexDirection: 'column',
                        boxShadow: 'var(--shadow-xl)',
                        border: '1px solid var(--border)',
                        overflow: 'hidden'
                    }}>
                        {/* Header Modal - Pinned / Sticky di atas */}
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '16px 24px',
                            borderBottom: '1px solid var(--border)',
                            background: 'var(--bg-hover)',
                            flexShrink: 0
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{
                                    width: '38px',
                                    height: '38px',
                                    borderRadius: '10px',
                                    background: unpaidBalance > 0 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                                    color: unpaidBalance > 0 ? '#10b981' : 'var(--accent)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0
                                }}>
                                    <Landmark size={20} />
                                </div>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: '800', color: 'var(--text-main)' }}>
                                        Setor Pajak PPN ke Kas Negara
                                    </h3>
                                    <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                        Akun: 2102 - Titipan Pajak (PPN)
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={handleCloseModal}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '6px', borderRadius: '8px', display: 'flex' }}
                                className="hover-bg"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Modal Body & Content */}
                        {unpaidBalance <= 0 ? (
                            <div style={{ padding: '32px 24px', textAlign: 'center', overflowY: 'auto' }}>
                                <div style={{
                                    width: '64px',
                                    height: '64px',
                                    borderRadius: '50%',
                                    backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                    color: '#10b981',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    margin: '0 auto 16px auto'
                                }}>
                                    <CheckCircle size={36} />
                                </div>
                                <h4 style={{ fontSize: '18px', fontWeight: '800', color: '#10b981', margin: '0 0 8px 0' }}>
                                    Semua Kewajiban PPN Lunas!
                                </h4>
                                <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: '1.6', margin: '0 0 24px 0' }}>
                                    Toko Anda saat ini tidak memiliki saldo titipan PPN yang tertunggak (Saldo Akun 2102 = <strong>Rp 0</strong>). Penyetoran baru dapat dilakukan setelah ada transaksi penjualan kasir yang memungut PPN.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    className="btn-primary"
                                    style={{
                                        padding: '10px 24px',
                                        borderRadius: '12px',
                                        fontWeight: '700',
                                        width: '100%',
                                        backgroundColor: '#10b981'
                                    }}
                                >
                                    Tutup
                                </button>
                            </div>
                        ) : (
                            /* Form dengan Scrollable Body & Sticky Footer */
                            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden', margin: 0 }}>
                                <div style={{
                                    padding: '20px 24px',
                                    overflowY: 'auto',
                                    flex: 1,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '16px'
                                }}>
                                    {/* Card Saldo Kewajiban Saat Ini */}
                                    <div style={{
                                        padding: '14px 18px',
                                        borderRadius: '14px',
                                        backgroundColor: 'rgba(239, 68, 68, 0.08)',
                                        border: '1px solid rgba(239, 68, 68, 0.25)'
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                            <div style={{ fontSize: '12px', color: 'var(--danger)', fontWeight: '700' }}>
                                                Total Kewajiban PPN Belum Disetor:
                                            </div>
                                            <div style={{ fontSize: '20px', fontWeight: '900', color: 'var(--danger)' }}>
                                                {formatCurrency(unpaidBalance)}
                                            </div>
                                        </div>

                                        {/* Quick Chips Preset */}
                                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Pilihan cepat:</span>
                                            <button
                                                type="button"
                                                onClick={() => setFormData({ ...formData, amount: unpaidBalance })}
                                                style={{
                                                    fontSize: '11.5px',
                                                    fontWeight: '700',
                                                    padding: '4px 10px',
                                                    borderRadius: '8px',
                                                    backgroundColor: '#ffffff',
                                                    color: 'var(--danger)',
                                                    border: '1px solid rgba(239, 68, 68, 0.3)',
                                                    cursor: 'pointer'
                                                }}
                                                className="hover-scale"
                                            >
                                                100% (Setor Penuh)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFormData({ ...formData, amount: Math.floor(unpaidBalance * 0.5) })}
                                                style={{
                                                    fontSize: '11.5px',
                                                    fontWeight: '600',
                                                    padding: '4px 10px',
                                                    borderRadius: '8px',
                                                    backgroundColor: 'var(--bg-panel)',
                                                    color: 'var(--text-main)',
                                                    border: '1px solid var(--border)',
                                                    cursor: 'pointer'
                                                }}
                                                className="hover-scale"
                                            >
                                                50%
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFormData({ ...formData, amount: Math.floor(unpaidBalance * 0.25) })}
                                                style={{
                                                    fontSize: '11.5px',
                                                    fontWeight: '600',
                                                    padding: '4px 10px',
                                                    borderRadius: '8px',
                                                    backgroundColor: 'var(--bg-panel)',
                                                    color: 'var(--text-main)',
                                                    border: '1px solid var(--border)',
                                                    cursor: 'pointer'
                                                }}
                                                className="hover-scale"
                                            >
                                                25%
                                            </button>
                                        </div>
                                    </div>

                                    {/* Nominal Setoran dengan CurrencyInput */}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                            Nominal Penyetoran <span style={{ color: 'var(--danger)' }}>*</span>
                                        </label>
                                        <CurrencyInput
                                            value={formData.amount}
                                            onChange={(val) => setFormData({ ...formData, amount: val })}
                                            placeholder="0"
                                            required
                                            style={{ height: '42px', fontSize: '15px', fontWeight: '700' }}
                                        />
                                        {isOverTax && (
                                            <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '4px', fontWeight: '600' }}>
                                                ⚠️ Nominal melebihi sisa kewajiban PPN ({formatCurrency(unpaidBalance)})
                                            </div>
                                        )}
                                    </div>

                                    {/* Sumber Dana (Kas / Bank) */}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-main)', marginBottom: '6px' }}>
                                            Sumber Dana Kas / Bank <span style={{ color: 'var(--danger)' }}>*</span>
                                        </label>
                                        <select
                                            required
                                            value={formData.account_id}
                                            onChange={(e) => setFormData({ ...formData, account_id: e.target.value })}
                                            className="premium-input"
                                            style={{ width: '100%', height: '42px', fontSize: '13px' }}
                                        >
                                            <option value="" disabled>-- Pilih Kas atau Rekening Bank --</option>
                                            {cashAccounts
                                                .filter(acc => !['1102', '1103'].includes(String(acc.code)))
                                                .map(acc => (
                                                    <option key={acc.id} value={acc.id}>
                                                        {String(acc.code) === '1101' ? '💵' : '🏦'} {acc.code} - {acc.name} (Saldo: {formatCurrency(acc.balance)})
                                                    </option>
                                                ))
                                            }
                                        </select>
                                        {isBalanceInsufficient && (
                                            <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '4px', fontWeight: '600' }}>
                                                ⚠️ Saldo akun {selectedAccount?.name} ({formatCurrency(selectedAccountBalance)}) tidak mencukupi untuk setor {formatCurrency(inputAmountNum)}
                                            </div>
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
                                        onClick={handleCloseModal}
                                        className="btn-outline"
                                        style={{ padding: '9px 18px', borderRadius: '10px', fontWeight: '600' }}
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || isBalanceInsufficient || isOverTax || inputAmountNum <= 0}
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
                                            cursor: (isSubmitting || isBalanceInsufficient || isOverTax || inputAmountNum <= 0) ? 'not-allowed' : 'pointer',
                                            opacity: (isSubmitting || isBalanceInsufficient || isOverTax || inputAmountNum <= 0) ? 0.6 : 1,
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
