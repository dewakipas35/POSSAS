import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { Plus, Edit2, Trash2, Search, X, Tags } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const Categories = () => {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({ id: null, name: '', description: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchCategories = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/categories');
      setCategories(res.data.data || res.data || []);
    } catch (error) {
      if (!silent) toast.error('Gagal mengambil data kategori');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  useAutoRefresh(fetchCategories, 15000);

  const handleOpenModal = (category = null) => {
    if (category) {
      setFormData({ id: category.id, name: category.name, description: category.description || '' });
    } else {
      setFormData({ id: null, name: '', description: '' });
    }
    setIsModalOpen(true);
  };

  const resetAndCloseModal = () => {
    setIsModalOpen(false);
    setFormData({ id: null, name: '', description: '' });
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    resetAndCloseModal();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = (formData.name || '').trim();
    if (!trimmedName) return toast.error('Nama kategori wajib diisi!');
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        description: (formData.description || '').trim()
      };
      if (formData.id) {
        await api.put(`/categories/${formData.id}`, payload);
        toast.success('Kategori berhasil diperbarui!');
      } else {
        await api.post('/categories', payload);
        toast.success('Kategori berhasil ditambahkan!');
      }
      resetAndCloseModal();
      fetchCategories();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan kategori');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name) => {
    setDeleteTarget({ id, name });
  };

  const confirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await api.delete(`/categories/${deleteTarget.id}`);
      toast.success('Kategori berhasil dihapus');
      setDeleteTarget(null);
      fetchCategories();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menghapus kategori');
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredCategories = categories.filter(c => (c.name || '').toLowerCase().includes(search.toLowerCase()));
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const totalPages = Math.max(1, Math.ceil(filteredCategories.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredCategories.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <PageHeader
        title="Kategori Produk"
        description="Kelola daftar kategori untuk mengorganisir produk Anda."
        actions={
          <button type="button" onClick={() => handleOpenModal()} className="btn-primary">
            <Plus size={16} />
            <span>Tambah Kategori</span>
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
                placeholder="Cari kategori..."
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
                <th>Nama Kategori</th>
                <th>Deskripsi</th>
                <th className="text-right" style={{ width: '110px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={3} />
              ) : paginatedData.length === 0 ? (
                <EmptyState
                  icon={Tags}
                  title="Tidak ada kategori yang ditemukan"
                  description={search ? 'Coba kata kunci pencarian lain.' : 'Tambahkan kategori baru untuk mengelompokkan produk.'}
                  colSpan={3}
                />
              ) : (
                paginatedData.map(category => (
                  <tr key={category.id}>
                    <td>
                      <div className="dt-cell-title">{category.name}</div>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{category.description || '-'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions">
                        <button
                          type="button"
                          onClick={() => handleOpenModal(category)}
                          className="dt-action-btn icon-only"
                          title="Edit Kategori"
                          aria-label="Edit Kategori"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(category.id, category.name)}
                          className="dt-action-btn icon-only danger"
                          title="Hapus Kategori"
                          aria-label="Hapus Kategori"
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
          totalItems={filteredCategories.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="kategori"
        />
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1050, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up ui-card" onClick={(e) => e.stopPropagation()} style={{ padding: '1.5rem', borderRadius: '14px', width: '100%', maxWidth: '450px', position: 'relative' }}>
            <button type="button" onClick={handleCloseModal} disabled={isSubmitting} className="btn-icon" style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px', opacity: isSubmitting ? 0.5 : 1 }} aria-label="Tutup">
              <X size={16} />
            </button>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {formData.id ? 'Edit Kategori' : 'Tambah Kategori'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Nama Kategori <span style={{color: 'var(--danger)'}}>*</span></label>
                <input
                  type="text"
                  maxLength={255}
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  className="premium-input"
                  placeholder="Contoh: Kopi, Makanan Ringan"
                  disabled={isSubmitting}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Deskripsi</label>
                <textarea
                  maxLength={2000}
                  value={formData.description}
                  onChange={e => setFormData({...formData, description: e.target.value})}
                  className="premium-input"
                  placeholder="Opsional"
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
        title="Hapus Kategori"
        message={
          <>
            Yakin ingin menghapus kategori{' '}
            <strong style={{ color: 'var(--text-main)' }}>&ldquo;{deleteTarget?.name}&rdquo;</strong>?
            <br />
            <span style={{ color: 'var(--danger)', fontSize: '0.82rem' }}>
              Peringatan: Kategori yang digunakan oleh produk mungkin tidak bisa dihapus.
            </span>
          </>
        }
        confirmText="Ya, Hapus"
        cancelText="Batal"
        confirmVariant="danger"
        onConfirm={confirmDelete}
        onCancel={() => !isDeleting && setDeleteTarget(null)}
        loading={isDeleting}
      />
    </div>
  );
};

export default Categories;
