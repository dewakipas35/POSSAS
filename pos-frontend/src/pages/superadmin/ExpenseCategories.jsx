import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import {
    Search,
    Plus,
    Edit2,
    Trash2,
    X,
    Tag,
    CheckCircle,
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
            toast.error('Gagal mengambil data kategori biaya');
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

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setFormData({ id: null, name: '', color: '#3b82f6', icon: 'CircleDollarSign' });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        setIsSubmitting(true);
        try {
            if (formData.id) {
                await api.put(`/expense-categories/${formData.id}`, formData);
                toast.success('Kategori berhasil diperbarui');
            } else {
                await api.post('/expense-categories', formData);
                toast.success('Kategori berhasil ditambahkan');
            }
            fetchCategories();
            handleCloseModal();
        } catch (error) {
            toast.error(formData.id ? 'Gagal memperbarui kategori' : 'Gagal menambahkan kategori');
            console.error('Submit error:', error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = async (id) => {
        toast((t) => (
            <div style={{ textAlign: 'center' }}>
                <p style={{ fontWeight: 'bold', marginBottom: '1rem' }}>Yakin ingin menghapus kategori ini?</p>
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                    <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
                    <button onClick={async () => {
                        toast.dismiss(t.id);
                        try {
                            await api.delete(`/expense-categories/${id}`);
                            toast.success('Kategori berhasil dihapus');
                            fetchCategories();
                        } catch (error) {
                            toast.error('Gagal menghapus kategori');
                        }
                    }} style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}>Ya, Hapus</button>
                </div>
            </div>
        ), { duration: Infinity, id: 'delete-expense-cat' });
    };

    const filteredCategories = categories.filter(cat => 
        cat.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const paginatedData = filteredCategories.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  useEffect(() => { setCurrentPage(1); }, [searchQuery]);


    const renderIcon = (iconName, color) => {
        const IconComponent = EXPENSE_ICON_MAP[iconName] || Tag;
        return (
            <div style={{ width: '36px', height: '36px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: `${color}20`, color: color }}>
                <IconComponent size={18} />
            </div>
        );
    };

    return (
        <div className="animate-fade-in" style={{ paddingBottom: '3rem', color: 'var(--text-main)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <div>
                    <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0 }}>Kategori Biaya</h1>
                    <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Kelola kategori pengeluaran</p>
                </div>
                <button
                    onClick={() => handleOpenModal()}
                    className="hover-scale"
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.75rem 1.5rem',
                        borderRadius: '12px',
                        fontWeight: '600',
                        backgroundColor: 'var(--accent)',
                        color: '#ffffff',
                        border: 'none',
                        cursor: 'pointer'
                    }}
                >
                    <Plus size={20} />
                    <span>Tambah Kategori</span>
                </button>
            </div>

            <div className="glass" style={{
                backgroundColor: 'var(--bg-panel)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '2rem',
                border: '1px solid var(--border)',
                boxShadow: 'var(--shadow-sm)'
            }}>
                <div style={{ position: 'relative' }}>
                    <Search style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} size={20} />
                    <input
                        type="text"
                        placeholder="Cari kategori biaya..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="premium-input"
                        style={{
                            width: '100%',
                            padding: '0.75rem 1rem 0.75rem 3rem',
                            borderRadius: '12px',
                            backgroundColor: 'var(--bg-input)',
                            color: 'var(--text-main)',
                            border: '1px solid var(--border)',
                            outline: 'none'
                        }}
                    />
                </div>
            </div>

            <div className="table-card">
                <Pagination 
                    position="top"
                    currentPage={currentPage} 
                    totalItems={filteredCategories.length} 
                    itemsPerPage={itemsPerPage} 
                    onPageChange={setCurrentPage} 
                    onItemsPerPageChange={setItemsPerPage}
                    label="kategori biaya"
                />
                <div className="table-responsive">
                    <table className="modern-table">
                        <thead>
                            <tr>
                                <th style={{ width: '80px', textAlign: 'center' }}>Ikon</th>
                                <th>Nama Kategori</th>
                                <th style={{ textAlign: 'center', width: '100px' }}>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <tr>
                                    <td colSpan="3" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                        Memuat data...
                                    </td>
                                </tr>
                            ) : paginatedData.length > 0 ? (
                                paginatedData.map((category) => (
                                    <tr key={category.id}>
                                        <td style={{ textAlign: 'center' }}>
                                            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                                {renderIcon(category.icon, category.color)}
                                            </div>
                                        </td>
                                        <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{category.name}</td>
                                        <td>
                                            <div style={{ display: 'flex', justifyContent: 'center', gap: '4px' }}>
                                                <button
                                                    onClick={() => handleOpenModal(category)}
                                                    className="table-action-btn edit"
                                                    title="Edit"
                                                >
                                                    <Edit2 size={15} />
                                                </button>
                                                <button
                                                    onClick={() => handleDelete(category.id)}
                                                    className="table-action-btn delete"
                                                    title="Hapus"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="3" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                        Tidak ada kategori ditemukan
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <Pagination 
                    position="bottom"
                    currentPage={currentPage} 
                    totalItems={filteredCategories.length} 
                    itemsPerPage={itemsPerPage} 
                    onPageChange={setCurrentPage} 
                />
            </div>

            {/* Modal */}
            {isModalOpen && (
                <div 
                    onClick={() => { if (!isSubmitting) handleCloseModal(); }}
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: 'rgba(0, 0, 0, 0.5)',
                        backdropFilter: 'blur(4px)',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'flex-start',
                        paddingTop: 'clamp(2rem, 5vh, 4rem)',
                        overflowY: 'auto',
                        zIndex: 50,
                        padding: '24px'
                    }}
                >
                    <div className="glass animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderRadius: '16px',
                        width: '100%',
                        maxWidth: '450px',
                        boxShadow: 'var(--shadow-lg)'
                    }}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '1.5rem',
                            borderBottom: '1px solid var(--border)'
                        }}>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-main)', margin: 0 }}>
                                <Tag size={24} style={{ color: 'var(--accent)' }} />
                                {formData.id ? 'Edit Kategori' : 'Tambah Kategori'}
                            </h2>
                            <button 
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => { if (!isSubmitting) handleCloseModal(); }} 
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.5 : 1 }}
                            >
                                <X size={24} />
                            </button>
                        </div>
                        <form onSubmit={handleSubmit} style={{ padding: '1.5rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Nama Kategori</label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.name}
                                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                                        className="premium-input"
                                        style={{
                                            width: '100%',
                                            padding: '0.75rem 1rem',
                                            borderRadius: '12px',
                                            backgroundColor: 'var(--bg-input)',
                                            color: 'var(--text-main)',
                                            border: '1px solid var(--border)',
                                            outline: 'none'
                                        }}
                                        placeholder="Contoh: Operasional"
                                    />
                                </div>
                                <div style={{ display: 'flex', gap: '1rem' }}>
                                    <div style={{ flex: 1 }}>
                                        <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Warna</label>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <input
                                                type="color"
                                                value={formData.color}
                                                onChange={(e) => setFormData({...formData, color: e.target.value})}
                                                style={{ width: '40px', height: '40px', padding: '2px', border: '1px solid var(--border)', borderRadius: '8px', cursor: 'pointer', backgroundColor: 'var(--bg-input)' }}
                                            />
                                            <input
                                                type="text"
                                                value={formData.color}
                                                onChange={(e) => setFormData({...formData, color: e.target.value})}
                                                className="premium-input"
                                                style={{
                                                    flex: 1,
                                                    padding: '0.5rem',
                                                    borderRadius: '8px',
                                                    backgroundColor: 'var(--bg-input)',
                                                    color: 'var(--text-main)',
                                                    border: '1px solid var(--border)',
                                                    textTransform: 'uppercase',
                                                    fontSize: '0.875rem'
                                                }}
                                            />
                                        </div>
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '500', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Icon</label>
                                        <CustomSelect
                                            value={formData.icon}
                                            onChange={(e) => setFormData({...formData, icon: e.target.value})}
                                            options={availableIcons.map(icon => ({ value: icon.value, label: icon.label }))}
                                            placeholder="Pilih Icon..."
                                            searchable={true}
                                        />
                                    </div>
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    className="btn-outline hover-bg"
                                    style={{
                                        padding: '0.75rem 1.5rem',
                                        borderRadius: '12px',
                                        fontWeight: '600',
                                        backgroundColor: 'transparent',
                                        border: '1px solid var(--border)',
                                        color: 'var(--text-main)',
                                        cursor: 'pointer'
                                    }}
                                    disabled={isSubmitting}
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    className="hover-scale"
                                    style={{
                                        padding: '0.75rem 1.5rem',
                                        borderRadius: '12px',
                                        fontWeight: '600',
                                        backgroundColor: 'var(--accent)',
                                        color: '#ffffff',
                                        border: 'none',
                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                        opacity: isSubmitting ? 0.7 : 1
                                    }}
                                    disabled={isSubmitting}
                                >
                                    <span>{isSubmitting ? 'Menyimpan...' : 'Simpan'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ExpenseCategories;
