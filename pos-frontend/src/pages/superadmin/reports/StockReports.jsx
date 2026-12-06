import React, { useState, useEffect } from 'react';
import { Package, ArrowDownToLine, Layers, Search, Calendar, Box } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id as localeId } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';
import Pagination from '../../../components/Pagination';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../../components/ui/DataTableUI';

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

    const getStockVariant = (stock) => {
        if (stock > 10) return 'success';
        if (stock > 0) return 'warning';
        return 'danger';
    };

    return (
        <div className="animate-fade-in" style={{ color: 'var(--text-main)' }}>
            <PageHeader
                title="Laporan Stok"
                description="Pantau ketersediaan bahan baku, produk jadi, dan histori barang masuk."
                actions={
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            onClick={() => setActiveTab('summary')}
                            className={`dt-action-btn ${activeTab === 'summary' ? 'primary' : ''}`}
                            style={{ height: '34px', padding: '0 12px' }}
                        >
                            <Package size={14} />
                            <span>Ringkasan Stok</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('inflow')}
                            className={`dt-action-btn ${activeTab === 'inflow' ? 'primary' : ''}`}
                            style={{ height: '34px', padding: '0 12px' }}
                        >
                            <ArrowDownToLine size={14} />
                            <span>Barang Masuk</span>
                        </button>
                    </div>
                }
            />

            {/* Tab 1: Ringkasan Stok */}
            {activeTab === 'summary' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {/* Table 1: Bahan Baku */}
                    <div className="dt-card">
                        <div className="dt-toolbar">
                            <div className="dt-toolbar-left">
                                <Layers size={16} style={{ color: 'var(--accent)' }} />
                                <h2 className="section-title">Bahan Baku</h2>
                                <StatusBadge variant="neutral" size="sm">
                                    {filteredMaterials.length} Item
                                </StatusBadge>
                            </div>
                            <div className="dt-toolbar-right" style={{ flex: '1 1 220px', justifyContent: 'flex-end' }}>
                                <div className="dt-search">
                                    <span className="dt-search-icon"><Search size={14} /></span>
                                    <input
                                        type="text"
                                        placeholder="Cari bahan baku, SKU..."
                                        value={searchMaterial}
                                        onChange={(e) => {
                                            setSearchMaterial(e.target.value);
                                            setMaterialsPage(1);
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
                                        <th style={{ width: '150px' }}>SKU</th>
                                        <th className="dt-num" style={{ width: '165px' }}>Stok Saat Ini</th>
                                        <th className="dt-num" style={{ width: '175px' }}>Nilai (Estimasi)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingSummary ? (
                                        <TableSkeleton rows={6} cols={4} />
                                    ) : paginatedMaterials.length > 0 ? (
                                        paginatedMaterials.map((item, idx) => (
                                            <tr key={item.id || idx}>
                                                <td className="dt-cell-title">{item.name}</td>
                                                <td>
                                                    <span className="dt-code">{item.sku || '-'}</span>
                                                </td>
                                                <td className="dt-num">
                                                    <StatusBadge variant={getStockVariant(item.stock)} dot>
                                                        {formatStock(item.stock)} {item.unit}
                                                    </StatusBadge>
                                                </td>
                                                <td className="dt-num">
                                                    {formatCurrency((item.cost || item.cost_price || 0) * (item.stock || 0))}
                                                </td>
                                            </tr>
                                        ))
                                    ) : (
                                        <EmptyState
                                            icon={Box}
                                            colSpan={4}
                                            title="Tidak ada data bahan baku"
                                            description="Tidak ada bahan baku yang cocok dengan pencarian Anda."
                                        />
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <Pagination
                            position="bottom"
                            currentPage={materialsPage}
                            totalItems={filteredMaterials.length}
                            itemsPerPage={itemsPerPage}
                            onPageChange={setMaterialsPage}
                            onItemsPerPageChange={setItemsPerPage}
                            label="bahan baku"
                        />
                    </div>

                    {/* Table 2: Produk Jadi */}
                    <div className="dt-card">
                        <div className="dt-toolbar">
                            <div className="dt-toolbar-left">
                                <Package size={16} style={{ color: 'var(--accent)' }} />
                                <h2 className="section-title">Produk Jadi</h2>
                                <StatusBadge variant="neutral" size="sm">
                                    {filteredProducts.length} Item
                                </StatusBadge>
                            </div>
                            <div className="dt-toolbar-right" style={{ flex: '1 1 220px', justifyContent: 'flex-end' }}>
                                <div className="dt-search">
                                    <span className="dt-search-icon"><Search size={14} /></span>
                                    <input
                                        type="text"
                                        placeholder="Cari nama produk, kategori..."
                                        value={searchProduct}
                                        onChange={(e) => {
                                            setSearchProduct(e.target.value);
                                            setProductsPage(1);
                                        }}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="dt-table-wrap">
                            <table className="dt-table">
                                <thead>
                                    <tr>
                                        <th>Nama Produk</th>
                                        <th style={{ width: '175px' }}>Kategori</th>
                                        <th className="dt-num" style={{ width: '165px' }}>Stok Saat Ini</th>
                                        <th className="dt-num" style={{ width: '175px' }}>Harga Jual</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingSummary ? (
                                        <TableSkeleton rows={6} cols={4} />
                                    ) : paginatedProducts.length > 0 ? (
                                        paginatedProducts.map((item, idx) => (
                                            <tr key={item.id || idx}>
                                                <td className="dt-cell-title">{item.name}</td>
                                                <td>
                                                    <StatusBadge variant="neutral">
                                                        {item.category?.name || '-'}
                                                    </StatusBadge>
                                                </td>
                                                <td className="dt-num">
                                                    <StatusBadge variant={getStockVariant(item.stock)} dot>
                                                        {formatStock(item.stock)} unit
                                                    </StatusBadge>
                                                </td>
                                                <td className="dt-num">
                                                    {formatCurrency(item.price)}
                                                </td>
                                            </tr>
                                        ))
                                    ) : (
                                        <EmptyState
                                            icon={Package}
                                            colSpan={4}
                                            title="Tidak ada data produk jadi"
                                            description="Tidak ada produk jadi yang cocok dengan pencarian Anda."
                                        />
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <Pagination
                            position="bottom"
                            currentPage={productsPage}
                            totalItems={filteredProducts.length}
                            itemsPerPage={itemsPerPage}
                            onPageChange={setProductsPage}
                            onItemsPerPageChange={setItemsPerPage}
                            label="produk jadi"
                        />
                    </div>
                </div>
            )}

            {/* Tab 2: Barang Masuk */}
            {activeTab === 'inflow' && (
                <div className="dt-card" style={{ overflow: 'visible' }}>
                    <div className="dt-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', borderRadius: '12px 12px 0 0' }}>
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div style={{ minWidth: '170px' }}>
                                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Tanggal Mulai
                                </label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                    <DatePicker
                                        selected={startDate ? new Date(startDate) : null}
                                        onChange={(date) => {
                                            if (date) {
                                                const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                                setStartDate(localDate);
                                                setInflowsPage(1);
                                            }
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={localeId}
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                    />
                                </div>
                            </div>

                            <div style={{ minWidth: '170px' }}>
                                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Tanggal Akhir
                                </label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                    <DatePicker
                                        selected={endDate ? new Date(endDate) : null}
                                        onChange={(date) => {
                                            if (date) {
                                                const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                                setEndDate(localDate);
                                                setInflowsPage(1);
                                            }
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={localeId}
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                    />
                                </div>
                            </div>

                            <div style={{ flex: '1 1 220px', maxWidth: '340px' }}>
                                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Cari Barang / Keterangan
                                </label>
                                <div className="dt-search" style={{ maxWidth: '100%', width: '100%' }}>
                                    <span className="dt-search-icon"><Search size={14} /></span>
                                    <input
                                        type="text"
                                        placeholder="Cari produk atau catatan..."
                                        value={searchInflow}
                                        onChange={(e) => {
                                            setSearchInflow(e.target.value);
                                            setInflowsPage(1);
                                        }}
                                        style={{ height: '38px', minHeight: '38px' }}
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
                                setInflowsPage(1);
                            }}
                        />
                    </div>

                    <div className="dt-table-wrap">
                        <table className="dt-table">
                            <thead>
                                <tr>
                                    <th style={{ width: '165px' }}>Tanggal</th>
                                    <th>Produk</th>
                                    <th className="dt-num" style={{ width: '150px' }}>Jumlah Masuk</th>
                                    <th>Keterangan</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loadingInflow ? (
                                    <TableSkeleton rows={6} cols={4} />
                                ) : paginatedInflows.length > 0 ? (
                                    paginatedInflows.map((item, idx) => (
                                        <tr key={item.id || idx}>
                                            <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                                                {formatDateTime(item.created_at || item.date)}
                                            </td>
                                            <td className="dt-cell-title">
                                                {item.product?.name || item.product_name || '-'}
                                            </td>
                                            <td className="dt-num">
                                                <StatusBadge variant="success" icon={ArrowDownToLine}>
                                                    +{formatStock(item.quantity)}
                                                </StatusBadge>
                                            </td>
                                            <td style={{ color: 'var(--text-muted)' }}>
                                                {item.notes || item.description || '-'}
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <EmptyState
                                        icon={ArrowDownToLine}
                                        colSpan={4}
                                        title="Tidak ada data barang masuk"
                                        description={
                                            searchInflow
                                                ? 'Tidak ada riwayat barang masuk yang cocok dengan pencarian Anda.'
                                                : 'Tidak ada data barang masuk untuk periode tanggal yang dipilih.'
                                        }
                                    />
                                )}
                            </tbody>
                        </table>
                    </div>

                    <Pagination
                        position="bottom"
                        currentPage={inflowsPage}
                        totalItems={filteredInflows.length}
                        itemsPerPage={itemsPerPage}
                        onPageChange={setInflowsPage}
                        onItemsPerPageChange={setItemsPerPage}
                        label="riwayat masuk"
                    />
                </div>
            )}
        </div>
    );
};

export default StockReports;
