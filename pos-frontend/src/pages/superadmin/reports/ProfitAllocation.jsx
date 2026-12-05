import React, { useState, useEffect } from 'react';
import CurrencyInput from '../../../components/CurrencyInput';
import CustomSelect from '../../../components/CustomSelect';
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
    Banknote
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import useAutoRefresh from '../../../hooks/useAutoRefresh';

const ProfitAllocation = () => {
    // Data State
    const [accounts, setAccounts] = useState([]);
    const [historyList, setHistoryList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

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

    // Accounts helper
    const profitAccount = accounts.find(a => String(a.code) === '3102');
    const kasFisikAccount = accounts.find(a => String(a.code) === '1101');
    const equityAccount = accounts.find(a => String(a.code) === '3101');
    const bankAccounts = accounts.filter(a => a.type === 'Aset' && String(a.code) !== '1101' && !['1102', '1103'].includes(String(a.code)));

    const availableProfit = Number(profitAccount?.balance || 0);
    const cashBalance = Number(kasFisikAccount?.balance || 0);
    const capitalBalance = Number(equityAccount?.balance || 0);
    const totalBankBalance = bankAccounts.reduce((sum, b) => sum + Number(b.balance || 0), 0);

    // Default target bank selection
    useEffect(() => {
        if (bankAccounts.length > 0 && !targetBankId) {
            setTargetBankId(bankAccounts[0].id);
        }
    }, [bankAccounts, targetBankId]);

    const activeBank = bankAccounts.find(b => String(b.id) === String(targetBankId)) || bankAccounts[0];
    const amountNum = parseFloat(amount) || 0;

    // Maximum calculation based on action
    let maxAllowed = 0;
    if (actionType === 'tarik_tunai') {
        maxAllowed = Math.max(0, Math.min(availableProfit, cashBalance));
    } else if (actionType === 'tabung_bank') {
        maxAllowed = Math.max(0, Math.min(availableProfit, cashBalance));
    } else if (actionType === 'tarik_bank') {
        // Cairkan dari bank bisa mencairkan saldo bank yang ada (didukung laba & modal toko)
        const totalEquityAvailable = Math.max(0, capitalBalance + Math.max(0, availableProfit));
        maxAllowed = Math.max(0, Math.min(Number(activeBank?.balance || 0), totalEquityAvailable));
    } else if (actionType === 'reinvestasi') {
        maxAllowed = Math.max(0, availableProfit);
    }

    // Overdraft / limit warnings
    let validationError = null;
    if (amountNum > 0) {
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
            const totalEquityAvailable = capitalBalance + Math.max(0, availableProfit);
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
        if (maxAllowed <= 0) return;
        const calculated = Math.floor(maxAllowed * (percentage / 100));
        setAmount(calculated);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submitting) return;

        if (amountNum <= 0) {
            toast.error('Masukkan nominal alokasi yang valid');
            return;
        }

        if (validationError) {
            toast.error(validationError);
            return;
        }

        if (['tarik_bank', 'tabung_bank'].includes(actionType) && !targetBankId) {
            toast.error(actionType === 'tabung_bank' ? 'Pilih rekening bank toko tujuan tabungan' : 'Pilih rekening bank sumber dana');
            return;
        }

        setSubmitting(true);
        try {
            const payload = {
                action_type: actionType,
                amount: amountNum,
                account_id: ['tarik_bank', 'tabung_bank'].includes(actionType) ? targetBankId : undefined,
                description: description.trim() || undefined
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

    return (
        <div style={{ padding: '24px', backgroundColor: 'var(--bg-app)', minHeight: '100vh', color: 'var(--text-main)' }}>
            
            {/* Page Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                    <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ padding: '8px', borderRadius: '10px', backgroundColor: 'rgba(16, 185, 129, 0.12)', color: 'var(--success)' }}>
                            <TrendingUp size={24} />
                        </div>
                        Kelola & Tarik Keuntungan Usaha
                    </h1>
                    <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '14px' }}>
                        Bagi hasil laba untuk bos, setor uang laci ke rekening bank toko, atau reinvestasikan kembali menjadi modal usaha.
                    </p>
                </div>

                <button
                    onClick={() => fetchData()}
                    className="btn-outline"
                    disabled={loading}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 16px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-panel)',
                        color: 'var(--text-main)',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: '500'
                    }}
                >
                    <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                    Segarkan Data
                </button>
            </div>

            {/* 4 Financial Health Overview Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '28px' }}>
                {/* 1. Laba Bersih Toko (3102) */}
                <div style={{ 
                    backgroundColor: 'var(--bg-panel)', 
                    padding: '18px 20px', 
                    borderRadius: 'var(--radius-lg)', 
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    boxShadow: 'var(--shadow-sm)',
                    position: 'relative',
                    overflow: 'hidden'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                        <div>
                            <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--success)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Keuntungan Bersih Toko (3102)
                            </span>
                            <div style={{ fontSize: '22px', fontWeight: '800', color: 'var(--text-main)', marginTop: '4px' }}>
                                {formatCurrency(availableProfit)}
                            </div>
                        </div>
                        <div style={{ padding: '10px', borderRadius: '12px', backgroundColor: 'rgba(16, 185, 129, 0.15)', color: 'var(--success)' }}>
                            <TrendingUp size={22} />
                        </div>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        Akumulasi laba bersih penjualan yang berhak dialokasikan / ditarik.
                    </div>
                </div>

                {/* 2. Kas Fisik Laci Kasir (1101) */}
                <div style={{ 
                    backgroundColor: 'var(--bg-panel)', 
                    padding: '18px 20px', 
                    borderRadius: 'var(--radius-lg)', 
                    border: '1px solid rgba(37, 99, 235, 0.25)',
                    boxShadow: 'var(--shadow-sm)'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                        <div>
                            <span style={{ fontSize: '12px', fontWeight: '600', color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Uang Kas di Laci Kasir (1101)
                            </span>
                            <div style={{ fontSize: '22px', fontWeight: '800', color: 'var(--text-main)', marginTop: '4px' }}>
                                {formatCurrency(cashBalance)}
                            </div>
                        </div>
                        <div style={{ padding: '10px', borderRadius: '12px', backgroundColor: 'rgba(37, 99, 235, 0.12)', color: '#2563eb' }}>
                            <Wallet size={22} />
                        </div>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        Uang fisik di toko. Batas maksimal penarikan tunai & setor ke bank.
                    </div>
                </div>

                {/* 3. Saldo Rekening Bank Toko */}
                <div style={{ 
                    backgroundColor: 'var(--bg-panel)', 
                    padding: '18px 20px', 
                    borderRadius: 'var(--radius-lg)', 
                    border: '1px solid rgba(124, 58, 237, 0.25)',
                    boxShadow: 'var(--shadow-sm)'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                        <div>
                            <span style={{ fontSize: '12px', fontWeight: '600', color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Rekening Bank Toko
                            </span>
                            <div style={{ fontSize: '22px', fontWeight: '800', color: 'var(--text-main)', marginTop: '4px' }}>
                                {formatCurrency(totalBankBalance)}
                            </div>
                        </div>
                        <div style={{ padding: '10px', borderRadius: '12px', backgroundColor: 'rgba(124, 58, 237, 0.12)', color: '#7c3aed' }}>
                            <Landmark size={22} />
                        </div>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        Saldo non-tunai di rekening toko ({bankAccounts.length} rekening terdaftar).
                    </div>
                </div>

                {/* 4. Modal Pokok Toko (3101) */}
                <div style={{ 
                    backgroundColor: 'var(--bg-panel)', 
                    padding: '18px 20px', 
                    borderRadius: 'var(--radius-lg)', 
                    border: '1px solid rgba(79, 70, 229, 0.25)',
                    boxShadow: 'var(--shadow-sm)'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                        <div>
                            <span style={{ fontSize: '12px', fontWeight: '600', color: '#4f46e5', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Modal Pokok Pemilik (3101)
                            </span>
                            <div style={{ fontSize: '22px', fontWeight: '800', color: 'var(--text-main)', marginTop: '4px' }}>
                                {formatCurrency(capitalBalance)}
                            </div>
                        </div>
                        <div style={{ padding: '10px', borderRadius: '12px', backgroundColor: 'rgba(79, 70, 229, 0.12)', color: '#4f46e5' }}>
                            <ShieldCheck size={22} />
                        </div>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        Modal usaha tetap. <strong style={{ color: 'var(--success)' }}>Aman & tidak terpotong</strong> saat bagi laba.
                    </div>
                </div>
            </div>

            {/* Main Content: 2-Column Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(360px, 1.2fr) minmax(320px, 1fr)', gap: '24px', alignItems: 'start' }}>
                
                {/* Left Panel: Form Alokasi */}
                <div style={{ backgroundColor: 'var(--bg-panel)', borderRadius: 'var(--radius-lg)', padding: '24px', border: '1px solid var(--border)', boxShadow: 'var(--shadow-md)' }}>
                    <h2 style={{ fontSize: '18px', fontWeight: '700', margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Sparkles size={20} color="var(--accent)" />
                        Pilih Bentuk Alokasi Keuntungan
                    </h2>
                    <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 20px 0' }}>
                        Pilih salah satu dari opsi pembagian / alokasi keuntungan di bawah ini sesuai kebutuhan Anda:
                    </p>

                    {/* 4 Action Cards */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '22px' }}>
                        
                        {/* Aksi 1: Tarik Laba Tunai */}
                        <div 
                            onClick={() => setActionType('tarik_tunai')}
                            style={{ 
                                padding: '14px 16px',
                                borderRadius: 'var(--radius-md)',
                                border: actionType === 'tarik_tunai' ? '2px solid var(--success)' : '1px solid var(--border)',
                                backgroundColor: actionType === 'tarik_tunai' ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-hover)',
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                                position: 'relative'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <div style={{ padding: '8px', borderRadius: '8px', backgroundColor: 'rgba(16, 185, 129, 0.15)', color: 'var(--success)' }}>
                                    <Wallet size={18} />
                                </div>
                                <span style={{ fontSize: '11px', fontWeight: '700', padding: '2px 8px', borderRadius: '12px', backgroundColor: 'rgba(16, 185, 129, 0.2)', color: 'var(--success)' }}>
                                    Dividen Kasir
                                </span>
                            </div>
                            <div style={{ fontWeight: '700', fontSize: '14px', marginBottom: '4px' }}>Ambil Tunai dari Kasir</div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                Ambil uang fisik dari laci kasir untuk uang saku / keperluan pribadi Bos.
                            </div>
                        </div>

                        {/* Aksi 2: Tabung Laba ke Bank Toko (Kasir -> Bank Toko) */}
                        <div 
                            onClick={() => setActionType('tabung_bank')}
                            style={{ 
                                padding: '14px 16px',
                                borderRadius: 'var(--radius-md)',
                                border: actionType === 'tabung_bank' ? '2px solid #0284c7' : '1px solid var(--border)',
                                backgroundColor: actionType === 'tabung_bank' ? 'rgba(2, 132, 199, 0.08)' : 'var(--bg-hover)',
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                                position: 'relative'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <div style={{ padding: '8px', borderRadius: '8px', backgroundColor: 'rgba(2, 132, 199, 0.15)', color: '#0284c7' }}>
                                    <Landmark size={18} />
                                </div>
                                <span style={{ fontSize: '11px', fontWeight: '700', padding: '2px 8px', borderRadius: '12px', backgroundColor: 'rgba(2, 132, 199, 0.2)', color: '#0284c7' }}>
                                    Kasir ➔ Bank
                                </span>
                            </div>
                            <div style={{ fontWeight: '700', fontSize: '14px', marginBottom: '4px' }}>Tabung Laba ke Bank</div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                Pindahkan uang laba dari laci kasir masuk ke rekening bank toko (BRI, BCA, dll).
                            </div>
                        </div>

                        {/* Aksi 3: Cairkan Uang Bank Toko */}
                        <div 
                            onClick={() => setActionType('tarik_bank')}
                            style={{ 
                                padding: '14px 16px',
                                borderRadius: 'var(--radius-md)',
                                border: actionType === 'tarik_bank' ? '2px solid #f59e0b' : '1px solid var(--border)',
                                backgroundColor: actionType === 'tarik_bank' ? 'rgba(245, 158, 11, 0.08)' : 'var(--bg-hover)',
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                                position: 'relative'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <div style={{ padding: '8px', borderRadius: '8px', backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
                                    <ArrowUpRight size={18} />
                                </div>
                                <span style={{ fontSize: '11px', fontWeight: '700', padding: '2px 8px', borderRadius: '12px', backgroundColor: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b' }}>
                                    Bank ➔ Dompet Bos
                                </span>
                            </div>
                            <div style={{ fontWeight: '700', fontSize: '14px', marginBottom: '4px' }}>Cairkan Uang Bank Toko</div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                Tarik uang dari rekening bank toko keluar ke rekening pribadi Bos (memotong saldo bank & modal).
                            </div>
                        </div>

                        {/* Aksi 4: Reinvestasi Jadi Modal Usaha */}
                        <div 
                            onClick={() => setActionType('reinvestasi')}
                            style={{ 
                                padding: '14px 16px',
                                borderRadius: 'var(--radius-md)',
                                border: actionType === 'reinvestasi' ? '2px solid #7c3aed' : '1px solid var(--border)',
                                backgroundColor: actionType === 'reinvestasi' ? 'rgba(124, 58, 237, 0.08)' : 'var(--bg-hover)',
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                                position: 'relative'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <div style={{ padding: '8px', borderRadius: '8px', backgroundColor: 'rgba(124, 58, 237, 0.15)', color: '#7c3aed' }}>
                                    <RefreshCw size={18} />
                                </div>
                                <span style={{ fontSize: '11px', fontWeight: '700', padding: '2px 8px', borderRadius: '12px', backgroundColor: 'rgba(124, 58, 237, 0.2)', color: '#7c3aed' }}>
                                    Perbesar Modal
                                </span>
                            </div>
                            <div style={{ fontWeight: '700', fontSize: '14px', marginBottom: '4px' }}>Putar Jadi Modal Usaha</div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                Biarkan keuntungan mengendap untuk memperkuat modal usaha resmi toko.
                            </div>
                        </div>

                    </div>

                    {/* Form Controls */}
                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                        
                        {/* If Bank Involved: Show Bank Selector */}
                        {['tarik_bank', 'tabung_bank'].includes(actionType) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <label style={{ fontSize: '13px', fontWeight: '600' }}>
                                    {actionType === 'tabung_bank' 
                                        ? 'Pilih Rekening Bank Toko Tujuan Tabungan:' 
                                        : 'Rekening Bank Toko Sumber Dana:'}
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
                                        required
                                    />
                                ) : (
                                    <div style={{ padding: '12px', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', borderRadius: 'var(--radius-md)', fontSize: '13px' }}>
                                        ⚠️ Belum ada rekening bank yang terdaftar di sistem. Daftarkan di menu Akun & Kas terlebih dahulu.
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Nominal Input with Quick Fill Chips */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <label style={{ fontSize: '13px', fontWeight: '600' }}>Nominal Alokasi (Rp):</label>
                                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                    Maksimal: <strong style={{ color: maxAllowed > 0 ? 'var(--text-main)' : 'var(--danger)' }}>{formatCurrency(maxAllowed)}</strong>
                                </span>
                            </div>
                            
                            <CurrencyInput 
                                value={amount}
                                onChange={(val) => setAmount(val)}
                                placeholder="Contoh: 500.000"
                                required
                            />

                            {/* Quick fill chips */}
                            {maxAllowed > 0 && (
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                                    <button
                                        type="button"
                                        onClick={() => handleQuickFill(25)}
                                        style={{ padding: '4px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-hover)', color: 'var(--text-main)', cursor: 'pointer' }}
                                    >
                                        25% ({formatCurrency(maxAllowed * 0.25)})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleQuickFill(50)}
                                        style={{ padding: '4px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-hover)', color: 'var(--text-main)', cursor: 'pointer' }}
                                    >
                                        50% ({formatCurrency(maxAllowed * 0.5)})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleQuickFill(100)}
                                        style={{ padding: '4px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid var(--border)', background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', cursor: 'pointer', fontWeight: '600' }}
                                    >
                                        Maksimal (100%)
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Catatan / Keterangan */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '13px', fontWeight: '600' }}>Catatan / Keterangan (Opsional):</label>
                            <input
                                type="text"
                                className="premium-input"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder={
                                    actionType === 'tarik_tunai' ? 'Contoh: Uang saku bos bulan ini' :
                                    actionType === 'tabung_bank' ? `Contoh: Setor tabungan laba kasir ke ${activeBank?.name || 'Bank'}` :
                                    actionType === 'tarik_bank' ? `Contoh: Cairkan uang dari ${activeBank?.name || 'Bank'} ke rekening pribadi` :
                                    'Contoh: Putar untung untuk modal beli etalase'
                                }
                                style={{
                                    padding: '10px 14px',
                                    borderRadius: 'var(--radius-md)',
                                    border: '1px solid var(--border)',
                                    backgroundColor: 'var(--bg-input)',
                                    width: '100%'
                                }}
                            />
                        </div>

                        {/* Live Impact Simulation Card */}
                        <div style={{ 
                            padding: '16px', 
                            borderRadius: 'var(--radius-md)', 
                            backgroundColor: validationError ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-hover)', 
                            border: validationError ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid var(--border)',
                            transition: 'all 0.2s'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                                {validationError ? (
                                    <AlertTriangle size={18} color="var(--danger)" />
                                ) : (
                                    <CheckCircle2 size={18} color="var(--success)" />
                                )}
                                <span style={{ fontWeight: '700', fontSize: '13px', color: validationError ? 'var(--danger)' : 'var(--text-main)' }}>
                                    {validationError ? 'Peringatan Validasi' : 'Simulasi Efek Setelah Transaksi'}
                                </span>
                            </div>

                            {validationError ? (
                                <div style={{ fontSize: '13px', color: 'var(--danger)', lineHeight: '1.4' }}>
                                    {validationError}
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
                                    
                                    {actionType === 'tarik_tunai' && (
                                        <>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>💵 Kas Laci Kasir:</span>
                                                <span>
                                                    {formatCurrency(cashBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: '#2563eb' }}>{formatCurrency(Math.max(0, cashBalance - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>📈 Laba Ditahan Toko:</span>
                                                <span>
                                                    {formatCurrency(availableProfit)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--success)' }}>{formatCurrency(Math.max(0, availableProfit - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>🛡️ Modal Pokok Pemilik:</span>
                                                <span style={{ color: 'var(--success)', fontWeight: '600' }}>
                                                    {formatCurrency(capitalBalance)} (✅ Aman, Tidak Berkurang)
                                                </span>
                                            </div>
                                        </>
                                    )}

                                    {actionType === 'tabung_bank' && (
                                        <>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>💵 Kas Laci Kasir:</span>
                                                <span>
                                                    {formatCurrency(cashBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: '#2563eb' }}>{formatCurrency(Math.max(0, cashBalance - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>🏦 {activeBank?.name || 'Rekening Bank Toko'} (Saldo Masuk):</span>
                                                <span>
                                                    {formatCurrency(activeBank?.balance || 0)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: '#0284c7' }}>{formatCurrency((activeBank?.balance || 0) + amountNum)}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--success)', marginLeft: '4px' }}>(+{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>📈 Laba Ditahan Toko:</span>
                                                <span>
                                                    {formatCurrency(availableProfit)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--success)' }}>{formatCurrency(Math.max(0, availableProfit - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>🛡️ Modal Pokok Pemilik:</span>
                                                <span>
                                                    {formatCurrency(capitalBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: '#4f46e5' }}>{formatCurrency(capitalBalance + amountNum)}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--success)', marginLeft: '4px' }}>(+{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                        </>
                                    )}

                                    {actionType === 'reinvestasi' && (
                                        <>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>📈 Laba Ditahan Toko:</span>
                                                <span>
                                                    {formatCurrency(availableProfit)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: 'var(--success)' }}>{formatCurrency(Math.max(0, availableProfit - amountNum))}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>🛡️ Modal Pokok Pemilik:</span>
                                                <span>
                                                    {formatCurrency(capitalBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                    <strong style={{ color: '#4f46e5' }}>{formatCurrency(capitalBalance + amountNum)}</strong>
                                                    {amountNum > 0 && <span style={{ color: 'var(--success)', marginLeft: '4px' }}>(+{formatCurrency(amountNum)})</span>}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                <span style={{ color: 'var(--text-muted)' }}>💵 Kas Laci / Bank:</span>
                                                <span style={{ color: 'var(--text-main)', fontWeight: '600' }}>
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
                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <span style={{ color: 'var(--text-muted)' }}>🏦 {activeBank?.name || 'Bank Toko'} (Saldo Berkurang):</span>
                                                    <span>
                                                        {formatCurrency(activeBank?.balance || 0)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                        <strong style={{ color: '#f59e0b' }}>{formatCurrency(Math.max(0, (activeBank?.balance || 0) - amountNum))}</strong>
                                                        {amountNum > 0 && <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(amountNum)})</span>}
                                                    </span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <span style={{ color: 'var(--text-muted)' }}>📈 Laba Ditahan Toko:</span>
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
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border)', paddingTop: '6px', marginTop: '2px' }}>
                                                    <span style={{ color: 'var(--text-muted)' }}>🛡️ Modal Pokok Pemilik:</span>
                                                    <span>
                                                        {fromCapital > 0 ? (
                                                            <>
                                                                {formatCurrency(capitalBalance)} <ArrowRight size={12} style={{ display: 'inline', margin: '0 4px' }} />
                                                                <strong style={{ color: '#4f46e5' }}>{formatCurrency(Math.max(0, capitalBalance - fromCapital))}</strong>
                                                                <span style={{ color: 'var(--danger)', marginLeft: '4px' }}>(-{formatCurrency(fromCapital)} penarikan modal)</span>
                                                            </>
                                                        ) : (
                                                            <span style={{ color: 'var(--success)', fontWeight: '600' }}>
                                                                {formatCurrency(capitalBalance)} (✅ Aman, dipotong dari laba)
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
                            disabled={submitting || !!validationError || amountNum <= 0}
                            style={{
                                padding: '14px',
                                borderRadius: 'var(--radius-md)',
                                border: 'none',
                                backgroundColor: (submitting || !!validationError || amountNum <= 0) ? 'var(--border)' : 'var(--accent)',
                                color: 'white',
                                fontWeight: '700',
                                fontSize: '15px',
                                cursor: (submitting || !!validationError || amountNum <= 0) ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '10px',
                                transition: 'all 0.2s',
                                boxShadow: (submitting || !!validationError || amountNum <= 0) ? 'none' : 'var(--shadow-md)'
                            }}
                        >
                            {submitting ? (
                                <>
                                    <RefreshCw size={18} className="animate-spin" />
                                    Memproses Transaksi...
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 size={18} />
                                    {actionType === 'tarik_tunai' ? 'Konfirmasi Tarik Tunai Kasir' : 
                                     actionType === 'tabung_bank' ? `Konfirmasi Setor Laba ke ${activeBank?.name || 'Bank'}` : 
                                     actionType === 'tarik_bank' ? `Konfirmasi Cairkan dari ${activeBank?.name || 'Bank'}` : 
                                     'Konfirmasi Putar Jadi Modal Usaha'}
                                </>
                            )}
                        </button>

                    </form>
                </div>

                {/* Right Panel: Riwayat Alokasi & Penarikan */}
                <div style={{ backgroundColor: 'var(--bg-panel)', borderRadius: 'var(--radius-lg)', padding: '24px', border: '1px solid var(--border)', boxShadow: 'var(--shadow-md)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
                        <div>
                            <h2 style={{ fontSize: '18px', fontWeight: '700', margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <History size={20} color="var(--accent)" />
                                Riwayat Alokasi Keuntungan
                            </h2>
                            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                                Catatan penarikan dividen, setoran tabungan bank, dan reinvestasi modal.
                            </p>
                        </div>
                        <span style={{ fontSize: '12px', fontWeight: '600', padding: '4px 10px', borderRadius: '12px', backgroundColor: 'var(--bg-hover)', color: 'var(--text-muted)' }}>
                            {historyList.length} Transaksi
                        </span>
                    </div>

                    <div style={{ maxHeight: '560px', overflowY: 'auto' }}>
                        {historyList.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                {historyList.map((item) => {
                                    // Badge styling based on type
                                    let badgeColor = 'var(--success)';
                                    let badgeBg = 'rgba(16, 185, 129, 0.12)';
                                    let typeIcon = <Wallet size={16} />;

                                    if (item.type === 'Tabung ke Bank') {
                                        badgeColor = '#2563eb';
                                        badgeBg = 'rgba(37, 99, 235, 0.12)';
                                        typeIcon = <Landmark size={16} />;
                                    } else if (item.type === 'Reinvestasi Modal') {
                                        badgeColor = '#7c3aed';
                                        badgeBg = 'rgba(124, 58, 237, 0.12)';
                                        typeIcon = <RefreshCw size={16} />;
                                    } else if (item.type === 'Ambil via Bank' || item.type === 'Cairkan dari Bank') {
                                        badgeColor = '#f59e0b';
                                        badgeBg = 'rgba(245, 158, 11, 0.12)';
                                        typeIcon = <ArrowUpRight size={16} />;
                                    }

                                    return (
                                        <div 
                                            key={item.id}
                                            style={{ 
                                                padding: '14px 16px', 
                                                borderRadius: 'var(--radius-md)', 
                                                border: '1px solid var(--border)', 
                                                backgroundColor: 'var(--bg-hover)',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '8px'
                                            }}
                                        >
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <span style={{ 
                                                    display: 'inline-flex', 
                                                    alignItems: 'center', 
                                                    gap: '6px', 
                                                    padding: '3px 10px', 
                                                    borderRadius: '12px', 
                                                    backgroundColor: badgeBg, 
                                                    color: badgeColor, 
                                                    fontSize: '12px', 
                                                    fontWeight: '700' 
                                                }}>
                                                    {typeIcon}
                                                    {item.type}
                                                </span>
                                                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                                    {formatDate(item.date)}
                                                </span>
                                            </div>

                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <div style={{ fontSize: '13px', color: 'var(--text-main)' }}>
                                                    {item.description}
                                                </div>
                                                <div style={{ fontSize: '15px', fontWeight: '800', color: badgeColor }}>
                                                    {formatCurrency(item.amount)}
                                                </div>
                                            </div>

                                            {item.account_name && (
                                                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                                    Saluran: <strong>{item.account_name}</strong>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                                <div style={{ display: 'inline-flex', padding: '16px', borderRadius: '50%', backgroundColor: 'var(--bg-hover)', marginBottom: '12px' }}>
                                    <Banknote size={32} color="var(--text-muted)" />
                                </div>
                                <div style={{ fontWeight: '600', fontSize: '15px', marginBottom: '6px', color: 'var(--text-main)' }}>
                                    Belum Ada Riwayat Alokasi
                                </div>
                                <p style={{ fontSize: '13px', maxWidth: '280px', margin: '0 auto', lineHeight: '1.4' }}>
                                    Saat Anda melakukan penarikan keuntungan tunai, setoran bank, atau reinvestasi modal, catatannya akan otomatis muncul di sini.
                                </p>
                            </div>
                        )}
                    </div>
                </div>

            </div>

        </div>
    );
};

export default ProfitAllocation;
