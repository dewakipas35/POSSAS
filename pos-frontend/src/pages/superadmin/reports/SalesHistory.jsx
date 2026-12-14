import React, { useState, useEffect, useRef } from 'react';
import { Calendar, User, CreditCard, FileText, ShieldCheck, X, Check, Loader2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';
import Pagination from '../../../components/Pagination';
import CustomSelect from '../../../components/CustomSelect';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../../components/ui/DataTableUI';
import { getLocalDateString, getLocalToday, parseLocalDate } from '../../../utils/date';

const SalesHistory = () => {
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const requestIdRef = useRef(0);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [filters, setFilters] = useState(() => {
    const today = getLocalToday();
    return {
      start_date: today,
      end_date: today,
      user_id: ''
    };
  });
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0
  });
  const [reconSale, setReconSale] = useState(null);
  const [reconAction, setReconAction] = useState('accept_payment');
  const [reconNote, setReconNote] = useState('');
  const [isResolvingRecon, setIsResolvingRecon] = useState(false);

  const getPaymentStatusBadge = (status) => {
    const s = String(status || '').toLowerCase();
    const map = {
      pending: { label: 'Menunggu Bayar', variant: 'warning' },
      expired: { label: 'Kedaluwarsa', variant: 'danger' },
      cancelled: { label: 'Dibatalkan', variant: 'danger' },
      needs_reconciliation: { label: 'Perlu Rekonsiliasi', variant: 'danger' },
      refunded: { label: 'Direfund', variant: 'danger' },
      partial_refund: { label: 'Refund Parsial', variant: 'warning' },
      chargeback: { label: 'Chargeback', variant: 'danger' },
    };
    return map[s] || { label: status, variant: 'neutral' };
  };

  const isBookedReconSale = (sale) => String(sale?.origin || '').toLowerCase() === 'booked';

  const isFullGatewayRefundSale = (sale) => {
    if (!sale) return false;
    const finalAmount = Number(sale.final_amount ?? sale.total_amount ?? 0);
    const gatewayRefunded = Number(sale.gateway_refunded_amount ?? 0);
    return finalAmount > 0 && gatewayRefunded >= finalAmount - 0.01;
  };

  const isAcceptPaymentBlocked = (sale) => isBookedReconSale(sale) || isFullGatewayRefundSale(sale);

  const handleOpenReconModal = (sale) => {
    setReconSale(sale);
    setReconAction(isAcceptPaymentBlocked(sale) ? 'mark_refunded' : 'accept_payment');
    setReconNote('');
  };

  const handleResolveSaleRecon = async (e) => {
    e.preventDefault();
    if (isResolvingRecon) return;
    if (!reconSale) return;
    if (reconAction === 'accept_payment' && isAcceptPaymentBlocked(reconSale)) {
      toast.error(
        isBookedReconSale(reconSale)
          ? 'Refund melebihi sisa nilai transaksi; gunakan mark_refunded.'
          : 'Transaksi ini sudah menerima refund penuh di Midtrans; gunakan mark_refunded.'
      );
      return;
    }
    const trimmedNote = reconNote.trim();
    if (!trimmedNote || trimmedNote.length < 3) {
      toast.error('Catatan rekonsiliasi wajib diisi (minimal 3 karakter).');
      return;
    }
    if (trimmedNote.length > 500) {
      toast.error('Catatan rekonsiliasi maksimal 500 karakter.');
      return;
    }
    setIsResolvingRecon(true);
    try {
      const res = await api.post(`/sales/${reconSale.id}/resolve-reconciliation`, {
        action: reconAction,
        note: trimmedNote,
      });
      toast.success(res.data?.message || 'Rekonsiliasi transaksi berhasil diselesaikan.');
      setReconSale(null);
      fetchSales(pagination.current_page || 1, true, itemsPerPage);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyelesaikan rekonsiliasi transaksi.');
    } finally {
      setIsResolvingRecon(false);
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await api.get('/users');
      setUsers(response.data?.data || response.data || []);
    } catch (error) {
      console.error('Error fetching users:', error);
    }
  };

  const fetchSales = async (page = 1, silent = false, perPage = itemsPerPage) => {
    if (filters.start_date && filters.end_date && filters.start_date > filters.end_date) {
      if (!silent) toast.error('Tanggal Mulai tidak boleh lebih maju daripada Tanggal Akhir');
      return;
    }
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const params = {
        page,
        per_page: perPage
      };
      if (filters.start_date) params.start_date = filters.start_date;
      if (filters.end_date) params.end_date = filters.end_date;
      if (filters.user_id) params.user_id = filters.user_id;

      const response = await api.get('/reports/sales', { params });
      if (requestId !== requestIdRef.current) return;
      setSales(response.data?.data || []);
      setPagination({
        current_page: response.data?.current_page || 1,
        last_page: response.data?.last_page || 1,
        total: response.data?.total || 0
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (!silent) toast.error(error.response?.data?.message || 'Gagal mengambil laporan penjualan');
      console.error(error);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  // Fix: Pass current page and silent=true manually to avoid parameter mismatch
  useAutoRefresh(() => fetchSales(pagination.current_page || 1, true, itemsPerPage), 15000);

  useEffect(() => {
    fetchUsers();
  }, []);

  useEffect(() => {
    if (filters.start_date && filters.end_date && filters.start_date > filters.end_date) {
      toast.error('Tanggal Mulai tidak boleh lebih maju daripada Tanggal Akhir');
      return;
    }
    fetchSales(1);
  }, [filters]);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount || 0);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    }).format(date);
  };

  return (
    <div className="animate-fade-in" style={{ color: 'var(--text-main)' }}>
      <PageHeader
        title="Laporan Penjualan"
        description="Riwayat transaksi penjualan oleh kasir berdasarkan rentang tanggal dan operator."
        badge={
          <StatusBadge variant="info">
            {pagination.total} Transaksi
          </StatusBadge>
        }
      />

      <div className="dt-card" style={{ overflow: 'visible' }}>
        {/* Toolbar: Date Filters + Kasir + Shortcuts */}
        <div className="dt-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', borderRadius: '12px 12px 0 0' }}>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 180px', maxWidth: '220px' }}>
              <label style={{ display: 'block', marginBottom: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                Tanggal Mulai
              </label>
              <div style={{ position: 'relative', display: 'flex' }}>
                <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                <DatePicker
                  selected={parseLocalDate(filters.start_date)}
                  onChange={(date) => {
                    const nextStart = date ? getLocalDateString(date) : '';
                    if (nextStart && filters.end_date && nextStart > filters.end_date) {
                      toast.error('Tanggal Mulai tidak boleh lebih maju daripada Tanggal Akhir');
                      return;
                    }
                    setFilters(prev => ({ ...prev, start_date: nextStart }));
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

            <div style={{ flex: '1 1 180px', maxWidth: '220px' }}>
              <label style={{ display: 'block', marginBottom: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                Tanggal Akhir
              </label>
              <div style={{ position: 'relative', display: 'flex' }}>
                <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                <DatePicker
                  selected={parseLocalDate(filters.end_date)}
                  onChange={(date) => {
                    const nextEnd = date ? getLocalDateString(date) : '';
                    if (filters.start_date && nextEnd && filters.start_date > nextEnd) {
                      toast.error('Tanggal Akhir tidak boleh lebih awal daripada Tanggal Mulai');
                      return;
                    }
                    setFilters(prev => ({ ...prev, end_date: nextEnd }));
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

            <div style={{ flex: '1 1 200px', maxWidth: '260px' }}>
              <label style={{ display: 'block', marginBottom: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                Kasir (Opsional)
              </label>
              <CustomSelect
                value={filters.user_id}
                onChange={(e) => setFilters({ ...filters, user_id: e.target.value })}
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

        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th style={{ width: '175px' }}>Tanggal &amp; Invoice</th>
                <th style={{ width: '165px' }}>Kasir</th>
                <th style={{ minWidth: '260px' }}>Detail Pembelian</th>
                <th style={{ width: '150px' }}>Metode Bayar</th>
                <th className="dt-num" style={{ width: '155px' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={5} />
              ) : sales.length > 0 ? (
                sales.map((sale) => (
                  <tr key={sale.id}>
                    <td>
                      <div className="dt-cell-title" style={{ fontSize: '13px' }}>
                        {formatDate(sale.created_at)}
                      </div>
                      <div style={{ marginTop: '4px' }}>
                        <span className="dt-code">INV-{String(sale.id).padStart(5, '0')}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div
                          style={{
                            width: '26px',
                            height: '26px',
                            borderRadius: '9999px',
                            backgroundColor: 'var(--bg-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid var(--border)',
                            flexShrink: 0
                          }}
                        >
                          <User size={13} style={{ color: 'var(--accent)' }} />
                        </div>
                        <span className="dt-cell-title" style={{ fontWeight: 500 }}>
                          {sale.user?.name || '-'}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {sale.details?.map((detail, idx) => (
                          <div
                            key={idx}
                            className="tabular-nums"
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: '12px',
                              fontSize: '12.5px',
                              padding: '4px 8px',
                              backgroundColor: 'var(--bg-subtle)',
                              borderRadius: '6px',
                              border: '1px solid var(--border)'
                            }}
                          >
                            <span style={{ fontWeight: 500, color: 'var(--text-main)' }}>
                              {detail.quantity}x {detail.product?.name || 'Produk'}
                            </span>
                            <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                              {formatCurrency(detail.subtotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                        <StatusBadge variant="neutral" icon={CreditCard}>
                          {sale.payment_method?.name || 'Tunai'}
                        </StatusBadge>
                        {sale.payment_status && !['paid', 'completed'].includes(String(sale.payment_status).toLowerCase()) && (() => {
                          const badge = getPaymentStatusBadge(sale.payment_status);
                          return (
                            <StatusBadge variant={badge.variant} size="sm">
                              {badge.label}
                            </StatusBadge>
                          );
                        })()}
                        {['paid', 'completed'].includes(String(sale.payment_status || '').toLowerCase()) && Number(sale.gateway_refunded_amount) > 0 && (
                          <StatusBadge variant="warning" size="sm">
                            Refund Parsial
                          </StatusBadge>
                        )}
                        {String(sale.payment_status || '').toLowerCase() === 'needs_reconciliation' && (
                          <button
                            type="button"
                            onClick={() => handleOpenReconModal(sale)}
                            className="dt-action-btn primary"
                            style={{ marginTop: '4px', padding: '3px 8px', fontSize: '11.5px' }}
                          >
                            <ShieldCheck size={12} />
                            <span>Rekonsiliasi</span>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="dt-num dt-num-pos">
                      <div>{formatCurrency(sale.final_amount ?? sale.total_amount ?? 0)}</div>
                      {Number(sale.gateway_refunded_amount) > 0 && (
                        <div style={{ fontSize: '11px', color: 'var(--warning)', fontWeight: 600, marginTop: '2px' }}>
                          Refund Gateway: -{formatCurrency(sale.gateway_refunded_amount)}
                        </div>
                      )}
                      {Number(sale.discount_amount) > 0 && (
                        <div style={{ fontSize: '11px', color: 'var(--danger)', fontWeight: 500, marginTop: '2px' }}>
                          Diskon: -{formatCurrency(sale.discount_amount)}
                        </div>
                      )}
                      {Number(sale.tax_amount) > 0 && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500, marginTop: '2px' }}>
                          PPN: {formatCurrency(sale.tax_amount)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyState
                  icon={FileText}
                  colSpan={5}
                  title="Belum ada data penjualan"
                  description="Tidak ada transaksi penjualan pada rentang waktu yang dipilih."
                />
              )}
            </tbody>
          </table>
        </div>

        {/* Single Bottom Pagination Footer */}
        {!loading && (
          <Pagination
            position="bottom"
            currentPage={pagination.current_page}
            totalItems={pagination.total}
            itemsPerPage={itemsPerPage}
            resetPageOnLimitChange={false}
            onPageChange={(page) => fetchSales(page)}
            onItemsPerPageChange={(limit) => {
              setItemsPerPage(limit);
              setPagination(prev => ({ ...prev, current_page: 1 }));
              fetchSales(1, false, limit);
            }}
            label="transaksi"
          />
        )}
      </div>

      {/* Modal Rekonsiliasi Transaksi */}
      {reconSale && (
        <div
          className="modal-overlay"
          onClick={() => !isResolvingRecon && setReconSale(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            zIndex: 1050,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2rem, 5vh, 4rem)',
            overflowY: 'auto',
          }}
        >
          <div
            className="animate-slide-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              boxShadow: 'var(--shadow-xl)',
              padding: '1.5rem',
              width: '100%',
              maxWidth: '460px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
                Rekonsiliasi Transaksi INV-{String(reconSale.id).padStart(5, '0')}
              </h3>
              <button
                type="button"
                disabled={isResolvingRecon}
                onClick={() => !isResolvingRecon && setReconSale(null)}
                className="btn-icon"
                style={{ width: '30px', height: '30px' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleResolveSaleRecon} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: 'var(--bg-subtle)', border: '1px solid var(--border)', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div>Total: <strong>{formatCurrency(reconSale.final_amount ?? reconSale.total_amount ?? 0)}</strong></div>
                <div style={{ color: 'var(--text-muted)' }}>Order ID: {reconSale.midtrans_order_id || '-'}</div>
                <div style={{ color: 'var(--text-muted)' }}>
                  Asal: <strong>{isBookedReconSale(reconSale) ? 'BOOKED (Sudah Dijurnal & Potong Stok)' : 'UNBOOKED (Belum Dijurnal / Late Settlement)'}</strong>
                </div>
                {Number(reconSale.unbooked_gateway_refund) > 0 && (
                  <div style={{ color: 'var(--text-muted)' }}>
                    Refund Gateway Belum Dijurnal: <strong>{formatCurrency(Number(reconSale.unbooked_gateway_refund))}</strong>
                  </div>
                )}
                {isBookedReconSale(reconSale) && reconSale.remaining_reversible !== null && reconSale.remaining_reversible !== undefined && (
                  <div style={{ color: 'var(--text-muted)' }}>
                    Sisa Nilai Dapat Dibalik: <strong>{formatCurrency(Number(reconSale.remaining_reversible))}</strong>
                  </div>
                )}
              </div>

              {isAcceptPaymentBlocked(reconSale) && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    padding: '0.75rem 0.9rem',
                    borderRadius: '10px',
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    color: 'var(--warning)',
                    fontSize: '12.5px',
                    lineHeight: 1.45,
                  }}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
                  <span>
                    {isBookedReconSale(reconSale)
                      ? 'Opsi accept_payment dinonaktifkan: refund melebihi sisa nilai transaksi; gunakan mark_refunded.'
                      : 'Opsi accept_payment dinonaktifkan: transaksi ini sudah menerima refund penuh di Midtrans; gunakan mark_refunded.'}
                  </span>
                </div>
              )}

              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '12.5px', fontWeight: 600 }}>Tindakan *</label>
                <CustomSelect
                  value={reconAction}
                  onChange={(e) => setReconAction(e.target.value)}
                  disabled={isResolvingRecon}
                  options={
                    isAcceptPaymentBlocked(reconSale)
                      ? [
                          {
                            value: 'mark_refunded',
                            label: isBookedReconSale(reconSale)
                              ? 'Tandai Direfund (Balik Sisa Jurnal & Kembalikan Sisa Stok)'
                              : 'Tandai Direfund (Refunded Tanpa Potong Stok)',
                          },
                        ]
                      : [
                          { value: 'accept_payment', label: 'Terima Pembayaran (Lunas + Potong Stok + Jurnal)' },
                          { value: 'mark_refunded', label: 'Tandai Direfund (Refunded Tanpa Potong Stok)' },
                        ]
                  }
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '12.5px', fontWeight: 600 }}>Catatan Rekonsiliasi *</label>
                <textarea
                  rows={3}
                  value={reconNote}
                  onChange={(e) => setReconNote(e.target.value)}
                  className="premium-input"
                  maxLength={500}
                  disabled={isResolvingRecon}
                  placeholder="Jelaskan hasil pengecekan Midtrans / tindak lanjut dengan pelanggan..."
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button type="button" onClick={() => setReconSale(null)} className="btn-outline" style={{ flex: 1 }} disabled={isResolvingRecon}>
                  Batal
                </button>
                <button type="submit" className={reconAction === 'accept_payment' ? 'btn-primary' : 'btn-danger'} style={{ flex: 1 }} disabled={isResolvingRecon}>
                  {isResolvingRecon ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                  <span>{isResolvingRecon ? 'Menyimpan...' : 'Simpan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesHistory;
