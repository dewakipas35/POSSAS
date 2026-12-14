import React, { useState, useEffect, useRef } from 'react';
import { Calendar, FileText, Search, ArrowUpCircle, ArrowDownCircle, Printer, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';
import Pagination from '../../../components/Pagination';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../../components/ui/DataTableUI';
import { getLocalDateString, getLocalFirstDayOfMonth, getLocalToday, parseLocalDate } from '../../../utils/date';

const CashFlow = () => {
    const [startDate, setStartDate] = useState(() => getLocalFirstDayOfMonth());
    const [endDate, setEndDate] = useState(() => getLocalToday());
    const [searchQuery, setSearchQuery] = useState('');
    const [data, setData] = useState({
        operational: [],
        investment: [],
        financing: [],
        net_cash_flow: 0
    });
    const [loading, setLoading] = useState(false);
    const requestIdRef = useRef(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);

    const fetchCashFlow = async (silent = false) => {
        if (startDate && endDate && startDate > endDate) {
            if (!silent) toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
            return;
        }
        const requestId = ++requestIdRef.current;
        if (!silent) setLoading(true);
        try {
            const params = {};
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;
            const response = await api.get('/reports/cash-flow', { params });
            if (requestId !== requestIdRef.current) return;
            const raw = response.data?.data ?? response.data;
            const payload = raw && typeof raw === 'object' ? raw : {};
            setData(payload);
        } catch (error) {
            if (requestId !== requestIdRef.current) return;
            console.error('Error fetching cash flow:', error);
            if (!silent) toast.error('Gagal memuat laporan arus kas');
        } finally {
            if (requestId === requestIdRef.current) {
                setLoading(false);
            }
        }
    };

    useAutoRefresh(() => fetchCashFlow(true), 30000);

    useEffect(() => {
        fetchCashFlow();
    }, [startDate, endDate]);

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(amount || 0);
    };

    const getLocalYmd = (val) => {
        if (!val) return '';
        const str = String(val).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
        const d = new Date(str);
        if (!isNaN(d.getTime())) return getLocalDateString(d);
        const match = /^(\d{4}-\d{2}-\d{2})/.exec(str);
        return match ? match[1] : '';
    };

    const formatDateOnly = (dateString) => {
        if (!dateString) return '-';
        const parsed = parseLocalDate(dateString);
        if (!parsed) return dateString;
        return new Intl.DateTimeFormat('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        }).format(parsed);
    };

    const formatDateTime = (dateString) => {
        if (!dateString) return '-';
        const str = String(dateString).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
            return formatDateOnly(str);
        }
        const date = new Date(str);
        if (isNaN(date.getTime())) return dateString;
        return new Intl.DateTimeFormat('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }).format(date);
    };

    const formatEntryDate = (entry) => {
        const entryDateStr = entry?.date ? String(entry.date).trim() : '';
        const entryYmd = getLocalYmd(entryDateStr);
        const createdYmd = getLocalYmd(entry?.created_at);
        const useEntryDate = Boolean(entry?.is_manual_date) || (entryYmd && createdYmd && entryYmd !== createdYmd);
        if (useEntryDate && entryDateStr) {
            if (/^\d{4}-\d{2}-\d{2}$/.test(entryDateStr)) {
                return formatDateOnly(entryDateStr);
            }
            const hasNonMidnightTime = /[T ]\d{2}:\d{2}/.test(entryDateStr) && !/[T ]00:00(:00(\.0+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(entryDateStr);
            return hasNonMidnightTime ? formatDateTime(entryDateStr) : formatDateOnly(entryDateStr);
        }
        return formatDateTime(entry?.created_at || entry?.date);
    };

    const transactions = Array.isArray(data) ? data : (Array.isArray(data?.transactions) ? data.transactions : []);
    const filteredTransactions = transactions.filter(trx =>
        (trx.account?.name || trx.account_name || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (trx.description || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(trx.debit).includes(searchQuery) ||
        String(trx.credit).includes(searchQuery)
    );

    const totalDebit = filteredTransactions.reduce((sum, trx) => sum + (Number(trx.debit) || 0), 0);
    const totalCredit = filteredTransactions.reduce((sum, trx) => sum + (Number(trx.credit) || 0), 0);
    const netCashFlow = totalDebit - totalCredit;

    const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / itemsPerPage));

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedTransactions = filteredTransactions.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    return (
        <div className="animate-fade-in" style={{ color: 'var(--text-main)' }}>
            <PageHeader
                title="Laporan Arus Kas"
                description="Pantau pergerakan uang masuk (debit) dan keluar (kredit) secara real-time."
                badge={
                    <StatusBadge variant="info">
                        {filteredTransactions.length} Transaksi
                    </StatusBadge>
                }
                actions={
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="btn-outline"
                    >
                        <Printer size={15} />
                        <span>Cetak / Ekspor PDF</span>
                    </button>
                }
            />

            {/* 3 Summary KPI Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Kas Masuk (Debit)</span>
                        <ArrowUpCircle size={16} style={{ color: 'var(--success)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalDebit)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Akumulasi arus kas masuk periode aktif
                    </div>
                </div>

                <div className="kpi-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Kas Keluar (Kredit)</span>
                        <ArrowDownCircle size={16} style={{ color: 'var(--danger)' }} />
                    </div>
                    <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--danger)', letterSpacing: '-0.02em' }}>
                        {formatCurrency(totalCredit)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Akumulasi arus kas keluar periode aktif
                    </div>
                </div>

                <div className="kpi-card" style={{ borderColor: netCashFlow >= 0 ? 'var(--success-border)' : 'var(--danger-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Arus Kas Bersih (Net)</span>
                        <Wallet size={16} style={{ color: netCashFlow >= 0 ? 'var(--success)' : 'var(--danger)' }} />
                    </div>
                    <div
                        className="kpi-value"
                        style={{
                            fontSize: '1.35rem',
                            fontWeight: 700,
                            color: netCashFlow >= 0 ? 'var(--success)' : 'var(--danger)',
                            letterSpacing: '-0.02em'
                        }}
                    >
                        {formatCurrency(netCashFlow)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Selisih kas masuk dikurangi kas keluar
                    </div>
                </div>
            </div>

            {/* DataTable Card */}
            <div className="dt-card" style={{ overflow: 'visible' }}>
                <div className="dt-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', borderRadius: '12px 12px 0 0' }}>
                    <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap', flex: '1 1 480px' }}>
                            <div style={{ minWidth: '170px' }}>
                                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Tanggal Mulai
                                </label>
                                <div style={{ position: 'relative', display: 'flex' }}>
                                    <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                                    <DatePicker
                                        selected={parseLocalDate(startDate)}
                                        onChange={(date) => {
                                            const nextStart = date ? getLocalDateString(date) : '';
                                            if (nextStart && endDate && nextStart > endDate) {
                                                toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
                                                return;
                                            }
                                            setStartDate(nextStart);
                                            setCurrentPage(1);
                                        }}
                                        dateFormat="dd/MM/yyyy"
                                        locale={id}
                                        isClearable
                                        placeholderText="Semua"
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
                                        selected={parseLocalDate(endDate)}
                                        onChange={(date) => {
                                            const nextEnd = date ? getLocalDateString(date) : '';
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
                                        placeholderText="Semua"
                                        className="premium-input"
                                        wrapperClassName="w-full"
                                        popperPlacement="bottom-start"
                                    />
                                </div>
                            </div>

                            <div style={{ flex: '1 1 220px', maxWidth: '340px' }}>
                                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Cari Transaksi / Akun
                                </label>
                                <div className="dt-search" style={{ maxWidth: '100%', width: '100%' }}>
                                    <span className="dt-search-icon"><Search size={14} /></span>
                                    <input
                                        type="text"
                                        placeholder="Cari akun, deskripsi, nominal..."
                                        value={searchQuery}
                                        onChange={(e) => {
                                            setSearchQuery(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                        style={{ height: '38px', minHeight: '38px' }}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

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

                <div className="dt-table-wrap">
                    <table className="dt-table">
                        <thead>
                            <tr>
                                <th style={{ width: '165px' }}>Tanggal</th>
                                <th style={{ width: '185px' }}>Akun</th>
                                <th>Deskripsi</th>
                                <th className="dt-num" style={{ width: '175px' }}>Debit (Masuk)</th>
                                <th className="dt-num" style={{ width: '175px' }}>Kredit (Keluar)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <TableSkeleton rows={6} cols={5} />
                            ) : paginatedTransactions.length > 0 ? (
                                <>
                                    <tr className="fin-section-row">
                                        <td colSpan={5}>Rincian Mutasi Arus Kas</td>
                                    </tr>
                                    {paginatedTransactions.map((trx, index) => (
                                        <tr key={trx.id || index} className="fin-sub-row">
                                            <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                                                {formatEntryDate(trx)}
                                            </td>
                                            <td>
                                                <StatusBadge variant="neutral">
                                                    {trx.account?.name || trx.account_name || '-'}
                                                </StatusBadge>
                                            </td>
                                            <td className="dt-cell-title" style={{ fontWeight: 500 }}>
                                                {trx.description || '-'}
                                            </td>
                                            <td className={trx.debit > 0 ? 'dt-num dt-num-pos' : 'dt-num dt-num-muted'}>
                                                {trx.debit > 0 ? (
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                        <ArrowUpCircle size={13} />
                                                        {formatCurrency(trx.debit)}
                                                    </span>
                                                ) : '-'}
                                            </td>
                                            <td className={trx.credit > 0 ? 'dt-num dt-num-neg' : 'dt-num dt-num-muted'}>
                                                {trx.credit > 0 ? (
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                        <ArrowDownCircle size={13} />
                                                        {formatCurrency(trx.credit)}
                                                    </span>
                                                ) : '-'}
                                            </td>
                                        </tr>
                                    ))}
                                    <tr className="fin-subtotal-row">
                                        <td colSpan={3}>Total Periode ({filteredTransactions.length} Transaksi)</td>
                                        <td className="dt-num dt-num-pos">{formatCurrency(totalDebit)}</td>
                                        <td className="dt-num dt-num-neg">{formatCurrency(totalCredit)}</td>
                                    </tr>
                                    <tr className="fin-grandtotal-row">
                                        <td colSpan={3}>ARUS KAS BERSIH (DEBIT − KREDIT)</td>
                                        <td colSpan={2} className={`dt-num ${netCashFlow >= 0 ? 'dt-num-pos' : 'dt-num-neg'}`}>
                                            {formatCurrency(netCashFlow)}
                                        </td>
                                    </tr>
                                </>
                            ) : (
                                <EmptyState
                                    icon={FileText}
                                    colSpan={5}
                                    title="Tidak ada data arus kas"
                                    description={
                                        searchQuery
                                            ? 'Tidak ada transaksi arus kas yang cocok dengan pencarian Anda.'
                                            : 'Tidak ada data arus kas untuk periode tanggal yang dipilih.'
                                    }
                                />
                            )}
                        </tbody>
                    </table>
                </div>

                <Pagination
                    position="bottom"
                    currentPage={currentPage}
                    totalItems={filteredTransactions.length}
                    itemsPerPage={itemsPerPage}
                    onPageChange={setCurrentPage}
                    onItemsPerPageChange={setItemsPerPage}
                    label="transaksi"
                />
            </div>
        </div>
    );
};

export default CashFlow;
