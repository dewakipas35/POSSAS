import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, RotateCcw, PackageSearch, CheckCircle2, Search } from 'lucide-react';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const SaleReturns = () => {
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [selectedSale, setSelectedSale] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [returnItems, setReturnItems] = useState({});
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchSales();
  }, []);

  const fetchSales = async (silent = false) => {
    try {
      const response = await api.get('/sales');
      setSales(response.data?.data || response.data || []);
    } catch (error) {
      toast.error('Gagal memuat data penjualan');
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
    
    setReturnItems(prev => ({
      ...prev,
      [productId]: qty
    }));
  };

  const submitReturn = () => {
    if (isSubmitting) return;
    const details = Object.entries(returnItems)
      .filter(([_, qty]) => qty > 0)
      .map(([productId, qty]) => ({
        product_id: parseInt(productId, 10),
        quantity: qty
      }));

    if (details.length === 0) {
      return toast.error('Pilih minimal 1 barang untuk diretur.');
    }
    if (!reason) {
      return toast.error('Alasan retur harus diisi.');
    }

    toast((t) => (
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 'bold', marginBottom: '1rem', fontSize: '1rem' }}>Yakin memproses retur barang ini?</p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
          <button onClick={() => { toast.dismiss(t.id); executeReturn(details); }} style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}>Ya, Retur</button>
        </div>
      </div>
    ), { duration: Infinity, id: 'confirm-return' });
  };

  const executeReturn = async (details) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await api.post(`/sales/${selectedSale.id}/returns`, {
        details,
        notes: reason
      });
      toast.success('Retur berhasil diproses!');
      setReturnItems({});
      setReason('');
      
      const response = await api.get('/sales');
      const updatedSales = response.data.data || response.data || [];
      setSales(updatedSales);
      const updatedSale = updatedSales.find(s => s.id === selectedSale.id);
      setSelectedSale(updatedSale || null);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal memproses retur.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ padding: '2rem', height: '100vh', overflowY: 'auto', backgroundColor: 'var(--bg-main)' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '2rem' }}>
        <button 
          onClick={() => navigate('/cashier')} 
          style={{ padding: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--bg-panel)', color: 'var(--text-main)', border: '1px solid var(--border-color)', borderRadius: '12px', cursor: 'pointer', transition: 'all 0.2s', boxShadow: 'var(--shadow-sm)' }} 
          title="Kembali ke Kasir"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.8rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <RotateCcw size={24} color="var(--accent)" />
            Manajemen Retur Penjualan
          </h2>
          <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>Pilih transaksi dan proses pengembalian barang dengan mudah.</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '2rem', height: 'calc(100% - 100px)' }}>
        {/* Sidebar Kiri: Riwayat Transaksi */}
        <div style={{ flex: '0 0 350px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, color: 'var(--text-main)' }}>Riwayat Transaksi</h3>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{sales.length} total</span>
          </div>

          <div style={{ position: 'relative', width: '100%' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text"
              placeholder="Cari TRX ID / total..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="premium-input"
              style={{ width: '100%', paddingLeft: '36px', height: '38px', fontSize: '0.9rem' }}
            />
          </div>

          <div className="glass custom-scrollbar" style={{ flex: 1, padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {sales.length === 0 && (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: '2rem' }}>
                <PackageSearch size={40} style={{ opacity: 0.5, marginBottom: '1rem' }} />
                <p>Belum ada transaksi penjualan.</p>
              </div>
            )}
            {sales
              .filter(sale => 
                String(sale.id).includes(searchQuery) || 
                ('trx-' + sale.id).includes(searchQuery.toLowerCase()) || 
                String(sale.total_amount).includes(searchQuery)
              )
              .map(sale => (
                <div 
                  key={sale.id} 
                  style={{ 
                    padding: '1.25rem', 
                    cursor: 'pointer', 
                    border: selectedSale?.id === sale.id ? '2px solid var(--accent)' : '1px solid var(--border-color)', 
                    borderRadius: '12px',
                    backgroundColor: selectedSale?.id === sale.id ? 'rgba(59, 130, 246, 0.05)' : 'var(--bg-panel)',
                    transition: 'all 0.2s',
                    boxShadow: selectedSale?.id === sale.id ? 'var(--shadow-md)' : 'none'
                  }}
                  onClick={() => handleSelectSale(sale)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <strong style={{ fontSize: '1.1rem', color: 'var(--text-main)' }}>#TRX-{sale.id}</strong>
                    <span style={{ fontWeight: 'bold', color: 'var(--accent)' }}>Rp {Number(sale.total_amount).toLocaleString()}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    <CheckCircle2 size={14} color="var(--success)" />
                    {new Date(sale.transaction_time || sale.created_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
            ))}
          </div>
        </div>

        {/* Area Utama: Detail Retur */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          {selectedSale ? (
            <div className="glass animate-slide-up" style={{ padding: '2rem', flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border-color)' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--text-main)' }}>Detail Transaksi #TRX-{selectedSale.id}</h3>
                  <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>Tentukan kuantitas barang yang ingin dikembalikan.</p>
                </div>
                <div style={{ padding: '0.5rem 1rem', backgroundColor: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', borderRadius: '8px', fontWeight: 'bold' }}>
                  Total: Rp {Number(selectedSale.total_amount).toLocaleString()}
                </div>
              </div>
              
              <div className="custom-scrollbar" style={{ flex: 1, overflowY: 'auto', marginBottom: '1.5rem' }}>
                <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 0.5rem' }}>
                  <thead>
                    <tr style={{ color: 'var(--text-muted)', fontSize: '0.9rem', textAlign: 'left' }}>
                      <th style={{ padding: '0 1rem 0.5rem 1rem', fontWeight: '500' }}>Produk</th>
                      <th style={{ padding: '0 1rem 0.5rem 1rem', fontWeight: '500' }}>Harga/Unit</th>
                      <th style={{ padding: '0 1rem 0.5rem 1rem', fontWeight: '500', textAlign: 'center' }}>Qty Beli</th>
                      <th style={{ padding: '0 1rem 0.5rem 1rem', fontWeight: '500', textAlign: 'center' }}>Qty Retur</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSale.details?.map((detail, idx) => {
                      const availableQty = detail.quantity - (detail.returned_quantity || 0);
                      const isFullyReturned = availableQty === 0;
                      return (
                        <tr key={detail.id || idx} style={{ backgroundColor: 'var(--bg-primary)', opacity: isFullyReturned ? 0.6 : 1, transition: 'all 0.2s' }}>
                          <td style={{ padding: '1rem', borderRadius: '12px 0 0 12px', borderTop: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)', borderLeft: '1px solid var(--border-color)' }}>
                            <div style={{ fontWeight: '600', color: 'var(--text-main)' }}>{detail.product_name || detail.product?.name || 'Unknown'}</div>
                          </td>
                          <td style={{ padding: '1rem', borderTop: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                            Rp {Number(detail.price_per_unit || detail.price).toLocaleString()}
                          </td>
                          <td style={{ padding: '1rem', borderTop: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)', textAlign: 'center' }}>
                            <span style={{ fontWeight: 'bold', color: 'var(--text-main)', fontSize: '1.1rem' }}>{detail.quantity}</span>
                            {detail.returned_quantity > 0 && (
                              <div style={{ color: 'var(--danger)', fontSize: '0.75rem', marginTop: '0.2rem', fontWeight: 'bold' }}>
                                (Diretur: {detail.returned_quantity})
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '1rem', borderRadius: '0 12px 12px 0', borderTop: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)', borderRight: '1px solid var(--border-color)', textAlign: 'center' }}>
                            <input 
                              type="number" 
                              className="premium-input"
                              min="0" 
                              max={availableQty} 
                              value={returnItems[detail.product_id] || ''}
                              onChange={(e) => handleReturnQtyChange(detail.product_id, availableQty, e.target.value)}
                              onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                              style={{ width: '70px', textAlign: 'center', padding: '0.5rem', margin: '0 auto', display: 'block', backgroundColor: isFullyReturned ? 'transparent' : 'var(--bg-main)' }}
                              disabled={isFullyReturned || isSubmitting}
                              placeholder="0"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 'auto', borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem', display: 'flex', gap: '2rem' }}>
                <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label style={{ fontWeight: '600', color: 'var(--text-main)', fontSize: '0.9rem' }}>Alasan Retur / Catatan:</label>
                  <textarea 
                    className="premium-input"
                    value={reason} 
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Contoh: Barang cacat pabrik, salah varian, dsb..."
                    style={{ width: '100%', padding: '1rem', minHeight: '80px', resize: 'vertical' }}
                  />
                </div>
                <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end' }}>
                  <button 
                    onClick={submitReturn} 
                    disabled={isSubmitting}
                    style={{ 
                      width: '100%', 
                      padding: '1.25rem', 
                      backgroundColor: 'var(--danger)', 
                      color: 'white', 
                      border: 'none', 
                      borderRadius: '12px', 
                      fontWeight: 'bold', 
                      fontSize: '1rem',
                      cursor: isSubmitting ? 'not-allowed' : 'pointer',
                      opacity: isSubmitting ? 0.7 : 1,
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: '0.5rem',
                      boxShadow: '0 4px 14px rgba(239, 68, 68, 0.4)'
                    }}
                  >
                    <RotateCcw size={20} />
                    {isSubmitting ? 'Memproses...' : 'Proses Retur'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="glass" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
              <PackageSearch size={80} style={{ opacity: 0.2, marginBottom: '1.5rem' }} />
              <h3 style={{ margin: 0, color: 'var(--text-secondary)' }}>Tidak Ada Transaksi Terpilih</h3>
              <p>Silakan pilih salah satu transaksi di panel sebelah kiri untuk melihat detail dan melakukan retur.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SaleReturns;
