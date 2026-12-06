import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { Box, Plus, Edit2, Trash2, Search, X } from 'lucide-react';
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

  const fetchMaterials = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/materials');
      setMaterials(res.data.data || res.data || []);
    } catch (error) {
      toast.error('Gagal mengambil data bahan baku');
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
        cost: material.cost || '',
        stock: material.stock || ''
      });
    } else {
      setFormData({ id: null, name: '', unit: '', cost: '', stock: '' });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setFormData({ id: null, name: '', unit: '', cost: '', stock: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name) return toast.error('Nama bahan baku wajib diisi!');
    if (!formData.unit) return toast.error('Satuan unit wajib diisi!');
    if (formData.cost === '') return toast.error('Harga per unit wajib diisi!');
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      if (formData.id) {
        await api.put(`/materials/${formData.id}`, { 
          name: formData.name, 
          unit: formData.unit,
          cost: Number(formData.cost)
        });
        toast.success('Bahan baku berhasil diperbarui!');
      } else {
        await api.post('/materials', { 
          name: formData.name, 
          unit: formData.unit,
          cost: Number(formData.cost)
        });
        toast.success('Bahan baku berhasil ditambahkan!');
      }
      handleCloseModal();
      fetchMaterials();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan bahan baku');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name) => {
    toast((t) => (
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 'bold', marginBottom: '1rem' }}>Yakin ingin menghapus bahan baku "{name}"?</p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
          <button 
            onClick={async () => {
              toast.dismiss(t.id);
              try {
                await api.delete(`/materials/${id}`);
                toast.success('Bahan baku berhasil dihapus');
                fetchMaterials();
              } catch (error) {
                toast.error(error.response?.data?.message || 'Gagal menghapus bahan baku');
              }
            }} 
            style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}
          >
            Ya, Hapus
          </button>
        </div>
      </div>
    ), { duration: Infinity, id: 'delete-material' });
  };

  const filteredMaterials = materials.filter(m => (m.name || '').toLowerCase().includes(search.toLowerCase()));
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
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
                <th className="text-right" style={{ width: '110px' }}>Aksi</th>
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
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up ui-card" onClick={(e) => e.stopPropagation()} style={{ padding: '1.5rem', borderRadius: '14px', width: '100%', maxWidth: '500px', position: 'relative' }}>
            <button type="button" onClick={handleCloseModal} className="btn-icon" style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px' }} aria-label="Tutup">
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
    </div>
  );
};

export default Materials;
