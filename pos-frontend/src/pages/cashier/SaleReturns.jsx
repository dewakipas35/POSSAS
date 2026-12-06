import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  RotateCcw,
  PackageSearch,
  CheckCircle2,
  Search,
  Loader2,
  Receipt,
} from 'lucide-react';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import Pagination from '../../components/Pagination';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';

const SaleReturns = () => {
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [returnItems, setReturnItems] = useState({});
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchSales();
  }, []);

  const fetchSales = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const response = await api.get('/sales');
      setSales(response.data?.data || response.data || []);
    } catch (error) {
      toast.error('Gagal memuat data penjualan');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useAutoRefresh(fetchSales, 15000);

  const handleSelectSale = (sale) => {
    setSelectedSale(sale);
    setReturnItems({});
    setReason('');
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
    const details = Object.entries(returnItems)
      .filter(([_, qty]) => qty > 0)
      .map(([productId, qty]) => ({
        product_id: parseInt(productId, 10),
        quantity: qty,
      }));

    if (details.length === 0) {
      return toast.error('Pilih minimal 1 barang untuk diretur.');
    }
    if (!reason) {
      return toast.error('Alasan retur harus diisi.');
    }

    toast(
      (t) => (
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontWeight: 'bold', marginBottom: '1rem', fontSize: '1rem' }}>
            Yakin memproses retur barang ini?
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn-outline"
              onClick={() => toast.dismiss(t.id)}
              style={{ flex: 1 }}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                toast.dismiss(t.id);
                executeReturn(details);
              }}
              style={{ flex: 1 }}
            >
              Ya, Retur
            </button>
          </div>
        </div>
      ),
      { duration: Infinity, id: 'confirm-return' }
    );
  };

  const executeReturn = async (details) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await api.post(`/sales/${selectedSale.id}/returns`, {
        details,
        notes: reason,
      });
      toast.success('Retur berhasil diproses!');
      setReturnItems({});
      setReason('');

      const response = await api.get('/sales');
      const updatedSales = response.data.data || response.data || [];
      setSales(updatedSales);
      const updatedSale = updatedSales.find((s) => s.id === selectedSale.id);
      setSelectedSale(updatedSale || null);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal memproses retur.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredSales = sales.filter(
    (sale) =>
      String(sale.id).includes(searchQuery) ||
      ('trx-' + sale.id).includes(searchQuery.toLowerCase()) ||
      String(sale.total_amount).includes(searchQuery)
  );

  const paginatedSales = filteredSales.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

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
            {sales.length} Transaksi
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
                  placeholder="Cari TRX ID / total..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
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
                    return (
                      <tr
                        key={sale.id}
                        onClick={() => handleSelectSale(sale)}
                        style={{
                          cursor: 'pointer',
                          backgroundColor: isSelected ? 'var(--accent-soft)' : undefined,
                        }}
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="dt-code">#TRX-{sale.id}</span>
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
                            <CheckCircle2 size={12} style={{ color: 'var(--success)', flexShrink: 0 }} />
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
                          Rp {Number(sale.total_amount).toLocaleString('id-ID')}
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
            totalItems={filteredSales.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={setItemsPerPage}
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
                    </div>
                    <p style={{ margin: '2px 0 0 0', color: 'var(--text-muted)', fontSize: '12px' }}>
                      Tentukan kuantitas barang yang ingin dikembalikan.
                    </p>
                  </div>
                </div>
                <div className="dt-toolbar-right">
                  <StatusBadge variant="success" icon={CheckCircle2}>
                    Total: Rp {Number(selectedSale.total_amount).toLocaleString('id-ID')}
                  </StatusBadge>
                </div>
              </div>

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
                        const availableQty = detail.quantity - (detail.returned_quantity || 0);
                        const isFullyReturned = availableQty === 0;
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
                                value={returnItems[detail.product_id] || ''}
                                onChange={(e) =>
                                  handleReturnQtyChange(detail.product_id, availableQty, e.target.value)
                                }
                                onKeyDown={(e) =>
                                  ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()
                                }
                                style={{
                                  width: '80px',
                                  minHeight: '32px',
                                  padding: '4px 8px',
                                  textAlign: 'right',
                                  marginLeft: 'auto',
                                  display: 'block',
                                }}
                                disabled={isFullyReturned || isSubmitting}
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
                    placeholder="Contoh: Barang cacat pabrik, salah varian, dsb..."
                    style={{ width: '100%', minHeight: '72px', resize: 'vertical' }}
                  />
                </div>
                <div style={{ flex: '1 1 180px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={submitReturn}
                    disabled={isSubmitting}
                    className="btn-danger"
                    style={{ width: '100%', minHeight: '42px' }}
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
    </div>
  );
};

export default SaleReturns;
