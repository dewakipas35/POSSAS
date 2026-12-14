import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar, ArrowUpRight, ArrowDownRight, TrendingUp, TrendingDown,
  DollarSign, Package, Printer, HelpCircle, FileSpreadsheet
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../../components/ui/DataTableUI';
import { getLocalDateString, getLocalFirstDayOfMonth, getLocalLastDayOfMonth, parseLocalDate } from '../../../utils/date';

const ProfitLoss = () => {
  const [startDate, setStartDate] = useState(() => getLocalFirstDayOfMonth());
  const [endDate, setEndDate] = useState(() => getLocalLastDayOfMonth());
  const [data, setData] = useState({
    revenue: [],
    expense: [],
    revenue_details: [],
    expense_details: [],
    total_revenue: 0,
    total_expense: 0,
    cogs: 0,
    gross_profit: 0,
    net_profit: 0
  });
  const [loading, setLoading] = useState(false);
  const requestIdRef = useRef(0);

  const fetchProfitLoss = async (silent = false) => {
    if (startDate && endDate && startDate > endDate) {
      if (!silent) toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
      return;
    }
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const params = {};
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      const response = await api.get('/reports/profit-loss', { params });
      if (requestId !== requestIdRef.current) return;
      const raw = response.data?.data ?? response.data;
      const result = raw && typeof raw === 'object' ? raw : {};
      const totalRevenue = Number(result?.total_revenue) || 0;
      const cogs = Number(result?.cogs) || 0;
      const grossProfitRaw = result?.gross_profit;
      setData({
        revenue: result.revenue || result.revenue_details || [],
        expense: result.expense || result.expense_details || [],
        revenue_details: result.revenue_details || result.revenue || [],
        expense_details: result.expense_details || result.expense || [],
        total_revenue: totalRevenue,
        total_expense: Number(result?.total_expense) || 0,
        cogs,
        gross_profit: grossProfitRaw !== undefined && grossProfitRaw !== null && Number.isFinite(Number(grossProfitRaw))
          ? Number(grossProfitRaw)
          : ((Number(result?.total_revenue) || 0) - (Number(result?.cogs) || 0)),
        net_profit: Number(result?.net_profit) || 0
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (!silent) toast.error('Gagal mengambil data laba rugi');
      console.error(error);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useAutoRefresh(() => fetchProfitLoss(true), 30000);

  useEffect(() => {
    fetchProfitLoss();
  }, [startDate, endDate]);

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
      return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
    }
    return dateStr;
  };

  const isProfit = data.net_profit >= 0;
  const netMargin = data.total_revenue > 0
    ? ((data.net_profit / data.total_revenue) * 100).toFixed(1)
    : '0.0';

  const grossMargin = data.total_revenue > 0
    ? ((data.gross_profit / data.total_revenue) * 100).toFixed(1)
    : '0.0';

  const operatingExpense = data.total_expense - data.cogs;
  const revenueList = data.revenue_details?.length > 0 ? data.revenue_details : data.revenue || [];
  const expenseList = data.expense_details?.length > 0 ? data.expense_details : data.expense || [];

  return (
    <div className="animate-fade-in" style={{ color: 'var(--text-main)' }}>
      {/* Header & Quick Action */}
      <PageHeader
        title="Laporan Laba & Rugi"
        description="Analisis pendapatan, beban pokok penjualan (HPP), biaya operasional, dan keuntungan bersih."
        badge={
          <StatusBadge variant="info" icon={Calendar}>
            {startDate && endDate
              ? `${formatDateDisplay(startDate)} – ${formatDateDisplay(endDate)}`
              : startDate
              ? `Mulai ${formatDateDisplay(startDate)}`
              : endDate
              ? `s/d ${formatDateDisplay(endDate)}`
              : 'Semua Periode'}
          </StatusBadge>
        }
        actions={
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-outline"
          >
            <Printer size={15} />
            <span>Cetak / Ekspor PDF</span>
          </button>
        }
      />

      {/* 4 Balanced KPI Cards */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Pemasukan (Omzet)</span>
            <ArrowUpRight size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {formatCurrency(data.total_revenue)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Pendapatan kotor dari penjualan
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Modal Barang Terjual (HPP)</span>
            <Package size={16} style={{ color: 'var(--warning)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {formatCurrency(data.cogs)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Total modal / harga pokok barang
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Laba Kotor (Gross Profit)</span>
            <TrendingUp size={16} style={{ color: 'var(--success)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em' }}>
            {formatCurrency(data.gross_profit)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <StatusBadge variant="success" size="sm">Margin {grossMargin}%</StatusBadge>
            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>(Pemasukan − HPP)</span>
          </div>
        </div>

        <div
          className="kpi-card"
          style={{
            borderColor: isProfit ? 'var(--success-border)' : 'var(--danger-border)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Laba Bersih (Net Profit)</span>
            {isProfit ? (
              <DollarSign size={16} style={{ color: 'var(--success)' }} />
            ) : (
              <TrendingDown size={16} style={{ color: 'var(--danger)' }} />
            )}
          </div>
          <div
            className="kpi-value"
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: isProfit ? 'var(--success)' : 'var(--danger)',
              letterSpacing: '-0.02em'
            }}
          >
            {formatCurrency(data.net_profit)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <StatusBadge variant={isProfit ? 'success' : 'danger'} size="sm">Margin {netMargin}%</StatusBadge>
            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>(Laba Kotor − Operasional)</span>
          </div>
        </div>
      </div>

      {/* Summary Formula Bar */}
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
            <span style={{ color: 'var(--text-muted)' }}>Laba Kotor:</span>
            <strong style={{ color: 'var(--success)' }}>{formatCurrency(data.gross_profit)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>−</span>
          <div
            style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'help' }}
            title="Biaya Operasional = Total Pengeluaran dikurangi HPP"
          >
            <span style={{ color: 'var(--text-muted)' }}>Biaya Operasional:</span>
            <strong style={{ color: 'var(--danger)' }}>{formatCurrency(operatingExpense)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>=</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Laba Bersih:</span>
            <strong style={{ color: isProfit ? 'var(--success)' : 'var(--danger)' }}>
              {formatCurrency(data.net_profit)}
            </strong>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)', fontSize: '12px' }}>
          <HelpCircle size={14} />
          <span>Margin = Persentase laba dari total pemasukan</span>
        </div>
      </div>

      {/* Main Financial Statement DataTable Card */}
      <div className="dt-card" style={{ overflow: 'visible' }}>
        {/* Toolbar: Date Filters + Shortcuts */}
        <div className="dt-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', borderRadius: '12px 12px 0 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ minWidth: '175px' }}>
                <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '4px' }}>
                  Tanggal Mulai
                </label>
                <div style={{ position: 'relative', display: 'flex' }}>
                  <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                  <DatePicker
                    selected={parseLocalDate(startDate)}
                    onChange={(date) => {
                      const nextStart = date ? getLocalDateString(date) : '';
                      if (nextStart && endDate && nextStart > endDate) {
                        toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
                        return;
                      }
                      setStartDate(nextStart);
                    }}
                    dateFormat="dd/MM/yyyy"
                    locale={id}
                    isClearable
                    placeholderText="Semua"
                    className="premium-input"
                    wrapperClassName="w-full"
                    popperPlacement="bottom-start"
                  />
                </div>
              </div>

              <div style={{ minWidth: '175px' }}>
                <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '4px' }}>
                  s/d Tanggal Akhir
                </label>
                <div style={{ position: 'relative', display: 'flex' }}>
                  <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                  <DatePicker
                    selected={parseLocalDate(endDate)}
                    onChange={(date) => {
                      const nextEnd = date ? getLocalDateString(date) : '';
                      if (startDate && nextEnd && startDate > nextEnd) {
                        toast.error('Tanggal Akhir tidak boleh lebih awal dari Tanggal Mulai');
                        return;
                      }
                      setEndDate(nextEnd);
                    }}
                    dateFormat="dd/MM/yyyy"
                    locale={id}
                    isClearable
                    placeholderText="Semua"
                    className="premium-input"
                    wrapperClassName="w-full"
                    popperPlacement="bottom-start"
                  />
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <StatusBadge variant="success" icon={ArrowUpRight}>
                Pemasukan: {formatCurrency(data.total_revenue)}
              </StatusBadge>
              <StatusBadge variant="danger" icon={ArrowDownRight}>
                Beban: {formatCurrency(data.total_expense)}
              </StatusBadge>
            </div>
          </div>

          <DateShortcutButtons
            startDate={startDate}
            endDate={endDate}
            onSelectRange={(start, end) => {
              setStartDate(start);
              setEndDate(end);
            }}
          />
        </div>

        {/* Structured Profit & Loss Statement Table */}
        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th style={{ width: '100px' }}>Kode</th>
                <th>Nama Akun / Komponen</th>
                <th className="dt-num" style={{ width: '110px' }}>Porsi</th>
                <th className="dt-num" style={{ width: '190px' }}>Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={8} cols={4} />
              ) : (
                <>
                  {/* Section 1: Pendapatan */}
                  <tr className="fin-section-row">
                    <td colSpan={4}>Pendapatan &amp; Pemasukan</td>
                  </tr>
                  {revenueList.length > 0 ? (
                    revenueList.map((item, idx) => {
                      const pct = data.total_revenue > 0 ? ((item.amount / data.total_revenue) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={`rev-${item.account_id || idx}`} className="fin-sub-row">
                          <td>
                            <span className="dt-code">{item.code || '-'}</span>
                          </td>
                          <td>
                            <span className="dt-cell-title">{item.name}</span>
                          </td>
                          <td className="dt-num">
                            <StatusBadge variant="neutral" size="sm">{pct}%</StatusBadge>
                          </td>
                          <td className="dt-num dt-num-pos">
                            {formatCurrency(item.amount)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <EmptyState
                      icon={FileSpreadsheet}
                      colSpan={4}
                      title="Belum ada data pemasukan"
                      description="Tidak ada data pemasukan pada rentang tanggal ini."
                    />
                  )}
                  <tr className="fin-subtotal-row">
                    <td colSpan={3}>Total Pemasukan (Omzet)</td>
                    <td className="dt-num dt-num-pos">{formatCurrency(data.total_revenue)}</td>
                  </tr>

                  {/* Section 2: Beban & Pengeluaran */}
                  <tr className="fin-section-row">
                    <td colSpan={4}>Beban Pokok &amp; Pengeluaran</td>
                  </tr>
                  {expenseList.length > 0 ? (
                    expenseList.map((item, idx) => {
                      const pct = data.total_expense > 0 ? ((item.amount / data.total_expense) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={`exp-${item.account_id || idx}`} className="fin-sub-row">
                          <td>
                            <span className="dt-code">{item.code || '-'}</span>
                          </td>
                          <td>
                            <span className="dt-cell-title">{item.name}</span>
                          </td>
                          <td className="dt-num">
                            <StatusBadge variant="neutral" size="sm">{pct}%</StatusBadge>
                          </td>
                          <td className="dt-num dt-num-neg">
                            {formatCurrency(item.amount)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', padding: '20px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                        Tidak ada data pengeluaran pada rentang tanggal ini.
                      </td>
                    </tr>
                  )}
                  <tr className="fin-subtotal-row">
                    <td colSpan={3}>Total Beban &amp; Pengeluaran</td>
                    <td className="dt-num dt-num-neg">{formatCurrency(data.total_expense)}</td>
                  </tr>

                  {/* Section 3: Ikhtisar Laba */}
                  <tr className="fin-section-row">
                    <td colSpan={4}>Ikhtisar Laba / Rugi</td>
                  </tr>
                  <tr className="fin-sub-row">
                    <td><span className="dt-code">HPP</span></td>
                    <td><span className="dt-cell-title">Modal Barang Terjual (HPP)</span></td>
                    <td className="dt-num">
                      <span className="dt-num-muted">
                        {data.total_revenue > 0 ? `${((data.cogs / data.total_revenue) * 100).toFixed(1)}%` : '0.0%'}
                      </span>
                    </td>
                    <td className="dt-num">{formatCurrency(data.cogs)}</td>
                  </tr>
                  <tr className="fin-subtotal-row">
                    <td colSpan={2}>Laba Kotor (Gross Profit)</td>
                    <td className="dt-num">
                      <StatusBadge variant="success" size="sm">Margin {grossMargin}%</StatusBadge>
                    </td>
                    <td className="dt-num dt-num-pos">{formatCurrency(data.gross_profit)}</td>
                  </tr>
                  <tr className="fin-sub-row">
                    <td><span className="dt-code">OPEX</span></td>
                    <td><span className="dt-cell-title">Biaya Operasional (Total Beban − HPP)</span></td>
                    <td className="dt-num">
                      <span className="dt-num-muted">
                        {data.total_revenue > 0 ? `${((operatingExpense / data.total_revenue) * 100).toFixed(1)}%` : '0.0%'}
                      </span>
                    </td>
                    <td className="dt-num dt-num-neg">{formatCurrency(operatingExpense)}</td>
                  </tr>
                  <tr className="fin-grandtotal-row">
                    <td colSpan={2}>LABA BERSIH (NET PROFIT)</td>
                    <td className="dt-num">
                      <StatusBadge variant={isProfit ? 'success' : 'danger'} size="sm">
                        Margin {netMargin}%
                      </StatusBadge>
                    </td>
                    <td className={`dt-num ${isProfit ? 'dt-num-pos' : 'dt-num-neg'}`}>
                      {formatCurrency(data.net_profit)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default ProfitLoss;
