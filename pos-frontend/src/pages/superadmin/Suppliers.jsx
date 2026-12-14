import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { Truck, Plus, Edit2, Trash2, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const Suppliers = () => {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);
  const [formData, setFormData] = useState({ id: null, name: '', contact_person: '', phone: '', address: '' });

  const fetchSuppliers = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/suppliers');
      setSuppliers(res.data.data || res.data || []);
    } catch (error) {
      if (!silent) toast.error('Gagal mengambil data supplier');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchSuppliers();
  }, []);

  useAutoRefresh(fetchSuppliers, 15000);

  const handleOpenModal = (supplier = null) => {
    if (supplier) {
      setFormData({ 
        id: supplier.id, 
        name: supplier.name, 
        contact_person: supplier.contact_person || '',
        phone: supplier.phone || '',
        address: supplier.address || ''
      });
    } else {
      setFormData({ id: null, name: '', contact_person: '', phone: '', address: '' });
    }
    setIsModalOpen(true);
  };

  const resetAndCloseModal = () => {
    setIsModalOpen(false);
    setFormData({ id: null, name: '', contact_person: '', phone: '', address: '' });
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    resetAndCloseModal();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = (formData.name || '').trim();
    if (!trimmedName) return toast.error('Nama supplier wajib diisi!');
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        contact_person: (formData.contact_person || '').trim(),
        phone: (formData.phone || '').trim(),
        address: (formData.address || '').trim()
      };
      if (formData.id) {
        await api.put(`/suppliers/${formData.id}`, payload);
        toast.success('Supplier berhasil diperbarui!');
      } else {
        await api.post('/suppliers', payload);
        toast.success('Supplier berhasil ditambahkan!');
      }
      resetAndCloseModal();
      fetchSuppliers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan supplier');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name) => {
    setDeleteTarget({ id, name });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isConfirmLoading) return;
    setIsConfirmLoading(true);
    try {
      await api.delete(`/suppliers/${deleteTarget.id}`);
      toast.success('Supplier berhasil dihapus');
      fetchSuppliers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menghapus supplier');
    } finally {
      setIsConfirmLoading(false);
      setDeleteTarget(null);
    }
  };

  const filteredSuppliers = suppliers.filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      (s.name || '').toLowerCase().includes(q) ||
      (s.contact_person || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      (s.address || '').toLowerCase().includes(q)
    );
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const totalPages = Math.max(1, Math.ceil(filteredSuppliers.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredSuppliers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <PageHeader
        title="Supplier"
        description="Kelola daftar supplier atau pemasok barang."
        actions={
          <button type="button" onClick={() => handleOpenModal()} className="btn-primary">
            <Plus size={16} />
            <span>Tambah Supplier</span>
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
                placeholder="Cari nama, kontak, telepon, atau alamat..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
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
                <th>Nama Supplier</th>
                <th>Kontak Person</th>
                <th>Telepon</th>
                <th>Alamat</th>
                <th className="text-right" style={{ width: '110px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={5} />
              ) : paginatedData.length === 0 ? (
                <EmptyState
                  icon={Truck}
                  title="Tidak ada supplier yang ditemukan"
                  description={search ? 'Coba kata kunci pencarian lain.' : 'Tambahkan supplier baru untuk mencatat pemasok.'}
                  colSpan={5}
                />
              ) : (
                paginatedData.map(supplier => (
                  <tr key={supplier.id}>
                    <td>
                      <div className="dt-cell-title">{supplier.name}</div>
                    </td>
                    <td style={{ color: 'var(--text-main)' }}>{supplier.contact_person || '-'}</td>
                    <td className="tabular-nums" style={{ color: 'var(--text-muted)' }}>{supplier.phone || '-'}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{supplier.address || '-'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions">
                        <button
                          type="button"
                          onClick={() => handleOpenModal(supplier)}
                          className="dt-action-btn icon-only"
                          title="Edit Supplier"
                          aria-label="Edit Supplier"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(supplier.id, supplier.name)}
                          className="dt-action-btn icon-only danger"
                          title="Hapus Supplier"
                          aria-label="Hapus Supplier"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredSuppliers.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="supplier"
        />
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1050, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up ui-card" onClick={(e) => e.stopPropagation()} style={{ padding: '1.5rem', borderRadius: '14px', width: '100%', maxWidth: '500px', position: 'relative' }}>
            <button type="button" onClick={handleCloseModal} disabled={isSubmitting} className="btn-icon" style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px', opacity: isSubmitting ? 0.5 : 1 }} aria-label="Tutup">
              <X size={16} />
            </button>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {formData.id ? 'Edit Supplier' : 'Tambah Supplier'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Nama Supplier <span style={{color: 'var(--danger)'}}>*</span></label>
                <input
                  type="text"
                  maxLength={255}
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  className="premium-input"
                  placeholder="Contoh: PT. Sumber Makmur"
                  disabled={isSubmitting}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Kontak Person</label>
                  <input
                    type="text"
                    maxLength={255}
                    value={formData.contact_person}
                    onChange={e => setFormData({...formData, contact_person: e.target.value})}
                    className="premium-input"
                    placeholder="Nama kontak"
                    disabled={isSubmitting}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Telepon</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={formData.phone}
                    onChange={e => setFormData({...formData, phone: e.target.value})}
                    className="premium-input"
                    placeholder="Nomor HP/Telepon"
                    disabled={isSubmitting}
                  />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Alamat</label>
                <textarea
                  maxLength={2000}
                  value={formData.address}
                  onChange={e => setFormData({...formData, address: e.target.value})}
                  className="premium-input"
                  placeholder="Alamat lengkap supplier"
                  rows="3"
                  disabled={isSubmitting}
                />
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem', justifyContent: 'flex-end' }}>
                <button type="button" onClick={handleCloseModal} className="btn-outline" disabled={isSubmitting}>Batal</button>
                <button type="submit" className="btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Supplier"
        message={
          deleteTarget ? (
            <>
              Yakin ingin menghapus supplier <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>?
            </>
          ) : ''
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

export default Suppliers;
