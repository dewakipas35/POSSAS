import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import CustomSelect from '../../components/CustomSelect';
import { Plus, Edit2, Trash2, Search, X, Package } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const Products = () => {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const initialFormState = { id: null, name: '', description: '', price: '', cost: '', stock: '', category_id: '', image: null, existing_image: null };
  const [formData, setFormData] = useState(initialFormState);
  
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustData, setAdjustData] = useState({ id: null, name: '', current_stock: 0, new_stock: '', notes: '' });

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get('/products'),
        api.get('/categories')
      ]);
      setProducts(prodRes.data.data || prodRes.data || []);
      setCategories(catRes.data.data || catRes.data || []);
    } catch (error) {
      toast.error('Gagal mengambil data produk atau kategori');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, 15000);

  const handleOpenModal = (product = null) => {
    if (product) {
      setFormData({ 
        id: product.id, 
        name: product.name, 
        description: product.description || '', 
        price: product.price, 
        cost: product.cost || 0,
        stock: product.stock,
        category_id: product.category_id || '',
        image: null,
        existing_image: product.image || null
      });
    } else {
      setFormData(initialFormState);
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setFormData(initialFormState);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name) return toast.error('Nama produk wajib diisi!');
    if (formData.price === '' || formData.price < 0) return toast.error('Harga tidak valid!');
    if (formData.cost === '' || formData.cost < 0) return toast.error('Harga modal tidak valid!');
    
    if (isSubmitting) return;
    setIsSubmitting(true);
    
    try {
      const payload = new FormData();
      payload.append('name', formData.name);
      if (formData.description) payload.append('description', formData.description);
      payload.append('price', formData.price);
      payload.append('cost', formData.cost);
      if (formData.category_id) {
        payload.append('category_id', formData.category_id);
      }
      if (formData.image) {
        payload.append('image', formData.image);
      }

      if (formData.id) {
        payload.append('_method', 'PUT');
        await api.post(`/products/${formData.id}`, payload, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        toast.success('Produk berhasil diperbarui!');
      } else {
        await api.post('/products', payload, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        toast.success('Produk berhasil ditambahkan!');
      }
      handleCloseModal();
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan produk');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenAdjustModal = (product) => {
    setAdjustData({ id: product.id, name: product.name, current_stock: product.stock, new_stock: product.stock, notes: '' });
    setIsAdjustModalOpen(true);
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (adjustData.new_stock === '' || adjustData.new_stock < 0) return toast.error('Stok baru tidak valid!');
    if (!adjustData.notes) return toast.error('Catatan wajib diisi!');
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await api.post(`/products/${adjustData.id}/adjust-stock`, {
        new_stock: parseInt(adjustData.new_stock, 10),
        notes: adjustData.notes
      });
      toast.success('Stok berhasil disesuaikan!');
      setIsAdjustModalOpen(false);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyesuaikan stok');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name) => {
    toast((t) => (
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 'bold', marginBottom: '1rem' }}>Yakin ingin menghapus produk "{name}"?</p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
          <button 
            onClick={async () => {
              toast.dismiss(t.id);
              try {
                await api.delete(`/products/${id}`);
                toast.success('Produk berhasil dihapus');
                fetchData();
              } catch (error) {
                toast.error(error.response?.data?.message || 'Gagal menghapus produk');
              }
            }} 
            style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}
          >
            Ya, Hapus
          </button>
        </div>
      </div>
    ), { duration: Infinity, id: 'delete-product' });
  };

  const filteredProducts = products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()));
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const paginatedData = filteredProducts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  useEffect(() => { setCurrentPage(1); }, [search]);


  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>Produk</h1>
          <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Kelola daftar produk, harga, dan stok.</p>
        </div>
        <button 
          onClick={() => handleOpenModal()} 
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem 1.25rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)' }}
          className="hover-scale"
        >
          <Plus size={20} />
          Tambah Produk
        </button>
      </div>

      <div className="glass" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <div style={{ position: 'relative', flex: 1, maxWidth: '400px' }}>
            <Search size={18} style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              placeholder="Cari produk..." 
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
            <Package size={48} style={{ opacity: 0.3, marginBottom: '1rem' }} />
            <p>Tidak ada produk yang ditemukan.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <Pagination 
              position="top"
              currentPage={currentPage} 
              totalItems={filteredProducts.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
              onItemsPerPageChange={setItemsPerPage}
              label="produk"
            />
            <table className="modern-table">
              <thead>
                <tr>
                  <th style={{ width: '70px' }}>Gambar</th>
                  <th>Produk</th>
                  <th>Kategori</th>
                  <th>Harga Jual</th>
                  <th>Stok</th>
                  <th style={{ width: '130px', textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedData.map(product => {
                  const categoryName = categories.find(c => c.id === product.category_id)?.name || '-';
                  return (
                    <tr key={product.id}>
                      <td>
                        {product.image ? (
                          <img src={product.image} alt={product.name} style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--border)' }} />
                        ) : (
                          <div style={{ width: '44px', height: '44px', background: 'var(--bg-hover)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                            <Package size={20} />
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: '600', color: 'var(--text-main)' }}>{product.name}</div>
                        {product.description && <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 'normal', marginTop: '2px' }}>{product.description}</div>}
                      </td>
                      <td>
                        <span className="badge badge-neutral">{categoryName}</span>
                      </td>
                      <td style={{ fontWeight: '700', color: 'var(--text-main)' }}>Rp {Number(product.price).toLocaleString('id-ID')}</td>
                      <td>
                        <span className={`badge ${product.stock > 10 ? 'badge-success' : product.stock > 0 ? 'badge-warning' : 'badge-danger'}`}>
                          {Number(product.stock).toLocaleString('id-ID')} unit
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                          <button onClick={() => handleOpenAdjustModal(product)} className="table-action-btn adjust" title="Penyesuaian Stok"><Package size={15} /></button>
                          <button onClick={() => handleOpenModal(product)} className="table-action-btn edit" title="Edit"><Edit2 size={15} /></button>
                          <button onClick={() => handleDelete(product.id, product.name)} className="table-action-btn delete" title="Hapus"><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination 
              position="bottom"
              currentPage={currentPage} 
              totalItems={filteredProducts.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
            />
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass custom-scrollbar" onClick={(e) => e.stopPropagation()} style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '600px', position: 'relative', maxHeight: '90vh', overflowY: 'auto' }}>
            <button onClick={handleCloseModal} style={{ position: 'absolute', right: '1.5rem', top: '1.5rem', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={24} /></button>
            <h2 style={{ margin: '0 0 1.5rem 0', fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)' }}>
              {formData.id ? 'Edit Produk' : 'Tambah Produk'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
                <div style={{ gridColumn: 'span 2' }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Nama Produk <span style={{color: 'var(--danger)'}}>*</span></label>
                  <input 
                    type="text" 
                    value={formData.name} 
                    onChange={e => setFormData({...formData, name: e.target.value})} 
                    className="premium-input" 
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Kategori</label>
                  <CustomSelect 
                    value={formData.category_id} 
                    onChange={e => setFormData({...formData, category_id: e.target.value})} 
                    options={categories.map(c => ({ value: c.id, label: c.name }))}
                    placeholder="Pilih Kategori..."
                    searchable={true}
                    disabled={isSubmitting}
                  />
                </div>


                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Harga Beli / Modal (Rp) <span style={{color: 'var(--danger)'}}>*</span></label>
                  <CurrencyInput 
                    value={formData.cost} 
                    onChange={val => setFormData({...formData, cost: val})} 
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Harga Jual (Rp) <span style={{color: 'var(--danger)'}}>*</span></label>
                  <CurrencyInput 
                    value={formData.price} 
                    onChange={val => setFormData({...formData, price: val})} 
                    required
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Foto Produk</label>
                {formData.existing_image && !formData.image && (
                  <div style={{ marginBottom: '0.5rem' }}>
                    <img src={formData.existing_image} alt="Preview" style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: '8px' }} />
                  </div>
                )}
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={e => setFormData({...formData, image: e.target.files[0]})} 
                  className="premium-input" 
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Deskripsi</label>
                <textarea 
                  value={formData.description} 
                  onChange={e => setFormData({...formData, description: e.target.value})} 
                  className="premium-input" 
                  rows="2"
                  disabled={isSubmitting}
                />
              </div>
              
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="button" onClick={handleCloseModal} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" style={{ flex: 1, background: 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(59,130,246,0.3)' }} disabled={isSubmitting}>
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isAdjustModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '400px', position: 'relative' }}>
            <button onClick={() => setIsAdjustModalOpen(false)} style={{ position: 'absolute', right: '1.5rem', top: '1.5rem', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={24} /></button>
            
            <h2 style={{ margin: '0 0 0.5rem 0', fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Penyesuaian Stok
            </h2>
            <p style={{ color: 'var(--text-muted)', margin: '0 0 1.5rem 0', fontSize: '0.9rem' }}>{adjustData.name}</p>

            <form onSubmit={handleAdjustSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Stok Saat Ini</label>
                <input 
                  type="number" 
                  value={adjustData.current_stock} 
                  className="premium-input" 
                  disabled
                  style={{ background: 'rgba(0,0,0,0.05)', color: 'var(--text-muted)' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Stok Aktual / Baru <span style={{color: 'var(--danger)'}}>*</span></label>
                <input 
                  type="number" 
                  value={adjustData.new_stock} 
                  onChange={e => setAdjustData({...adjustData, new_stock: e.target.value})} 
                  className="premium-input" 
                  min="0"
                  max="999999"
                  required
                  disabled={isSubmitting}
                  autoFocus
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Catatan / Alasan <span style={{color: 'var(--danger)'}}>*</span></label>
                <textarea 
                  value={adjustData.notes} 
                  onChange={e => setAdjustData({...adjustData, notes: e.target.value})} 
                  className="premium-input" 
                  rows="2"
                  placeholder="Misal: Stok rusak, salah hitung, dll"
                  required
                  disabled={isSubmitting}
                />
              </div>
              
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsAdjustModalOpen(false)} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" style={{ flex: 1, background: 'var(--success)', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)' }} disabled={isSubmitting}>
                  {isSubmitting ? 'Menyimpan...' : 'Sesuaikan Stok'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Products;
