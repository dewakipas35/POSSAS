import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import CustomSelect from '../../components/CustomSelect';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { Plus, Edit2, Trash2, Search, X, Package, SlidersHorizontal, Loader2, RotateCcw, AlertTriangle } from 'lucide-react';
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
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);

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

  const initialAdjustState = {
    id: null,
    name: '',
    current_stock: 0,
    new_stock: '',
    notes: '',
  };
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustData, setAdjustData] = useState(initialAdjustState);

  const {
    data: products = [],
    isLoading: isLoadingProducts,
    isError: isProductsError,
    error: productsError,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ['products'],
    queryFn: async () => {
      const res = await api.get('/products');
      return res.data.data || res.data || [];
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

  const MAX_IMAGE_SIZE = 2 * 1024 * 1024; // 2MB
  const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  const ALLOWED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

  const validateImageFile = (file) => {
    if (!file) return true;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (
      ext === 'svg' ||
      file.type === 'image/svg+xml' ||
      !ALLOWED_IMAGE_EXTENSIONS.includes(ext) ||
      (file.type && !ALLOWED_IMAGE_MIME_TYPES.includes(file.type))
    ) {
      toast.error('Format foto tidak didukung! Gunakan format JPG, JPEG, PNG, GIF, atau WEBP.');
      return false;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      toast.error('Ukuran foto produk maksimal 2MB!');
      return false;
    }
    return true;
  };

  const handleOpenModal = (product = null) => {
    if (product) {
      setFormData({
        id: product.id,
        name: product.name,
        description: product.description || '',
        price: product.price,
        cost: product.cost ?? 0,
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
    if (isSubmitting) return;
    setIsModalOpen(false);
    setFormData(initialFormState);
  };

  const handleCloseAdjustModal = () => {
    if (isSubmitting) return;
    setIsAdjustModalOpen(false);
    setAdjustData(initialAdjustState);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = formData.name.trim();
    if (!trimmedName) return toast.error('Nama produk wajib diisi!');
    if (trimmedName.length > 255) return toast.error('Nama produk maksimal 255 karakter!');

    const desc = String(formData.description ?? '');
    if (desc.length > 2000) return toast.error('Deskripsi produk maksimal 2000 karakter!');

    const parsedPrice = Number(formData.price);
    if (formData.price === '' || !Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 999999999999) {
      return toast.error('Harga jual harus antara Rp 1 hingga Rp 999.999.999.999!');
    }

    const parsedCost = Number(formData.cost);
    if (formData.cost === '' || !Number.isFinite(parsedCost) || parsedCost < 0 || parsedCost > 999999999999) {
      return toast.error('Harga modal harus antara Rp 0 hingga Rp 999.999.999.999!');
    }

    if (formData.image && !validateImageFile(formData.image)) return;

    setIsSubmitting(true);

    try {
      const payload = new FormData();
      payload.append('name', trimmedName);
      payload.append('description', desc);
      payload.append('price', String(parsedPrice));
      payload.append('cost', String(parsedCost));
      payload.append('category_id', formData.category_id ?? '');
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
      setIsModalOpen(false);
      setFormData(initialFormState);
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
    if (isSubmitting) return;

    const parsedStock = Number(adjustData.new_stock);
    if (
      adjustData.new_stock === '' ||
      !Number.isFinite(parsedStock) ||
      !Number.isInteger(parsedStock) ||
      parsedStock < 0 ||
      parsedStock > 100000000
    ) {
      return toast.error('Stok baru harus berupa bilangan bulat antara 0 hingga 100.000.000!');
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
      await api.post(`/products/${adjustData.id}/adjust-stock`, {
        new_stock: parsedStock,
        notes: trimmedNotes,
      });
      toast.success('Stok berhasil disesuaikan!');
      setIsAdjustModalOpen(false);
      setAdjustData(initialAdjustState);
      emitRealtimeSync('products');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyesuaikan stok');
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
      await api.delete(`/products/${deleteTarget.id}`);
      toast.success('Produk berhasil dihapus');
      emitRealtimeSync('products');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menghapus produk');
    } finally {
      setIsConfirmLoading(false);
      setDeleteTarget(null);
    }
  };

  const categoryNameMap = useMemo(() => {
    const map = new Map();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (
        q &&
        !(p.name || '').toLowerCase().includes(q) &&
        !(p.sku || '').toLowerCase().includes(q) &&
        !(p.barcode || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (categoryFilter && String(p.category_id) !== String(categoryFilter)) return false;
      if (stockFilter === 'in_stock' && p.stock <= 10) return false;
      if (stockFilter === 'low' && (p.stock <= 0 || p.stock > 10)) return false;
      if (stockFilter === 'out' && p.stock > 0) return false;
      return true;
    });
  }, [products, search, categoryFilter, stockFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const hasActiveFilters = Boolean(search || categoryFilter || stockFilter !== 'all');

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2rem' }}>
      <PageHeader
        title="Produk"
        description="Kelola katalog barang, harga jual, harga modal, dan penyesuaian stok toko."
        actions={
          <button type="button" onClick={() => handleOpenModal()} className="btn-primary">
            <Plus size={16} />
            <span>Tambah Produk</span>
          </button>
        }
      />

      {/* Inline Error Banner */}
      {isProductsError && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)',
            color: 'var(--danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 500 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>{productsError?.response?.data?.message || 'Gagal mengambil data produk. Silakan coba lagi.'}</span>
          </div>
          <button
            type="button"
            onClick={() => refetchProducts()}
            className="dt-action-btn"
            style={{ height: '30px' }}
          >
            <RotateCcw size={13} />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* DataTable Card */}
      <div className="dt-card">
        <div className="dt-toolbar">
          <div className="dt-toolbar-left" style={{ flex: '1 1 320px' }}>
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari nama produk..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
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
              style={{ width: '185px' }}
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
              style={{ width: '185px' }}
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
                className="dt-action-btn"
                style={{ height: '34px' }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="dt-toolbar-right">
            <StatusBadge variant="neutral">
              Total: {filteredProducts.length} produk
            </StatusBadge>
          </div>
        </div>

        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th style={{ width: '64px' }}>Foto</th>
                <th>Produk</th>
                <th style={{ width: '150px' }}>Kategori</th>
                <th className="dt-num" style={{ width: '140px' }}>Harga Modal</th>
                <th className="dt-num" style={{ width: '140px' }}>Harga Jual</th>
                <th className="dt-num" style={{ width: '130px' }}>Stok</th>
                <th className="text-right" style={{ width: '130px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {isLoadingProducts ? (
                <TableSkeleton rows={6} cols={7} />
              ) : paginatedData.length === 0 ? (
                <EmptyState
                  icon={Package}
                  title="Tidak ada produk ditemukan"
                  description="Coba ubah filter pencarian atau tambahkan produk baru."
                  colSpan={7}
                />
              ) : (
                paginatedData.map((product) => {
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
                              width: '38px',
                              height: '38px',
                              objectFit: 'cover',
                              borderRadius: '8px',
                              border: '1px solid var(--border)',
                              display: 'block',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '38px',
                              height: '38px',
                              background: 'var(--bg-subtle)',
                              borderRadius: '8px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--text-muted)',
                              border: '1px solid var(--border)',
                            }}
                          >
                            <Package size={16} />
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="dt-cell-title">{product.name}</div>
                        {product.description && (
                          <div className="dt-cell-sub" title={product.description}>
                            {product.description}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge variant="neutral">{categoryName}</StatusBadge>
                      </td>
                      <td className="dt-num dt-num-muted">
                        Rp {Number(product.cost || 0).toLocaleString('id-ID')}
                      </td>
                      <td className="dt-num">
                        Rp {Number(product.price).toLocaleString('id-ID')}
                      </td>
                      <td className="dt-num">
                        <StatusBadge
                          variant={
                            product.stock > 10
                              ? 'success'
                              : product.stock > 0
                              ? 'warning'
                              : 'danger'
                          }
                        >
                          {Number(product.stock).toLocaleString('id-ID')} unit
                        </StatusBadge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="dt-actions">
                          <button
                            type="button"
                            onClick={() => handleOpenAdjustModal(product)}
                            className="dt-action-btn icon-only"
                            title="Penyesuaian Stok"
                            aria-label="Penyesuaian Stok"
                          >
                            <SlidersHorizontal size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenModal(product)}
                            className="dt-action-btn icon-only"
                            title="Edit Produk"
                            aria-label="Edit Produk"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(product.id, product.name)}
                            className="dt-action-btn icon-only danger"
                            title="Hapus Produk"
                            aria-label="Hapus Produk"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredProducts.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="produk"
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
            zIndex: 1050,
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
                disabled={isSubmitting}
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
                    maxLength={255}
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
                    options={[
                      { value: '', label: 'Tanpa Kategori' },
                      ...categories.map((c) => ({ value: c.id, label: c.name })),
                    ]}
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
                    accept="image/jpeg,image/png,image/jpg,image/gif,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      if (file && !validateImageFile(file)) {
                        e.target.value = '';
                        setFormData({ ...formData, image: null });
                        return;
                      }
                      setFormData({ ...formData, image: file });
                    }}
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
                    maxLength={2000}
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
          onClick={handleCloseAdjustModal}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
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
                onClick={handleCloseAdjustModal}
                disabled={isSubmitting}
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
                    max="100000000"
                    step="1"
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
        title="Hapus Produk"
        message={
          deleteTarget ? (
            <>
              Yakin ingin menghapus produk <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>?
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

export default Products;
