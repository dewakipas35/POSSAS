import React, { useState, useEffect } from 'react';
import { 
  Calendar, FileText, Scale, Wallet, CreditCard, PiggyBank, 
  ShieldCheck, CheckCircle2, AlertTriangle, Printer, RefreshCw, 
  ChevronDown, ChevronUp, Info, ArrowRight, Landmark, Package, DollarSign 
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';

const BalanceSheet = () => {
  const [date, setDate] = useState('');
  const [data, setData] = useState({
    assets: [],
    liabilities: [],
    equity: [],
    total_assets: 0,
    total_liabilities: 0,
    total_equity: 0
  });
  const [loading, setLoading] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const getLocalDateString = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const fetchBalanceSheet = async (silent = false) => {
    if (!date) return;
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/reports/balance-sheet', { 
        params: { date } 
      });
      const result = response.data?.data || response.data || {};
      setData({
        assets: result.assets || [],
        liabilities: result.liabilities || [],
        equity: result.equity || [],
        total_assets: Number(result.total_assets || 0),
        total_liabilities: Number(result.total_liabilities || 0),
        total_equity: Number(result.total_equity || 0)
      });
    } catch (error) {
      toast.error('Gagal mengambil data neraca');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useAutoRefresh(() => fetchBalanceSheet(true), 30000);

  useEffect(() => {
    const today = new Date();
    setDate(getLocalDateString(today));
  }, []);

  useEffect(() => {
    if (date) {
      fetchBalanceSheet();
    }
  }, [date]);

  const formatCurrency = (value) => {
    return new Intl.NumberFormat('id-ID', { 
      style: 'currency', 
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(value || 0);
  };

  const formatDateDisplay = (dateStr) => {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return new Intl.DateTimeFormat('id-ID', { 
        weekday: 'long', 
        day: 'numeric', 
        month: 'long', 
        year: 'numeric' 
      }).format(d);
    }
    return dateStr;
  };

  const totalPasiva = (data.total_liabilities || 0) + (data.total_equity || 0);
  const difference = Math.abs(data.total_assets - totalPasiva);
  const isBalanced = difference < 1;

  // Persentase porsi struktur pendanaan
  const equityShare = totalPasiva > 0 ? ((data.total_equity / totalPasiva) * 100).toFixed(1) : 0;
  const liabilityShare = totalPasiva > 0 ? ((data.total_liabilities / totalPasiva) * 100).toFixed(1) : 0;

  // Shortcuts tanggal
  const handleDateShortcut = (type) => {
    const now = new Date();
    if (type === 'today') {
      setDate(getLocalDateString(now));
    } else if (type === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      setDate(getLocalDateString(y));
    } else if (type === 'last_month') {
      const lastDayPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0);
      setDate(getLocalDateString(lastDayPrevMonth));
    } else if (type === 'last_year') {
      const lastDayPrevYear = new Date(now.getFullYear() - 1, 11, 31);
      setDate(getLocalDateString(lastDayPrevYear));
    }
  };

  const getAccountIcon = (code, name) => {
    const lower = (name || '').toLowerCase();
    const strCode = String(code || '');
    if (strCode.startsWith('1101') || lower.includes('kas') || lower.includes('laci')) return '💵';
    if (strCode.startsWith('1102') || strCode.startsWith('1104') || strCode.startsWith('1105') || lower.includes('bank') || lower.includes('qris')) return '🏦';
    if (strCode.startsWith('1103') || lower.includes('gudang') || lower.includes('barang') || lower.includes('stok')) return '📦';
    if (strCode.startsWith('2101') || lower.includes('supplier') || lower.includes('hutang')) return '🏷️';
    if (strCode.startsWith('2102') || lower.includes('pajak') || lower.includes('ppn')) return '🏛️';
    if (strCode.startsWith('3101') || lower.includes('modal')) return '💼';
    if (strCode.startsWith('3102') || lower.includes('keuntungan') || lower.includes('laba')) return '📈';
    return '📄';
  };

  return (
    <div className="animate-fade-in" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Header & Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Scale size={28} style={{ color: 'var(--accent)' }} />
            Laporan Posisi Keuangan (Neraca)
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '6px 0 0 0', fontSize: '14px' }}>
            Memotret total kekayaan toko (Aset) serta sumbernya dari Modal sendiri maupun Hutang pihak luar
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={() => setShowGuide(!showGuide)}
            className="btn-outline hover-scale"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '10px 16px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              backgroundColor: showGuide ? 'var(--bg-hover)' : 'var(--bg-panel)',
              color: 'var(--text-main)',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: '600'
            }}
          >
            <Info size={16} style={{ color: 'var(--accent)' }} />
            {showGuide ? 'Tutup Panduan' : 'Panduan Membaca'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="btn-outline hover-scale"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 16px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--bg-panel)',
              color: 'var(--text-main)',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: '600'
            }}
          >
            <Printer size={16} />
            Cetak Neraca
          </button>
        </div>
      </div>

      {/* Panduan Membaca Neraca (Collapsible / Accordion) */}
      {showGuide && (
        <div className="glass animate-slide-up" style={{
          padding: '20px 24px',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border)',
          backgroundColor: 'rgba(79, 70, 229, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', color: 'var(--accent)', fontSize: '15px' }}>
            <Info size={20} />
            Cara Mudah Memahami Laporan Neraca (Bagi Pemilik Toko)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px', fontSize: '13px', color: 'var(--text-main)', lineHeight: '1.6' }}>
            <div style={{ background: 'var(--bg-panel)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 'bold', color: 'var(--accent)', marginBottom: '4px' }}>1. Harta & Kas (Aset)</div>
              Semua kekayaan toko Anda saat ini: Uang tunai di kasir, saldo bank/QRIS, dan nilai persediaan barang yang ada di etalase/gudang.
            </div>
            <div style={{ background: 'var(--bg-panel)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 'bold', color: '#f59e0b', marginBottom: '4px' }}>2. Hutang (Kewajiban)</div>
              Kewajiban bayar yang belum lunas: Tagihan barang ke supplier serta titipan pajak (PPN) dari pelanggan yang harus disetor ke negara.
            </div>
            <div style={{ background: 'var(--bg-panel)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 'bold', color: '#10b981', marginBottom: '4px' }}>3. Modal Pemilik (Ekuitas)</div>
              Hak murni milik Anda: Uang modal awal yang pernah Anda setor ke toko ditambah seluruh sisa keuntungan bersih yang belum ditarik.
            </div>
            <div style={{ background: 'var(--bg-panel)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 'bold', color: '#8b5cf6', marginBottom: '4px' }}>4. Mengapa Harus Seimbang?</div>
              Prinsip dasar akuntansi: <br />
              <strong>Harta Toko = Hutang + Modal</strong>.<br />
              Artinya seluruh barang & kas toko bersumber dari modal Anda sendiri atau titipan/hutang pihak lain.
            </div>
          </div>
        </div>
      )}

      {/* Filter Card & Date Shortcuts */}
      <div className="glass" style={{
        padding: '20px 24px',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-panel)',
        boxShadow: 'var(--shadow-sm)',
        position: 'relative',
        zIndex: 40
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', alignItems: 'flex-end' }}>
          {/* Tanggal Picker */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-main)', fontWeight: '600', marginBottom: '8px' }}>
              Posisi Neraca Per Tanggal:
            </label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} size={18} />
              <DatePicker
                selected={date ? new Date(date) : null}
                onChange={(d) => {
                  if (d) {
                    setDate(getLocalDateString(d));
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
                required
                style={{ paddingLeft: '44px', width: '100%', height: '42px' }}
              />
            </div>
          </div>

          {/* Active Period Display Badge */}
          <div style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'space-between',
            padding: '10px 16px', 
            borderRadius: 'var(--radius-md)', 
            backgroundColor: 'var(--bg-hover)', 
            border: '1px solid var(--border)',
            height: '42px'
          }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>Laporan Posisi:</span>
            <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--accent)' }}>
              {formatDateDisplay(date)}
            </span>
          </div>
        </div>

        {/* Date Shortcut Buttons */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '16px' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: '500', marginRight: '4px' }}>
            Shortcut:
          </span>
          <button
            type="button"
            onClick={() => handleDateShortcut('today')}
            className="hover-scale"
            style={{
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: date === getLocalDateString(new Date()) ? '600' : '500',
              backgroundColor: date === getLocalDateString(new Date()) ? 'var(--accent)' : 'var(--bg-hover)',
              color: date === getLocalDateString(new Date()) ? '#ffffff' : 'var(--text-main)',
              border: date === getLocalDateString(new Date()) ? '1px solid var(--accent)' : '1px solid var(--border)',
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={() => handleDateShortcut('yesterday')}
            className="hover-scale"
            style={{
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: '500',
              backgroundColor: 'var(--bg-hover)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
          >
            Kemarin
          </button>
          <button
            type="button"
            onClick={() => handleDateShortcut('last_month')}
            className="hover-scale"
            style={{
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: '500',
              backgroundColor: 'var(--bg-hover)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
          >
            Akhir Bulan Lalu
          </button>
          <button
            type="button"
            onClick={() => handleDateShortcut('last_year')}
            className="hover-scale"
            style={{
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: '500',
              backgroundColor: 'var(--bg-hover)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
          >
            Akhir Tahun Lalu
          </button>
        </div>
      </div>

      {/* 4 Overview KPI Cards */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', 
        gap: '16px' 
      }}>
        {/* Card 1: Total Harta & Kas */}
        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          backgroundColor: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          display: 'flex', 
          flexDirection: 'column', 
          gap: '12px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>1. Total Harta & Kas (Aset)</span>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: 'rgba(79, 70, 229, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}>
              <Wallet size={22} />
            </div>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '24px', fontWeight: '800', color: 'var(--accent)' }}>
              {formatCurrency(data.total_assets)}
            </h2>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>
              Uang kas, saldo bank & stok gudang
            </span>
          </div>
        </div>

        {/* Card 2: Total Hutang */}
        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          backgroundColor: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          display: 'flex', 
          flexDirection: 'column', 
          gap: '12px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>2. Total Hutang (Kewajiban)</span>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: 'rgba(245, 158, 11, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b' }}>
              <CreditCard size={22} />
            </div>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '24px', fontWeight: '800', color: '#f59e0b' }}>
              {formatCurrency(data.total_liabilities)}
            </h2>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>
              Porsi: {liabilityShare}% dari total aset
            </span>
          </div>
        </div>

        {/* Card 3: Total Modal Pemilik */}
        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          backgroundColor: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          display: 'flex', 
          flexDirection: 'column', 
          gap: '12px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>3. Modal Bersih Pemilik (Ekuitas)</span>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
              <PiggyBank size={22} />
            </div>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '24px', fontWeight: '800', color: '#10b981' }}>
              {formatCurrency(data.total_equity)}
            </h2>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>
              Porsi: {equityShare}% modal murni Anda
            </span>
          </div>
        </div>

        {/* Card 4: Status Keseimbangan Neraca */}
        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          backgroundColor: 'var(--bg-panel)',
          border: isBalanced ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(239, 68, 68, 0.4)',
          display: 'flex', 
          flexDirection: 'column', 
          gap: '12px',
          boxShadow: isBalanced ? '0 4px 16px rgba(16, 185, 129, 0.1)' : '0 4px 16px rgba(239, 68, 68, 0.1)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>4. Audit Keseimbangan</span>
            <div style={{ 
              width: '40px', 
              height: '40px', 
              borderRadius: '12px', 
              backgroundColor: isBalanced ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              color: isBalanced ? '#10b981' : 'var(--danger)' 
            }}>
              {isBalanced ? <CheckCircle2 size={22} /> : <AlertTriangle size={22} />}
            </div>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className={`badge ${isBalanced ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: '13px', padding: '4px 10px', fontWeight: 'bold' }}>
                {isBalanced ? 'SEIMBANG (BALANCE)' : 'TIDAK SEIMBANG'}
              </span>
            </div>
            <span style={{ fontSize: '12px', color: isBalanced ? '#10b981' : 'var(--danger)', marginTop: '6px', display: 'block', fontWeight: '500' }}>
              {isBalanced ? 'Harta = Hutang + Modal (Selisih: Rp 0)' : `Selisih: ${formatCurrency(difference)}`}
            </span>
          </div>
        </div>
      </div>

      {/* Visual Accounting Equation Bar */}
      <div className="glass" style={{
        padding: '18px 24px',
        borderRadius: 'var(--radius-lg)',
        backgroundColor: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Total Harta:</span>
            <strong style={{ color: 'var(--accent)', fontSize: '16px' }}>{formatCurrency(data.total_assets)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 'bold', fontSize: '18px' }}>=</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Hutang:</span>
            <strong style={{ color: '#f59e0b', fontSize: '16px' }}>{formatCurrency(data.total_liabilities)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 'bold', fontSize: '18px' }}>+</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Modal:</span>
            <strong style={{ color: '#10b981', fontSize: '16px' }}>{formatCurrency(data.total_equity)}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldCheck size={18} style={{ color: isBalanced ? '#10b981' : 'var(--danger)' }} />
          <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Status: <strong style={{ color: isBalanced ? '#10b981' : 'var(--danger)' }}>{isBalanced ? 'Sempurna (Valid)' : 'Perlu Diperiksa'}</strong> • Sumber Modal Sendiri: <strong>{equityShare}%</strong>
          </span>
        </div>
      </div>

      {/* Main 2-Column Ledger Breakdown */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '24px', alignItems: 'start' }}>
        
        {/* Kolom Kiri: Sisi Harta & Kas (Aktiva) */}
        <div className="glass" style={{
          padding: '24px',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-panel)',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid var(--border)', paddingBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: 'rgba(79, 70, 229, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}>
                <Wallet size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 'bold', color: 'var(--text-main)' }}>
                  Harta & Kas Toko (Aktiva)
                </h3>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Seluruh kepemilikan aset yang ada</span>
              </div>
            </div>
            <span className="badge badge-info" style={{ fontSize: '13px', fontWeight: 'bold' }}>
              {formatCurrency(data.total_assets)}
            </span>
          </div>

          <div className="table-responsive">
            <table className="modern-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '80px' }}>Kode</th>
                  <th>Nama Akun Harta</th>
                  <th style={{ width: '80px', textAlign: 'center' }}>Porsi</th>
                  <th style={{ textAlign: 'right' }}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {(data.assets || []).map((item, idx) => {
                  const pct = data.total_assets > 0 ? ((item.balance / data.total_assets) * 100).toFixed(1) : 0;
                  return (
                    <tr key={idx}>
                      <td style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600' }}>
                        {item.code || '-'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span>{getAccountIcon(item.code, item.name)}</span>
                          <span style={{ fontWeight: '500', color: 'var(--text-main)' }}>{item.name}</span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                          {pct}%
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: '700', color: item.balance > 0 ? 'var(--text-main)' : 'var(--text-muted)' }}>
                        {formatCurrency(item.balance)}
                      </td>
                    </tr>
                  );
                })}
                {(!data.assets || data.assets.length === 0) && (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                      Tidak ada data harta & kas.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr style={{ fontWeight: 'bold', borderTop: '2px solid var(--border)' }}>
                  <td colSpan="3" style={{ padding: '14px 16px', color: 'var(--text-main)', fontSize: '15px' }}>
                    Total Harta & Kas Toko
                  </td>
                  <td style={{ textAlign: 'right', padding: '14px 16px', color: 'var(--accent)', fontSize: '16px' }}>
                    {formatCurrency(data.total_assets)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Kolom Kanan: Sisi Hutang & Modal Pemilik (Pasiva) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* Sub-blok: Hutang & Kewajiban */}
          <div className="glass" style={{
            padding: '24px',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--bg-panel)',
            boxShadow: 'var(--shadow-sm)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '10px', backgroundColor: 'rgba(245, 158, 11, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b' }}>
                  <CreditCard size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: 'var(--text-main)' }}>
                    Hutang / Kewajiban
                  </h3>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Kewajiban pihak ketiga & pajak</span>
                </div>
              </div>
              <span className="badge badge-warning" style={{ fontSize: '12px', fontWeight: 'bold' }}>
                {formatCurrency(data.total_liabilities)}
              </span>
            </div>

            <div className="table-responsive">
              <table className="modern-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ width: '80px' }}>Kode</th>
                    <th>Nama Akun Hutang</th>
                    <th style={{ width: '80px', textAlign: 'center' }}>Porsi</th>
                    <th style={{ textAlign: 'right' }}>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.liabilities || []).map((item, idx) => {
                    const pct = data.total_liabilities > 0 ? ((item.balance / data.total_liabilities) * 100).toFixed(1) : 0;
                    return (
                      <tr key={idx}>
                        <td style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600' }}>
                          {item.code || '-'}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>{getAccountIcon(item.code, item.name)}</span>
                            <span style={{ fontWeight: '500', color: 'var(--text-main)' }}>{item.name}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                            {pct}%
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', color: '#f59e0b' }}>
                          {formatCurrency(item.balance)}
                        </td>
                      </tr>
                    );
                  })}
                  {(!data.liabilities || data.liabilities.length === 0) && (
                    <tr>
                      <td colSpan="4" style={{ textAlign: 'center', padding: '24px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                        Tidak ada catatan hutang. Toko bebas hutang! 🎉
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 'bold', borderTop: '2px solid var(--border)' }}>
                    <td colSpan="3" style={{ padding: '10px 16px', color: 'var(--text-main)' }}>Subtotal Hutang</td>
                    <td style={{ textAlign: 'right', padding: '10px 16px', color: '#f59e0b', fontSize: '14px' }}>
                      {formatCurrency(data.total_liabilities)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Sub-blok: Modal Pemilik */}
          <div className="glass" style={{
            padding: '24px',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--bg-panel)',
            boxShadow: 'var(--shadow-sm)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '10px', backgroundColor: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
                  <PiggyBank size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold', color: 'var(--text-main)' }}>
                    Modal Pemilik (Ekuitas)
                  </h3>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Modal disetor + Akumulasi laba toko</span>
                </div>
              </div>
              <span className="badge badge-success" style={{ fontSize: '12px', fontWeight: 'bold' }}>
                {formatCurrency(data.total_equity)}
              </span>
            </div>

            <div className="table-responsive">
              <table className="modern-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ width: '80px' }}>Kode</th>
                    <th>Nama Akun Modal</th>
                    <th style={{ width: '80px', textAlign: 'center' }}>Porsi</th>
                    <th style={{ textAlign: 'right' }}>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.equity || []).map((item, idx) => {
                    const pct = data.total_equity > 0 ? ((item.balance / data.total_equity) * 100).toFixed(1) : 0;
                    return (
                      <tr key={idx}>
                        <td style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600' }}>
                          {item.code || '-'}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>{getAccountIcon(item.code, item.name)}</span>
                            <span style={{ fontWeight: '500', color: 'var(--text-main)' }}>{item.name}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                            {pct}%
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', color: '#10b981' }}>
                          {formatCurrency(item.balance)}
                        </td>
                      </tr>
                    );
                  })}
                  {(!data.equity || data.equity.length === 0) && (
                    <tr>
                      <td colSpan="4" style={{ textAlign: 'center', padding: '24px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                        Tidak ada data modal pemilik.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 'bold', borderTop: '2px solid var(--border)' }}>
                    <td colSpan="3" style={{ padding: '10px 16px', color: 'var(--text-main)' }}>Subtotal Modal</td>
                    <td style={{ textAlign: 'right', padding: '10px 16px', color: '#10b981', fontSize: '14px' }}>
                      {formatCurrency(data.total_equity)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Grand Total Hutang + Modal (Pasiva) */}
          <div className="glass hover-scale" style={{ 
            padding: '20px 24px', 
            borderRadius: 'var(--radius-lg)', 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            border: isBalanced ? '2px solid var(--accent)' : '2px solid var(--danger)',
            backgroundColor: 'var(--bg-panel)',
            boxShadow: 'var(--shadow-sm)'
          }}>
            <div>
              <div style={{ color: 'var(--text-main)', fontSize: '16px', fontWeight: 'bold' }}>
                Total Hutang + Modal (Pasiva)
              </div>
              <span style={{ fontSize: '12px', color: isBalanced ? '#10b981' : 'var(--danger)' }}>
                {isBalanced ? '✓ Tepat seimbang dengan Total Harta & Kas' : '⚠️ Terjadi selisih dengan Total Harta'}
              </span>
            </div>
            <span style={{ color: 'var(--accent)', fontSize: '22px', fontWeight: '800' }}>
              {formatCurrency(totalPasiva)}
            </span>
          </div>

        </div>

      </div>

      {/* Warning Alert if Not Balanced */}
      {!isBalanced && (
        <div style={{ 
          padding: '16px 20px', 
          background: '#fee2e2', 
          color: '#dc2626', 
          borderRadius: '12px', 
          fontWeight: 'bold', 
          textAlign: 'center',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px'
        }}>
          <AlertTriangle size={20} />
          PERINGATAN: Neraca tidak seimbang! Terdapat selisih: {formatCurrency(difference)} antara Harta dan (Hutang + Modal).
        </div>
      )}

    </div>
  );
};

export default BalanceSheet;
