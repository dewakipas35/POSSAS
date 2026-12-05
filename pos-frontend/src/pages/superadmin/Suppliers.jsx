import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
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
  const [formData, setFormData] = useState({ id: null, name: '', contact_person: '', phone: '', address: '' });

  const fetchSuppliers = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/suppliers');
      setSuppliers(res.data.data || res.data || []);
    } catch (error) {
      toast.error('Gagal mengambil data supplier');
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

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setFormData({ id: null, name: '', contact_person: '', phone: '', address: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name) return toast.error('Nama supplier wajib diisi!');
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      if (formData.id) {
        await api.put(`/suppliers/${formData.id}`, { 
          name: formData.name, 
          contact_person: formData.contact_person,
          phone: formData.phone,
          address: formData.address
        });
        toast.success('Supplier berhasil diperbarui!');
      } else {
        await api.post('/suppliers', { 
          name: formData.name, 
          contact_person: formData.contact_person,
          phone: formData.phone,
          address: formData.address
        });
        toast.success('Supplier berhasil ditambahkan!');
      }
      handleCloseModal();
      fetchSuppliers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan supplier');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name) => {
    toast((t) => (
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 'bold', marginBottom: '1rem' }}>Yakin ingin menghapus supplier "{name}"?</p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
          <button 
            onClick={async () => {
              toast.dismiss(t.id);
              try {
                await api.delete(`/suppliers/${id}`);
                toast.success('Supplier berhasil dihapus');
                fetchSuppliers();
              } catch (error) {
                toast.error(error.response?.data?.message || 'Gagal menghapus supplier');
              }
            }} 
            style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}
          >
            Ya, Hapus
          </button>
        </div>
      </div>
    ), { duration: Infinity, id: 'delete-supplier' });
  };

  const filteredSuppliers = suppliers.filter(s => s.name.toLowerCase().includes(search.toLowerCase()));
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const paginatedData = filteredSuppliers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  useEffect(() => { setCurrentPage(1); }, [search]);


  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>Supplier</h1>
          <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Kelola daftar supplier atau pemasok barang.</p>
        </div>
        <button 
          onClick={() => handleOpenModal()} 
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem 1.25rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)' }}
          className="hover-scale"
        >
          <Plus size={20} />
          Tambah Supplier
        </button>
      </div>

      <div className="glass" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <div style={{ position: 'relative', flex: 1, maxWidth: '400px' }}>
            <Search size={18} style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              placeholder="Cari supplier..." 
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
            <Truck size={48} style={{ opacity: 0.3, marginBottom: '1rem' }} />
            <p>Tidak ada supplier yang ditemukan.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <Pagination 
              position="top"
              currentPage={currentPage} 
              totalItems={filteredSuppliers.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
              onItemsPerPageChange={setItemsPerPage}
              label="supplier"
            />
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Nama Supplier</th>
                  <th>Kontak Person</th>
                  <th>Telepon</th>
                  <th>Alamat</th>
                  <th style={{ width: '100px', textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedData.map(supplier => (
                  <tr key={supplier.id}>
                    <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{supplier.name}</td>
                    <td style={{ color: 'var(--text-main)' }}>{supplier.contact_person || '-'}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{supplier.phone || '-'}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{supplier.address || '-'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                        <button onClick={() => handleOpenModal(supplier)} className="table-action-btn edit" title="Edit"><Edit2 size={15} /></button>
                        <button onClick={() => handleDelete(supplier.id, supplier.name)} className="table-action-btn delete" title="Hapus"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination 
              position="bottom"
              currentPage={currentPage} 
              totalItems={filteredSuppliers.length} 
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
              {formData.id ? 'Edit Supplier' : 'Tambah Supplier'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Nama Supplier <span style={{color: 'var(--danger)'}}>*</span></label>
                <input 
                  type="text" 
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
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Kontak Person</label>
                  <input 
                    type="text" 
                    value={formData.contact_person} 
                    onChange={e => setFormData({...formData, contact_person: e.target.value})} 
                    className="premium-input" 
                    placeholder="Nama kontak"
                    disabled={isSubmitting}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Telepon</label>
                  <input 
                    type="text" 
                    value={formData.phone} 
                    onChange={e => setFormData({...formData, phone: e.target.value})} 
                    className="premium-input" 
                    placeholder="Nomor HP/Telepon"
                    disabled={isSubmitting}
                  />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Alamat</label>
                <textarea 
                  value={formData.address} 
                  onChange={e => setFormData({...formData, address: e.target.value})} 
                  className="premium-input" 
                  placeholder="Alamat lengkap supplier"
                  rows="3"
                  disabled={isSubmitting}
                />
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

export default Suppliers;
