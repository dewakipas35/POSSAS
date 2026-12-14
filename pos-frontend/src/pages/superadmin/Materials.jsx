import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { Box, Plus, Edit2, Trash2, Search, X, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const Materials = () => {
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({ id: null, name: '', unit: '', cost: '', stock: '' });

  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);
  const [adjustData, setAdjustData] = useState({
    id: null,
    name: '',
    unit: '',
    current_stock: 0,
    new_stock: '',
    notes: '',
  });

  const fetchMaterials = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/materials');
      setMaterials(res.data.data || res.data || []);
    } catch (error) {
      if (!silent) toast.error('Gagal mengambil data bahan baku');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchMaterials();
  }, []);

  useAutoRefresh(fetchMaterials, 15000);

  const handleOpenModal = (material = null) => {
    if (material) {
      setFormData({ 
        id: material.id, 
        name: material.name, 
        unit: material.unit || '',
        cost: material.cost ?? '',
        stock: material.stock ?? ''
      });
    } else {
      setFormData({ id: null, name: '', unit: '', cost: '', stock: '' });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setFormData({ id: null, name: '', unit: '', cost: '', stock: '' });
  };

  const handleOpenAdjustModal = (material) => {
    setAdjustData({
      id: material.id,
      name: material.name,
      unit: material.unit || '',
      current_stock: material.stock ?? 0,
      new_stock: material.stock ?? 0,
      notes: '',
    });
    setIsAdjustModalOpen(true);
  };

  const handleCloseAdjustModal = () => {
    if (isSubmitting) return;
    setIsAdjustModalOpen(false);
    setAdjustData({ id: null, name: '', unit: '', current_stock: 0, new_stock: '', notes: '' });
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const parsedStock = Number(adjustData.new_stock);
    if (
      adjustData.new_stock === '' ||
      !Number.isFinite(parsedStock) ||
      parsedStock < 0 ||
      parsedStock > 100000000
    ) {
      return toast.error('Stok baru harus berupa angka antara 0 hingga 100.000.000!');
    }
    const trimmedNotes = adjustData.notes.trim();
    if (!trimmedNotes || trimmedNotes.length < 5) {
      return toast.error('Catatan penyesuaian stok minimal 5 karakter!');
    }
    if (trimmedNotes.length > 1000) {
      return toast.error('Catatan penyesuaian stok maksimal 1000 karakter!');
    }

    setIsSubmitting(true);
    try {
      await api.post(`/materials/${adjustData.id}/adjust-stock`, {
        new_stock: parsedStock,
        notes: trimmedNotes,
      });
      toast.success('Stok bahan baku berhasil disesuaikan!');
      setIsAdjustModalOpen(false);
      setAdjustData({ id: null, name: '', unit: '', current_stock: 0, new_stock: '', notes: '' });
      fetchMaterials();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyesuaikan stok bahan baku');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = formData.name.trim();
    if (!trimmedName) return toast.error('Nama bahan baku wajib diisi!');
    if (trimmedName.length > 255) return toast.error('Nama bahan baku maksimal 255 karakter!');

    const trimmedUnit = formData.unit.trim();
    if (!trimmedUnit) return toast.error('Satuan unit wajib diisi!');
    if (trimmedUnit.length > 50) return toast.error('Satuan unit maksimal 50 karakter!');

    const parsedCost = Number(formData.cost);
    if (formData.cost === '' || !Number.isFinite(parsedCost) || parsedCost < 0 || parsedCost > 999999999999) {
      return toast.error('Harga per unit harus antara Rp 0 hingga Rp 999.999.999.999!');
    }

    setIsSubmitting(true);
    try {
      if (formData.id) {
        await api.put(`/materials/${formData.id}`, {
          name: trimmedName,
          unit: trimmedUnit,
          cost: parsedCost
        });
        toast.success('Bahan baku berhasil diperbarui!');
      } else {
        await api.post('/materials', {
          name: trimmedName,
          unit: trimmedUnit,
          cost: parsedCost
        });
        toast.success('Bahan baku berhasil ditambahkan!');
      }
      setIsModalOpen(false);
      setFormData({ id: null, name: '', unit: '', cost: '', stock: '' });
      fetchMaterials();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan bahan baku');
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
      await api.delete(`/materials/${deleteTarget.id}`);
      toast.success('Bahan baku berhasil dihapus');
      fetchMaterials();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menghapus bahan baku');
    } finally {
      setIsConfirmLoading(false);
      setDeleteTarget(null);
    }
  };

  const filteredMaterials = materials.filter(m => (m.name || '').toLowerCase().includes(search.toLowerCase()));
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const totalPages = Math.max(1, Math.ceil(filteredMaterials.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredMaterials.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <PageHeader
        title="Bahan Baku"
        description="Kelola daftar bahan mentah (materials) untuk kebutuhan produksi."
        actions={
          <button type="button" onClick={() => handleOpenModal()} className="btn-primary">
            <Plus size={16} />
            <span>Tambah Bahan Baku</span>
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
                placeholder="Cari bahan baku..."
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
                <th>Nama Bahan</th>
                <th style={{ width: '130px' }}>Satuan (Unit)</th>
                <th className="dt-num" style={{ width: '160px' }}>Harga / Unit</th>
                <th className="dt-num" style={{ width: '160px' }}>Stok Saat Ini</th>
                <th className="text-right" style={{ width: '130px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={5} />
              ) : paginatedData.length === 0 ? (
                <EmptyState
                  icon={Box}
                  title="Tidak ada bahan baku yang ditemukan"
                  description={search ? 'Coba kata kunci pencarian lain.' : 'Tambahkan bahan baku pertama Anda.'}
                  colSpan={5}
                />
              ) : (
                paginatedData.map(material => (
                  <tr key={material.id}>
                    <td>
                      <div className="dt-cell-title">{material.name}</div>
                    </td>
                    <td>
                      <StatusBadge variant="info">{material.unit}</StatusBadge>
                    </td>
                    <td className="dt-num">
                      Rp {Number(material.cost).toLocaleString('id-ID')}
                    </td>
                    <td className="dt-num">
                      <StatusBadge variant={material.stock > 10 ? 'success' : material.stock > 0 ? 'warning' : 'danger'}>
                        {Number(material.stock).toLocaleString('id-ID')} {material.unit}
                      </StatusBadge>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions">
                        <button
                          type="button"
                          onClick={() => handleOpenAdjustModal(material)}
                          className="dt-action-btn icon-only"
                          title="Penyesuaian Stok"
                          aria-label="Penyesuaian Stok"
                        >
                          <SlidersHorizontal size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenModal(material)}
                          className="dt-action-btn icon-only"
                          title="Edit Bahan Baku"
                          aria-label="Edit Bahan Baku"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(material.id, material.name)}
                          className="dt-action-btn icon-only danger"
                          title="Hapus Bahan Baku"
                          aria-label="Hapus Bahan Baku"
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
          totalItems={filteredMaterials.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="bahan baku"
        />
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1050, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up ui-card" onClick={(e) => e.stopPropagation()} style={{ padding: '1.5rem', borderRadius: '14px', width: '100%', maxWidth: '500px', position: 'relative' }}>
            <button type="button" onClick={handleCloseModal} disabled={isSubmitting} className="btn-icon" style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px' }} aria-label="Tutup">
              <X size={16} />
            </button>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {formData.id ? 'Edit Bahan Baku' : 'Tambah Bahan Baku'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Nama Bahan Baku <span style={{color: 'var(--danger)'}}>*</span></label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  className="premium-input"
                  placeholder="Contoh: Biji Kopi Robusta"
                  maxLength={255}
                  disabled={isSubmitting}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Satuan (Unit) <span style={{color: 'var(--danger)'}}>*</span></label>
                  <input
                    type="text"
                    value={formData.unit}
                    onChange={e => setFormData({...formData, unit: e.target.value})}
                    className="premium-input"
                    placeholder="Contoh: Kg, Liter, Pcs"
                    maxLength={50}
                    disabled={isSubmitting}
                    required
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Harga Beli per Unit <span style={{color: 'var(--danger)'}}>*</span></label>
                  <CurrencyInput
                    value={formData.cost}
                    onChange={(val) => setFormData({...formData, cost: val})}
                    placeholder="Harga dalam Rp"
                    disabled={isSubmitting}
                    required
                  />
                </div>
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

      {isAdjustModalOpen && (
        <div
          className="modal-overlay"
          onClick={handleCloseAdjustModal}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(9, 9, 11, 0.55)',
            zIndex: 1050,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2.5rem, 8vh, 4.5rem)',
            overflowY: 'auto',
          }}
        >
          <div
            className="modal-content animate-slide-up ui-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              padding: 0,
              borderRadius: '14px',
              width: '100%',
              maxWidth: '420px',
              overflow: 'hidden',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
            }}
          >
            <div
              style={{
                padding: '1.1rem 1.35rem',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  Penyesuaian Stok Bahan Baku
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {adjustData.name}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseAdjustModal}
                disabled={isSubmitting}
                className="btn-icon"
                style={{ width: '32px', height: '32px' }}
                aria-label="Tutup"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit}>
              <div style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Stok Saat Ini {adjustData.unit ? `(${adjustData.unit})` : ''}
                  </label>
                  <input
                    type="number"
                    value={adjustData.current_stock}
                    className="premium-input tabular-nums"
                    disabled
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Stok Aktual / Baru {adjustData.unit ? `(${adjustData.unit})` : ''} <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <input
                    type="number"
                    value={adjustData.new_stock}
                    onChange={(e) => setAdjustData({ ...adjustData, new_stock: e.target.value })}
                    className="premium-input tabular-nums"
                    min="0"
                    max="100000000"
                    step="any"
                    required
                    disabled={isSubmitting}
                    autoFocus
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Catatan / Alasan <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <textarea
                    value={adjustData.notes}
                    onChange={(e) => setAdjustData({ ...adjustData, notes: e.target.value })}
                    className="premium-input"
                    rows="2"
                    minLength={5}
                    maxLength={1000}
                    placeholder="Misal: Hasil stock opname, bahan rusak, dll (min. 5 karakter)"
                    required
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '0.6rem',
                  padding: '0.9rem 1.35rem',
                  borderTop: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <button
                  type="button"
                  onClick={handleCloseAdjustModal}
                  className="btn-outline"
                  disabled={isSubmitting}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ background: 'var(--success)', borderColor: 'var(--success)', color: '#ffffff' }}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Menyimpan...' : 'Sesuaikan Stok'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Bahan Baku"
        message={
          deleteTarget ? (
            <>
              Yakin ingin menghapus bahan baku <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>?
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

export default Materials;
