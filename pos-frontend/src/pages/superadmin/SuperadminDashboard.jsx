import React, { useState, useMemo, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Package,
  TrendingUp,
  DollarSign,
  Activity,
  FileText,
  Store,
  ArrowRight,
  UserCheck,
  RefreshCw,
  Clock,
  AlertCircle,
} from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const DEFAULT_DASHBOARD = {
  revenue_today: 0,
  gross_profit_today: 0,
  transaction_today: 0,
  top_products_today: [],
  active_cashiers: [],
};

const KpiCard = ({ title, value, helper, icon, tone = 'accent' }) => {
  const toneColors = {
    accent: { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' },
    success: { bg: 'var(--success-soft)', color: 'var(--success)', border: 'var(--success-border)' },
    warning: { bg: 'var(--warning-soft)', color: 'var(--warning)', border: 'var(--warning-border)' },
    neutral: { bg: 'var(--bg-subtle)', color: 'var(--text-secondary)', border: 'var(--border)' },
  }[tone] || { bg: 'var(--bg-subtle)', color: 'var(--text-secondary)', border: 'var(--border)' };

  return (
    <div className="kpi-card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-muted)' }}>{title}</span>
        <div
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            background: toneColors.bg,
            border: `1px solid ${toneColors.border}`,
            color: toneColors.color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
      </div>

      <div
        className="kpi-value"
        style={{
          fontSize: '1.55rem',
          fontWeight: 700,
          letterSpacing: '-0.025em',
          color: 'var(--text-main)',
          lineHeight: 1.2,
        }}
      >
        {value}
      </div>

      {helper && (
        <div className="tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          {helper}
        </div>
      )}
    </div>
  );
};

const SuperadminDashboard = () => {
  const navigate = useNavigate();
  const [refreshing, setRefreshing] = useState(false);

  const { data = DEFAULT_DASHBOARD, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const response = await api.get('/dashboard');
      const raw = response.data && typeof response.data === 'object' ? response.data : {};
      return {
        ...DEFAULT_DASHBOARD,
        ...raw,
        top_products_today: Array.isArray(raw.top_products_today) ? raw.top_products_today : [],
        active_cashiers: Array.isArray(raw.active_cashiers) ? raw.active_cashiers : [],
      };
    },
  });

  const silentRefetch = useCallback(() => refetch(), [refetch]);

  useAutoRefresh(silentRefetch, 15000, {
    resource: ['dashboard', 'sales', 'sessions', 'finance'],
  });

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const result = await refetch();
      if (result?.isError) {
        toast.error(result.error?.response?.data?.message || 'Gagal mengambil data dashboard');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Gagal mengambil data dashboard');
    } finally {
      setRefreshing(false);
    }
  };

  const formatRupiah = (number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(number || 0);

  const formatDateTime = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  };

  const derivedMetrics = useMemo(() => {
    const rev = Number(data.revenue_today || 0);
    const profit = Number(data.gross_profit_today || 0);
    const trx = Number(data.transaction_today || 0);
    const margin = rev > 0 ? ((profit / rev) * 100).toFixed(1) : '0.0';
    const avgBasket = trx > 0 ? Math.round(rev / trx) : 0;
    const activeCashiers = Array.isArray(data.active_cashiers) ? data.active_cashiers : [];
    const topProducts = Array.isArray(data.top_products_today) ? data.top_products_today : [];
    const activeCount = activeCashiers.length;
    const totalExpectedCash = activeCashiers.reduce(
      (sum, c) => sum + Number(c.expected_cash || 0),
      0
    );
    const maxSoldQty = topProducts.reduce(
      (max, p) => Math.max(max, Number(p.total_quantity || 0)),
      1
    );
    return { margin, avgBasket, activeCount, totalExpectedCash, maxSoldQty };
  }, [data]);

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: '60vh',
          color: 'var(--text-muted)',
          fontSize: '0.9rem',
        }}
      >
        Memuat data dashboard...
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2rem' }}>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            Ringkasan omzet, laba kotor, shift kasir aktif, dan produk terlaris hari ini.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="btn-outline"
            title="Segarkan Data"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/superadmin/reports/sales')}
            className="btn-primary"
          >
            <span>Laporan Penjualan</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {/* Inline Error Banner */}
      {isError && (
        <div
          role="alert"
          style={{
            marginBottom: '1.25rem',
            padding: '0.85rem 1rem',
            borderRadius: '10px',
            background: 'var(--danger-bg, rgba(239, 68, 68, 0.08))',
            border: '1px solid var(--danger-border, rgba(239, 68, 68, 0.25))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--danger)', fontSize: '0.85rem', fontWeight: 500 }}>
            <AlertCircle size={17} style={{ flexShrink: 0 }} />
            <span>{error?.response?.data?.message || 'Gagal mengambil data dashboard'}</span>
          </div>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="btn-outline"
            style={{
              minHeight: '32px',
              padding: '0 12px',
              fontSize: '0.8rem',
              borderColor: 'var(--danger-border, rgba(239, 68, 68, 0.35))',
              color: 'var(--danger)',
            }}
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* 4-Column KPI Row */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        <KpiCard
          title="Pendapatan Hari Ini"
          value={formatRupiah(data.revenue_today)}
          helper={`Rata-rata ${formatRupiah(derivedMetrics.avgBasket)} / transaksi`}
          icon={<DollarSign size={17} />}
          tone="accent"
        />
        <KpiCard
          title="Laba Kotor Hari Ini"
          value={formatRupiah(data.gross_profit_today)}
          helper={`Margin kotor ${derivedMetrics.margin}%`}
          icon={<TrendingUp size={17} />}
          tone="success"
        />
        <KpiCard
          title="Transaksi Hari Ini"
          value={Number(data.transaction_today || 0).toLocaleString('id-ID')}
          helper="Total struk berhasil dibayar"
          icon={<Activity size={17} />}
          tone="warning"
        />
        <KpiCard
          title="Kasir Online"
          value={`${derivedMetrics.activeCount} Shift`}
          helper={
            derivedMetrics.activeCount > 0
              ? `Estimasi laci: ${formatRupiah(derivedMetrics.totalExpectedCash)}`
              : 'Belum ada shift yang dibuka'
          }
          icon={<Store size={17} />}
          tone="neutral"
        />
      </div>

      {/* 12-Column Bento Grid */}
      <div className="bento-grid">
        {/* Left 7 Cols: Active Cashier Sessions */}
        <div className="ui-card" style={{ gridColumn: 'span 7', display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              padding: '1rem 1.25rem',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>Kasir Online & Shift Berjalan</span>
                {derivedMetrics.activeCount > 0 && (
                  <span className="badge badge-success">{derivedMetrics.activeCount} Aktif</span>
                )}
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Pantau estimasi kas laci dan transaksi tiap shift secara real-time
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate('/superadmin/cashier-sessions')}
              className="btn-outline"
              style={{ minHeight: '32px', fontSize: '0.8rem', padding: '0 10px' }}
            >
              <span>Riwayat Sesi</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div style={{ padding: '1.15rem 1.25rem', flex: 1 }}>
            {Array.isArray(data.active_cashiers) && data.active_cashiers.length > 0 ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                {data.active_cashiers.map((cashier) => (
                  <div
                    key={cashier.id}
                    style={{
                      padding: '1rem',
                      borderRadius: '10px',
                      background: 'var(--bg-app)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.65rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <span
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '9999px',
                            background: 'var(--success)',
                            flexShrink: 0,
                          }}
                        />
                        <strong
                          style={{
                            fontSize: '0.92rem',
                            color: 'var(--text-main)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {cashier.user_name}
                        </strong>
                      </div>
                      <span className="badge badge-success" style={{ fontSize: '0.68rem' }}>
                        Melayani
                      </span>
                    </div>

                    <div
                      className="tabular-nums"
                      style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.82rem' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} /> Buka Shift
                        </span>
                        <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                          {formatDateTime(cashier.opened_at)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                        <span>Modal Awal</span>
                        <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>
                          {formatRupiah(cashier.opening_balance)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                        <span>Penjualan ({cashier.total_transactions} trx)</span>
                        <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                          {formatRupiah(cashier.total_sales)}
                        </span>
                      </div>
                      {cashier.total_returns > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--danger)' }}>
                          <span>Retur / Refund</span>
                          <span style={{ fontWeight: 600 }}>-{formatRupiah(cashier.total_returns)}</span>
                        </div>
                      )}
                      {cashier.total_expenses > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--warning)' }}>
                          <span>Pengeluaran Kasir</span>
                          <span style={{ fontWeight: 600 }}>-{formatRupiah(cashier.total_expenses)}</span>
                        </div>
                      )}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          paddingTop: '6px',
                          marginTop: '2px',
                          borderTop: '1px dashed var(--border)',
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Estimasi Laci</span>
                        <span style={{ color: 'var(--accent)', fontWeight: 700 }}>
                          {formatRupiah(cashier.expected_cash)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  textAlign: 'center',
                  padding: '2.5rem 1rem',
                  color: 'var(--text-muted)',
                  fontSize: '0.86rem',
                }}
              >
                <UserCheck size={32} style={{ opacity: 0.3, margin: '0 auto 8px', display: 'block' }} />
                <p style={{ margin: '0 0 2px', fontWeight: 600, color: 'var(--text-main)' }}>
                  Semua kasir sedang offline
                </p>
                <p style={{ margin: 0, fontSize: '0.8rem' }}>
                  Belum ada shift kasir yang sedang dibuka saat ini.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right 5 Cols: Top 5 Products Today */}
        <div className="ui-card" style={{ gridColumn: 'span 5', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div
            style={{
              padding: '1rem 1.25rem',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <Package size={16} style={{ color: 'var(--accent)' }} />
                <span>Top 5 Produk Terlaris</span>
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Berdasarkan unit terjual hari ini
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/superadmin/products')}
              className="btn-ghost"
              style={{ minHeight: '30px', fontSize: '0.78rem', padding: '0 8px' }}
            >
              Lihat Produk
            </button>
          </div>

          <div style={{ flex: 1 }}>
            {Array.isArray(data.top_products_today) && data.top_products_today.length > 0 ? (
              <div className="table-responsive">
                <table className="modern-table">
                  <thead>
                    <tr>
                      <th style={{ width: '40px' }}>#</th>
                      <th>Nama Produk</th>
                      <th style={{ textAlign: 'right' }}>Terjual</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top_products_today.map((prod, idx) => {
                      const pct = Math.max(
                        8,
                        Math.round((Number(prod.total_quantity || 0) / derivedMetrics.maxSoldQty) * 100)
                      );
                      return (
                        <tr key={idx}>
                          <td style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{idx + 1}</td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', marginBottom: '4px' }}>
                              {prod.name}
                            </div>
                            <div
                              style={{
                                height: '4px',
                                borderRadius: '9999px',
                                background: 'var(--bg-hover)',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: '100%',
                                  background: 'var(--accent)',
                                  borderRadius: '9999px',
                                }}
                              />
                            </div>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <span className="badge badge-info">{prod.total_quantity} unit</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
                <FileText size={32} style={{ opacity: 0.25, margin: '0 auto 8px', display: 'block' }} />
                <p style={{ margin: '0 0 2px', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.88rem' }}>
                  Belum ada penjualan hari ini
                </p>
                <p style={{ margin: 0, fontSize: '0.8rem' }}>
                  Produk terlaris akan otomatis muncul setelah transaksi pertama.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SuperadminDashboard;
