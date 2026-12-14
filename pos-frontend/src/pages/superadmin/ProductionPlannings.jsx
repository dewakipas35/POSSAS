import React, { useState, useEffect, useRef } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import api from '../../api';
import toast from 'react-hot-toast';
import { Factory, Plus, CheckCircle, X, Trash2, Search, Calendar, Package, Layers, Calculator, AlertCircle, Info, Loader2, Clock, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import ConfirmModal from '../../components/ConfirmModal';
import { formatLocalDate } from '../../utils/date';

const ProductionPlannings = () => {
    const [productions, setProductions] = useState([]);
    const [products, setProducts] = useState([]);
    const [materials, setMaterials] = useState([]);
    const [loading, setLoading] = useState(true);
    const requestIdRef = useRef(0);
    const [showModal, setShowModal] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [confirmConfig, setConfirmConfig] = useState({
        isOpen: false,
        title: '',
        message: '',
        confirmText: '',
        cancelText: 'Batal',
        confirmVariant: 'danger',
        onConfirm: () => {},
        loading: false,
    });
    const [searchQuery, setSearchQuery] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    
    // Form state
    const [productId, setProductId] = useState('');
    const [quantityTarget, setQuantityTarget] = useState('');
    const [selectedMaterials, setSelectedMaterials] = useState([]);

    const fetchData = async (silent = false) => {
        if (startDate && endDate && startDate > endDate) return;
        const requestId = ++requestIdRef.current;
        if (!silent) setLoading(true);
        try {
            const params = {};
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;

            const [prodRes, productsRes, materialsRes] = await Promise.all([
                api.get('/production-plannings', { params }),
                api.get('/products'),
                api.get('/materials')
            ]);

            if (requestId !== requestIdRef.current) return;
            setProductions(prodRes.data?.data || prodRes.data || []);
            setProducts(productsRes.data?.data || productsRes.data || []);
            setMaterials(materialsRes.data?.data || materialsRes.data || []);
        } catch (error) {
            if (requestId !== requestIdRef.current) return;
            if (!silent) toast.error(error.response?.data?.message || 'Gagal memuat data produksi');
            console.error(error);
        } finally {
            if (requestId === requestIdRef.current) {
                setLoading(false);
            }
        }
    };

    useEffect(() => {
        if (startDate && endDate && startDate > endDate) {
            toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
            return;
        }
        fetchData();
    }, [startDate, endDate]);

    useAutoRefresh(fetchData, 15000);

    const handleOpenModal = () => {
        setIsSubmitting(false);
        setProductId('');
        setQuantityTarget('');
        setSelectedMaterials([{ material_id: '', quantity_used: '' }]);
        setShowModal(true);
    };

    const handleCloseModal = () => {
        if (isSubmitting) return;
        setShowModal(false);
        resetForm();
    };

    const handleComplete = (id) => {
        const prod = productions.find(p => p.id === id);
        const prodName = prod?.product?.name || `Produksi #${id}`;
        setConfirmConfig({
            isOpen: true,
            title: 'Selesaikan Produksi',
            message: (
                <span>
                    Apakah Anda yakin ingin menyelesaikan proses produksi <strong>{prodName}</strong>?
                    <br /><br />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        Bahan baku akan dipotong dari stok dan produk jadi akan ditambahkan ke persediaan.
                    </span>
                </span>
            ),
            confirmText: 'Ya, Selesaikan Produksi',
            cancelText: 'Batal',
            confirmVariant: 'success',
            onConfirm: async () => {
                setConfirmConfig(prev => ({ ...prev, loading: true }));
                try {
                    await api.post(`/production-plannings/${id}/complete`);
                    toast.success('Produksi berhasil diselesaikan');
                    setConfirmConfig(prev => ({ ...prev, isOpen: false, loading: false }));
                    fetchData();
                } catch (error) {
                    const errorMsg = error.response?.data?.message || 'Gagal menyelesaikan produksi';
                    toast.error(errorMsg);
                    console.error(error);
                    setConfirmConfig(prev => ({ ...prev, loading: false }));
                }
            }
        });
    };

    const handleDelete = (id) => {
        const prod = productions.find(p => p.id === id);
        const prodName = prod?.product?.name || `Produksi #${id}`;
        setConfirmConfig({
            isOpen: true,
            title: 'Batalkan Rencana Produksi',
            message: (
                <span>
                    Apakah Anda yakin ingin membatalkan rencana produksi <strong>{prodName}</strong>?
                    <br /><br />
                    <span style={{ fontSize: '0.85rem', color: 'var(--danger)' }}>
                        Data rencana ini akan dihapus permanen dari sistem.
                    </span>
                </span>
            ),
            confirmText: 'Ya, Batalkan Rencana',
            cancelText: 'Kembali',
            confirmVariant: 'danger',
            onConfirm: async () => {
                setConfirmConfig(prev => ({ ...prev, loading: true }));
                try {
                    await api.delete(`/production-plannings/${id}`);
                    toast.success('Rencana produksi berhasil dibatalkan');
                    setConfirmConfig(prev => ({ ...prev, isOpen: false, loading: false }));
                    fetchData();
                } catch (error) {
                    const errorMsg = error.response?.data?.message || 'Gagal membatalkan rencana produksi';
                    toast.error(errorMsg);
                    console.error(error);
                    setConfirmConfig(prev => ({ ...prev, loading: false }));
                }
            }
        });
    };

    const handleAddMaterialRow = () => {
        if (isSubmitting) return;
        setSelectedMaterials([...selectedMaterials, { material_id: '', quantity_used: '' }]);
    };

    const handleMaterialChange = (index, field, value) => {
        if (isSubmitting) return;
        if (field === 'material_id' && value !== '' && value !== null && value !== undefined) {
            const isDuplicate = selectedMaterials.some(
                (m, idx) => idx !== index && String(m.material_id) === String(value)
            );
            if (isDuplicate) {
                toast.error('Bahan baku ini sudah dipilih di baris lain! Ubah jumlah pada baris tersebut.');
                return;
            }
        }
        const updated = selectedMaterials.map((item) => ({ ...item }));
        updated[index][field] = value;
        setSelectedMaterials(updated);
    };

    const handleRemoveMaterialRow = (index) => {
        if (isSubmitting) return;
        if (selectedMaterials.length <= 1) return;
        const updated = [...selectedMaterials];
        updated.splice(index, 1);
        setSelectedMaterials(updated);
    };

    const calculateSummary = () => {
        let totalCost = 0;
        let hasError = false;

        selectedMaterials.forEach((item) => {
            if (item.material_id && item.quantity_used) {
                const mat = materials.find(m => m.id == item.material_id);
                if (mat) {
                    const qty = Number(item.quantity_used);
                    const cost = Number(mat.cost || 0);
                    totalCost += qty * cost;

                    if (qty > Number(mat.stock)) {
                        hasError = true;
                    }
                }
            }
        });

        const targetQty = Number(quantityTarget) || 0;
        const costPerUnit = targetQty > 0 ? totalCost / targetQty : 0;

        return { totalCost, costPerUnit, hasError };
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        
        if (isSubmitting) return;

        if (!productId || selectedMaterials.length === 0) {
            toast.error('Harap pilih produk target dan tambahkan minimal satu bahan baku');
            return;
        }

        const targetQtyNum = Number(quantityTarget);
        if (
            quantityTarget === '' ||
            !Number.isFinite(targetQtyNum) ||
            !Number.isInteger(targetQtyNum) ||
            targetQtyNum < 1 ||
            targetQtyNum > 1000000
        ) {
            toast.error('Jumlah target produksi harus berupa bilangan bulat antara 1 hingga 1.000.000');
            return;
        }

        // Validate material rows: no duplicates, quantity_used in 0.0001..1000000, and sufficient stock
        const seenMaterialIds = new Set();
        for (let i = 0; i < selectedMaterials.length; i++) {
            const m = selectedMaterials[i];
            if (!m.material_id) {
                toast.error(`Baris bahan ke-${i + 1}: Harap pilih bahan baku`);
                return;
            }
            const matKey = String(m.material_id);
            if (seenMaterialIds.has(matKey)) {
                toast.error(`Baris bahan ke-${i + 1}: Bahan baku duplikat tidak diperbolehkan`);
                return;
            }
            seenMaterialIds.add(matKey);

            const qtyUsed = Number(m.quantity_used);
            if (m.quantity_used === '' || !Number.isFinite(qtyUsed) || qtyUsed < 0.0001 || qtyUsed > 1000000) {
                toast.error(`Baris bahan ke-${i + 1}: Jumlah bahan baku harus antara 0,0001 hingga 1.000.000`);
                return;
            }
            const mat = materials.find(x => x.id == m.material_id);
            if (mat && qtyUsed > Number(mat.stock)) {
                toast.error(`Jumlah bahan ${mat.name} melebihi stok tersedia (${Number(mat.stock).toLocaleString('id-ID')} ${mat.unit || ''})`);
                return;
            }
        }

        setIsSubmitting(true);
        try {
            const payload = {
                product_id: productId,
                quantity_target: Number(quantityTarget),
                materials: selectedMaterials.map(m => ({
                    material_id: m.material_id,
                    quantity_used: Number(m.quantity_used)
                }))
            };
            await api.post('/production-plannings', payload);
            toast.success('Rencana produksi berhasil dibuat');
            setShowModal(false);
            resetForm();
            fetchData();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Gagal membuat rencana produksi');
            console.error(error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const resetForm = () => {
        setProductId('');
        setQuantityTarget('');
        setSelectedMaterials([]);
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR'
        }).format(amount || 0);
    };

    const formatDate = (dateString) => {
        if (!dateString) return '-';
        return new Date(dateString).toLocaleDateString('id-ID', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const filteredProductions = productions.filter(prod => {
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase();
        return (prod.product?.name || prod.target_product?.name || '')?.toLowerCase().includes(q) ||
            String(prod.id).includes(q) ||
            prod.status?.toLowerCase().includes(q);
    });

    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [showDateFilter, setShowDateFilter] = useState(false);
    const totalPages = Math.max(1, Math.ceil(filteredProductions.length / itemsPerPage));

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedData = filteredProductions.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    const summary = calculateSummary();

    return (
        <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
            <PageHeader
                title="Rencana Produksi"
                description="Kelola daftar produksi barang internal dan kebutuhan bahan baku."
                actions={
                    <button type="button" onClick={handleOpenModal} className="btn-primary">
                        <Plus size={16} />
                        <span>Buat Produksi Baru</span>
                    </button>
                }
            />

            <div className="dt-card">
                <div className="dt-toolbar">
                    <div className="dt-toolbar-left" style={{ flex: '1 1 300px' }}>
                        <div className="dt-search">
                            <span className="dt-search-icon"><Search size={14} /></span>
                            <input
                                type="text"
                                placeholder="Cari produk target, ID, status..."
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setCurrentPage(1);
                                }}
                            />
                        </div>
                    </div>

                    <div className="dt-toolbar-right">
                        {(searchQuery || startDate || endDate) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setStartDate('');
                                    setEndDate('');
                                    setShowDateFilter(false);
                                    setCurrentPage(1);
                                }}
                                className="dt-action-btn"
                                style={{ height: '32px' }}
                            >
                                <RotateCcw size={13} />
                                <span>Reset</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowDateFilter(!showDateFilter)}
                            className={`dt-action-btn ${startDate || endDate ? 'primary' : ''}`}
                            style={{ height: '32px' }}
                        >
                            <Calendar size={13} />
                            <span>{startDate && endDate ? `${startDate} s/d ${endDate}` : 'Periode'}</span>
                            {showDateFilter ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                    </div>
                </div>

                {showDateFilter && (
                    <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div style={{ flex: '1', minWidth: '170px', maxWidth: '220px' }}>
                                <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>Tanggal Mulai</label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                    <DatePicker
                                        selected={startDate ? new Date(`${startDate}T00:00:00`) : null}
                                        onChange={(date) => {
                                            const nextStart = date ? formatLocalDate(date) : '';
                                            if (nextStart && endDate && nextStart > endDate) {
                                                toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
                                                return;
                                            }
                                            setStartDate(nextStart);
                                            setCurrentPage(1);
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={id}
                                        isClearable
                                        placeholderText="Pilih tanggal mulai..."
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                    />
                                </div>
                            </div>

                            <div style={{ flex: '1', minWidth: '170px', maxWidth: '220px' }}>
                                <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>Tanggal Akhir</label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                    <DatePicker
                                        selected={endDate ? new Date(`${endDate}T00:00:00`) : null}
                                        onChange={(date) => {
                                            const nextEnd = date ? formatLocalDate(date) : '';
                                            if (startDate && nextEnd && startDate > nextEnd) {
                                                toast.error('Tanggal Akhir tidak boleh lebih awal dari Tanggal Mulai');
                                                return;
                                            }
                                            setEndDate(nextEnd);
                                            setCurrentPage(1);
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={id}
                                        isClearable
                                        placeholderText="Pilih tanggal akhir..."
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                    />
                                </div>
                            </div>
                        </div>

                        <div style={{ marginTop: '10px' }}>
                            <DateShortcutButtons
                                startDate={startDate}
                                endDate={endDate}
                                onSelectRange={(start, end) => {
                                    setStartDate(start);
                                    setEndDate(end);
                                    setCurrentPage(1);
                                }}
                            />
                        </div>
                    </div>
                )}

                <div className="dt-table-wrap">
                    <table className="dt-table">
                        <thead>
                            <tr>
                                <th style={{ width: '175px' }}>No / Tanggal</th>
                                <th>Produk Target</th>
                                <th className="dt-num" style={{ width: '140px' }}>Jumlah Target</th>
                                <th className="dt-num" style={{ width: '165px' }}>Total Biaya</th>
                                <th style={{ width: '130px' }}>Status</th>
                                <th className="text-right" style={{ width: '175px' }}>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <TableSkeleton rows={6} cols={6} />
                            ) : paginatedData.length === 0 ? (
                                <EmptyState
                                    icon={Factory}
                                    title="Tidak ada data produksi"
                                    description={searchQuery || startDate || endDate ? 'Tidak ada data produksi yang cocok dengan filter / pencarian.' : 'Buat rencana produksi baru untuk mulai memproduksi barang.'}
                                    colSpan={6}
                                />
                            ) : (
                                paginatedData.map((prod, index) => {
                                    const rowNumber = (currentPage - 1) * itemsPerPage + index + 1;
                                    const isCompleted = prod.status?.toLowerCase() === 'completed';
                                    const isDraft = prod.status?.toLowerCase() === 'draft';
                                    return (
                                        <tr key={prod.id}>
                                            <td>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                                    <span className="dt-code" style={{ width: 'fit-content' }}>No. {rowNumber}</span>
                                                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{formatDate(prod.created_at)}</span>
                                                </div>
                                            </td>
                                            <td>
                                                <div className="dt-cell-title">{prod.product?.name || prod.target_product?.name || '-'}</div>
                                            </td>
                                            <td className="dt-num">
                                                {Number(prod.quantity_target).toLocaleString('id-ID')} unit
                                            </td>
                                            <td className="dt-num">
                                                {formatCurrency(prod.total_cost)}
                                            </td>
                                            <td>
                                                <StatusBadge
                                                    variant={isCompleted ? 'success' : isDraft ? 'warning' : 'neutral'}
                                                    icon={isCompleted ? CheckCircle : Clock}
                                                    style={{ textTransform: 'capitalize' }}
                                                >
                                                    {prod.status}
                                                </StatusBadge>
                                            </td>
                                            <td style={{ textAlign: 'right' }}>
                                                <div className="dt-actions">
                                                    {isDraft ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleComplete(prod.id)}
                                                                title="Selesaikan Produksi"
                                                                className="dt-action-btn primary"
                                                            >
                                                                <CheckCircle size={13} />
                                                                <span>Selesai</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDelete(prod.id)}
                                                                title="Batal / Hapus Produksi"
                                                                className="dt-action-btn danger"
                                                            >
                                                                <X size={13} />
                                                                <span>Batal</span>
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>-</span>
                                                    )}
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
                    totalItems={filteredProductions.length}
                    itemsPerPage={itemsPerPage}
                    onPageChange={setCurrentPage}
                    onItemsPerPageChange={setItemsPerPage}
                    label="rencana produksi"
                />
            </div>

            {/* Modal */}
            {showModal && (
                <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1050 }}>
                    <div className="modal-content ui-card animate-slide-up custom-scrollbar" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '820px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', borderRadius: '14px', position: 'relative' }}>
                        
                        {/* Header */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '1.25rem', marginBottom: '1.5rem', borderBottom: '1px solid var(--border-color)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.12)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Factory size={24} />
                                </div>
                                <div>
                                    <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-main)' }}>Buat Rencana Produksi</h2>
                                    <p style={{ margin: '2px 0 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Tentukan produk target dan estimasi kebutuhan bahan baku.</p>
                                </div>
                            </div>
                            <button 
                                type="button"
                                disabled={isSubmitting}
                                onClick={handleCloseModal}
                                style={{ background: 'var(--bg-hover)', border: 'none', color: 'var(--text-muted)', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.5 : 1, width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                            {/* Section 1: Target Produk */}
                            <div style={{ background: 'var(--bg-panel)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1rem' }}>
                                    <Package size={18} style={{ color: 'var(--accent)' }} />
                                    <span style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--text-main)' }}>1. Informasi Hasil Produksi</span>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '1.25rem' }}>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-secondary)' }}>
                                            Target Produk <span style={{ color: 'var(--danger)' }}>*</span>
                                        </label>
                                        <CustomSelect 
                                            value={productId}
                                            onChange={(e) => setProductId(e.target.value)}
                                            options={products.map(p => ({ value: p.id, label: p.name }))}
                                            placeholder="Pilih Produk Target..."
                                            disabled={isSubmitting}
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-secondary)' }}>
                                            Jumlah Target (Unit) <span style={{ color: 'var(--danger)' }}>*</span>
                                        </label>
                                        <input 
                                            type="number"
                                            className="premium-input"
                                            value={quantityTarget}
                                            onChange={(e) => setQuantityTarget(e.target.value)}
                                            disabled={isSubmitting}
                                            required
                                            min="1"
                                            max="1000000"
                                            step="1"
                                            placeholder="Contoh: 100"
                                            style={{ width: '100%', height: '42px' }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Section 2: Bahan Baku */}
                            <div style={{ background: 'var(--bg-panel)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Layers size={18} style={{ color: 'var(--accent)' }} />
                                        <span style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--text-main)' }}>2. Bahan Baku Digunakan</span>
                                        <span style={{ background: 'rgba(59, 130, 246, 0.1)', color: 'var(--accent)', fontSize: '0.75rem', fontWeight: '700', padding: '2px 8px', borderRadius: '12px' }}>
                                            {selectedMaterials.length} Bahan
                                        </span>
                                    </div>
                                    <button 
                                        type="button"
                                        disabled={isSubmitting}
                                        onClick={handleAddMaterialRow}
                                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.45rem 0.85rem', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.1)', color: 'var(--accent)', border: '1px solid rgba(59, 130, 246, 0.2)', fontWeight: '700', fontSize: '0.85rem', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.6 : 1, transition: 'all 0.2s' }}
                                    >
                                        <Plus size={16} /> Tambah Bahan
                                    </button>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                                    {selectedMaterials.map((item, index) => {
                                        const selectedMat = materials.find(m => m.id == item.material_id);
                                        const qtyUsed = Number(item.quantity_used) || 0;
                                        const stock = selectedMat ? Number(selectedMat.stock) : 0;
                                        const isStockExceeded = selectedMat && qtyUsed > stock;
                                        const subtotalCost = selectedMat ? qtyUsed * Number(selectedMat.cost || 0) : 0;

                                        return (
                                            <div key={index} style={{
                                                padding: '0.85rem 1rem',
                                                borderRadius: '14px',
                                                background: isStockExceeded ? 'rgba(239, 68, 68, 0.05)' : 'var(--bg-main)',
                                                border: isStockExceeded ? '1.5px solid rgba(239, 68, 68, 0.35)' : '1px solid var(--border-color)',
                                                transition: 'all 0.2s'
                                            }}>
                                                <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-start' }}>
                                                    <div style={{ flex: 2 }}>
                                                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                                            NAMA BAHAN BAKU #{index + 1}
                                                        </label>
                                                        <CustomSelect 
                                                            value={item.material_id}
                                                            onChange={(e) => handleMaterialChange(index, 'material_id', e.target.value)}
                                                            options={materials.map(m => ({ 
                                                                value: m.id, 
                                                                label: m.name,
                                                                sublabel: `Stok: ${Number(m.stock).toLocaleString('id-ID')} ${m.unit || ''} • Rp ${Number(m.cost || 0).toLocaleString('id-ID')}/${m.unit || 'unit'}`
                                                            }))}
                                                            placeholder="Pilih Bahan Baku..."
                                                            disabled={isSubmitting}
                                                            required
                                                        />
                                                    </div>

                                                    <div style={{ flex: 1.2 }}>
                                                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                                            JUMLAH (QTY)
                                                        </label>
                                                        <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                                                            <input 
                                                                type="number"
                                                                className="premium-input"
                                                                placeholder="0.0001"
                                                                value={item.quantity_used}
                                                                onChange={(e) => handleMaterialChange(index, 'quantity_used', e.target.value)}
                                                                disabled={isSubmitting}
                                                                required
                                                                min="0.0001"
                                                                max="1000000"
                                                                step="any"
                                                                style={{ width: '100%', height: '42px', paddingRight: selectedMat?.unit ? '60px' : '12px' }}
                                                            />
                                                            {selectedMat?.unit && (
                                                                <span style={{ position: 'absolute', right: '8px', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', background: 'var(--bg-panel)', padding: '2px 8px', borderRadius: '6px', border: '1px solid var(--border-color)', pointerEvents: 'none' }}>
                                                                    {selectedMat.unit}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div style={{ marginTop: '21px' }}>
                                                        <button 
                                                            type="button"
                                                            onClick={() => handleRemoveMaterialRow(index)}
                                                            disabled={isSubmitting || (selectedMaterials.length === 1 && index === 0)}
                                                            title={selectedMaterials.length === 1 ? "Minimal 1 bahan baku" : "Hapus bahan"}
                                                            style={{ 
                                                                height: '42px', 
                                                                width: '42px', 
                                                                display: 'flex', 
                                                                alignItems: 'center', 
                                                                justifyContent: 'center', 
                                                                background: (isSubmitting || (selectedMaterials.length === 1 && index === 0)) ? 'var(--bg-hover)' : 'rgba(239, 68, 68, 0.1)', 
                                                                color: (isSubmitting || (selectedMaterials.length === 1 && index === 0)) ? 'var(--text-muted)' : 'var(--danger)', 
                                                                border: 'none', 
                                                                borderRadius: '10px', 
                                                                cursor: (isSubmitting || (selectedMaterials.length === 1 && index === 0)) ? 'not-allowed' : 'pointer',
                                                                opacity: (isSubmitting || (selectedMaterials.length === 1 && index === 0)) ? 0.5 : 1
                                                            }}
                                                        >
                                                            <Trash2 size={18} />
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Stock & Cost Information Footer */}
                                                {selectedMat && (
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', paddingTop: '6px', borderTop: '1px dashed var(--border-color)', fontSize: '0.78rem' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                            <span style={{ color: 'var(--text-muted)' }}>Stok Tersedia:</span>
                                                            <span style={{ 
                                                                fontWeight: '700', 
                                                                color: isStockExceeded ? 'var(--danger)' : stock > 0 ? 'var(--success, #10b981)' : 'var(--warning, #f59e0b)' 
                                                            }}>
                                                                {stock.toLocaleString('id-ID')} {selectedMat.unit || ''}
                                                            </span>
                                                            {isStockExceeded && (
                                                                <span style={{ color: 'var(--danger)', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '3px', marginLeft: '6px' }}>
                                                                    <AlertCircle size={13} /> Stok Kurang!
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div>
                                                            <span style={{ color: 'var(--text-muted)' }}>Subtotal Biaya: </span>
                                                            <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                                                                {formatCurrency(subtotalCost)}
                                                            </span>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Section 3: Live Financial Summary */}
                            {selectedMaterials.some(m => m.material_id && m.quantity_used) && (
                                <div style={{
                                    background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(99, 102, 241, 0.08) 100%)',
                                    borderRadius: '16px',
                                    padding: '1.25rem',
                                    border: '1px solid rgba(59, 130, 246, 0.2)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: '1rem'
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--accent)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <Calculator size={20} />
                                        </div>
                                        <div>
                                            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                                Estimasi Total Biaya Produksi
                                            </div>
                                            <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--accent)' }}>
                                                {formatCurrency(summary.totalCost)}
                                            </div>
                                        </div>
                                    </div>

                                    {Number(quantityTarget) > 0 && (
                                        <div style={{ textAlign: 'right', paddingLeft: '1rem', borderLeft: '1px solid rgba(59, 130, 246, 0.2)' }}>
                                            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                                Estimasi HPP per Unit ({Number(quantityTarget).toLocaleString('id-ID')} unit)
                                            </div>
                                            <div style={{ fontSize: '1.1rem', fontWeight: '700', color: 'var(--text-main)' }}>
                                                {formatCurrency(summary.costPerUnit)} <span style={{ fontSize: '0.8rem', fontWeight: 'normal', color: 'var(--text-muted)' }}>/ unit</span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Action Buttons */}
                            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                                <button 
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={handleCloseModal}
                                    className="btn-outline"
                                    style={{ 
                                        flex: 1, 
                                        padding: '0.85rem', 
                                        borderRadius: '12px', 
                                        fontWeight: '700', 
                                        fontSize: '0.95rem',
                                        cursor: isSubmitting ? 'not-allowed' : 'pointer',
                                        opacity: isSubmitting ? 0.6 : 1
                                    }}
                                >
                                    Batal
                                </button>
                                <button 
                                    type="submit"
                                    disabled={isSubmitting || summary.hasError}
                                    style={{ 
                                        flex: 2, 
                                        background: (isSubmitting || summary.hasError) ? 'var(--text-muted)' : 'var(--accent)', 
                                        color: 'white', 
                                        border: 'none', 
                                        padding: '0.85rem', 
                                        borderRadius: '12px', 
                                        fontWeight: '700', 
                                        fontSize: '0.95rem',
                                        cursor: (isSubmitting || summary.hasError) ? 'not-allowed' : 'pointer', 
                                        transition: 'all 0.2s', 
                                        boxShadow: (isSubmitting || summary.hasError) ? 'none' : '0 4px 14px rgba(59, 130, 246, 0.35)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '8px',
                                        opacity: isSubmitting ? 0.8 : 1
                                    }}
                                >
                                    {isSubmitting ? (
                                        <>
                                            <Loader2 size={18} className="animate-spin" />
                                            <span>Menyimpan Rencana...</span>
                                        </>
                                    ) : (
                                        <>
                                            <CheckCircle size={18} />
                                            <span>Simpan Rencana Produksi</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <ConfirmModal
                isOpen={confirmConfig.isOpen}
                title={confirmConfig.title}
                message={confirmConfig.message}
                confirmText={confirmConfig.confirmText}
                cancelText={confirmConfig.cancelText}
                confirmVariant={confirmConfig.confirmVariant}
                onConfirm={confirmConfig.onConfirm}
                onCancel={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
                loading={confirmConfig.loading}
            />
        </div>
    );
};

export default ProductionPlannings;
