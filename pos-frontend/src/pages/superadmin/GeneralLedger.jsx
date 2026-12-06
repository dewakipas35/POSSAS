import React, { useState, useEffect } from 'react';
import { BookOpen, Calendar, Search, Filter, ArrowDownRight, ArrowUpRight, Scale, FileText, Printer, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import Pagination from '../../components/Pagination';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';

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
      return isDebit
        ? { label: 'Bertambah (+)', variant: 'success', icon: ArrowDownRight }
        : { label: 'Berkurang (-)', variant: 'danger', icon: ArrowUpRight };
    } 
    // Liabilitas, Ekuitas, Pendapatan: Debit berkurang (-), Kredit bertambah (+)
    else {
      return isDebit
        ? { label: 'Berkurang (-)', variant: 'danger', icon: ArrowUpRight }
        : { label: 'Bertambah (+)', variant: 'success', icon: ArrowDownRight };
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const selectedAccountInfo = accounts.find(a => String(a.id) === String(selectedAccountId));
  const hasActiveFilters = Boolean(searchQuery || selectedAccountId);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2rem', color: 'var(--text-main)' }}>
      {/* Header */}
      <PageHeader
        title="Buku Besar / Jurnal Umum"
        description="Laporan rincian mutasi transaksi keuangan debit & kredit per akun."
        actions={
          <button
            type="button"
            onClick={handlePrint}
            className="btn-primary"
          >
            <Printer size={15} />
            <span>Cetak Laporan</span>
          </button>
        }
      />

      {/* KPI Overview Summary Cards */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Mutasi Debit</span>
            <ArrowDownRight size={16} style={{ color: 'var(--success)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--success)', letterSpacing: '-0.02em' }}>
            {formatCurrency(totalDebit)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Pemasukan / Penambahan nilai</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Mutasi Kredit</span>
            <ArrowUpRight size={16} style={{ color: 'var(--danger)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--danger)', letterSpacing: '-0.02em' }}>
            {formatCurrency(totalKredit)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Pengeluaran / Pengurangan nilai</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Status Keseimbangan</span>
            <Scale size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.25rem', fontWeight: 700, color: isBalanced ? 'var(--success)' : 'var(--accent)', letterSpacing: '-0.02em' }}>
            {isBalanced ? 'Seimbang (Balanced)' : formatCurrency(netDifference)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            {isBalanced ? 'Total Debit & Kredit sama' : 'Selisih Net (Debit - Kredit)'}
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Catatan Jurnal</span>
            <FileText size={16} style={{ color: 'var(--purple)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {pagination.total || 0}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            {selectedAccountInfo ? `Akun: ${selectedAccountInfo.code ? selectedAccountInfo.code + ' - ' : ''}${selectedAccountInfo.name}` : 'Semua Akun Keuangan'}
          </div>
        </div>
      </div>

      {/* DataTable Card */}
      <div className="dt-card">
        {/* Toolbar: Search + Account Filter + Reset */}
        <div className="dt-toolbar">
          <div className="dt-toolbar-left" style={{ flex: '1 1 320px' }}>
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari keterangan, akun, kode, nominal..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', minWidth: '220px', maxWidth: '300px', flex: '1 1 220px' }}>
              <Filter size={14} style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)', pointerEvents: 'none', zIndex: 2 }} />
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="premium-input"
                style={{ width: '100%', paddingLeft: '32px', height: '34px', minHeight: '34px', fontSize: '13px', appearance: 'auto' }}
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

          <div className="dt-toolbar-right">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedAccountId('');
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

        {/* Date Filter Sub-bar */}
        <div style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--border)',
          backgroundColor: 'var(--bg-subtle)',
          position: 'relative',
          zIndex: 20
        }}>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 170px', maxWidth: '210px' }}>
              <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontWeight: 600, fontSize: '12px' }}>Tanggal Mulai</label>
              <div style={{ position: 'relative', display: 'flex' }}>
                <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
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
                  style={{ width: '100%', paddingLeft: '34px', height: '36px' }}
                />
              </div>
            </div>

            <div style={{ flex: '1 1 170px', maxWidth: '210px' }}>
              <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontWeight: 600, fontSize: '12px' }}>Tanggal Akhir</label>
              <div style={{ position: 'relative', display: 'flex' }}>
                <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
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
                  style={{ width: '100%', paddingLeft: '34px', height: '36px' }}
                />
              </div>
            </div>

            <div style={{ flex: '2 1 280px' }}>
              <DateShortcutButtons
                startDate={dateRange.start_date}
                endDate={dateRange.end_date}
                onSelectRange={(start, end) => {
                  setDateRange({ start_date: start, end_date: end });
                }}
              />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="dt-table-wrap">
          <table className="dt-table" style={{ minWidth: '880px' }}>
            <thead>
              <tr>
                <th style={{ width: '160px' }}>Tanggal &amp; Waktu</th>
                <th>Keterangan Transaksi</th>
                <th>Akun Terkait</th>
                <th style={{ textAlign: 'center', width: '150px' }}>Efek Mutasi</th>
                <th className="dt-num" style={{ width: '140px' }}>Debit</th>
                <th className="dt-num" style={{ width: '140px' }}>Kredit</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={8} cols={6} />
              ) : filteredData.length > 0 ? (
                filteredData.map((item, index) => {
                  const isDebitActive = item.debit > 0;
                  const impactInfo = getImpact(item, isDebitActive);
                  const accName = item.account?.name || item.account_name || '-';
                  const accCode = item.account?.code || '';
                  const accType = item.account?.type || '';

                  return (
                    <tr key={item.id || index}>
                      <td style={{ fontSize: '12.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {formatDateTime(item.created_at || item.date)}
                      </td>
                      <td>
                        <div className="dt-cell-title" style={{ fontWeight: 500 }}>
                          {item.description || item.reference || '-'}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          {accCode && <span className="dt-code">{accCode}</span>}
                          <div>
                            <div className="dt-cell-title" style={{ fontSize: '13px' }}>{accName}</div>
                            {accType && (
                              <div className="dt-cell-sub" style={{ marginTop: 0 }}>
                                {accType}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {impactInfo ? (
                          <StatusBadge variant={impactInfo.variant} icon={impactInfo.icon}>
                            {impactInfo.label}
                          </StatusBadge>
                        ) : (
                          <span className="dt-num-muted">-</span>
                        )}
                      </td>
                      <td className={item.debit > 0 ? 'dt-num dt-num-pos' : 'dt-num dt-num-muted'}>
                        {item.debit > 0 ? formatCurrency(item.debit) : '-'}
                      </td>
                      <td className={item.credit > 0 ? 'dt-num dt-num-neg' : 'dt-num dt-num-muted'}>
                        {item.credit > 0 ? formatCurrency(item.credit) : '-'}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <EmptyState
                  colSpan={6}
                  icon={BookOpen}
                  title={searchQuery ? 'Tidak ada transaksi yang cocok' : 'Tidak ada transaksi pada periode ini'}
                  description={searchQuery ? 'Coba kata kunci pencarian lain.' : 'Sesuaikan rentang tanggal atau filter akun untuk melihat catatan jurnal.'}
                />
              )}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan="4" style={{ textAlign: 'right', fontSize: '13px', color: 'var(--text-main)' }}>
                  TOTAL PERIODE
                </td>
                <td className="dt-num dt-num-pos" style={{ fontSize: '14px' }}>
                  {formatCurrency(totalDebit)}
                </td>
                <td className="dt-num dt-num-neg" style={{ fontSize: '14px' }}>
                  {formatCurrency(totalKredit)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {!loading && (
          <Pagination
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
      </div>
    </div>
  );
};

export default GeneralLedger;
