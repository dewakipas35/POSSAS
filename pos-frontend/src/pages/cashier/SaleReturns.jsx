import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  RotateCcw,
  PackageSearch,
  CheckCircle2,
  Search,
  Loader2,
  Receipt,
  AlertTriangle,
} from 'lucide-react';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { emitRealtimeSync } from '../../lib/realtime';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';

const isSalePaid = (sale) => {
  if (!sale?.payment_status) return false;
  const st = String(sale.payment_status).toLowerCase();
  return st === 'paid';
};

const getPaymentStatusBadge = (status) => {
  const st = String(status || '').toLowerCase();
  if (st === 'paid' || st === 'completed') return { label: 'Lunas', variant: 'success' };
  if (st === 'pending') return { label: 'Menunggu Bayar', variant: 'warning' };
  if (st === 'expired') return { label: 'Kedaluwarsa', variant: 'danger' };
  if (st === 'cancelled') return { label: 'Dibatalkan', variant: 'danger' };
  if (st === 'needs_reconciliation') return { label: 'Perlu Rekonsiliasi', variant: 'danger' };
  if (st === 'refunded') return { label: 'Direfund', variant: 'danger' };
  if (st === 'partial_refund') return { label: 'Refund Parsial', variant: 'warning' };
  if (st === 'chargeback') return { label: 'Chargeback', variant: 'danger' };
  return { label: status || 'Belum Lunas', variant: 'neutral' };
};

const getSaleDisplayAmount = (sale) =>
  Number(sale?.final_amount ?? sale?.total_amount ?? 0);

const SaleReturns = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [sales, setSales] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isServerPaginated, setIsServerPaginated] = useState(false);
  const [serverTotal, setServerTotal] = useState(0);
  const [returnItems, setReturnItems] = useState({});
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingReturn, setPendingReturn] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const nextSearch = searchQuery.trim();
      setDebouncedSearch((prev) => {
        if (prev !== nextSearch) {
          setCurrentPage(1);
        }
        return nextSearch;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchSales = useCallback(
    async (silent = false, pageArg = currentPage, perPageArg = itemsPerPage, searchArg = debouncedSearch) => {
      if (!silent) setIsLoading(true);
      try {
        const params = {
          page: pageArg,
          per_page: perPageArg,
        };
        if (searchArg) {
          // Bersihkan awalan #TRX- / TRX- / #INV- / INV- agar cocok dengan pencarian server-side by ID
          const cleanedSearch = String(searchArg).replace(/^#?(?:trx|inv)-?/i, '').trim();
          params.search = cleanedSearch || searchArg;
        }
        const response = await api.get('/sales', { params });
        const payload = response.data || {};
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.data)
          ? payload.data
          : [];
        const totalFromServer = payload.meta?.total ?? payload.total;

        setSales(list);
        setSelectedSale((prev) => {
          if (!prev) return prev;
          const updated = list.find((s) => s.id === prev.id);
          return updated || prev;
        });
        if (typeof totalFromServer === 'number') {
          setIsServerPaginated(true);
          setServerTotal(totalFromServer);
        } else {
          setIsServerPaginated(false);
          setServerTotal(list.length);
        }
      } catch (error) {
        if (!silent) toast.error('Gagal memuat data penjualan');
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [currentPage, itemsPerPage, debouncedSearch]
  );

  useEffect(() => {
    fetchSales(false, currentPage, itemsPerPage, debouncedSearch);
  }, [fetchSales, currentPage, itemsPerPage, debouncedSearch]);

  useAutoRefresh(() => fetchSales(true, currentPage, itemsPerPage, debouncedSearch), 15000, {
    resource: ['sales'],
  });

  const handleSelectSale = (sale) => {
    setSelectedSale(sale);
    setReturnItems({});
    setReason('');
    setPendingReturn(null);
  };

  const handleReturnQtyChange = (productId, maxQty, value) => {
    let qty = parseInt(value, 10);
    if (isNaN(qty) || qty < 0) qty = 0;
    if (qty > maxQty) qty = maxQty;

    setReturnItems((prev) => ({
      ...prev,
      [productId]: qty,
    }));
  };

  const submitReturn = () => {
    if (isSubmitting) return;
    if (!selectedSale || !isSalePaid(selectedSale)) {
      return toast.error('Hanya transaksi yang sudah lunas (paid) yang dapat diretur.');
    }

    const details = Object.entries(returnItems)
      .filter(([_, qty]) => qty > 0)
      .map(([productId, qty]) => ({
        product_id: parseInt(productId, 10),
        quantity: qty,
      }));

    if (details.length === 0) {
      return toast.error('Pilih minimal 1 barang untuk diretur.');
    }

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      return toast.error('Alasan retur harus diisi.');
    }
    if (trimmedReason.length > 500) {
      return toast.error('Alasan retur maksimal 500 karakter.');
    }

    setPendingReturn({ details, trimmedReason });
  };

  const executeReturn = async () => {
    if (isSubmitting || !pendingReturn || !selectedSale) return;
    const { details, trimmedReason } = pendingReturn;
    setIsSubmitting(true);
    try {
      await api.post(`/sales/${selectedSale.id}/returns`, {
        details,
        notes: trimmedReason,
      });
      toast.success('Retur berhasil diproses!');
      emitRealtimeSync('products');
      emitRealtimeSync('sales');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setReturnItems({});
      setReason('');
      setPendingReturn(null);

      await fetchSales(true, currentPage, itemsPerPage, debouncedSearch);
      try {
        const detailRes = await api.get(`/sales/${selectedSale.id}`);
        setSelectedSale(detailRes.data?.data || detailRes.data || null);
      } catch {
        setSelectedSale(null);
      }
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal memproses retur.');
      setPendingReturn(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredSales = isServerPaginated
    ? sales
    : sales.filter((sale) => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
          String(sale.id).includes(q) ||
          ('trx-' + sale.id).includes(q) ||
          ('#trx-' + sale.id).includes(q) ||
          String(getSaleDisplayAmount(sale)).includes(q) ||
          String(sale.total_amount ?? '').includes(q)
        );
      });

  const paginatedSales = isServerPaginated
    ? filteredSales
    : filteredSales.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const totalItemsCount = isServerPaginated ? serverTotal : filteredSales.length;
  const selectedSalePaid = isSalePaid(selectedSale);

  return (
    <div
      className="animate-fade-in"
      style={{
        padding: '1.5rem 2rem',
        minHeight: '100vh',
        backgroundColor: 'var(--bg-main)',
        color: 'var(--text-main)',
      }}
    >
      {/* Page Header */}
      <PageHeader
        title="Manajemen Retur Penjualan"
        description="Pilih transaksi dan proses pengembalian barang dengan mudah."
        badge={
          <StatusBadge variant="info" icon={Receipt}>
            {totalItemsCount} Transaksi
          </StatusBadge>
        }
        actions={
          <button
            type="button"
            onClick={() => navigate('/cashier')}
            className="btn-outline"
            title="Kembali ke Kasir"
          >
            <ArrowLeft size={15} />
            <span>Kembali ke Kasir</span>
          </button>
        }
      />

      {/* Two-Pane DataTable Layout */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(320px, 390px) minmax(0, 1fr)',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        {/* Left Panel: Riwayat Transaksi */}
        <div className="dt-card">
          <div className="dt-toolbar">
            <div className="dt-toolbar-left" style={{ width: '100%' }}>
              <div className="dt-search" style={{ maxWidth: '100%', flex: '1 1 100%' }}>
                <span className="dt-search-icon">
                  <Search size={14} />
                </span>
                <input
                  type="text"
                  placeholder="Cari TRX ID, produk, atau kasir..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                  }}
                />
              </div>
            </div>
          </div>

          <div className="dt-table-wrap">
            <table className="dt-table">
              <thead>
                <tr>
                  <th>Transaksi</th>
                  <th className="dt-num">Total</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <TableSkeleton rows={6} cols={2} />
                ) : paginatedSales.length > 0 ? (
                  paginatedSales.map((sale) => {
                    const isSelected = selectedSale?.id === sale.id;
                    const paid = isSalePaid(sale);
                    const statusBadge = !paid ? getPaymentStatusBadge(sale.payment_status) : null;
                    return (
                      <tr
                        key={sale.id}
                        onClick={() => handleSelectSale(sale)}
                        style={{
                          cursor: 'pointer',
                          backgroundColor: isSelected ? 'var(--accent-soft)' : undefined,
                          opacity: paid ? 1 : 0.72,
                        }}
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span className="dt-code">#TRX-{sale.id}</span>
                            {statusBadge && (
                              <StatusBadge variant={statusBadge.variant} size="sm">
                                {statusBadge.label}
                              </StatusBadge>
                            )}
                            {paid && Number(sale.gateway_refunded_amount) > 0 && (
                              <StatusBadge variant="warning" size="sm">
                                Refund Parsial
                              </StatusBadge>
                            )}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px',
                              color: 'var(--text-muted)',
                              fontSize: '11.5px',
                              marginTop: '4px',
                            }}
                          >
                            {paid ? (
                              <CheckCircle2 size={12} style={{ color: 'var(--success)', flexShrink: 0 }} />
                            ) : (
                              <AlertTriangle size={12} style={{ color: 'var(--warning)', flexShrink: 0 }} />
                            )}
                            <span>
                              {new Date(sale.transaction_time || sale.created_at).toLocaleString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </td>
                        <td className="dt-num" style={{ color: isSelected ? 'var(--accent)' : 'var(--text-main)' }}>
                          Rp {getSaleDisplayAmount(sale).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <EmptyState
                    colSpan={2}
                    icon={PackageSearch}
                    title="Belum ada transaksi"
                    description={
                      searchQuery
                        ? 'Tidak ada transaksi yang cocok dengan pencarian.'
                        : 'Belum ada transaksi penjualan yang tercatat.'
                    }
                  />
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={currentPage}
            totalItems={totalItemsCount}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(limit) => {
              setItemsPerPage(limit);
              setCurrentPage(1);
            }}
            label="transaksi"
            showItemsPerPage={false}
          />
        </div>

        {/* Right Panel: Detail Retur */}
        <div className="dt-card">
          {selectedSale ? (
            <>
              <div className="dt-toolbar">
                <div className="dt-toolbar-left" style={{ gap: '10px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h3 className="section-title">Detail Transaksi</h3>
                      <span className="dt-code">#TRX-{selectedSale.id}</span>
                      {!selectedSalePaid && (
                        <StatusBadge variant={getPaymentStatusBadge(selectedSale.payment_status).variant} size="sm">
                          {getPaymentStatusBadge(selectedSale.payment_status).label}
                        </StatusBadge>
                      )}
                    </div>
                    <p style={{ margin: '2px 0 0 0', color: 'var(--text-muted)', fontSize: '12px' }}>
                      Tentukan kuantitas barang yang ingin dikembalikan.
                    </p>
                  </div>
                </div>
                <div className="dt-toolbar-right">
                  <StatusBadge variant={selectedSalePaid ? 'success' : 'warning'} icon={selectedSalePaid ? CheckCircle2 : AlertTriangle}>
                    Total: Rp {getSaleDisplayAmount(selectedSale).toLocaleString('id-ID')}
                  </StatusBadge>
                </div>
              </div>

              {!selectedSalePaid && (
                <div
                  style={{
                    margin: '12px 16px 0 16px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--danger-bg)',
                    border: '1px solid var(--danger-border)',
                    color: 'var(--danger)',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                  <span>
                    Transaksi berstatus &quot;{getPaymentStatusBadge(selectedSale.payment_status).label}&quot; tidak dapat diretur. Hanya transaksi yang sudah lunas (paid) yang dapat diproses retur.
                  </span>
                </div>
              )}

              <div className="dt-table-wrap">
                <table className="dt-table">
                  <thead>
                    <tr>
                      <th>Produk</th>
                      <th className="dt-num">Harga / Unit</th>
                      <th className="dt-num">Qty Beli</th>
                      <th className="dt-num" style={{ width: '130px' }}>Qty Retur</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSale.details && selectedSale.details.length > 0 ? (
                      selectedSale.details.map((detail, idx) => {
                        const availableQty = Math.max(
                          0,
                          Number(detail.quantity || 0) - Number(detail.returned_quantity || 0)
                        );
                        const isFullyReturned = availableQty <= 0;
                        return (
                          <tr
                            key={detail.id || idx}
                            style={{ opacity: isFullyReturned ? 0.6 : 1 }}
                          >
                            <td>
                              <div className="dt-cell-title">
                                {detail.product_name || detail.product?.name || 'Unknown'}
                              </div>
                              {detail.returned_quantity > 0 && (
                                <div style={{ marginTop: '4px' }}>
                                  <StatusBadge
                                    variant={isFullyReturned ? 'neutral' : 'danger'}
                                    size="sm"
                                  >
                                    {isFullyReturned
                                      ? `Habis diretur (${detail.returned_quantity})`
                                      : `Diretur: ${detail.returned_quantity}`}
                                  </StatusBadge>
                                </div>
                              )}
                            </td>
                            <td className="dt-num" style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                              Rp {Number(detail.price_per_unit || detail.price).toLocaleString('id-ID')}
                            </td>
                            <td className="dt-num">
                              <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                                {detail.quantity}
                              </span>
                            </td>
                            <td className="dt-num">
                              <input
                                type="number"
                                className="premium-input tabular-nums"
                                min="0"
                                max={availableQty}
                                step="1"
                                value={returnItems[detail.product_id] || ''}
                                onChange={(e) =>
                                  handleReturnQtyChange(detail.product_id, availableQty, e.target.value)
                                }
                                onKeyDown={(e) =>
                                  ['e', 'E', '+', '-', '.', ','].includes(e.key) && e.preventDefault()
                                }
                                style={{
                                  width: '80px',
                                  minHeight: '32px',
                                  padding: '4px 8px',
                                  textAlign: 'right',
                                  marginLeft: 'auto',
                                  display: 'block',
                                }}
                                disabled={isFullyReturned || isSubmitting || !selectedSalePaid}
                                placeholder="0"
                              />
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <EmptyState
                        colSpan={4}
                        icon={PackageSearch}
                        title="Tidak ada item produk"
                        description="Transaksi ini tidak memiliki detail produk."
                      />
                    )}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--border)',
                  padding: '16px',
                  backgroundColor: 'var(--bg-subtle)',
                  display: 'flex',
                  gap: '16px',
                  alignItems: 'flex-end',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: '2 1 280px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontWeight: 600, color: 'var(--text-secondary)', fontSize: '12.5px' }}>
                    Alasan Retur / Catatan *
                  </label>
                  <textarea
                    className="premium-input"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={500}
                    disabled={isSubmitting || !selectedSalePaid}
                    placeholder="Contoh: Barang cacat pabrik, salah varian, dsb..."
                    style={{ width: '100%', minHeight: '72px', resize: 'vertical' }}
                  />
                </div>
                <div style={{ flex: '1 1 180px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={submitReturn}
                    disabled={isSubmitting || !selectedSalePaid}
                    className="btn-danger"
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      opacity: !selectedSalePaid ? 0.55 : undefined,
                      cursor: !selectedSalePaid ? 'not-allowed' : undefined,
                    }}
                  >
                    {isSubmitting ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <RotateCcw size={16} />
                    )}
                    <span>{isSubmitting ? 'Memproses...' : 'Proses Retur'}</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div style={{ padding: '3rem 1.5rem' }}>
              <EmptyState
                icon={PackageSearch}
                title="Tidak Ada Transaksi Terpilih"
                description="Silakan pilih salah satu transaksi di panel sebelah kiri untuk melihat detail dan melakukan retur."
              />
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(pendingReturn)}
        title="Konfirmasi Retur Barang"
        message={
          selectedSale ? (
            <>
              Yakin ingin memproses retur barang untuk transaksi{' '}
              <strong style={{ color: 'var(--text-main)' }}>#TRX-{selectedSale.id}</strong>?
            </>
          ) : (
            'Yakin memproses retur barang ini?'
          )
        }
        confirmText="Ya, Retur"
        cancelText="Batal"
        confirmVariant="danger"
        onConfirm={executeReturn}
        onCancel={() => !isSubmitting && setPendingReturn(null)}
        loading={isSubmitting}
      />
    </div>
  );
};

export default SaleReturns;
