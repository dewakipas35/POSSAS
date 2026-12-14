import React, { useState, useEffect, useMemo, useRef } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import CustomSelect from '../../components/CustomSelect';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import { 
  Plus, Search, Trash2, X, Calendar, RotateCcw,
  Tag, CreditCard, FileText, TrendingDown, Receipt, Wallet 
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import useOpenCashierSessions from '../../hooks/useOpenCashierSessions';
import Cash1101LockBanner from '../../components/Cash1101LockBanner';
import ConfirmModal from '../../components/ConfirmModal';
import { formatLocalDate, parseLocalDate } from '../../utils/date';

const Expenses = () => {
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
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
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const INITIAL_FORM_DATA = {
    expense_category_id: '',
    account_id: '',
    amount: '',
    description: ''
  };
  const requestIdRef = useRef(0);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const resetAndCloseModal = () => {
    setShowModal(false);
    setFormData(INITIAL_FORM_DATA);
  };

  const handleCloseModal = () => {
    if (submitting) return;
    resetAndCloseModal();
  };

  const fetchData = async (silent = false) => {
    if (startDate && endDate && startDate > endDate) return;
    const reqId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const params = {};
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (selectedCategory) params.category_id = selectedCategory;

      const [expensesRes, categoriesRes, accountsRes] = await Promise.all([
        api.get('/expenses', { params }),
        api.get('/expense-categories'),
        api.get('/accounts')
      ]);
      if (reqId !== requestIdRef.current) return;
      setExpenses(expensesRes.data?.data || []);
      setCategories(categoriesRes.data?.data || []);
      setAccounts(accountsRes.data?.data || []);
    } catch (error) {
      if (reqId !== requestIdRef.current) return;
      if (!silent) toast.error('Gagal mengambil data pengeluaran');
      console.error(error);
    } finally {
      if (!silent && reqId === requestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (startDate && endDate && startDate > endDate) {
      toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
      return;
    }
    fetchData();
  }, [startDate, endDate, selectedCategory]);

  useAutoRefresh(() => fetchData(true), 15000);

  const { openSessionsCount, hasOpenSession, currentUserHasOpenSession, refreshOpenSessions } = useOpenCashierSessions();
  const selectedExpenseAccount = accounts.find(acc => String(acc.id) === String(formData.account_id));
  const isCash1101OutflowLocked = hasOpenSession && !currentUserHasOpenSession && String(selectedExpenseAccount?.code) === '1101';
  const cash1101LockMessage = `🔒 Ada ${openSessionsCount} sesi kasir sedang aktif — pengeluaran dari Kas Fisik (1101) dikunci sampai seluruh sesi kasir ditutup (atau pilih rekening Bank / gunakan shift kasir Anda sendiri).`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!formData.expense_category_id) {
      toast.error('Pilih kategori pengeluaran terlebih dahulu');
      return;
    }
    if (!formData.account_id) {
      toast.error('Pilih akun sumber dana terlebih dahulu');
      return;
    }
    if (isCash1101OutflowLocked) {
      toast.error(cash1101LockMessage);
      return;
    }
    const numAmount = Number(formData.amount);
    if (!Number.isFinite(numAmount) || numAmount < 1) {
      toast.error('Nominal pengeluaran harus minimal Rp 1');
      return;
    }
    if (numAmount > 999999999999) {
      toast.error('Nominal pengeluaran melebihi batas maksimal yang diizinkan');
      return;
    }
    const selectedAccount = accounts.find(acc => String(acc.id) === String(formData.account_id));
    if (selectedAccount && numAmount > (Number(selectedAccount.balance) || 0)) {
      toast.error(`Saldo ${selectedAccount.name} (${formatCurrency(selectedAccount.balance || 0)}) tidak mencukupi`);
      return;
    }
    const trimmedDescription = String(formData.description || '').trim();
    if (!trimmedDescription) {
      toast.error('Keterangan pengeluaran wajib diisi');
      return;
    }
    if (trimmedDescription.length > 255) {
      toast.error('Keterangan pengeluaran maksimal 255 karakter');
      return;
    }
    try {
      setSubmitting(true);
      await api.post('/expenses', {
        ...formData,
        amount: numAmount,
        description: trimmedDescription,
      });
      toast.success('Pengeluaran berhasil ditambahkan');
      resetAndCloseModal();
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan pengeluaran');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (id) => {
    const exp = expenses.find(e => e.id === id);
    const expDesc = exp?.description || 'pengeluaran ini';
    const expAmount = exp ? formatCurrency(exp.amount) : '';
    setConfirmConfig({
      isOpen: true,
      title: 'Hapus Catatan Pengeluaran',
      message: (
        <span>
          Apakah Anda yakin ingin menghapus catatan <strong>{expDesc}</strong> {expAmount && `sebesar ${expAmount}`}?
          <br /><br />
          <span style={{ fontSize: '0.85rem', color: 'var(--danger)' }}>
            Jurnal pembukuan pengeluaran ini akan dibatalkan.
          </span>
        </span>
      ),
      confirmText: 'Ya, Hapus Pengeluaran',
      cancelText: 'Batal',
      confirmVariant: 'danger',
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, loading: true }));
        try {
          await api.delete(`/expenses/${id}`);
          toast.success('Pengeluaran berhasil dihapus');
          setConfirmConfig(prev => ({ ...prev, isOpen: false, loading: false }));
          fetchData();
        } catch (error) {
          toast.error(error.response?.data?.message || 'Gagal menghapus pengeluaran');
          setConfirmConfig(prev => ({ ...prev, loading: false }));
        }
      }
    });
  };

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

  const filteredExpenses = useMemo(() => {
    return expenses.filter(expense => {
      const matchSearch = !searchTerm || 
        expense.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        expense.expense_category?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        expense.account?.name?.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchCategory = !selectedCategory || 
        String(expense.expense_category_id) === String(selectedCategory);
      
      return matchSearch && matchCategory;
    });
  }, [expenses, searchTerm, selectedCategory]);

  const totalExpenseAmount = useMemo(() => {
    return filteredExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  }, [filteredExpenses]);

  const totalTransactions = filteredExpenses.length;

  const averagePerTransaction = totalTransactions > 0 
    ? Math.round(totalExpenseAmount / totalTransactions) 
    : 0;

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / itemsPerPage));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, startDate, endDate]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = useMemo(() => {
    return filteredExpenses.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [filteredExpenses, currentPage, itemsPerPage]);

  const hasActiveFilters = Boolean(searchTerm || selectedCategory || startDate || endDate);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2rem', color: 'var(--text-main)' }}>
      {/* Header */}
      <PageHeader
        title="Pengeluaran Operasional"
        description="Kelola data dan pantau riwayat pengeluaran operasional toko"
        actions={
          <button
            type="button"
            onClick={() => {
              refreshOpenSessions();
              setShowModal(true);
            }}
            className="btn-primary"
          >
            <Plus size={15} />
            <span>Tambah Pengeluaran</span>
          </button>
        }
      />

      {/* KPI Summary Cards */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Total Pengeluaran</span>
            <TrendingDown size={16} style={{ color: 'var(--danger)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--danger)', letterSpacing: '-0.02em' }}>
            {formatCurrency(totalExpenseAmount)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Periode terpilih</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Jumlah Transaksi</span>
            <Receipt size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {totalTransactions} Transaksi
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Tercatat di sistem</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Rata-rata per Transaksi</span>
            <Wallet size={16} style={{ color: 'var(--purple)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {formatCurrency(averagePerTransaction)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Rata-rata biaya</div>
        </div>
      </div>

      {/* Main DataTable Card */}
      <div className="dt-card">
        {/* Toolbar: Search + Category + Reset */}
        <div className="dt-toolbar">
          <div className="dt-toolbar-left" style={{ flex: '1 1 320px' }}>
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari keterangan, kategori, atau akun..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>

            <div style={{ minWidth: '190px' }}>
              <CustomSelect
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setCurrentPage(1);
                }}
                options={[
                  { value: '', label: 'Semua Kategori' },
                  ...categories.map(cat => ({ value: cat.id, label: cat.name }))
                ]}
                placeholder="Semua Kategori"
                searchable={categories.length > 5}
              />
            </div>
          </div>

          <div className="dt-toolbar-right">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedCategory('');
                  setStartDate('');
                  setEndDate('');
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

        {/* Date Filter Sub-bar */}
        <div style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--border)',
          backgroundColor: 'var(--bg-subtle)',
          position: 'relative',
          zIndex: 20
        }}>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 170px', maxWidth: '220px' }}>
              <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>
                Tanggal Mulai
              </label>
              <div style={{ position: 'relative', display: 'flex' }}>
                <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                <DatePicker
                  selected={parseLocalDate(startDate)}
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
                  placeholderText="Pilih tgl mulai..."
                  className="premium-input"
                  wrapperClassName="w-full"
                  popperPlacement="bottom-start"
                  style={{ width: '100%', paddingLeft: '34px', height: '36px' }}
                />
              </div>
            </div>

            <div style={{ flex: '1 1 170px', maxWidth: '220px' }}>
              <label style={{ display: 'block', marginBottom: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>
                s/d Tanggal Akhir
              </label>
              <div style={{ position: 'relative', display: 'flex' }}>
                <Calendar size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
                <DatePicker
                  selected={parseLocalDate(endDate)}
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
                  placeholderText="Pilih tgl akhir..."
                  className="premium-input"
                  wrapperClassName="w-full"
                  popperPlacement="bottom-start"
                  style={{ width: '100%', paddingLeft: '34px', height: '36px' }}
                />
              </div>
            </div>

            <div style={{ flex: '2 1 280px' }}>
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
        </div>

        {/* Table */}
        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Kategori</th>
                <th>Akun Sumber Dana</th>
                <th>Keterangan</th>
                <th className="dt-num">Nominal</th>
                <th style={{ width: '76px', textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={6} />
              ) : paginatedData.length > 0 ? (
                paginatedData.map((expense) => (
                  <tr key={expense.id}>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Calendar size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        <span>{formatDateTime(expense.created_at || expense.date)}</span>
                      </div>
                    </td>
                    <td>
                      <StatusBadge variant="info" icon={Tag}>
                        {expense.expense_category?.name || '-'}
                      </StatusBadge>
                    </td>
                    <td>
                      <StatusBadge variant="neutral" icon={CreditCard}>
                        {expense.account?.name || '-'}
                      </StatusBadge>
                    </td>
                    <td>
                      <span className="dt-cell-title" style={{ fontWeight: 500 }}>{expense.description}</span>
                    </td>
                    <td className="dt-num dt-num-neg">
                      {formatCurrency(expense.amount)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions">
                        <button
                          type="button"
                          onClick={() => handleDelete(expense.id)}
                          className="dt-action-btn icon-only danger"
                          title="Hapus"
                          aria-label="Hapus pengeluaran"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyState
                  colSpan={6}
                  icon={FileText}
                  title="Tidak ada data pengeluaran"
                  description="Coba sesuaikan filter tanggal atau tambahkan catatan pengeluaran baru."
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredExpenses.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="pengeluaran"
        />
      </div>

      {/* Modal Tambah Pengeluaran */}
      {showModal && (
        <div
          className="modal-overlay"
          onClick={handleCloseModal}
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
            maxWidth: '520px',
            boxShadow: 'var(--shadow-xl)'
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '18px 22px',
              borderBottom: '1px solid var(--border)'
            }}>
              <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>
                Tambah Pengeluaran Baru
              </h2>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCloseModal}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.5 : 1, padding: '4px', display: 'flex' }}
              >
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: 'var(--text-main)', fontWeight: 600, fontSize: '13px' }}>
                    Kategori Pengeluaran
                  </label>
                  <CustomSelect
                    disabled={submitting}
                    value={formData.expense_category_id}
                    onChange={(e) => setFormData({...formData, expense_category_id: e.target.value})}
                    options={categories.map(cat => ({ value: cat.id, label: cat.name }))}
                    placeholder="Pilih Kategori..."
                    searchable={true}
                    required
                  />
                </div>
                
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: 'var(--text-main)', fontWeight: 600, fontSize: '13px' }}>
                    Akun Sumber Dana (Kas / Bank)
                  </label>
                  <CustomSelect
                    disabled={submitting}
                    value={formData.account_id}
                    onChange={(e) => setFormData({...formData, account_id: e.target.value})}
                    options={accounts.filter(acc => Boolean(acc.is_cash_account)).map(acc => ({
                      value: acc.id,
                      label: acc.name,
                      sublabel: `${acc.code} • Saldo: ${formatCurrency(acc.balance || 0)}`
                    }))}
                    placeholder="Pilih Akun Sumber Dana..."
                    required
                  />
                  {isCash1101OutflowLocked && (
                    <Cash1101LockBanner message={cash1101LockMessage} style={{ marginTop: '10px' }} />
                  )}
                </div>
                
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: 'var(--text-main)', fontWeight: 600, fontSize: '13px' }}>
                    Nominal (Rp)
                  </label>
                  <CurrencyInput
                    required
                    disabled={submitting}
                    value={formData.amount}
                    onChange={(val) => setFormData({...formData, amount: val})}
                    placeholder="0"
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: 'var(--text-main)', fontWeight: 600, fontSize: '13px' }}>
                    Keterangan
                  </label>
                  <div style={{ position: 'relative' }}>
                    <FileText size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                    <textarea
                      required
                      disabled={submitting}
                      maxLength={255}
                      value={formData.description}
                      onChange={(e) => setFormData({...formData, description: e.target.value})}
                      className="premium-input"
                      placeholder="Contoh: Pembelian token listrik toko..."
                      rows="3"
                      style={{
                        width: '100%',
                        padding: '10px 14px 10px 40px',
                        backgroundColor: 'var(--bg-input)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md)',
                        color: 'var(--text-main)',
                        resize: 'vertical'
                      }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCloseModal}
                  className="btn-outline"
                  style={{ opacity: submitting ? 0.6 : 1, cursor: submitting ? 'not-allowed' : 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || isCash1101OutflowLocked}
                  className="btn-primary"
                  style={{ opacity: (submitting || isCash1101OutflowLocked) ? 0.6 : 1, cursor: (submitting || isCash1101OutflowLocked) ? 'not-allowed' : 'pointer' }}
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Pengeluaran'}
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
        onCancel={() => setConfirmConfig(prev => (prev.loading ? prev : { ...prev, isOpen: false }))}
        loading={confirmConfig.loading}
      />
    </div>
  );
};

export default Expenses;
