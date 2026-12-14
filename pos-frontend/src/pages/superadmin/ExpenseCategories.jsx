import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import {
    Search,
    Plus,
    Edit2,
    Trash2,
    X,
    Tag,
    RotateCcw,
    CircleDollarSign,
    Zap,
    Droplet,
    Wifi,
    Car,
    Coffee,
    Wrench,
    Home,
    Package,
    Briefcase,
    ShoppingCart,
    CreditCard
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const EXPENSE_ICON_MAP = {
    CircleDollarSign,
    Zap,
    Droplet,
    Wifi,
    Car,
    Coffee,
    Wrench,
    Home,
    Package,
    Briefcase,
    ShoppingCart,
    CreditCard,
    Tag
};

const ExpenseCategories = () => {
    const [categories, setCategories] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    
    const [formData, setFormData] = useState({
        id: null,
        name: '',
        color: '#3b82f6',
        icon: 'CircleDollarSign'
    });

    const availableIcons = [
        { value: 'CircleDollarSign', label: 'Uang (Default)' },
        { value: 'Zap', label: 'Listrik' },
        { value: 'Droplet', label: 'Air' },
        { value: 'Wifi', label: 'Internet' },
        { value: 'Car', label: 'Transportasi' },
        { value: 'Coffee', label: 'Konsumsi' },
        { value: 'Wrench', label: 'Perbaikan' },
        { value: 'Home', label: 'Sewa/Gedung' },
        { value: 'Package', label: 'Barang/Stok' },
        { value: 'Briefcase', label: 'Gaji/Karyawan' },
        { value: 'ShoppingCart', label: 'Belanja' },
        { value: 'CreditCard', label: 'Tagihan' },
        { value: 'Tag', label: 'Lainnya' }
    ];

    const fetchCategories = async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const response = await api.get('/expense-categories');
            setCategories(response.data.data || response.data);
        } catch (error) {
            if (!silent) toast.error('Gagal mengambil data kategori biaya');
            console.error('Error fetching categories:', error);
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchCategories();
    }, []);

    useAutoRefresh(fetchCategories, 15000);



    const handleOpenModal = (category = null) => {
        if (category) {
            setFormData({
                id: category.id,
                name: category.name,
                color: category.color || '#3b82f6',
                icon: category.icon || 'CircleDollarSign'
            });
        } else {
            setFormData({
                id: null,
                name: '',
                color: '#3b82f6',
                icon: 'CircleDollarSign'
            });
        }
        setIsModalOpen(true);
    };

    const resetAndCloseModal = () => {
        setIsModalOpen(false);
        setFormData({ id: null, name: '', color: '#3b82f6', icon: 'CircleDollarSign' });
    };

    const handleCloseModal = () => {
        if (isSubmitting) return;
        resetAndCloseModal();
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        const trimmedName = (formData.name || '').trim();
        if (!trimmedName) {
            return toast.error('Nama kategori wajib diisi!');
        }
        const trimmedColor = (formData.color || '').trim();
        if (!/^#[0-9A-Fa-f]{6}$/.test(trimmedColor)) {
            return toast.error('Format warna tidak valid. Gunakan kode hex 6 digit, misalnya #3b82f6');
        }
        setIsSubmitting(true);
        try {
            const payload = {
                ...formData,
                name: trimmedName,
                color: trimmedColor
            };
            if (formData.id) {
                await api.put(`/expense-categories/${formData.id}`, payload);
                toast.success('Kategori berhasil diperbarui');
            } else {
                await api.post('/expense-categories', payload);
                toast.success('Kategori berhasil ditambahkan');
            }
            fetchCategories();
            resetAndCloseModal();
        } catch (error) {
            toast.error(error.response?.data?.message || (formData.id ? 'Gagal memperbarui kategori' : 'Gagal menambahkan kategori'));
            console.error('Submit error:', error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = (category) => {
        setDeleteTarget(category);
    };

    const confirmDelete = async () => {
        if (!deleteTarget || isDeleting) return;
        setIsDeleting(true);
        try {
            await api.delete(`/expense-categories/${deleteTarget.id}`);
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

    const filteredCategories = categories.filter(cat => 
        (cat.name || '').toLowerCase().includes(searchQuery.toLowerCase())
    );
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const totalPages = Math.max(1, Math.ceil(filteredCategories.length / itemsPerPage));

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedData = filteredCategories.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    const renderIcon = (iconName, color) => {
        const IconComponent = EXPENSE_ICON_MAP[iconName] || Tag;
        return (
            <div style={{ width: '32px', height: '32px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: `${color}1f`, color: color, border: `1px solid ${color}33` }}>
                <IconComponent size={16} />
            </div>
        );
    };

    return (
        <div className="animate-fade-in" style={{ paddingBottom: '2rem', color: 'var(--text-main)' }}>
            <PageHeader
                title="Kategori Biaya"
                description="Kelola kategori pengeluaran operasional toko"
                actions={
                    <button
                        type="button"
                        onClick={() => handleOpenModal()}
                        className="btn-primary"
                    >
                        <Plus size={15} />
                        <span>Tambah Kategori</span>
                    </button>
                }
            />

            <div className="dt-card">
                <div className="dt-toolbar">
                    <div className="dt-toolbar-left" style={{ flex: '1 1 280px' }}>
                        <div className="dt-search">
                            <span className="dt-search-icon"><Search size={14} /></span>
                            <input
                                type="text"
                                placeholder="Cari kategori biaya..."
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setCurrentPage(1);
                                }}
                            />
                        </div>
                    </div>
                    <div className="dt-toolbar-right">
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setCurrentPage(1);
                                }}
                                className="dt-action-btn"
                                style={{ height: '32px' }}
                            >
                                <RotateCcw size={13} />
                                <span>Reset</span>
                            </button>
                        )}
                    </div>
                </div>

                <div className="dt-table-wrap">
                    <table className="dt-table">
                        <thead>
                            <tr>
                                <th style={{ width: '72px', textAlign: 'center' }}>Ikon</th>
                                <th>Nama Kategori</th>
                                <th style={{ textAlign: 'right', width: '110px' }}>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <TableSkeleton rows={5} cols={3} />
                            ) : paginatedData.length > 0 ? (
                                paginatedData.map((category) => (
                                    <tr key={category.id}>
                                        <td style={{ textAlign: 'center' }}>
                                            {renderIcon(category.icon, category.color)}
                                        </td>
                                        <td>
                                            <span className="dt-cell-title">{category.name}</span>
                                        </td>
                                        <td style={{ textAlign: 'right' }}>
                                            <div className="dt-actions">
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenModal(category)}
                                                    className="dt-action-btn icon-only"
                                                    title="Edit"
                                                    aria-label="Edit kategori"
                                                >
                                                    <Edit2 size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(category)}
                                                    className="dt-action-btn icon-only danger"
                                                    title="Hapus"
                                                    aria-label="Hapus kategori"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <EmptyState
                                    colSpan={3}
                                    icon={Tag}
                                    title="Tidak ada kategori ditemukan"
                                    description={searchQuery ? 'Coba kata kunci pencarian lain.' : 'Tambahkan kategori biaya untuk mulai mengelompokkan pengeluaran.'}
                                />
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
                    label="kategori biaya"
                />
            </div>

            {/* Modal */}
            {isModalOpen && (
                <div
                    className="modal-overlay"
                    onClick={() => { if (!isSubmitting) handleCloseModal(); }}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        backgroundColor: 'rgba(9, 9, 11, 0.55)',
                        zIndex: 1050,
                    }}
                >
                    <div className="animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
                        backgroundColor: 'var(--bg-panel)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-lg)',
                        width: '100%',
                        maxWidth: '450px',
                        boxShadow: 'var(--shadow-xl)'
                    }}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '18px 22px',
                            borderBottom: '1px solid var(--border)'
                        }}>
                            <h2 style={{ fontSize: '16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)', margin: 0 }}>
                                <Tag size={18} style={{ color: 'var(--accent)' }} />
                                {formData.id ? 'Edit Kategori' : 'Tambah Kategori'}
                            </h2>
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => { if (!isSubmitting) handleCloseModal(); }}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.5 : 1, padding: '4px', display: 'flex' }}
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSubmit} style={{ padding: '20px 22px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>Nama Kategori</label>
                                    <input
                                        type="text"
                                        required
                                        maxLength={255}
                                        disabled={isSubmitting}
                                        value={formData.name}
                                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                                        className="premium-input"
                                        style={{ width: '100%' }}
                                        placeholder="Contoh: Operasional"
                                    />
                                </div>
                                <div style={{ display: 'flex', gap: '1rem' }}>
                                    <div style={{ flex: 1 }}>
                                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>Warna</label>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <input
                                                type="color"
                                                disabled={isSubmitting}
                                                value={/^#[0-9A-Fa-f]{6}$/.test(formData.color) ? formData.color : '#3b82f6'}
                                                onChange={(e) => setFormData({...formData, color: e.target.value})}
                                                style={{ width: '40px', height: '40px', padding: '2px', border: '1px solid var(--border)', borderRadius: '8px', cursor: isSubmitting ? 'not-allowed' : 'pointer', backgroundColor: 'var(--bg-input)' }}
                                            />
                                            <input
                                                type="text"
                                                disabled={isSubmitting}
                                                value={formData.color}
                                                onChange={(e) => setFormData({...formData, color: e.target.value})}
                                                className="premium-input"
                                                style={{
                                                    flex: 1,
                                                    textTransform: 'uppercase',
                                                    fontSize: '13px'
                                                }}
                                            />
                                        </div>
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>Icon</label>
                                        <CustomSelect
                                            disabled={isSubmitting}
                                            value={formData.icon}
                                            onChange={(e) => setFormData({...formData, icon: e.target.value})}
                                            options={availableIcons.map(icon => ({ value: icon.value, label: icon.label }))}
                                            placeholder="Pilih Icon..."
                                            searchable={true}
                                        />
                                    </div>
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    className="btn-outline"
                                    disabled={isSubmitting}
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    className="btn-primary"
                                    style={{ opacity: isSubmitting ? 0.7 : 1, cursor: isSubmitting ? 'not-allowed' : 'pointer' }}
                                    disabled={isSubmitting}
                                >
                                    <span>{isSubmitting ? 'Menyimpan...' : 'Simpan'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <ConfirmModal
                isOpen={Boolean(deleteTarget)}
                title="Hapus Kategori Biaya"
                message={
                    deleteTarget?.name ? (
                        <>
                            Yakin ingin menghapus kategori biaya{' '}
                            <strong style={{ color: 'var(--text-main)' }}>&ldquo;{deleteTarget.name}&rdquo;</strong>?
                        </>
                    ) : (
                        'Yakin ingin menghapus kategori ini?'
                    )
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

export default ExpenseCategories;
