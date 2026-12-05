import React, { useState, useEffect } from 'react';
import { Package, ArrowDownToLine, Layers, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id as localeId } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';
import Pagination from '../../../components/Pagination';

const StockReports = () => {
    const [activeTab, setActiveTab] = useState('summary'); // 'summary' or 'inflow'
    const [searchMaterial, setSearchMaterial] = useState('');
    const [searchProduct, setSearchProduct] = useState('');
    const [searchInflow, setSearchInflow] = useState('');
    
    // Summary State
    const [materials, setMaterials] = useState([]);
    const [products, setProducts] = useState([]);
    const [loadingSummary, setLoadingSummary] = useState(false);
    const [materialsPage, setMaterialsPage] = useState(1);
    const [productsPage, setProductsPage] = useState(1);

    // Inflow State
    const [inflows, setInflows] = useState([]);
    const [loadingInflow, setLoadingInflow] = useState(false);
    const [inflowsPage, setInflowsPage] = useState(1);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    const [itemsPerPage, setItemsPerPage] = useState(10);

    useEffect(() => {
        const today = new Date();
        const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
        
        setStartDate(firstDay.toISOString().split('T')[0]);
        setEndDate(today.toISOString().split('T')[0]);
    }, []);

    useEffect(() => {
        if (activeTab === 'summary') {
            fetchStockSummary();
        } else if (activeTab === 'inflow' && startDate && endDate) {
            fetchInflows();
        }
    }, [activeTab, startDate, endDate]);

    const fetchStockSummary = async (silent = false) => {
        if (!silent) setLoadingSummary(true);
        try {
            const response = await api.get('/reports/stock-summary');
            const data = response.data?.data || response.data;
            setMaterials(data.materials?.data || data.materials || []);
            setProducts(data.products?.data || data.products || []);
        } catch (error) {
            console.error('Error fetching stock summary:', error);
            toast.error('Gagal memuat ringkasan stok');
        } finally {
            if (!silent) setLoadingSummary(false);
        }
    };

    useAutoRefresh(fetchStockSummary, 15000);

    const fetchInflows = async (silent = false) => {
        if (!silent) setLoadingInflow(true);
        try {
            const params = {};
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;
            
            const response = await api.get('/reports/finished-goods-inflow', { params });
            const data = response.data?.data || response.data || [];
            setInflows(Array.isArray(data) ? data : (data.data || []));
        } catch (error) {
            console.error('Error fetching inflows:', error);
            toast.error('Gagal memuat histori barang masuk');
        } finally {
            if (!silent) setLoadingInflow(false);
        }
    };

    const formatStock = (val) => {
        const num = parseFloat(val) || 0;
        return num.toLocaleString('id-ID', { maximumFractionDigits: 4 });
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(amount || 0);
    };

    const formatDateTime = (dateString) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return dateString;
        return new Intl.DateTimeFormat('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }).format(date);
    };

    useEffect(() => {
        setMaterialsPage(1);
    }, [searchMaterial]);

    useEffect(() => {
        setProductsPage(1);
    }, [searchProduct]);

    useEffect(() => {
        setInflowsPage(1);
    }, [searchInflow, startDate, endDate]);

    const filteredMaterials = materials.filter(item => 
        item.name?.toLowerCase().includes(searchMaterial.toLowerCase()) || 
        item.sku?.toLowerCase().includes(searchMaterial.toLowerCase())
    );

    const filteredProducts = products.filter(item => 
        item.name?.toLowerCase().includes(searchProduct.toLowerCase()) || 
        item.category?.name?.toLowerCase().includes(searchProduct.toLowerCase())
    );

    const filteredInflows = inflows.filter(item => 
        (item.product?.name || item.product_name || '')?.toLowerCase().includes(searchInflow.toLowerCase()) ||
        (item.notes || item.description || '')?.toLowerCase().includes(searchInflow.toLowerCase()) ||
        (item.reference_id || '')?.toLowerCase().includes(searchInflow.toLowerCase())
    );

    const paginatedMaterials = filteredMaterials.slice((materialsPage - 1) * itemsPerPage, materialsPage * itemsPerPage);
    const paginatedProducts = filteredProducts.slice((productsPage - 1) * itemsPerPage, productsPage * itemsPerPage);
    const paginatedInflows = filteredInflows.slice((inflowsPage - 1) * itemsPerPage, inflowsPage * itemsPerPage);

    return (
        <div style={{ padding: '24px', backgroundColor: 'var(--bg-app)', minHeight: '100vh', color: 'var(--text-main)' }}>
            <div style={{ marginBottom: '24px' }}>
                <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: '0 0 8px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Layers size={28} color="var(--accent)" />
                    Laporan Stok
                </h1>
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>Pantau ketersediaan bahan baku dan produk jadi.</p>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: '16px', marginBottom: '24px', borderBottom: '1px solid var(--border)' }}>
                <button 
                    onClick={() => setActiveTab('summary')}
                    style={{ 
                        padding: '12px 24px', 
                        backgroundColor: 'transparent', 
                        border: 'none', 
                        borderBottom: activeTab === 'summary' ? '3px solid var(--accent)' : '3px solid transparent',
                        color: activeTab === 'summary' ? 'var(--accent)' : 'var(--text-muted)',
                        fontWeight: '600',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                    }}
                >
                    <Package size={18} />
                    Ringkasan Stok
                </button>
                <button 
                    onClick={() => setActiveTab('inflow')}
                    style={{ 
                        padding: '12px 24px', 
                        backgroundColor: 'transparent', 
                        border: 'none', 
                        borderBottom: activeTab === 'inflow' ? '3px solid var(--accent)' : '3px solid transparent',
                        color: activeTab === 'inflow' ? 'var(--accent)' : 'var(--text-muted)',
                        fontWeight: '600',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                    }}
                >
                    <ArrowDownToLine size={18} />
                    Barang Masuk
                </button>
            </div>

            {/* Tab 1: Ringkasan Stok */}
            {activeTab === 'summary' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                    <div className="table-card">
                        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', backgroundColor: 'var(--bg-hover)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-main)' }}>Bahan Baku</h2>
                            <div style={{ position: 'relative', width: '100%', maxWidth: '320px' }}>
                                <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                <input 
                                    type="text"
                                    placeholder="Cari bahan baku, SKU..."
                                    value={searchMaterial}
                                    onChange={(e) => setSearchMaterial(e.target.value)}
                                    className="premium-input"
                                    style={{ paddingLeft: '36px', width: '100%', height: '36px', fontSize: '13px' }}
                                />
                            </div>
                        </div>
                        <Pagination 
                            position="top"
                            currentPage={materialsPage} 
                            totalItems={filteredMaterials.length} 
                            itemsPerPage={itemsPerPage} 
                            onPageChange={setMaterialsPage} 
                            onItemsPerPageChange={setItemsPerPage}
                            label="bahan baku"
                        />
                        {loadingSummary ? (
                            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat data...</div>
                        ) : (
                            <div className="table-responsive">
                                <table className="modern-table">
                                    <thead>
                                        <tr>
                                            <th>Nama Bahan</th>
                                            <th>SKU</th>
                                            <th style={{ textAlign: 'right' }}>Stok Saat Ini</th>
                                            <th style={{ textAlign: 'right' }}>Nilai (Estimasi)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedMaterials.length > 0 ? paginatedMaterials.map((item, idx) => (
                                            <tr key={idx}>
                                                <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{item.name}</td>
                                                <td style={{ color: 'var(--text-muted)' }}>{item.sku || '-'}</td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <span className={`badge ${item.stock > 10 ? 'badge-success' : item.stock > 0 ? 'badge-warning' : 'badge-danger'}`}>
                                                        {formatStock(item.stock)} {item.unit}
                                                    </span>
                                                </td>
                                                <td style={{ textAlign: 'right', fontWeight: '700', color: 'var(--text-main)' }}>{formatCurrency((item.cost || item.cost_price || 0) * (item.stock || 0))}</td>
                                            </tr>
                                        )) : (
                                            <tr><td colSpan="4" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Tidak ada data bahan baku yang cocok</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <Pagination 
                            position="bottom"
                            currentPage={materialsPage} 
                            totalItems={filteredMaterials.length} 
                            itemsPerPage={itemsPerPage} 
                            onPageChange={setMaterialsPage} 
                        />
                    </div>

                    <div className="table-card">
                        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', backgroundColor: 'var(--bg-hover)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-main)' }}>Produk Jadi</h2>
                            <div style={{ position: 'relative', width: '100%', maxWidth: '320px' }}>
                                <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                <input 
                                    type="text"
                                    placeholder="Cari nama produk, kategori..."
                                    value={searchProduct}
                                    onChange={(e) => setSearchProduct(e.target.value)}
                                    className="premium-input"
                                    style={{ paddingLeft: '36px', width: '100%', height: '36px', fontSize: '13px' }}
                                />
                            </div>
                        </div>
                        <Pagination 
                            position="top"
                            currentPage={productsPage} 
                            totalItems={filteredProducts.length} 
                            itemsPerPage={itemsPerPage} 
                            onPageChange={setProductsPage} 
                            onItemsPerPageChange={setItemsPerPage}
                            label="produk jadi"
                        />
                        {loadingSummary ? (
                            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat data...</div>
                        ) : (
                            <div className="table-responsive">
                                <table className="modern-table">
                                    <thead>
                                        <tr>
                                            <th>Nama Produk</th>
                                            <th>Kategori</th>
                                            <th style={{ textAlign: 'right' }}>Stok Saat Ini</th>
                                            <th style={{ textAlign: 'right' }}>Harga Jual</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedProducts.length > 0 ? paginatedProducts.map((item, idx) => (
                                            <tr key={idx}>
                                                <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{item.name}</td>
                                                <td>
                                                    <span className="badge badge-neutral">{item.category?.name || '-'}</span>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <span className={`badge ${item.stock > 10 ? 'badge-success' : item.stock > 0 ? 'badge-warning' : 'badge-danger'}`}>
                                                        {formatStock(item.stock)} unit
                                                    </span>
                                                </td>
                                                <td style={{ textAlign: 'right', fontWeight: '700', color: 'var(--text-main)' }}>{formatCurrency(item.price)}</td>
                                            </tr>
                                        )) : (
                                            <tr><td colSpan="4" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Tidak ada data produk jadi yang cocok</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <Pagination 
                            position="bottom"
                            currentPage={productsPage} 
                            totalItems={filteredProducts.length} 
                            itemsPerPage={itemsPerPage} 
                            onPageChange={setProductsPage} 
                        />
                    </div>
                </div>
            )}

            {/* Tab 2: Barang Masuk */}
            {activeTab === 'inflow' && (
                <div>
                    <div className="glass" style={{ backgroundColor: 'var(--bg-panel)', borderRadius: 'var(--radius-lg)', padding: '24px', boxShadow: 'var(--shadow-md)', marginBottom: '24px', position: 'relative', zIndex: 50 }}>
                        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <label style={{ fontSize: '14px', fontWeight: '500' }}>Tanggal Mulai</label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <DatePicker
                                        selected={startDate ? new Date(startDate) : null}
                                        onChange={(date) => {
                                             if (date) {
                                                const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                                setStartDate(localDate);
                                            }
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={localeId}
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                        style={{ padding: '10px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-input)', width: '100%' }}
                                    />
                                </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <label style={{ fontSize: '14px', fontWeight: '500' }}>Tanggal Akhir</label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <DatePicker
                                        selected={endDate ? new Date(endDate) : null}
                                        onChange={(date) => {
                                            if (date) {
                                                const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                                setEndDate(localDate);
                                            }
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={localeId}
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                        style={{ padding: '10px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-input)', width: '100%' }}
                                    />
                                </div>
                            </div>
                            <div style={{ flex: '1', minWidth: '220px' }}>
                                <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>Cari Barang / Keterangan</label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                    <input 
                                        type="text"
                                        placeholder="Cari produk atau catatan..."
                                        value={searchInflow}
                                        onChange={(e) => setSearchInflow(e.target.value)}
                                        className="premium-input"
                                        style={{ paddingLeft: '40px', width: '100%', height: '42px' }}
                                    />
                                </div>
                            </div>
                        </div>

                        <DateShortcutButtons 
                            startDate={startDate} 
                            endDate={endDate} 
                            onSelectRange={(start, end) => {
                                setStartDate(start);
                                setEndDate(end);
                            }} 
                        />
                    </div>

                    <div className="table-card">
                        <Pagination 
                            position="top"
                            currentPage={inflowsPage} 
                            totalItems={filteredInflows.length} 
                            itemsPerPage={itemsPerPage} 
                            onPageChange={setInflowsPage} 
                            onItemsPerPageChange={setItemsPerPage}
                            label="riwayat masuk"
                        />
                        {loadingInflow ? (
                            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat data...</div>
                        ) : (
                            <div className="table-responsive">
                                <table className="modern-table">
                                    <thead>
                                        <tr>
                                            <th>Tanggal</th>
                                            <th>Produk</th>
                                            <th style={{ textAlign: 'right' }}>Jumlah Masuk</th>
                                            <th>Keterangan</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedInflows.length > 0 ? paginatedInflows.map((item, idx) => (
                                            <tr key={idx}>
                                                <td style={{ color: 'var(--text-muted)', fontSize: '13px' }}>{formatDateTime(item.created_at || item.date)}</td>
                                                <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{item.product?.name || item.product_name || '-'}</td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <span className="badge badge-success">+{formatStock(item.quantity)}</span>
                                                </td>
                                                <td style={{ color: 'var(--text-muted)' }}>{item.notes || item.description || '-'}</td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan="4" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                    {searchInflow ? 'Tidak ada data yang cocok dengan pencarian.' : 'Tidak ada data barang masuk untuk periode ini.'}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <Pagination 
                            position="bottom"
                            currentPage={inflowsPage} 
                            totalItems={filteredInflows.length} 
                            itemsPerPage={itemsPerPage} 
                            onPageChange={setInflowsPage} 
                        />
                    </div>
                </div>
            )}
        </div>
    );
};

export default StockReports;
