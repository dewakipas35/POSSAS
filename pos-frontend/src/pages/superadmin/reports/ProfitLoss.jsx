import React, { useState, useEffect } from 'react';
import { 
  Calendar, ArrowUpRight, ArrowDownRight, TrendingUp, TrendingDown, 
  DollarSign, Package, Printer, PieChart, CheckCircle2, AlertCircle, 
  FileSpreadsheet, HelpCircle, RefreshCw, Layers
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';

const ProfitLoss = () => {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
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

  const getLocalDateString = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const fetchProfitLoss = async (silent = false) => {
    if (!startDate || !endDate) return;
    if (new Date(startDate) > new Date(endDate)) {
      toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
      return;
    }
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/reports/profit-loss', { 
        params: { 
          start_date: startDate,
          end_date: endDate 
        } 
      });
      const result = response.data?.data || response.data || {};
      setData({
        revenue: result.revenue || result.revenue_details || [],
        expense: result.expense || result.expense_details || [],
        revenue_details: result.revenue_details || result.revenue || [],
        expense_details: result.expense_details || result.expense || [],
        total_revenue: Number(result.total_revenue || 0),
        total_expense: Number(result.total_expense || 0),
        cogs: Number(result.cogs || 0),
        gross_profit: Number(result.gross_profit ?? (result.total_revenue - (result.cogs || 0))),
        net_profit: Number(result.net_profit || 0)
      });
    } catch (error) {
      toast.error('Gagal mengambil data laba rugi');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useAutoRefresh(() => fetchProfitLoss(true), 30000);

  useEffect(() => {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    
    setStartDate(getLocalDateString(firstDay));
    setEndDate(getLocalDateString(lastDay));
  }, []);

  useEffect(() => {
    if (startDate && endDate) {
      fetchProfitLoss();
    }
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

  const revenueList = data.revenue_details?.length > 0 ? data.revenue_details : data.revenue || [];
  const expenseList = data.expense_details?.length > 0 ? data.expense_details : data.expense || [];

  return (
    <div className="animate-fade-in" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Header & Quick Action */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <FileSpreadsheet size={28} style={{ color: 'var(--accent)' }} />
            Laporan Laba & Rugi
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '6px 0 0 0', fontSize: '14px' }}>
            Analisis pendapatan, beban pokok penjualan (HPP), biaya operasional, dan keuntungan bersih
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-outline hover-scale"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 18px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--bg-panel)',
              color: 'var(--text-main)',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '13px'
            }}
          >
            <Printer size={16} />
            Cetak / Ekspor PDF
          </button>
        </div>
      </div>

      {/* Filter Card */}
      <div className="glass" style={{
        padding: '20px 24px',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-panel)',
        boxShadow: 'var(--shadow-sm)',
        position: 'relative',
        zIndex: 40
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', alignItems: 'flex-end' }}>
          {/* Tanggal Mulai */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-main)', fontWeight: '600', marginBottom: '8px' }}>
              Tanggal Mulai
            </label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} size={18} />
              <DatePicker
                selected={startDate ? new Date(startDate) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = getLocalDateString(date);
                    setStartDate(localDate);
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

          {/* Tanggal Akhir */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-main)', fontWeight: '600', marginBottom: '8px' }}>
              s/d Tanggal Akhir
            </label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} size={18} />
              <DatePicker
                selected={endDate ? new Date(endDate) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = getLocalDateString(date);
                    setEndDate(localDate);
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

          {/* Active Period Info Pill */}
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
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>Rentang Periode:</span>
            <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--accent)' }}>
              {formatDateDisplay(startDate)} - {formatDateDisplay(endDate)}
            </span>
          </div>
        </div>

        {/* Date Shortcut Buttons */}
        <DateShortcutButtons 
          startDate={startDate} 
          endDate={endDate} 
          onSelectRange={(start, end) => {
            setStartDate(start);
            setEndDate(end);
          }} 
        />
      </div>

      {/* 4 Balanced KPI Cards */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', 
        gap: '16px' 
      }}>
        {/* 1. Revenue Card */}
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
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>Total Pemasukan (Omzet)</span>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: 'rgba(59, 130, 246, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#3b82f6' }}>
              <ArrowUpRight size={22} />
            </div>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '24px', fontWeight: '800', color: 'var(--text-main)' }}>
              {formatCurrency(data.total_revenue)}
            </h2>
            <span style={{ fontSize: '12px', color: '#3b82f6', fontWeight: '500' }}>
              Pendapatan kotor dari penjualan
            </span>
          </div>
        </div>

        {/* 2. COGS Card (HPP) */}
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
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>Modal Barang Terjual (HPP)</span>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: 'rgba(245, 158, 11, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b' }}>
              <Package size={22} />
            </div>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '24px', fontWeight: '800', color: 'var(--text-main)' }}>
              {formatCurrency(data.cogs)}
            </h2>
            <span style={{ fontSize: '12px', color: '#f59e0b', fontWeight: '500' }}>
              Total modal / harga pokok barang
            </span>
          </div>
        </div>

        {/* 3. Gross Profit Card */}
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
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>Laba Kotor (Gross Profit)</span>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
              <TrendingUp size={22} />
            </div>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '24px', fontWeight: '800', color: '#10b981' }}>
              {formatCurrency(data.gross_profit)}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
              <span className="badge badge-success" style={{ fontSize: '11px', padding: '2px 8px' }}>
                Margin: {grossMargin}%
              </span>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>
                (Pemasukan − HPP)
              </span>
            </div>
          </div>
        </div>

        {/* 4. Net Profit Card */}
        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          backgroundColor: 'var(--bg-panel)',
          border: isProfit ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(239, 68, 68, 0.35)',
          display: 'flex', 
          flexDirection: 'column', 
          gap: '12px',
          boxShadow: isProfit ? '0 4px 16px rgba(16, 185, 129, 0.1)' : '0 4px 16px rgba(239, 68, 68, 0.1)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: '600' }}>Laba Bersih (Net Profit)</span>
            <div style={{ 
              width: '40px', 
              height: '40px', 
              borderRadius: '12px', 
              backgroundColor: isProfit ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              color: isProfit ? '#10b981' : 'var(--danger)' 
            }}>
              {isProfit ? <DollarSign size={22} /> : <TrendingDown size={22} />}
            </div>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '24px', fontWeight: '800', color: isProfit ? '#10b981' : 'var(--danger)' }}>
              {formatCurrency(data.net_profit)}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
              <span className={`badge ${isProfit ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: '11px', padding: '2px 8px' }}>
                Margin: {netMargin}%
              </span>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>
                (Laba Kotor − Biaya Operasional)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Summary Formula Bar */}
      <div className="glass" style={{
        padding: '16px 24px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Laba Kotor:</span>
            <strong style={{ color: '#10b981' }}>{formatCurrency(data.gross_profit)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>−</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'help' }} title="Biaya Operasional = Total Pengeluaran dikurangi HPP">
            <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Biaya Operasional:</span>
            <strong style={{ color: 'var(--danger)' }}>{formatCurrency(data.total_expense - data.cogs)}</strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>=</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Laba Bersih:</span>
            <strong style={{ color: isProfit ? '#10b981' : 'var(--danger)' }}>
              {formatCurrency(data.net_profit)}
            </strong>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: '13px' }}>
          <HelpCircle size={16} />
          <span>Margin = Persentase laba dari total pemasukan</span>
        </div>
      </div>

      {/* Breakdown Section: Revenue vs Expense Breakdown Tables */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '24px' }}>
        
        {/* Table: Rincian Pemasukan */}
        <div className="glass" style={{
          padding: '24px',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-panel)',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
                <ArrowUpRight size={18} />
              </div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-main)' }}>
                Rincian Pemasukan
              </h3>
            </div>
            <span className="badge badge-success" style={{ fontSize: '12px' }}>
              {formatCurrency(data.total_revenue)}
            </span>
          </div>

          <div className="table-responsive">
            <table className="modern-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '90px' }}>Kode</th>
                  <th>Nama Akun</th>
                  <th style={{ width: '90px', textAlign: 'center' }}>Porsi</th>
                  <th style={{ textAlign: 'right' }}>Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {revenueList.length > 0 ? (
                  revenueList.map((item, idx) => {
                    const pct = data.total_revenue > 0 ? ((item.amount / data.total_revenue) * 100).toFixed(1) : 0;
                    return (
                      <tr key={item.account_id || idx}>
                        <td style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600' }}>
                          {item.code || '-'}
                        </td>
                        <td style={{ fontWeight: '500', color: 'var(--text-main)' }}>
                          {item.name}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                            {pct}%
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', color: '#10b981' }}>
                          {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                      Tidak ada data pemasukan pada rentang tanggal ini.
                    </td>
                  </tr>
                )}
              </tbody>
              {revenueList.length > 0 && (
                <tfoot>
                  <tr style={{ fontWeight: 'bold', borderTop: '2px solid var(--border)' }}>
                    <td colSpan="3" style={{ padding: '12px 16px', color: 'var(--text-main)' }}>Total Pemasukan</td>
                    <td style={{ textAlign: 'right', padding: '12px 16px', color: '#10b981', fontSize: '15px' }}>
                      {formatCurrency(data.total_revenue)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Table: Rincian Beban / Pengeluaran */}
        <div className="glass" style={{
          padding: '24px',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-panel)',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: 'rgba(239, 68, 68, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--danger)' }}>
                <ArrowDownRight size={18} />
              </div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-main)' }}>
                Rincian Beban & Pengeluaran
              </h3>
            </div>
            <span className="badge badge-danger" style={{ fontSize: '12px' }}>
              {formatCurrency(data.total_expense)}
            </span>
          </div>

          <div className="table-responsive">
            <table className="modern-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '90px' }}>Kode</th>
                  <th>Nama Akun</th>
                  <th style={{ width: '90px', textAlign: 'center' }}>Porsi</th>
                  <th style={{ textAlign: 'right' }}>Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {expenseList.length > 0 ? (
                  expenseList.map((item, idx) => {
                    const pct = data.total_expense > 0 ? ((item.amount / data.total_expense) * 100).toFixed(1) : 0;
                    return (
                      <tr key={item.account_id || idx}>
                        <td style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600' }}>
                          {item.code || '-'}
                        </td>
                        <td style={{ fontWeight: '500', color: 'var(--text-main)' }}>
                          {item.name}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                            {pct}%
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', color: 'var(--danger)' }}>
                          {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
                      Tidak ada data pengeluaran pada rentang tanggal ini.
                    </td>
                  </tr>
                )}
              </tbody>
              {expenseList.length > 0 && (
                <tfoot>
                  <tr style={{ fontWeight: 'bold', borderTop: '2px solid var(--border)' }}>
                    <td colSpan="3" style={{ padding: '12px 16px', color: 'var(--text-main)' }}>Total Beban & Pengeluaran</td>
                    <td style={{ textAlign: 'right', padding: '12px 16px', color: 'var(--danger)', fontSize: '15px' }}>
                      {formatCurrency(data.total_expense)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

      </div>

    </div>
  );
};

export default ProfitLoss;
