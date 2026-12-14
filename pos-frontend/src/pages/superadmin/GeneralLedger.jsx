import React, { useState, useEffect, useRef } from 'react';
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
import { getLocalDateString, getLocalFirstDayOfMonth, getLocalLastDayOfMonth, parseLocalDate } from '../../utils/date';

const GeneralLedger = () => {
  const [data, setData] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loading, setLoading] = useState(false);
  const requestIdRef = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [itemsPerPage, setItemsPerPage] = useState(50);
  
  // Default to current month (local timezone)
  const [dateRange, setDateRange] = useState(() => ({
    start_date: getLocalFirstDayOfMonth(),
    end_date: getLocalLastDayOfMonth()
  }));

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
    if (dateRange.start_date && dateRange.end_date && dateRange.start_date > dateRange.end_date) {
      if (!silent) toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
      return;
    }
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const params = {
        page,
        per_page: perPage
      };
      if (dateRange.start_date) params.start_date = dateRange.start_date;
      if (dateRange.end_date) params.end_date = dateRange.end_date;
      if (selectedAccountId) params.account_id = selectedAccountId;

      const res = await api.get('/reports/general-ledger', { params });
      if (requestId !== requestIdRef.current) return;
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
      if (requestId !== requestIdRef.current) return;
      if (!silent) toast.error('Gagal mengambil data buku besar');
      console.error(error);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (dateRange.start_date && dateRange.end_date && dateRange.start_date > dateRange.end_date) {
      toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
      return;
    }
    fetchData(1);
  }, [dateRange.start_date, dateRange.end_date, selectedAccountId]);

  useAutoRefresh(() => fetchData(pagination.current_page || 1, true, itemsPerPage), 15000);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount || 0);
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

  const filteredData = data.filter(item => 
    (item.description || item.reference || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.account?.name || item.account_name || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.account?.code || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.account?.type || '')?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    String(item.debit).includes(searchQuery) ||
    String(item.credit).includes(searchQuery)
  );

  const isSearchActive = Boolean(searchQuery.trim());
  const filteredPageDebit = isSearchActive
    ? filteredData.reduce((sum, item) => sum + (Number(item.debit) || 0), 0)
    : 0;
  const filteredPageCredit = isSearchActive
    ? filteredData.reduce((sum, item) => sum + (Number(item.credit) || 0), 0)
    : 0;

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
  const defaultStartDate = getLocalFirstDayOfMonth();
  const defaultEndDate = getLocalLastDayOfMonth();
  const isDateModified = dateRange.start_date !== defaultStartDate || dateRange.end_date !== defaultEndDate;
  const hasActiveFilters = Boolean(searchQuery || selectedAccountId || isDateModified);

  const getSourceMeta = (item) => {
    const rawType = String(item?.journalable_type || '');
    const modelName = rawType.split('\\').pop() || '';
    const desc = String(item?.description || '').toLowerCase();
    const accCode = String(item?.account?.code || '');

    if (modelName === 'CashierSession' || desc.includes('selisih kurang') || desc.includes('selisih lebih')) {
      const isShortage = desc.includes('kurang');
      return {
        badge: 'Tutup Sesi Kasir',
        tone: isShortage ? 'danger' : 'info',
        hint: isShortage
          ? 'Uang fisik yang diinput saat tutup shift lebih kecil dari ekspektasi laci (otomatis potong Kas 1101 & catat Biaya 5102).'
          : 'Uang fisik yang diinput saat tutup shift melebihi ekspektasi laci (otomatis tambah Kas 1101 & catat Pemasukan 4102).',
      };
    }
    if (modelName === 'Sale') {
      if (accCode === '5101' || accCode === '1103' || desc.includes('hpp')) {
        return { badge: 'Penjualan POS (HPP)', tone: 'neutral', hint: 'Harga Pokok Penjualan (modal barang keluar dari gudang saat terjual).' };
      }
      if (accCode === '2102' || desc.includes('ppn')) {
        return { badge: 'Penjualan POS (PPN)', tone: 'warning', hint: 'Titipan pajak PPN dari pelanggan yang wajib disetor ke negara.' };
      }
      if (desc.includes('refund') || desc.includes('chargeback') || desc.includes('pembalikan')) {
        return { badge: 'Refund / Rekonsiliasi', tone: 'danger', hint: 'Pembalikan jurnal pembayaran non-tunai / gateway.' };
      }
      return { badge: 'Penjualan POS', tone: 'success', hint: '' };
    }
    if (modelName === 'SaleReturn') {
      return { badge: 'Retur Penjualan', tone: 'danger', hint: 'Pembalikan penjualan, kas/bank, PPN, dan HPP akibat retur pelanggan.' };
    }
    if (modelName === 'Expense') {
      return { badge: 'Pengeluaran', tone: 'warning', hint: '' };
    }
    if (modelName === 'PayoutRequest') {
      if (accCode === '3101' || desc.includes('modal')) {
        return { badge: 'Pencairan QRIS', tone: 'warning', hint: 'Porsi pencairan QRIS yang melebihi laba bersih sehingga memotong Modal Awal (3101).' };
      }
      if (desc.includes('admin') || desc.includes('biaya')) {
        return { badge: 'Biaya Pencairan QRIS', tone: 'neutral', hint: 'Biaya admin transfer pencairan saldo QRIS ke rekening pemilik.' };
      }
      return { badge: 'Pencairan QRIS', tone: 'info', hint: 'Pencairan dana penjualan QRIS dari sistem ke rekening pemilik.' };
    }
    if (modelName === 'CapitalDeposit') {
      return { badge: 'Modal & Mutasi Kas', tone: 'info', hint: '' };
    }
    if (modelName === 'ProductPlanning') {
      return { badge: 'Pembelian (PO)', tone: 'neutral', hint: '' };
    }
    if (modelName === 'PurchaseReturn') {
      return { badge: 'Retur Pembelian', tone: 'warning', hint: 'Pembalikan stok & hutang/kas dari retur PO ke supplier.' };
    }
    if (modelName === 'Production') {
      return { badge: 'Produksi', tone: 'neutral', hint: 'Konversi bahan baku menjadi nilai stok produk jadi.' };
    }
    if (modelName === 'StockAdjustment') {
      return { badge: 'Stok Opname', tone: 'warning', hint: 'Penyesuaian nilai persediaan gudang dari ubah stok manual.' };
    }
    if (desc.includes('penyetoran ppn') || desc.includes('ppn ke kas negara')) {
      return { badge: 'Setor Pajak PPN', tone: 'info', hint: 'Pembayaran kewajiban titipan pajak PPN ke kas negara.' };
    }
    if (modelName === 'Account') {
      return { badge: 'Alokasi Laba', tone: 'info', hint: '' };
    }
    return { badge: '', tone: 'neutral', hint: '' };
  };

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
                  setDateRange({
                    start_date: getLocalFirstDayOfMonth(),
                    end_date: getLocalLastDayOfMonth()
                  });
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

        {searchQuery.trim() && (
          <div style={{
            padding: '6px 16px',
            fontSize: '12px',
            color: 'var(--text-muted)',
            backgroundColor: 'var(--bg-subtle)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}>
            <Search size={12} style={{ flexShrink: 0 }} />
            <span>
              Pencarian menyaring data pada halaman aktif ({filteredData.length} dari {data.length} entri di halaman {pagination.current_page}).
            </span>
          </div>
        )}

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
                  selected={parseLocalDate(dateRange.start_date)}
                  onChange={(date) => {
                    const nextStart = date ? getLocalDateString(date) : '';
                    if (nextStart && dateRange.end_date && nextStart > dateRange.end_date) {
                      toast.error('Tanggal Mulai tidak boleh melewati Tanggal Akhir');
                      return;
                    }
                    setDateRange(prev => ({ ...prev, start_date: nextStart }));
                  }}
                  dateFormat="dd/MM/yyyy"
                  locale={id}
                  isClearable
                  placeholderText="Semua"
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
                  selected={parseLocalDate(dateRange.end_date)}
                  onChange={(date) => {
                    const nextEnd = date ? getLocalDateString(date) : '';
                    if (dateRange.start_date && nextEnd && dateRange.start_date > nextEnd) {
                      toast.error('Tanggal Akhir tidak boleh lebih awal dari Tanggal Mulai');
                      return;
                    }
                    setDateRange(prev => ({ ...prev, end_date: nextEnd }));
                  }}
                  dateFormat="dd/MM/yyyy"
                  locale={id}
                  isClearable
                  placeholderText="Semua"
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
                  const sourceMeta = getSourceMeta(item);
                  const accName = item.account?.name || item.account_name || '-';
                  const accCode = item.account?.code || '';
                  const accType = item.account?.type || '';

                  return (
                    <tr key={item.id || index}>
                      <td style={{ fontSize: '12.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {formatEntryDate(item)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            {sourceMeta.badge && (
                              <StatusBadge variant={sourceMeta.tone} style={{ fontSize: '10.5px', padding: '1px 7px' }}>
                                {sourceMeta.badge}
                              </StatusBadge>
                            )}
                            <span className="dt-cell-title" style={{ fontWeight: 600 }}>
                              {item.description || item.reference || '-'}
                            </span>
                          </div>
                          {sourceMeta.hint && (
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                              {sourceMeta.hint}
                            </div>
                          )}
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
              {isSearchActive && (
                <tr style={{ backgroundColor: 'var(--bg-subtle)' }}>
                  <td colSpan="4" style={{ textAlign: 'right', fontSize: '12.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                    SUBTOTAL HASIL CARI HALAMAN INI ({filteredData.length} entri)
                  </td>
                  <td className="dt-num dt-num-pos" style={{ fontSize: '13.5px' }}>
                    {formatCurrency(filteredPageDebit)}
                  </td>
                  <td className="dt-num dt-num-neg" style={{ fontSize: '13.5px' }}>
                    {formatCurrency(filteredPageCredit)}
                  </td>
                </tr>
              )}
              <tr>
                <td colSpan="4" style={{ textAlign: 'right', fontSize: '13px', color: 'var(--text-main)' }}>
                  {isSearchActive ? 'TOTAL SELURUH PERIODE (TANPA FILTER CARI)' : 'TOTAL PERIODE'}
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
            resetPageOnLimitChange={false}
            onPageChange={(page) => fetchData(page)}
            onItemsPerPageChange={(limit) => {
              setItemsPerPage(limit);
              setPagination(prev => ({ ...prev, current_page: 1 }));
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
