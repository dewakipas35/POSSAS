import React, { useState, useMemo, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import CustomSelect from '../../components/CustomSelect';
import { Plus, Edit2, Trash2, Search, X, Package, SlidersHorizontal, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { emitRealtimeSync } from '../../lib/realtime';

const Products = () => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('all'); // 'all' | 'in_stock' | 'low' | 'out'
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const initialFormState = {
    id: null,
    name: '',
    description: '',
    price: '',
    cost: '',
    stock: '',
    category_id: '',
    image: null,
    existing_image: null,
  };
  const [formData, setFormData] = useState(initialFormState);

  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustData, setAdjustData] = useState({
    id: null,
    name: '',
    current_stock: 0,
    new_stock: '',
    notes: '',
  });

  const { data: products = [], isLoading: isLoadingProducts, refetch: refetchProducts } = useQuery({
    queryKey: ['products'],
    queryFn: async () => {
      try {
        const res = await api.get('/products');
        return res.data.data || res.data || [];
      } catch (error) {
        toast.error('Gagal mengambil data produk');
        throw error;
      }
    },
  });

  const { data: categories = [], refetch: refetchCategories } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await api.get('/categories');
      return res.data.data || res.data || [];
    },
  });

  const refetchAll = useCallback(async () => {
    await Promise.all([refetchProducts(), refetchCategories()]);
  }, [refetchProducts, refetchCategories]);

  useAutoRefresh(refetchAll, 15000, { resource: ['products', 'categories'] });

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
        existing_image: product.image || null,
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
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        toast.success('Produk berhasil diperbarui!');
      } else {
        await api.post('/products', payload, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        toast.success('Produk berhasil ditambahkan!');
      }
      handleCloseModal();
      emitRealtimeSync('products');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan produk');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenAdjustModal = (product) => {
    setAdjustData({
      id: product.id,
      name: product.name,
      current_stock: product.stock,
      new_stock: product.stock,
      notes: '',
    });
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
        notes: adjustData.notes,
      });
      toast.success('Stok berhasil disesuaikan!');
      setIsAdjustModalOpen(false);
      emitRealtimeSync('products');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyesuaikan stok');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name) => {
    toast(
      (t) => (
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontWeight: 700, marginBottom: '0.85rem' }}>
            Yakin ingin menghapus produk &ldquo;{name}&rdquo;?
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
            <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ flex: 1 }}>
              Batal
            </button>
            <button
              className="btn-danger"
              onClick={async () => {
                toast.dismiss(t.id);
                try {
                  await api.delete(`/products/${id}`);
                  toast.success('Produk berhasil dihapus');
                  emitRealtimeSync('products');
                } catch (error) {
                  toast.error(error.response?.data?.message || 'Gagal menghapus produk');
                }
              }}
              style={{ flex: 1 }}
            >
              Ya, Hapus
            </button>
          </div>
        </div>
      ),
      { duration: Infinity, id: 'delete-product' }
    );
  };

  const categoryNameMap = useMemo(() => {
    const map = new Map();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (categoryFilter && String(p.category_id) !== String(categoryFilter)) return false;
      if (stockFilter === 'in_stock' && p.stock <= 10) return false;
      if (stockFilter === 'low' && (p.stock <= 0 || p.stock > 10)) return false;
      if (stockFilter === 'out' && p.stock > 0) return false;
      return true;
    });
  }, [products, search, categoryFilter, stockFilter]);

  const paginatedData = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const hasActiveFilters = Boolean(search || categoryFilter || stockFilter !== 'all');

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2rem' }}>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Produk</h1>
          <p className="page-subtitle">
            Kelola katalog barang, harga jual, harga modal, dan penyesuaian stok toko.
          </p>
        </div>

        <button type="button" onClick={() => handleOpenModal()} className="btn-primary">
          <Plus size={16} />
          <span>Tambah Produk</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="filter-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', flex: 1 }}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '11px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              placeholder="Cari nama produk..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="premium-input"
              style={{ paddingLeft: '34px' }}
            />
          </div>

          <CustomSelect
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
            options={[
              { value: '', label: 'Semua Kategori' },
              ...categories.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
            placeholder="Semua Kategori"
            style={{ width: '190px' }}
          />

          <CustomSelect
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value);
              setCurrentPage(1);
            }}
            options={[
              { value: 'all', label: 'Semua Status Stok' },
              { value: 'in_stock', label: 'Stok Aman (> 10)' },
              { value: 'low', label: 'Stok Menipis (1–10)' },
              { value: 'out', label: 'Stok Habis (0)' },
            ]}
            style={{ width: '190px' }}
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('');
                setStockFilter('all');
                setCurrentPage(1);
              }}
              className="btn-ghost"
              style={{ fontSize: '0.82rem' }}
            >
              <X size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <span className="badge badge-neutral tabular-nums">
          Total: {filteredProducts.length} produk
        </span>
      </div>

      {/* Table Card */}
      <div className="table-card">
        <Pagination
          position="top"
          currentPage={currentPage}
          totalItems={filteredProducts.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="produk"
        />

        {isLoadingProducts ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
            Memuat data produk...
          </div>
        ) : paginatedData.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
            <Package size={38} style={{ opacity: 0.3, margin: '0 auto 0.75rem', display: 'block' }} />
            <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--text-main)' }}>
              Tidak ada produk ditemukan
            </p>
            <p style={{ margin: 0, fontSize: '0.82rem' }}>
              Coba ubah filter pencarian atau tambahkan produk baru.
            </p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="modern-table">
              <thead>
                <tr>
                  <th style={{ width: '68px' }}>Foto</th>
                  <th>Produk</th>
                  <th>Kategori</th>
                  <th style={{ textAlign: 'right' }}>Harga Modal</th>
                  <th style={{ textAlign: 'right' }}>Harga Jual</th>
                  <th style={{ textAlign: 'right' }}>Stok</th>
                  <th style={{ width: '124px', textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedData.map((product) => {
                  const categoryName = categoryNameMap.get(product.category_id) || '-';
                  return (
                    <tr key={product.id}>
                      <td>
                        {product.image ? (
                          <img
                            src={product.image}
                            alt={product.name}
                            loading="lazy"
                            decoding="async"
                            style={{
                              width: '40px',
                              height: '40px',
                              objectFit: 'cover',
                              borderRadius: '8px',
                              border: '1px solid var(--border)',
                              display: 'block',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '40px',
                              height: '40px',
                              background: 'var(--bg-subtle)',
                              borderRadius: '8px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--text-muted)',
                              border: '1px solid var(--border)',
                            }}
                          >
                            <Package size={17} />
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{product.name}</div>
                        {product.description && (
                          <div
                            style={{
                              fontSize: '0.76rem',
                              color: 'var(--text-muted)',
                              marginTop: '2px',
                              maxWidth: '300px',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {product.description}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="badge badge-neutral">{categoryName}</span>
                      </td>
                      <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                        Rp {Number(product.cost || 0).toLocaleString('id-ID')}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--text-main)' }}>
                        Rp {Number(product.price).toLocaleString('id-ID')}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span
                          className={`badge ${
                            product.stock > 10
                              ? 'badge-success'
                              : product.stock > 0
                              ? 'badge-warning'
                              : 'badge-danger'
                          }`}
                        >
                          {Number(product.stock).toLocaleString('id-ID')} unit
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenAdjustModal(product)}
                            className="table-action-btn adjust"
                            title="Penyesuaian Stok"
                          >
                            <SlidersHorizontal size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenModal(product)}
                            className="table-action-btn edit"
                            title="Edit Produk"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(product.id, product.name)}
                            className="table-action-btn delete"
                            title="Hapus Produk"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          position="bottom"
          currentPage={currentPage}
          totalItems={filteredProducts.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* Modal Tambah / Edit Produk */}
      {isModalOpen && (
        <div
          className="modal-overlay"
          onClick={handleCloseModal}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2rem, 6vh, 4rem)',
            overflowY: 'auto',
          }}
        >
          <div
            className="animate-slide-up custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '560px',
              maxHeight: '90vh',
              overflowY: 'auto',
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
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                {formData.id ? 'Edit Produk' : 'Tambah Produk Baru'}
              </h2>
              <button
                type="button"
                onClick={handleCloseModal}
                className="btn-ghost"
                style={{ width: '32px', height: '32px', minHeight: '32px', padding: 0 }}
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Nama Produk <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="premium-input"
                    required
                    disabled={isSubmitting}
                    placeholder="Contoh: Es Kopi Susu Gula Aren"
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Kategori
                  </label>
                  <CustomSelect
                    value={formData.category_id}
                    onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
                    options={categories.map((c) => ({ value: c.id, label: c.name }))}
                    placeholder="Pilih Kategori..."
                    disabled={isSubmitting}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                      Harga Modal (Rp) <span style={{ color: 'var(--danger)' }}>*</span>
                    </label>
                    <CurrencyInput
                      value={formData.cost}
                      onChange={(val) => setFormData({ ...formData, cost: val })}
                      required
                      disabled={isSubmitting}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                      Harga Jual (Rp) <span style={{ color: 'var(--danger)' }}>*</span>
                    </label>
                    <CurrencyInput
                      value={formData.price}
                      onChange={(val) => setFormData({ ...formData, price: val })}
                      required
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Foto Produk
                  </label>
                  {formData.existing_image && !formData.image && (
                    <div style={{ marginBottom: '0.5rem' }}>
                      <img
                        src={formData.existing_image}
                        alt="Preview"
                        style={{
                          width: '72px',
                          height: '72px',
                          objectFit: 'cover',
                          borderRadius: '8px',
                          border: '1px solid var(--border)',
                        }}
                      />
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setFormData({ ...formData, image: e.target.files[0] })}
                    className="premium-input"
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Deskripsi
                  </label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="premium-input"
                    rows="2"
                    disabled={isSubmitting}
                    placeholder="Keterangan singkat produk (opsional)"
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
                <button type="button" onClick={handleCloseModal} className="btn-outline" disabled={isSubmitting}>
                  Batal
                </button>
                <button type="submit" className="btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    'Simpan Produk'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Penyesuaian Stok */}
      {isAdjustModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => setIsAdjustModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2.5rem, 8vh, 4.5rem)',
            overflowY: 'auto',
          }}
        >
          <div
            className="animate-slide-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '420px',
              boxShadow: 'var(--shadow-xl)',
              overflow: 'hidden',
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
                  Penyesuaian Stok
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {adjustData.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                className="btn-ghost"
                style={{ width: '32px', height: '32px', minHeight: '32px', padding: 0 }}
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit}>
              <div style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                    Stok Saat Ini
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
                    Stok Aktual / Baru <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <input
                    type="number"
                    value={adjustData.new_stock}
                    onChange={(e) => setAdjustData({ ...adjustData, new_stock: e.target.value })}
                    className="premium-input tabular-nums"
                    min="0"
                    max="999999"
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
                    placeholder="Misal: Stok rusak, hasil stock opname, dll"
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
                  onClick={() => setIsAdjustModalOpen(false)}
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
    </div>
  );
};

export default Products;
