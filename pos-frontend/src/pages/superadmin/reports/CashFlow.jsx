import React, { useState, useEffect } from 'react';
import { Calendar, FileText, Search, ArrowUpCircle, ArrowDownCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../../components/DateShortcutButtons';
import Pagination from '../../../components/Pagination';

const CashFlow = () => {
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [data, setData] = useState({
        operational: [],
        investment: [],
        financing: [],
        net_cash_flow: 0
    });
    const [loading, setLoading] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);

    const fetchCashFlow = async (silent = false) => {
        if (!startDate || !endDate) return;
        if (new Date(startDate) > new Date(endDate)) {
            toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
            return;
        }
        if (!silent) setLoading(true);
        try {
            const response = await api.get('/reports/cash-flow', {
                params: {
                    start_date: startDate,
                    end_date: endDate
                }
            });
            setData(response.data?.data || response.data);
        } catch (error) {
            console.error('Error fetching cash flow:', error);
            toast.error('Gagal memuat laporan arus kas');
        } finally {
            if (!silent) setLoading(false);
        }
    };

    useAutoRefresh(fetchCashFlow, 30000);

    useEffect(() => {
        const today = new Date();
        const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
        
        setStartDate(firstDay.toISOString().split('T')[0]);
        setEndDate(today.toISOString().split('T')[0]);
    }, []);

    useEffect(() => {
        if (startDate && endDate) {
            fetchCashFlow();
        }
    }, [startDate, endDate]);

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

    const transactions = Array.isArray(data) ? data : (data.transactions || []);
    const filteredTransactions = transactions.filter(trx => 
        (trx.account?.name || trx.account_name || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (trx.description || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(trx.debit).includes(searchQuery) ||
        String(trx.credit).includes(searchQuery)
    );

    const paginatedTransactions = filteredTransactions.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, startDate, endDate]);

    return (
        <div style={{ padding: '24px', backgroundColor: 'var(--bg-app)', minHeight: '100vh', color: 'var(--text-main)' }}>
            <div style={{ marginBottom: '24px' }}>
                <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: '0 0 8px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FileText size={28} color="var(--accent)" />
                    Laporan Arus Kas
                </h1>
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>Pantau pergerakan uang masuk dan keluar.</p>
            </div>

            <div className="glass" style={{ backgroundColor: 'var(--bg-panel)', borderRadius: 'var(--radius-lg)', padding: '24px', boxShadow: 'var(--shadow-md)', marginBottom: '24px', position: 'relative', zIndex: 50 }}>
                <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <label style={{ fontSize: '14px', fontWeight: '500' }}>Tanggal Mulai</label>
                        <div style={{ position: 'relative', display: 'flex' }}>
                          <Calendar size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                          <DatePicker
                            selected={startDate ? new Date(startDate) : null}
                            onChange={(date) => {
                              if (date) {
                                const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                setStartDate(localDate);
                              }
                            }}
                            dateFormat="dd/MM/yyyy"
                            locale={id}
                            className="premium-input"
                            wrapperClassName="w-full"
                            popperPlacement="bottom-start"
                          />
                        </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <label style={{ fontSize: '14px', fontWeight: '500' }}>Tanggal Akhir</label>
                        <div style={{ position: 'relative', display: 'flex' }}>
                          <Calendar size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                          <DatePicker
                            selected={endDate ? new Date(endDate) : null}
                            onChange={(date) => {
                              if (date) {
                                const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                                setEndDate(localDate);
                              }
                            }}
                            dateFormat="dd/MM/yyyy"
                            locale={id}
                            className="premium-input"
                            wrapperClassName="w-full"
                            popperPlacement="bottom-start"
                          />
                        </div>
                    </div>
                    <div style={{ flex: '1', minWidth: '220px' }}>
                        <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>Cari Transaksi / Akun</label>
                        <div style={{ position: 'relative', display: 'flex' }}>
                            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                            <input 
                                type="text"
                                placeholder="Cari akun, deskripsi, nominal..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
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
                    currentPage={currentPage} 
                    totalItems={filteredTransactions.length} 
                    itemsPerPage={itemsPerPage} 
                    onPageChange={setCurrentPage} 
                    onItemsPerPageChange={setItemsPerPage}
                    label="transaksi"
                />
                {loading ? (
                    <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat data...</div>
                ) : (
                    <div className="table-responsive">
                        <table className="modern-table">
                            <thead>
                                <tr>
                                    <th>Tanggal</th>
                                    <th>Akun</th>
                                    <th>Deskripsi</th>
                                    <th style={{ textAlign: 'right' }}>Debit (Masuk)</th>
                                    <th style={{ textAlign: 'right' }}>Kredit (Keluar)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedTransactions.length > 0 ? (
                                    paginatedTransactions.map((trx, index) => (
                                        <tr key={trx.id || index}>
                                            <td style={{ color: 'var(--text-muted)', fontSize: '13px' }}>{formatDateTime(trx.created_at || trx.date)}</td>
                                            <td>
                                                <span className="badge badge-neutral" style={{ fontWeight: '600' }}>
                                                    {trx.account?.name || trx.account_name || '-'}
                                                </span>
                                            </td>
                                            <td style={{ color: 'var(--text-main)', fontWeight: '500' }}>{trx.description || '-'}</td>
                                            <td style={{ textAlign: 'right', color: 'var(--success)', fontWeight: '700' }}>
                                                {trx.debit > 0 ? (
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                        <ArrowUpCircle size={14} />
                                                        {formatCurrency(trx.debit)}
                                                    </span>
                                                ) : '-'}
                                            </td>
                                            <td style={{ textAlign: 'right', color: 'var(--danger)', fontWeight: '700' }}>
                                                {trx.credit > 0 ? (
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                        <ArrowDownCircle size={14} />
                                                        {formatCurrency(trx.credit)}
                                                    </span>
                                                ) : '-'}
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan="5" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                            {searchQuery ? 'Tidak ada data arus kas yang cocok dengan pencarian.' : 'Tidak ada data arus kas untuk periode ini.'}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
                <Pagination 
                    position="bottom"
                    currentPage={currentPage} 
                    totalItems={filteredTransactions.length} 
                    itemsPerPage={itemsPerPage} 
                    onPageChange={setCurrentPage} 
                />
            </div>
        </div>
    );
};

export default CashFlow;
