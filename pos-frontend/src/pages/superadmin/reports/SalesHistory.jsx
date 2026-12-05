import React, { useState, useEffect } from 'react';
import { Calendar, Filter, Search, User, CreditCard, ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';
import Pagination from '../../../components/Pagination';
import CustomSelect from '../../../components/CustomSelect';

const SalesHistory = () => {
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [filters, setFilters] = useState({
    start_date: '',
    end_date: '',
    user_id: ''
  });
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0
  });

  const fetchUsers = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/users');
      setUsers(response.data.data || response.data);
    } catch (error) {
      console.error('Error fetching users:', error);
    }
  };

  const fetchSales = async (page = 1, silent = false, perPage = itemsPerPage) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/reports/sales', {
        params: {
          ...filters,
          page,
          per_page: perPage
        }
      });
      setSales(response.data.data);
      setPagination({
        current_page: response.data.current_page,
        last_page: response.data.last_page,
        total: response.data.total
      });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengambil laporan penjualan');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Fix: Pass current page and silent=true manually to avoid parameter mismatch
  useAutoRefresh(() => fetchSales(pagination.current_page || 1, true, itemsPerPage), 15000);

  useEffect(() => {
    fetchUsers();
    const today = new Date().toISOString().split('T')[0];
    setFilters({
      ...filters,
      start_date: today,
      end_date: today
    });
  }, []);

  useEffect(() => {
    if (filters.start_date && filters.end_date) {
      if (new Date(filters.start_date) <= new Date(filters.end_date)) {
        fetchSales(1);
      } else {
        toast.error('Tanggal Mulai tidak boleh lebih maju daripada Tanggal Akhir');
      }
    }
  }, [filters]);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    }).format(new Date(dateString));
  };

  return (
    <div className="animate-fade-in" style={{ padding: '24px', color: 'var(--text-main)', minHeight: '100vh', paddingBottom: '100px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={24} style={{ color: 'var(--accent)' }}/>
            Laporan Penjualan
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '4px 0 0 0' }}>Riwayat transaksi penjualan oleh kasir</p>
        </div>
      </div>

      <div className="glass" style={{ padding: '20px', borderRadius: '16px', marginBottom: '24px', boxShadow: 'var(--shadow-sm)', position: 'relative', zIndex: 10 }}>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: '1', minWidth: '200px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '500' }}>Tanggal Mulai</label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <DatePicker
                selected={filters.start_date ? new Date(filters.start_date) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                    setFilters({...filters, start_date: localDate});
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
                style={{ width: '100%' }}
              />
            </div>
          </div>
          
          <div style={{ flex: '1', minWidth: '200px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '500' }}>Tanggal Akhir</label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <DatePicker
                selected={filters.end_date ? new Date(filters.end_date) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                    setFilters({...filters, end_date: localDate});
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div style={{ flex: '1', minWidth: '200px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '500' }}>Kasir (Opsional)</label>
            <CustomSelect
              value={filters.user_id}
              onChange={(e) => setFilters({...filters, user_id: e.target.value})}
              options={[
                { value: '', label: 'Semua Kasir' },
                ...users.map(u => ({ value: u.id, label: u.name }))
              ]}
              placeholder="Semua Kasir"
              searchable={users.length > 5}
            />
          </div>
        </div>

        <DateShortcutButtons 
          startDate={filters.start_date} 
          endDate={filters.end_date} 
          onSelectRange={(start, end) => {
            setFilters({ ...filters, start_date: start, end_date: end });
          }} 
        />
      </div>

      <div className="table-card">
        {/* Pagination Top */}
        {!loading && (
          <Pagination 
            position="top"
            currentPage={pagination.current_page} 
            totalItems={pagination.total} 
            itemsPerPage={itemsPerPage} 
            onPageChange={(page) => fetchSales(page)} 
            onItemsPerPageChange={(limit) => {
              setItemsPerPage(limit);
              fetchSales(1, false, limit);
            }}
            label="transaksi"
          />
        )}

        <div className="table-responsive">
          <table className="modern-table">
            <thead>
              <tr>
                <th>Tanggal & Waktu</th>
                <th>Kasir</th>
                <th style={{ width: '35%' }}>Detail Pembelian</th>
                <th>Metode Bayar</th>
                <th style={{ textAlign: 'right' }}>Total (Rp)</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="5" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    Memuat data...
                  </td>
                </tr>
              ) : sales.length > 0 ? (
                sales.map((sale) => (
                  <tr key={sale.id}>
                    <td>
                      <div style={{ fontWeight: '600', color: 'var(--text-main)' }}>{formatDate(sale.created_at)}</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11.5px', marginTop: '2px' }}>INV-{String(sale.id).padStart(5, '0')}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: 'var(--bg-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)' }}>
                          <User size={13} style={{ color: 'var(--accent)' }}/>
                        </div>
                        <span style={{ fontWeight: '500' }}>{sale.user?.name || '-'}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {sale.details?.map((detail, idx) => (
                          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', padding: '4px 8px', backgroundColor: 'var(--bg-input)', borderRadius: '6px', border: '1px solid var(--border)' }}>
                            <span style={{ fontWeight: '500' }}>{detail.quantity}x {detail.product?.name || 'Produk'}</span>
                            <span style={{ color: 'var(--text-muted)' }}>{formatCurrency(detail.subtotal)}</span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <CreditCard size={15} style={{ color: 'var(--text-muted)' }} />
                        <span style={{ fontSize: '13px', fontWeight: '500' }}>{sale.payment_method?.name || 'Tunai'}</span>
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '700', color: 'var(--success)', fontSize: '14px' }}>
                      {formatCurrency(sale.total_amount)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <FileText size={48} style={{ opacity: 0.2, margin: '0 auto 16px auto', display: 'block' }} />
                    Tidak ada data penjualan pada rentang waktu ini
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bottom */}
        {!loading && (
          <Pagination 
            position="bottom"
            currentPage={pagination.current_page} 
            totalItems={pagination.total} 
            itemsPerPage={itemsPerPage} 
            onPageChange={(page) => fetchSales(page)} 
          />
        )}
      </div>
    </div>
  );
};

export default SalesHistory;
