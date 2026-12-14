import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar, FileText, Wallet, CreditCard, PiggyBank,
  ShieldCheck, CheckCircle2, AlertTriangle, Printer,
  Info, Landmark, Package, Banknote, Tag, Building2, Briefcase, TrendingUp
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import { PageHeader, StatusBadge, TableSkeleton } from '../../../components/ui/DataTableUI';
import { getLocalDateString, parseLocalDate } from '../../../utils/date';

const BalanceSheet = () => {
  const [date, setDate] = useState(() => getLocalDateString(new Date()));
  const [data, setData] = useState({
    assets: [],
    liabilities: [],
    equity: [],
    total_assets: 0,
    total_liabilities: 0,
    total_equity: 0
  });
  const [loading, setLoading] = useState(true);
  const [showGuide, setShowGuide] = useState(false);
  const requestIdRef = useRef(0);

  const fetchBalanceSheet = async (silent = false) => {
    if (!date) return;
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/reports/balance-sheet', {
        params: { date }
      });
      if (requestId !== requestIdRef.current) return;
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
      if (requestId !== requestIdRef.current) return;
      if (!silent) toast.error('Gagal mengambil data neraca');
      console.error(error);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useAutoRefresh(() => fetchBalanceSheet(true), 30000);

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

  const renderAccountIcon = (code, name) => {
    const lower = (name || '').toLowerCase();
    const strCode = String(code || '');
    const iconProps = { size: 14, style: { color: 'var(--text-muted)', flexShrink: 0 } };
    if (strCode.startsWith('1101') || lower.includes('kas') || lower.includes('laci')) return <Banknote {...iconProps} />;
    if (strCode.startsWith('1102') || strCode.startsWith('1104') || strCode.startsWith('1105') || lower.includes('bank') || lower.includes('qris')) return <Landmark {...iconProps} />;
    if (strCode.startsWith('1103') || lower.includes('gudang') || lower.includes('barang') || lower.includes('stok')) return <Package {...iconProps} />;
    if (strCode.startsWith('2101') || lower.includes('supplier') || lower.includes('hutang')) return <Tag {...iconProps} />;
    if (strCode.startsWith('2102') || lower.includes('pajak') || lower.includes('ppn')) return <Building2 {...iconProps} />;
    if (strCode.startsWith('3101') || lower.includes('modal')) return <Briefcase {...iconProps} />;
    if (strCode.startsWith('3102') || lower.includes('keuntungan') || lower.includes('laba')) return <TrendingUp {...iconProps} />;
    return <FileText {...iconProps} />;
  };

  const todayStr = getLocalDateString(new Date());

  return (
    <div className="animate-fade-in" style={{ color: 'var(--text-main)' }}>
      {/* Header & Action Bar */}
      <PageHeader
        title="Laporan Posisi Keuangan (Neraca)"
        description="Memotret total kekayaan toko (Aset) serta sumbernya dari Modal sendiri maupun Hutang pihak luar."
        badge={
          loading ? (
            <StatusBadge variant="neutral">Memuat Neraca...</StatusBadge>
          ) : (
            <StatusBadge variant={isBalanced ? 'success' : 'danger'} icon={isBalanced ? CheckCircle2 : AlertTriangle}>
              {isBalanced ? 'Seimbang (Balance)' : 'Tidak Seimbang'}
            </StatusBadge>
          )
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowGuide(!showGuide)}
              className="btn-outline"
            >
              <Info size={15} style={{ color: 'var(--accent)' }} />
              <span>{showGuide ? 'Tutup Panduan' : 'Panduan Membaca'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-outline"
            >
              <Printer size={15} />
              <span>Cetak Neraca</span>
            </button>
          </>
        }
      />

      {/* Panduan Membaca Neraca (Collapsible) */}
      {showGuide && (
        <div
          className="ui-card animate-slide-up"
          style={{
            padding: '16px 20px',
            marginBottom: '1.25rem',
            backgroundColor: 'var(--bg-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: 'var(--accent)', fontSize: '14px' }}>
            <Info size={16} />
            <span>Cara Mudah Memahami Laporan Neraca (Bagi Pemilik Toko)</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            <div style={{ background: 'var(--bg-panel)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: '4px' }}>1. Harta &amp; Kas (Aset)</div>
              Semua kekayaan toko Anda saat ini: uang tunai di kasir, saldo bank/QRIS, dan nilai persediaan barang di etalase/gudang.
            </div>
            <div style={{ background: 'var(--bg-panel)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--warning)', marginBottom: '4px' }}>2. Hutang (Kewajiban)</div>
              Kewajiban bayar yang belum lunas: tagihan barang ke supplier serta titipan pajak (PPN) dari pelanggan yang harus disetor ke negara.
            </div>
            <div style={{ background: 'var(--bg-panel)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--success)', marginBottom: '4px' }}>3. Modal Pemilik (Ekuitas)</div>
              Hak murni milik Anda: uang modal awal yang pernah disetor ke toko ditambah seluruh sisa keuntungan bersih yang belum ditarik.
            </div>
            <div style={{ background: 'var(--bg-panel)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--purple)', marginBottom: '4px' }}>4. Mengapa Harus Seimbang?</div>
              Prinsip dasar akuntansi: <strong style={{ color: 'var(--text-main)' }}>Harta Toko = Hutang + Modal</strong>. Seluruh barang &amp; kas toko bersumber dari modal sendiri atau titipan/hutang pihak lain.
            </div>
          </div>
        </div>
      )}

      {/* 4 Overview KPI Cards */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Harta &amp; Kas (Aset)</span>
            <Wallet size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--accent)', letterSpacing: '-0.02em' }}>
            {formatCurrency(data.total_assets)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Uang kas, saldo bank &amp; stok gudang
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Hutang (Kewajiban)</span>
            <CreditCard size={16} style={{ color: 'var(--warning)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--warning)', letterSpacing: '-0.02em' }}>
            {formatCurrency(data.total_liabilities)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Porsi: {liabilityShare}% dari total pasiva
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Modal Bersih Pemilik (Ekuitas)</span>
            <PiggyBank size={16} style={{ color: 'var(--success)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em' }}>
            {formatCurrency(data.total_equity)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Porsi: {equityShare}% modal murni Anda
          </div>
        </div>

        <div
          className="kpi-card"
          style={{
            borderColor: loading ? 'var(--border)' : isBalanced ? 'var(--success-border)' : 'var(--danger-border)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Audit Keseimbangan</span>
            {loading ? (
              <ShieldCheck size={16} style={{ color: 'var(--text-muted)' }} />
            ) : isBalanced ? (
              <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
            ) : (
              <AlertTriangle size={16} style={{ color: 'var(--danger)' }} />
            )}
          </div>
          <div>
            {loading ? (
              <StatusBadge variant="neutral">Memuat...</StatusBadge>
            ) : (
              <StatusBadge variant={isBalanced ? 'success' : 'danger'} icon={isBalanced ? CheckCircle2 : AlertTriangle}>
                {isBalanced ? 'SEIMBANG (BALANCE)' : 'TIDAK SEIMBANG'}
              </StatusBadge>
            )}
          </div>
          <div style={{ fontSize: '11.5px', color: loading ? 'var(--text-muted)' : isBalanced ? 'var(--success)' : 'var(--danger)', fontWeight: 500 }}>
            {loading ? 'Menghitung posisi neraca...' : isBalanced ? 'Harta = Hutang + Modal (Selisih: Rp 0)' : `Selisih: ${formatCurrency(difference)}`}
          </div>
        </div>
      </div>

      {/* Visual Accounting Equation Bar */}
      <div
        className="ui-card"
        style={{
          padding: '12px 16px',
          marginBottom: '1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', fontSize: '13px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Total Harta:</span>
            <strong style={{ color: 'var(--accent)' }}>{formatCurrency(data.total_assets)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>=</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Hutang:</span>
            <strong style={{ color: 'var(--warning)' }}>{formatCurrency(data.total_liabilities)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>+</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Modal:</span>
            <strong style={{ color: 'var(--success)' }}>{formatCurrency(data.total_equity)}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: 'var(--text-muted)' }}>
          <ShieldCheck size={15} style={{ color: loading ? 'var(--text-muted)' : isBalanced ? 'var(--success)' : 'var(--danger)' }} />
          <span>
            Status: <strong style={{ color: loading ? 'var(--text-muted)' : isBalanced ? 'var(--success)' : 'var(--danger)' }}>{loading ? 'Memuat...' : isBalanced ? 'Valid' : 'Perlu Diperiksa'}</strong> • Sumber Modal Sendiri: <strong style={{ color: 'var(--text-main)' }}>{equityShare}%</strong>
          </span>
        </div>
      </div>

      {/* Main Financial Statement DataTable Card */}
      <div className="dt-card" style={{ overflow: 'visible' }}>
        {/* Toolbar: Date Picker + Shortcuts */}
        <div className="dt-toolbar" style={{ borderRadius: '12px 12px 0 0' }}>
          <div className="dt-toolbar-left" style={{ alignItems: 'flex-end', gap: '12px' }}>
            <div style={{ minWidth: '185px' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '4px' }}>
                Posisi Neraca Per Tanggal
              </label>
              <div style={{ position: 'relative', display: 'flex' }}>
                <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                <DatePicker
                  selected={parseLocalDate(date)}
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
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', paddingBottom: '2px' }}>
              <button
                type="button"
                onClick={() => handleDateShortcut('today')}
                className={`dt-action-btn ${date === todayStr ? 'primary' : ''}`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => handleDateShortcut('yesterday')}
                className="dt-action-btn"
              >
                Kemarin
              </button>
              <button
                type="button"
                onClick={() => handleDateShortcut('last_month')}
                className="dt-action-btn"
              >
                Akhir Bulan Lalu
              </button>
              <button
                type="button"
                onClick={() => handleDateShortcut('last_year')}
                className="dt-action-btn"
              >
                Akhir Tahun Lalu
              </button>
            </div>
          </div>

          <div className="dt-toolbar-right">
            <StatusBadge variant="info" icon={Calendar}>
              {formatDateDisplay(date)}
            </StatusBadge>
          </div>
        </div>

        {/* Structured Balance Sheet Table */}
        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th style={{ width: '100px' }}>Kode</th>
                <th>Nama Akun</th>
                <th className="dt-num" style={{ width: '110px' }}>Porsi</th>
                <th className="dt-num" style={{ width: '190px' }}>Saldo</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={10} cols={4} />
              ) : (
                <>
                  {/* AKTIVA: Harta & Kas */}
                  <tr className="fin-section-row">
                    <td colSpan={4}>Aktiva — Harta &amp; Kas Toko</td>
                  </tr>
                  {(data.assets || []).length > 0 ? (
                    (data.assets || []).map((item, idx) => {
                      const pct = data.total_assets > 0 ? ((item.balance / data.total_assets) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={`asset-${idx}`} className="fin-sub-row">
                          <td><span className="dt-code">{item.code || '-'}</span></td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {renderAccountIcon(item.code, item.name)}
                              <span className="dt-cell-title">{item.name}</span>
                            </div>
                          </td>
                          <td className="dt-num">
                            <StatusBadge variant="neutral" size="sm">{pct}%</StatusBadge>
                          </td>
                          <td className={`dt-num ${item.balance > 0 ? '' : 'dt-num-muted'}`}>
                            {formatCurrency(item.balance)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', padding: '20px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                        Tidak ada data harta &amp; kas.
                      </td>
                    </tr>
                  )}
                  <tr className="fin-grandtotal-row">
                    <td colSpan={3}>TOTAL HARTA &amp; KAS TOKO (AKTIVA)</td>
                    <td className="dt-num" style={{ color: 'var(--accent)' }}>
                      {formatCurrency(data.total_assets)}
                    </td>
                  </tr>

                  {/* PASIVA 1: Hutang / Kewajiban */}
                  <tr className="fin-section-row">
                    <td colSpan={4}>Pasiva — Hutang &amp; Kewajiban</td>
                  </tr>
                  {(data.liabilities || []).length > 0 ? (
                    (data.liabilities || []).map((item, idx) => {
                      const pct = data.total_liabilities > 0 ? ((item.balance / data.total_liabilities) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={`liab-${idx}`} className="fin-sub-row">
                          <td><span className="dt-code">{item.code || '-'}</span></td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {renderAccountIcon(item.code, item.name)}
                              <span className="dt-cell-title">{item.name}</span>
                            </div>
                          </td>
                          <td className="dt-num">
                            <StatusBadge variant="neutral" size="sm">{pct}%</StatusBadge>
                          </td>
                          <td className="dt-num" style={{ color: 'var(--warning)' }}>
                            {formatCurrency(item.balance)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', padding: '20px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                        Tidak ada catatan hutang. Toko bebas hutang.
                      </td>
                    </tr>
                  )}
                  <tr className="fin-subtotal-row">
                    <td colSpan={3}>Subtotal Hutang / Kewajiban</td>
                    <td className="dt-num" style={{ color: 'var(--warning)' }}>
                      {formatCurrency(data.total_liabilities)}
                    </td>
                  </tr>

                  {/* PASIVA 2: Modal Pemilik (Ekuitas) */}
                  <tr className="fin-section-row">
                    <td colSpan={4}>Pasiva — Modal Pemilik (Ekuitas)</td>
                  </tr>
                  {(data.equity || []).length > 0 ? (
                    (data.equity || []).map((item, idx) => {
                      const pct = data.total_equity > 0 ? ((item.balance / data.total_equity) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={`eq-${idx}`} className="fin-sub-row">
                          <td><span className="dt-code">{item.code || '-'}</span></td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {renderAccountIcon(item.code, item.name)}
                              <span className="dt-cell-title">{item.name}</span>
                            </div>
                          </td>
                          <td className="dt-num">
                            <StatusBadge variant="neutral" size="sm">{pct}%</StatusBadge>
                          </td>
                          <td className="dt-num dt-num-pos">
                            {formatCurrency(item.balance)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', padding: '20px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                        Tidak ada data modal pemilik.
                      </td>
                    </tr>
                  )}
                  <tr className="fin-subtotal-row">
                    <td colSpan={3}>Subtotal Modal Pemilik (Ekuitas)</td>
                    <td className="dt-num dt-num-pos">
                      {formatCurrency(data.total_equity)}
                    </td>
                  </tr>

                  {/* Grand Total Pasiva */}
                  <tr className="fin-grandtotal-row">
                    <td colSpan={2}>TOTAL HUTANG + MODAL (PASIVA)</td>
                    <td className="dt-num">
                      <StatusBadge variant={isBalanced ? 'success' : 'danger'} size="sm" icon={isBalanced ? CheckCircle2 : AlertTriangle}>
                        {isBalanced ? 'Seimbang' : 'Selisih'}
                      </StatusBadge>
                    </td>
                    <td className="dt-num" style={{ color: isBalanced ? 'var(--accent)' : 'var(--danger)' }}>
                      {formatCurrency(totalPasiva)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Warning Alert if Not Balanced */}
      {!loading && !isBalanced && (
        <div
          style={{
            marginTop: '1rem',
            padding: '14px 18px',
            backgroundColor: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)',
            color: 'var(--danger)',
            borderRadius: '10px',
            fontWeight: 600,
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px'
          }}
        >
          <AlertTriangle size={18} />
          <span>
            PERINGATAN: Neraca tidak seimbang! Terdapat selisih {formatCurrency(difference)} antara Harta dan (Hutang + Modal).
          </span>
        </div>
      )}
    </div>
  );
};

export default BalanceSheet;
