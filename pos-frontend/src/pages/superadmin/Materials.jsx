import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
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

  const filteredMaterials = materials.filter(m => m.name.toLowerCase().includes(search.toLowerCase()));
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const paginatedData = filteredMaterials.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  useEffect(() => { setCurrentPage(1); }, [search]);


  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>Bahan Baku</h1>
          <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Kelola daftar bahan mentah (materials).</p>
        </div>
        <button 
          onClick={() => handleOpenModal()} 
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem 1.25rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)' }}
          className="hover-scale"
        >
          <Plus size={20} />
          Tambah Bahan Baku
        </button>
      </div>

      <div className="glass" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <div style={{ position: 'relative', flex: 1, maxWidth: '400px' }}>
            <Search size={18} style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              placeholder="Cari bahan baku..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="premium-input"
              style={{ paddingLeft: '2.5rem', width: '100%' }}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>Memuat data...</div>
        ) : paginatedData.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
            <Box size={48} style={{ opacity: 0.3, margin: '0 auto 1rem auto' }} />
            <p>Tidak ada bahan baku yang ditemukan.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <Pagination 
              position="top"
              currentPage={currentPage} 
              totalItems={filteredMaterials.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
              onItemsPerPageChange={setItemsPerPage}
              label="bahan baku"
            />
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Nama Bahan</th>
                  <th>Satuan (Unit)</th>
                  <th>Harga / Unit</th>
                  <th>Stok Saat Ini</th>
                  <th style={{ width: '100px', textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedData.map(material => (
                  <tr key={material.id}>
                    <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{material.name}</td>
                    <td>
                      <span className="badge badge-info">
                        {material.unit}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-main)', fontWeight: '500' }}>
                      Rp {Number(material.cost).toLocaleString('id-ID')}
                    </td>
                    <td>
                      <span className={`badge ${material.stock > 10 ? 'badge-success' : material.stock > 0 ? 'badge-warning' : 'badge-danger'}`}>
                        {Number(material.stock).toLocaleString('id-ID')} {material.unit}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                        <button onClick={() => handleOpenModal(material)} className="table-action-btn edit" title="Edit"><Edit2 size={15} /></button>
                        <button onClick={() => handleDelete(material.id, material.name)} className="table-action-btn delete" title="Hapus"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination 
              position="bottom"
              currentPage={currentPage} 
              totalItems={filteredMaterials.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
            />
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '500px', position: 'relative' }}>
            <button onClick={handleCloseModal} style={{ position: 'absolute', right: '1.5rem', top: '1.5rem', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={24} /></button>
            <h2 style={{ margin: '0 0 1.5rem 0', fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)' }}>
              {formData.id ? 'Edit Bahan Baku' : 'Tambah Bahan Baku'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Nama Bahan Baku <span style={{color: 'var(--danger)'}}>*</span></label>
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
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Satuan (Unit) <span style={{color: 'var(--danger)'}}>*</span></label>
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
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Harga Beli per Unit <span style={{color: 'var(--danger)'}}>*</span></label>
                    <CurrencyInput 
                      value={formData.cost} 
                      onChange={(val) => setFormData({...formData, cost: val})}
                      placeholder="Harga dalam Rp"
                      disabled={isSubmitting}
                      required
                    />
                  </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="button" onClick={handleCloseModal} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" style={{ flex: 1, background: 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(59,130,246,0.3)' }} disabled={isSubmitting}>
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
