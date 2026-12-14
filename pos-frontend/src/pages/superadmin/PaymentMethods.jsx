import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { CreditCard, Banknote, Edit2, Trash2, Plus, X, Search, CheckCircle, XCircle, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const PaymentMethods = () => {
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [formData, setFormData] = useState({
    id: null,
    name: '',
    type: 'cash',
    is_active: true
  });

  const fetchPaymentMethods = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/payment-methods');
      setPaymentMethods(response.data.data || response.data);
    } catch (error) {
      if (!silent) toast.error('Gagal mengambil data metode pembayaran');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentMethods();
  }, []);

  useAutoRefresh(fetchPaymentMethods, 15000);

  const openModal = (method = null) => {
    if (method) {
      setFormData({
        id: method.id,
        name: method.name,
        type: method.type,
        is_active: method.is_active === 1 || method.is_active === true,
        is_system: Boolean(method.is_system),
        is_gateway: Boolean(method.is_gateway),
      });
    } else {
      setFormData({
        id: null,
        name: '',
        type: 'non-cash',
        is_active: true,
        is_system: false,
        is_gateway: false,
      });
    }
    setIsModalOpen(true);
  };

  const resetAndCloseModal = () => {
    setIsModalOpen(false);
  };

  const closeModal = () => {
    if (isSubmitting) return;
    resetAndCloseModal();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = (formData.name || '').trim();
    if (!trimmedName) {
      return toast.error('Nama metode pembayaran wajib diisi!');
    }
    if (trimmedName.length > 100) {
      return toast.error('Nama metode pembayaran maksimal 100 karakter!');
    }
    if (!formData.type || !['cash', 'non-cash'].includes(formData.type)) {
      return toast.error('Tipe pembayaran wajib dipilih!');
    }
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        type: formData.type,
        is_active: formData.is_active,
      };
      if (formData.id) {
        await api.put(`/payment-methods/${formData.id}`, payload);
        toast.success('Metode pembayaran berhasil diperbarui');
      } else {
        await api.post('/payment-methods', payload);
        toast.success('Metode pembayaran berhasil ditambahkan');
      }
      fetchPaymentMethods();
      resetAndCloseModal();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Terjadi kesalahan saat menyimpan data');
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name = '') => {
    setDeleteTarget({ id, name });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isConfirmLoading) return;
    setIsConfirmLoading(true);
    try {
      await api.delete(`/payment-methods/${deleteTarget.id}`);
      toast.success('Metode pembayaran berhasil dihapus');
      fetchPaymentMethods();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Metode pembayaran ini sedang digunakan dan tidak dapat dihapus');
    } finally {
      setIsConfirmLoading(false);
      setDeleteTarget(null);
    }
  };

  const filteredMethods = paymentMethods.filter(method => 
    (method.name || '').toLowerCase().includes(searchQuery.toLowerCase())
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const totalPages = Math.max(1, Math.ceil(filteredMethods.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredMethods.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="animate-fade-in" style={{ color: 'var(--text-main)', paddingBottom: '3rem' }}>
      <PageHeader
        title="Metode Pembayaran"
        description="Kelola opsi pembayaran tunai dan non-tunai untuk layar kasir."
        actions={
          <button type="button" onClick={() => openModal()} className="btn-primary">
            <Plus size={16} />
            <span>Tambah Metode</span>
          </button>
        }
      />

      <div className="dt-card">
        <div className="dt-toolbar">
          <div className="dt-toolbar-left">
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari metode pembayaran..."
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
                <th style={{ width: '40%' }}>Nama Metode</th>
                <th>Tipe</th>
                <th>Status</th>
                <th className="text-right" style={{ width: '110px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={4} />
              ) : paginatedData.length > 0 ? (
                paginatedData.map((method) => (
                  <tr key={method.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="dt-cell-title">{method.name}</span>
                        {method.is_gateway && (
                          <StatusBadge variant="info" size="sm">
                            Gateway Midtrans
                          </StatusBadge>
                        )}
                        {method.is_system && (
                          <StatusBadge variant="neutral" size="sm">
                            Bawaan Sistem
                          </StatusBadge>
                        )}
                      </div>
                    </td>
                    <td>
                      <StatusBadge
                        variant={method.type === 'cash' ? 'success' : 'info'}
                        icon={method.type === 'cash' ? Banknote : CreditCard}
                      >
                        {method.type === 'cash' ? 'Tunai' : 'Non-Tunai'}
                      </StatusBadge>
                    </td>
                    <td>
                      <StatusBadge
                        variant={method.is_active ? 'success' : 'danger'}
                        icon={method.is_active ? CheckCircle : XCircle}
                      >
                        {method.is_active ? 'Aktif' : 'Nonaktif'}
                      </StatusBadge>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions">
                        <button
                          type="button"
                          onClick={() => openModal(method)}
                          className="dt-action-btn icon-only"
                          title="Edit Metode"
                          aria-label="Edit Metode"
                        >
                          <Edit2 size={14} />
                        </button>
                        {!method.is_system && (
                          <button
                            type="button"
                            onClick={() => handleDelete(method.id, method.name)}
                            className="dt-action-btn icon-only danger"
                            title="Hapus Metode"
                            aria-label="Hapus Metode"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyState
                  icon={CreditCard}
                  title="Tidak ada metode pembayaran"
                  description={searchQuery ? 'Coba kata kunci pencarian lain.' : 'Tambahkan metode pembayaran baru untuk digunakan kasir.'}
                  colSpan={4}
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredMethods.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="metode bayar"
        />
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => { if (!isSubmitting) closeModal(); }}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(9, 9, 11, 0.55)',
            zIndex: 1050,
          }}
        >
          <div className="ui-card animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
            backgroundColor: 'var(--bg-panel)', borderRadius: '14px',
            width: '100%', maxWidth: '460px', boxShadow: 'var(--shadow-lg)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 22px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CreditCard size={18} style={{ color: 'var(--accent)' }} />
                {formData.id ? 'Edit Metode Pembayaran' : 'Tambah Metode Pembayaran'}
              </h2>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => { if (!isSubmitting) closeModal(); }}
                className="btn-icon"
                style={{ width: '32px', height: '32px', opacity: isSubmitting ? 0.5 : 1 }}
                aria-label="Tutup"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>Nama Metode Pembayaran</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    disabled={isSubmitting}
                    placeholder="Contoh: QRIS / Midtrans atau EDC BCA"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    className="premium-input"
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>Tipe Pembayaran</label>
                  {formData.is_system ? (
                    <div
                      className="premium-input"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {formData.type === 'cash' ? 'Tunai (Uang Fisik Laci)' : 'Non-Tunai (Gateway / Digital)'} — Terkunci (Metode Sistem)
                    </div>
                  ) : (
                    <CustomSelect
                      disabled={isSubmitting}
                      value={formData.type}
                      onChange={(e) => setFormData({...formData, type: e.target.value})}
                      options={[
                        { value: 'cash', label: 'Tunai (Uang Fisik Laci)' },
                        { value: 'non-cash', label: 'Non-Tunai (EDC / Transfer Bank / QRIS Statis)' }
                      ]}
                      required
                    />
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 12px', background: 'var(--bg-subtle)', borderRadius: '8px', fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: '1.45', border: '1px solid var(--border)' }}>
                  <Info size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong style={{ color: 'var(--text-main)' }}>Info Integrasi Gateway:</strong> Popup QRIS dinamis otomatis (Midtrans) hanya aktif pada metode bawaan sistem bertanda <strong>Gateway Midtrans</strong>. Metode tambahan yang Anda buat di sini bersifat pencatatan manual/offline (seperti EDC BCA, Transfer Bank, atau QRIS Statis).
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '2px' }}>
                  <input
                    type="checkbox"
                    id="is_active"
                    disabled={isSubmitting}
                    checked={formData.is_active}
                    onChange={(e) => setFormData({...formData, is_active: e.target.checked})}
                    style={{ width: '16px', height: '16px', accentColor: 'var(--accent)', cursor: isSubmitting ? 'not-allowed' : 'pointer' }}
                  />
                  <label htmlFor="is_active" style={{ fontSize: '13.5px', fontWeight: 500, cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.65 : 1 }}>Aktif (Tersedia untuk kasir)</label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  className="btn-outline"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Metode Pembayaran"
        message={
          deleteTarget?.name ? (
            <>
              Yakin ingin menghapus metode pembayaran <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>?
            </>
          ) : (
            'Yakin ingin menghapus metode pembayaran ini?'
          )
        }
        confirmText="Ya, Hapus"
        cancelText="Batal"
        confirmVariant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => { if (!isConfirmLoading) setDeleteTarget(null); }}
        loading={isConfirmLoading}
      />
    </div>
  );
};

export default PaymentMethods;
