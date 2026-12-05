import React, { useState, useEffect } from 'react';
import { BookOpen, Calendar, Search, Filter, ArrowDownRight, ArrowUpRight, Scale, FileText, Printer, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import Pagination from '../../components/Pagination';

const GeneralLedger = () => {
  const [data, setData] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [itemsPerPage, setItemsPerPage] = useState(50);
  
  // Default to current month
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().split('T')[0];
  
  const [dateRange, setDateRange] = useState({
    start_date: firstDay,
    end_date: lastDay
  });

  const [totals, setTotals] = useState({ debit: 0, credit: 0 });
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, total: 0 });

  // Fetch accounts list for filter dropdown
  useEffect(() => {
    const fetchAccountsList = async () => {
      try {
        const res = await api.get('/accounts');
        setAccounts(res.data.data || res.data || []);
      } catch (error) {
        console.error('Gagal mengambil daftar akun:', error);
      }
    };
    fetchAccountsList();
  }, []);

  const fetchData = async (page = 1, silent = false, perPage = itemsPerPage) => {
    if (!silent) setLoading(true);
    try {
      let url = `/reports/general-ledger?start_date=${dateRange.start_date}&end_date=${dateRange.end_date}&page=${page}&per_page=${perPage}`;
      if (selectedAccountId) {
        url += `&account_id=${selectedAccountId}`;
      }
      
      const res = await api.get(url);
      setData(res.data?.data || []);
      setTotals({
        debit: res.data?.total_debit || 0,
        credit: res.data?.total_credit || 0
      });
      if (res.data?.current_page) {
        setPagination({
          current_page: res.data.current_page,
          last_page: res.data.last_page,
          total: res.data.total
        });
      }
    } catch (error) {
      toast.error('Gagal mengambil data buku besar');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (dateRange.start_date && dateRange.end_date) {
      fetchData(1);
    }
  }, [dateRange.start_date, dateRange.end_date, selectedAccountId]);

  useAutoRefresh(() => fetchData(pagination.current_page || 1, true, itemsPerPage), 15000);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount || 0);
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

  const filteredData = data.filter(item => 
    (item.description || item.reference || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.account?.name || item.account_name || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.account?.code || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.account?.type || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    String(item.debit).includes(searchQuery) ||
    String(item.credit).includes(searchQuery)
  );

  const totalDebit = totals.debit;
  const totalKredit = totals.credit;
  const netDifference = totalDebit - totalKredit;
  const isBalanced = Math.abs(netDifference) < 0.01;

  const getImpact = (item, isDebit) => {
    const type = item.account?.type?.toLowerCase();
    if (!type) return null;
    
    // Aset dan Biaya: Debit bertambah (+), Kredit berkurang (-)
    if (['aset', 'asset', 'biaya', 'expense'].includes(type)) {
      return isDebit ? { label: 'Bertambah (+)', color: '#10b981', bg: 'rgba(16, 185, 129, 0.15)' } 
                     : { label: 'Berkurang (-)', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.15)' };
    } 
    // Liabilitas, Ekuitas, Pendapatan: Debit berkurang (-), Kredit bertambah (+)
    else {
      return isDebit ? { label: 'Berkurang (-)', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.15)' } 
                     : { label: 'Bertambah (+)', color: '#10b981', bg: 'rgba(16, 185, 129, 0.15)' };
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const selectedAccountInfo = accounts.find(a => String(a.id) === String(selectedAccountId));

  return (
    <div className="animate-fade-in" style={{ padding: '24px', backgroundColor: 'var(--bg-app)', minHeight: '100vh', color: 'var(--text-main)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', color: 'var(--text-main)', margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <BookOpen size={28} style={{ color: 'var(--accent)' }} />
            Buku Besar / Jurnal Umum
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '14px' }}>
            Laporan rincian mutasi transaksi keuangan debit &amp; kredit per akun.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button 
            onClick={handlePrint}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px', borderRadius: '10px', border: 'none', background: 'var(--accent)', color: 'white', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.25)' }}
          >
            <Printer size={15} />
            Cetak Laporan
          </button>
        </div>
      </div>

      {/* KPI Overview Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="glass" style={{ padding: '18px 20px', borderRadius: '16px', background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-muted)' }}>Total Mutasi Debit</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
              <ArrowDownRight size={20} />
            </div>
          </div>
          <div style={{ fontSize: '20px', fontWeight: '800', color: '#10b981' }}>{formatCurrency(totalDebit)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>Pemasukan / Penambahan nilai</div>
        </div>

        <div className="glass" style={{ padding: '18px 20px', borderRadius: '16px', background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-muted)' }}>Total Mutasi Kredit</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--danger)' }}>
              <ArrowUpRight size={20} />
            </div>
          </div>
          <div style={{ fontSize: '20px', fontWeight: '800', color: 'var(--danger)' }}>{formatCurrency(totalKredit)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>Pengeluaran / Pengurangan nilai</div>
        </div>

        <div className="glass" style={{ padding: '18px 20px', borderRadius: '16px', background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-muted)' }}>Status Keseimbangan</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}>
              <Scale size={20} />
            </div>
          </div>
          <div style={{ fontSize: '18px', fontWeight: '800', color: isBalanced ? '#10b981' : 'var(--accent)' }}>
            {isBalanced ? 'Seimbang (Balanced)' : formatCurrency(netDifference)}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {isBalanced ? 'Total Debit & Kredit sama' : 'Selisih Net (Debit - Kredit)'}
          </div>
        </div>

        <div className="glass" style={{ padding: '18px 20px', borderRadius: '16px', background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-muted)' }}>Total Catatan Jurnal</span>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(168, 85, 247, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#a855f7' }}>
              <FileText size={20} />
            </div>
          </div>
          <div style={{ fontSize: '20px', fontWeight: '800', color: 'var(--text-main)' }}>{pagination.total || 0}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {selectedAccountInfo ? `Akun: ${selectedAccountInfo.code ? selectedAccountInfo.code + ' - ' : ''}${selectedAccountInfo.name}` : 'Semua Akun Keuangan'}
          </div>
        </div>
      </div>

      {/* Filter Card */}
      <div className="glass" style={{
        backgroundColor: 'var(--bg-panel)',
        borderRadius: 'var(--radius-lg)',
        padding: '24px',
        marginBottom: '24px',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-sm)',
        position: 'relative',
        zIndex: 50
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', alignItems: 'flex-end', marginBottom: '16px' }}>
          
          {/* Tanggal Mulai */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '600', fontSize: '13px' }}>Tanggal Mulai</label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <DatePicker
                selected={dateRange.start_date ? new Date(dateRange.start_date) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                    setDateRange({...dateRange, start_date: localDate});
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
                style={{ width: '100%', paddingLeft: '44px' }}
              />
            </div>
          </div>
          
          {/* Tanggal Akhir */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '600', fontSize: '13px' }}>Tanggal Akhir</label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <DatePicker
                selected={dateRange.end_date ? new Date(dateRange.end_date) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                    setDateRange({...dateRange, end_date: localDate});
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
                style={{ width: '100%', paddingLeft: '44px' }}
              />
            </div>
          </div>

          {/* Filter Akun Spesifik */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '600', fontSize: '13px' }}>Filter Akun Spesifik</label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Filter size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="premium-input"
                style={{ width: '100%', paddingLeft: '44px', height: '42px', appearance: 'auto' }}
              >
                <option value="">Semua Akun (Jurnal Umum)</option>
                {accounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code ? `${acc.code} - ` : ''}{acc.name} ({acc.type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Cari Transaksi */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '600', fontSize: '13px' }}>Cari Transaksi</label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <input
                type="text"
                placeholder="Cari keterangan, ref, nominal..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="premium-input"
                style={{ width: '100%', paddingLeft: '44px', height: '42px' }}
              />
            </div>
          </div>

        </div>

        <DateShortcutButtons 
          startDate={dateRange.start_date} 
          endDate={dateRange.end_date} 
          onSelectRange={(start, end) => {
            setDateRange({ start_date: start, end_date: end });
          }} 
        />
      </div>

      {/* Table Card */}
      <div className="table-card">
        {!loading && (
          <Pagination 
            position="top"
            currentPage={pagination.current_page} 
            totalItems={pagination.total} 
            itemsPerPage={itemsPerPage} 
            onPageChange={(page) => fetchData(page)} 
            onItemsPerPageChange={(limit) => {
              setItemsPerPage(limit);
              fetchData(1, false, limit);
            }}
            label="jurnal"
          />
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '50px', color: 'var(--text-muted)' }}>Memuat data laporan buku besar...</div>
        ) : (
          <div className="table-responsive">
            <table className="modern-table" style={{ minWidth: '900px' }}>
              <thead>
                <tr>
                  <th style={{ width: '160px' }}>Tanggal &amp; Waktu</th>
                  <th>Keterangan Transaksi</th>
                  <th>Akun Terkait</th>
                  <th style={{ textAlign: 'center', width: '150px' }}>Efek Mutasi</th>
                  <th style={{ textAlign: 'right', width: '140px' }}>Debit</th>
                  <th style={{ textAlign: 'right', width: '140px' }}>Kredit</th>
                </tr>
              </thead>
              <tbody>
                {filteredData.length > 0 ? (
                  filteredData.map((item, index) => {
                    const isDebitActive = item.debit > 0;
                    const impactInfo = getImpact(item, isDebitActive);
                    const accName = item.account?.name || item.account_name || '-';
                    const accCode = item.account?.code ? `${item.account.code} - ` : '';
                    const accType = item.account?.type || '';

                    return (
                      <tr key={index}>
                        <td style={{ fontSize: '13px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {formatDateTime(item.created_at || item.date)}
                        </td>
                        <td>
                          <div style={{ fontWeight: '600', color: 'var(--text-main)' }}>
                            {item.description || item.reference || '-'}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                            <span style={{ fontWeight: '600', fontSize: '13px', color: 'var(--text-main)' }}>
                              {accCode}{accName}
                            </span>
                            {accType && (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                Kategori: <strong>{accType}</strong>
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {impactInfo ? (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '11.5px',
                              padding: '4px 10px',
                              borderRadius: '20px',
                              background: impactInfo.bg,
                              color: impactInfo.color,
                              fontWeight: '700'
                            }}>
                              {impactInfo.label}
                            </span>
                          ) : '-'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {item.debit > 0 ? (
                            <span style={{ fontWeight: '700', color: '#10b981', fontSize: '14px' }}>
                              {formatCurrency(item.debit)}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>-</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {item.credit > 0 ? (
                            <span style={{ fontWeight: '700', color: 'var(--danger)', fontSize: '14px' }}>
                              {formatCurrency(item.credit)}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                      {searchQuery ? 'Tidak ada transaksi yang cocok dengan kata kunci pencarian.' : 'Tidak ada transaksi pada periode ini'}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr style={{ backgroundColor: 'var(--bg-hover)', fontWeight: 'bold' }}>
                  <td colSpan="4" style={{ textAlign: 'right', fontSize: '14px', color: 'var(--text-main)' }}>
                    TOTAL PERIODE:
                  </td>
                  <td style={{ textAlign: 'right', color: '#10b981', fontSize: '15px', fontWeight: '800' }}>
                    {formatCurrency(totalDebit)}
                  </td>
                  <td style={{ textAlign: 'right', color: 'var(--danger)', fontSize: '15px', fontWeight: '800' }}>
                    {formatCurrency(totalKredit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {!loading && (
          <Pagination 
            position="bottom"
            currentPage={pagination.current_page} 
            totalItems={pagination.total} 
            itemsPerPage={itemsPerPage} 
            onPageChange={(page) => fetchData(page)} 
          />
        )}
      </div>
    </div>
  );
};

export default GeneralLedger;
