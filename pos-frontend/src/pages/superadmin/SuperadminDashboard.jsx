import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, TrendingUp, DollarSign, Activity, FileText, Store, Clock, ArrowRight, UserCheck } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const StatCard = ({ title, value, icon, color }) => (
  <div className="glass hover-scale" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
    <div style={{ width: '60px', height: '60px', borderRadius: '16px', background: `var(${color})`, opacity: 0.9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', boxShadow: `0 8px 16px rgba(0,0,0,0.1)` }}>
      {icon}
    </div>
    <div>
      <p style={{ margin: '0 0 0.5rem 0', color: 'var(--text-secondary)', fontWeight: '600', fontSize: '0.9rem' }}>{title}</p>
      <h3 style={{ margin: 0, fontSize: '1.8rem', fontWeight: '800', color: 'var(--text-main)' }}>{value}</h3>
    </div>
  </div>
);

const SuperadminDashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState({
    revenue_today: 0,
    gross_profit_today: 0,
    transaction_today: 0,
    top_products_today: [],
    active_cashiers: []
  });
  const [loading, setLoading] = useState(true);

  const fetchDashboard = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/dashboard');
      setData(response.data);
    } catch (error) {
      console.error(error);
      toast.error('Gagal mengambil data dashboard');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  useAutoRefresh(fetchDashboard, 15000);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh', color: 'var(--text-muted)' }}>
        Memuat data dashboard...
      </div>
    );
  }

  const formatRupiah = (number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(number || 0);
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>Ringkasan Hari Ini</h1>
        <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Statistik penjualan dan laba kotor hari ini.</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.5rem', marginBottom: '2.5rem' }}>
        <StatCard 
          title="Pendapatan Hari Ini" 
          value={formatRupiah(data.revenue_today)} 
          icon={<DollarSign size={28} />} 
          color="--accent" 
        />
        <StatCard 
          title="Laba Kotor Hari Ini" 
          value={formatRupiah(data.gross_profit_today)} 
          icon={<TrendingUp size={28} />} 
          color="--success" 
        />
        <StatCard 
          title="Transaksi Hari Ini" 
          value={data.transaction_today.toString()} 
          icon={<Activity size={28} />} 
          color="--warning" 
        />
      </div>

      {/* Kasir Online & Sesi Aktif Saat Ini */}
      <div className="glass" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', marginBottom: '2.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ position: 'relative' }}>
              <Store size={22} style={{ color: 'var(--accent)' }} />
              {data.active_cashiers?.length > 0 && (
                <span style={{ position: 'absolute', top: -2, right: -2, width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#10b981', boxShadow: '0 0 6px #10b981' }} />
              )}
            </div>
            <div>
              <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.1rem', fontWeight: '700' }}>
                Status Kasir Online & Sesi Berjalan
              </h3>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {data.active_cashiers?.length > 0 
                  ? `${data.active_cashiers.length} kasir sedang membuka sesi dan belum tutup transaksi`
                  : 'Semua kasir sedang offline / sudah tutup sesi'}
              </span>
            </div>
          </div>

          <button
            onClick={() => navigate('/superadmin/cashier-sessions')}
            className="hover-scale"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: '10px',
              backgroundColor: 'var(--bg-hover)',
              color: 'var(--accent)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: '600'
            }}
          >
            <span>Semua Riwayat Sesi Kasir</span>
            <ArrowRight size={16} />
          </button>
        </div>

        {data.active_cashiers && data.active_cashiers.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            {data.active_cashiers.map((cashier) => (
              <div 
                key={cashier.id}
                style={{
                  padding: '1.25rem',
                  borderRadius: '14px',
                  backgroundColor: 'var(--bg-panel)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  boxShadow: '0 4px 12px rgba(16, 185, 129, 0.05)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#10b981', boxShadow: '0 0 8px #10b981' }} />
                    <strong style={{ fontSize: '1.05rem', color: 'var(--text-main)' }}>{cashier.user_name}</strong>
                  </div>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    color: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.15)',
                    padding: '3px 8px',
                    borderRadius: '6px'
                  }}>
                    SEDANG MELAYANI
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.875rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                    <span>Jam Buka Shift:</span>
                    <span style={{ color: 'var(--text-main)', fontWeight: '500' }}>{formatDateTime(cashier.opened_at)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                    <span>Modal Awal Kas:</span>
                    <span style={{ color: 'var(--text-main)', fontWeight: '600' }}>{formatRupiah(cashier.opening_balance)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                    <span>Penjualan Berjalan:</span>
                    <span style={{ color: 'var(--success)', fontWeight: '600' }}>{formatRupiah(cashier.total_sales)} ({cashier.total_transactions} trx)</span>
                  </div>
                  {cashier.total_returns > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--danger)', fontSize: '0.8rem' }}>
                      <span>Retur / Refund:</span>
                      <span style={{ fontWeight: '600' }}>-{formatRupiah(cashier.total_returns)}</span>
                    </div>
                  )}
                  {cashier.total_expenses > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#f59e0b', fontSize: '0.8rem' }}>
                      <span>Pengeluaran Kasir:</span>
                      <span style={{ fontWeight: '600' }}>-{formatRupiah(cashier.total_expenses)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', paddingTop: '6px', borderTop: '1px dashed var(--border)' }}>
                    <span style={{ fontWeight: '600' }}>Estimasi Kas di Laci:</span>
                    <span style={{ color: 'var(--accent)', fontWeight: '700' }}>{formatRupiah(cashier.expected_cash)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '1.5rem 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            <UserCheck size={36} style={{ opacity: 0.3, margin: '0 auto 8px auto', display: 'block' }} />
            <p style={{ margin: 0 }}>Tidak ada sesi kasir yang aktif saat ini. Semua kasir sudah menutup shift/transaksi.</p>
          </div>
        )}
      </div>
      
      <div className="table-card" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
        <h3 style={{ margin: '0 0 1.25rem 0', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '16px', fontWeight: '700' }}>
          <Package size={18} color="var(--accent)" />
          Top 5 Produk Terlaris Hari Ini
        </h3>
        
        {data.top_products_today.length > 0 ? (
          <div className="table-responsive">
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Nama Produk</th>
                  <th style={{ textAlign: 'right' }}>Jumlah Terjual</th>
                </tr>
              </thead>
              <tbody>
                {data.top_products_today.map((prod, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{prod.name}</td>
                    <td style={{ textAlign: 'right' }}>
                      <span className="badge badge-info">
                        {prod.total_quantity} terjual
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text-muted)' }}>
            <FileText size={48} style={{ opacity: 0.2, margin: '0 auto 1rem auto', display: 'block' }} />
            <p style={{ margin: 0 }}>Belum ada produk yang terjual hari ini.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperadminDashboard;
