import React, { useState, useEffect, useMemo } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import CustomSelect from '../../components/CustomSelect';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import { 
  Plus, Search, Trash2, X, DollarSign, Calendar, 
  Tag, CreditCard, FileText, TrendingDown, Receipt, Wallet, Filter 
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import ConfirmModal from '../../components/ConfirmModal';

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

  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    expense_category_id: '',
    account_id: '',
    amount: '',
    description: ''
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const fetchData = async (silent = false) => {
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
      setExpenses(expensesRes.data?.data || []);
      setCategories(categoriesRes.data?.data || []);
      setAccounts(accountsRes.data?.data || []);
    } catch (error) {
      toast.error('Gagal mengambil data pengeluaran');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
      return;
    }
    fetchData();
  }, [startDate, endDate, selectedCategory]);

  useAutoRefresh(() => fetchData(true), 15000);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!formData.amount || Number(formData.amount) <= 0) {
      toast.error('Nominal pengeluaran harus lebih besar dari 0');
      return;
    }
    try {
      setSubmitting(true);
      await api.post('/expenses', formData);
      toast.success('Pengeluaran berhasil ditambahkan');
      setShowModal(false);
      setFormData({
        expense_category_id: '',
        account_id: '',
        amount: '',
        description: ''
      });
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

  const paginatedData = useMemo(() => {
    return filteredExpenses.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [filteredExpenses, currentPage, itemsPerPage]);

  useEffect(() => { 
    setCurrentPage(1); 
  }, [searchTerm, selectedCategory, startDate, endDate]);

  return (
    <div className="animate-fade-in" style={{ padding: '24px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', color: 'var(--text-main)', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <TrendingDown size={28} style={{ color: 'var(--danger)' }} />
            Pengeluaran Operasional
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Kelola data dan pantau riwayat pengeluaran operasional toko</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="checkout-btn hover-scale"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 24px',
            backgroundColor: 'var(--accent)',
            color: 'white',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
            fontWeight: '600',
            boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)'
          }}
        >
          <Plus size={20} />
          Tambah Pengeluaran
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          border: '1px solid var(--border)', 
          backgroundColor: 'var(--bg-panel)',
          display: 'flex', 
          alignItems: 'center', 
          gap: '16px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ 
            width: '52px', 
            height: '52px', 
            borderRadius: '14px', 
            background: 'rgba(239, 68, 68, 0.12)', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            color: 'var(--danger)' 
          }}>
            <TrendingDown size={28} />
          </div>
          <div>
            <p style={{ margin: '0 0 4px 0', color: 'var(--text-muted)', fontWeight: '500', fontSize: '13px' }}>
              Total Pengeluaran
            </p>
            <h3 style={{ margin: 0, fontSize: '20px', fontWeight: '800', color: 'var(--danger)' }}>
              {formatCurrency(totalExpenseAmount)}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Periode terpilih</span>
          </div>
        </div>

        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          border: '1px solid var(--border)', 
          backgroundColor: 'var(--bg-panel)',
          display: 'flex', 
          alignItems: 'center', 
          gap: '16px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ 
            width: '52px', 
            height: '52px', 
            borderRadius: '14px', 
            background: 'rgba(59, 130, 246, 0.12)', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            color: '#3b82f6' 
          }}>
            <Receipt size={28} />
          </div>
          <div>
            <p style={{ margin: '0 0 4px 0', color: 'var(--text-muted)', fontWeight: '500', fontSize: '13px' }}>
              Jumlah Transaksi
            </p>
            <h3 style={{ margin: 0, fontSize: '20px', fontWeight: '800', color: 'var(--text-main)' }}>
              {totalTransactions} Transaksi
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tercatat di sistem</span>
          </div>
        </div>

        <div className="glass hover-scale" style={{ 
          padding: '20px', 
          borderRadius: 'var(--radius-lg)', 
          border: '1px solid var(--border)', 
          backgroundColor: 'var(--bg-panel)',
          display: 'flex', 
          alignItems: 'center', 
          gap: '16px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ 
            width: '52px', 
            height: '52px', 
            borderRadius: '14px', 
            background: 'rgba(139, 92, 246, 0.12)', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            color: '#8b5cf6' 
          }}>
            <Wallet size={28} />
          </div>
          <div>
            <p style={{ margin: '0 0 4px 0', color: 'var(--text-muted)', fontWeight: '500', fontSize: '13px' }}>
              Rata-rata per Transaksi
            </p>
            <h3 style={{ margin: 0, fontSize: '20px', fontWeight: '800', color: 'var(--text-main)' }}>
              {formatCurrency(averagePerTransaction)}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Rata-rata biaya</span>
          </div>
        </div>
      </div>

      {/* Filter Card */}
      <div className="glass" style={{
        backgroundColor: 'var(--bg-panel)',
        borderRadius: 'var(--radius-lg)',
        padding: '20px',
        marginBottom: '24px',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-sm)',
        position: 'relative',
        zIndex: 20
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', alignItems: 'flex-end' }}>
          {/* Tanggal Mulai */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontSize: '13px', fontWeight: '500' }}>
              Tanggal Mulai
            </label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <DatePicker
                selected={startDate ? new Date(startDate) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                    setStartDate(localDate);
                  } else {
                    setStartDate('');
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                isClearable
                placeholderText="Pilih tgl mulai..."
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
                style={{ width: '100%', paddingLeft: '44px', height: '42px' }}
              />
            </div>
          </div>

          {/* s/d Tanggal Akhir */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontSize: '13px', fontWeight: '500' }}>
              s/d Tanggal Akhir
            </label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Calendar size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <DatePicker
                selected={endDate ? new Date(endDate) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                    setEndDate(localDate);
                  } else {
                    setEndDate('');
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                isClearable
                placeholderText="Pilih tgl akhir..."
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
                style={{ width: '100%', paddingLeft: '44px', height: '42px' }}
              />
            </div>
          </div>

          {/* Filter Kategori */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontSize: '13px', fontWeight: '500' }}>
              Kategori Pengeluaran
            </label>
            <CustomSelect
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              options={[
                { value: '', label: 'Semua Kategori' },
                ...categories.map(cat => ({ value: cat.id, label: cat.name }))
              ]}
              placeholder="Semua Kategori"
              searchable={categories.length > 5}
            />
          </div>

          {/* Pencarian Keterangan / Akun */}
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontSize: '13px', fontWeight: '500' }}>
              Cari Keterangan / Akun
            </label>
            <div style={{ position: 'relative', display: 'flex' }}>
              <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', zIndex: 2 }} />
              <input
                type="text"
                placeholder="Cari pengeluaran / akun..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="premium-input"
                style={{ width: '100%', paddingLeft: '44px', height: '42px' }}
              />
            </div>
          </div>
        </div>

        {/* Date Shortcut Buttons */}
        <DateShortcutButtons 
          startDate={startDate} 
          endDate={endDate} 
          onSelectRange={(start, end) => {
            setStartDate(start);
            setEndDate(end);
          }} 
        />
      </div>

      {/* Main Table Card */}
      <div className="glass" style={{
        backgroundColor: 'var(--bg-panel)',
        borderRadius: 'var(--radius-lg)',
        padding: '24px',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-sm)'
      }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '50px 20px', color: 'var(--text-muted)' }}>
            <div style={{ display: 'inline-block', marginBottom: '12px' }}>
              <TrendingDown size={32} style={{ opacity: 0.5, animation: 'pulse 1.5s infinite' }} />
            </div>
            <div>Memuat data pengeluaran...</div>
          </div>
        ) : (
          <div className="table-responsive">
            <Pagination 
              position="top"
              currentPage={currentPage} 
              totalItems={filteredExpenses.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
              onItemsPerPageChange={setItemsPerPage}
              label="pengeluaran"
            />
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Kategori</th>
                  <th>Akun Sumber Dana</th>
                  <th>Keterangan</th>
                  <th style={{ textAlign: 'right' }}>Nominal</th>
                  <th style={{ width: '80px', textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedData.length > 0 ? (
                  paginatedData.map((expense) => (
                    <tr key={expense.id}>
                      <td style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Calendar size={14} style={{ color: 'var(--text-muted)' }} />
                          {formatDateTime(expense.created_at || expense.date)}
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-info">
                          <Tag size={12} />
                          {expense.expense_category?.name || '-'}
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-neutral">
                          <CreditCard size={12} />
                          {expense.account?.name || '-'}
                        </span>
                      </td>
                      <td style={{ fontWeight: '500' }}>{expense.description}</td>
                      <td style={{ textAlign: 'right', fontWeight: '700', color: 'var(--danger)' }}>
                        {formatCurrency(expense.amount)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <button
                            onClick={() => handleDelete(expense.id)}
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
                    <td colSpan="6" style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                      <FileText size={40} style={{ opacity: 0.25, margin: '0 auto 12px auto', display: 'block' }} />
                      <p style={{ fontWeight: '600', margin: '0 0 4px 0', color: 'var(--text-main)' }}>Tidak ada data pengeluaran</p>
                      <p style={{ fontSize: '13px', margin: 0 }}>Coba sesuaikan filter tanggal atau tambah pengeluaran baru.</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <Pagination 
              position="bottom"
              currentPage={currentPage} 
              totalItems={filteredExpenses.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
            />
          </div>
        )}
      </div>

      {/* Modal Tambah Pengeluaran */}
      {showModal && (
        <div 
          onClick={() => { if (!submitting) setShowModal(false); }}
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
            borderRadius: 'var(--radius-lg)',
            width: '100%',
            maxWidth: '520px',
            boxShadow: 'var(--shadow-lg)'
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '20px 24px',
              borderBottom: '1px solid var(--border)'
            }}>
              <h2 style={{ fontSize: '18px', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>
                Tambah Pengeluaran Baru
              </h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => { if (!submitting) setShowModal(false); }}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.5 : 1 }}
              >
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} style={{ padding: '24px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '500', fontSize: '14px' }}>
                    Kategori Pengeluaran
                  </label>
                  <CustomSelect
                    value={formData.expense_category_id}
                    onChange={(e) => setFormData({...formData, expense_category_id: e.target.value})}
                    options={categories.map(cat => ({ value: cat.id, label: cat.name }))}
                    placeholder="Pilih Kategori..."
                    searchable={true}
                    required
                  />
                </div>
                
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '500', fontSize: '14px' }}>
                    Akun Sumber Dana (Kas / Bank)
                  </label>
                  <CustomSelect
                    value={formData.account_id}
                    onChange={(e) => setFormData({...formData, account_id: e.target.value})}
                    options={accounts.filter(acc => acc.type === 'Aset' && !['1102', '1103'].includes(String(acc.code))).map(acc => ({
                      value: acc.id,
                      label: `${String(acc.code) === '1101' ? '💵' : '🏦'} ${acc.name}`,
                      sublabel: `${acc.code} • Saldo: ${formatCurrency(acc.balance || 0)}`
                    }))}
                    placeholder="Pilih Akun Sumber Dana..."
                    required
                  />
                </div>
                
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '500', fontSize: '14px' }}>
                    Nominal (Rp)
                  </label>
                  <CurrencyInput
                    required
                    value={formData.amount}
                    onChange={(val) => setFormData({...formData, amount: val})}
                    placeholder="0"
                  />
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-main)', fontWeight: '500', fontSize: '14px' }}>
                    Keterangan
                  </label>
                  <div style={{ position: 'relative' }}>
                    <FileText size={18} style={{ position: 'absolute', left: '16px', top: '16px', color: 'var(--text-muted)' }} />
                    <textarea
                      required
                      value={formData.description}
                      onChange={(e) => setFormData({...formData, description: e.target.value})}
                      className="premium-input"
                      placeholder="Contoh: Pembelian token listrik toko..."
                      rows="3"
                      style={{
                        width: '100%',
                        padding: '12px 16px 12px 46px',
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

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '28px' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => { if (!submitting) setShowModal(false); }}
                  className="btn-outline hover-bg"
                  style={{
                    padding: '10px 20px',
                    backgroundColor: 'transparent',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--text-main)',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    opacity: submitting ? 0.6 : 1,
                    fontWeight: '600'
                  }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="checkout-btn hover-scale"
                  style={{
                    padding: '10px 24px',
                    backgroundColor: 'var(--accent)',
                    color: 'white',
                    border: 'none',
                    borderRadius: 'var(--radius-md)',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    fontWeight: '600',
                    opacity: submitting ? 0.7 : 1
                  }}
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
        onCancel={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
        loading={confirmConfig.loading}
      />
    </div>
  );
};

export default Expenses;
