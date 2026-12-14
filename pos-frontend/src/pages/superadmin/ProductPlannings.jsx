import React, { useState, useEffect, useRef } from 'react';
import Pagination from '../../components/Pagination';
import CurrencyInput from '../../components/CurrencyInput';
import CustomSelect from '../../components/CustomSelect';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import api from '../../api';
import toast from 'react-hot-toast';
import { ShoppingCart, Plus, CheckCircle, X, Trash2, CreditCard, Search, Calendar, Wallet, Check, AlertCircle, Package, RotateCcw, Clock, Info, AlertTriangle, ChevronDown, ChevronUp, Lock } from 'lucide-react';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import useOpenCashierSessions from '../../hooks/useOpenCashierSessions';
import Cash1101LockBanner from '../../components/Cash1101LockBanner';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { id } from 'date-fns/locale';
import DateShortcutButtons from '../../components/DateShortcutButtons';
import ConfirmModal from '../../components/ConfirmModal';
import { formatLocalDate } from '../../utils/date';

const ProductPlannings = () => {
  const [plannings, setPlannings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingDeps, setLoadingDeps] = useState(true);
  const requestIdRef = useRef(0);
  const [showModal, setShowModal] = useState(false);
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
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [products, setProducts] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedPo, setSelectedPo] = useState(null);
  const [payAccountId, setPayAccountId] = useState('');

  // Retur Pembelian state
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnPo, setReturnPo] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [returnNotes, setReturnNotes] = useState('');
  const [returnAccountId, setReturnAccountId] = useState('');
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  const initialFormState = {
    supplier_id: '',
    notes: '',
    details: []
  };
  const [formData, setFormData] = useState(initialFormState);

  const handleOpenCreateModal = () => {
    setFormData(initialFormState);
    setShowModal(true);
  };

  const handleCloseCreateModal = () => {
    if (submitting) return;
    setShowModal(false);
    setFormData(initialFormState);
  };

  const fetchPlannings = async (silent = false) => {
    if (startDate && endDate && startDate > endDate) return;
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const params = {};
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      const response = await api.get('/product-plannings', { params });
      if (requestId !== requestIdRef.current) return;
      setPlannings(response.data?.data || response.data || []);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (!silent) toast.error('Gagal memuat daftar pembelian (PO)');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  const fetchDependencies = async (silent = false) => {
    if (!silent) setLoadingDeps(true);
    try {
      const [suppRes, matRes, prodRes, accRes] = await Promise.all([
        api.get('/suppliers'),
        api.get('/materials'),
        api.get('/products'),
        api.get('/accounts')
      ]);
      setSuppliers(suppRes.data?.data || suppRes.data || []);
      setMaterials(matRes.data?.data || matRes.data || []);
      setProducts(prodRes.data?.data || prodRes.data || []);
      setAccounts(accRes.data?.data || accRes.data || []);
    } catch (error) {
      if (!silent) toast.error('Gagal memuat data referensi form');
    } finally {
      if (!silent) setLoadingDeps(false);
    }
  };

  useEffect(() => {
    fetchDependencies();
  }, []);

  useEffect(() => {
    if (startDate && endDate && startDate > endDate) {
      toast.error('Tanggal Mulai tidak boleh melebihi Tanggal Akhir');
      return;
    }
    fetchPlannings();
  }, [startDate, endDate]);

  useAutoRefresh(fetchPlannings, 15000);

  const { openSessionsCount, hasOpenSession, refreshOpenSessions } = useOpenCashierSessions();
  const selectedPayAccount = accounts.find(a => String(a.id) === String(payAccountId));
  const isPayCash1101OutflowLocked = hasOpenSession && String(selectedPayAccount?.code) === '1101';
  const payCash1101LockMessage = `🔒 Ada ${openSessionsCount} sesi kasir sedang aktif — pelunasan PO dari Kas Fisik (1101) dikunci sampai seluruh sesi kasir ditutup (atau pilih rekening Bank).`;

  const handleReceive = (id) => {
    const po = plannings.find(p => p.id === id);
    const poNum = po?.planning_number || `#${id}`;
    setConfirmConfig({
      isOpen: true,
      title: 'Terima Barang PO',
      message: (
        <span>
          Apakah Anda yakin ingin memproses penerimaan barang untuk PO <strong>{poNum}</strong>?
          <br /><br />
          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Stok fisik dan catatan nilai persediaan akan otomatis diperbarui ke sistem gudang.
          </span>
        </span>
      ),
      confirmText: 'Ya, Terima Barang',
      cancelText: 'Batal',
      confirmVariant: 'success',
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, loading: true }));
        try {
          await api.post(`/product-plannings/${id}/receive`);
          toast.success('Barang PO berhasil diterima');
          setConfirmConfig(prev => ({ ...prev, isOpen: false, loading: false }));
          fetchPlannings();
        } catch (error) {
          const errorMsg = error.response?.data?.message || 'Gagal menerima barang PO';
          toast.error(errorMsg);
          console.error(error);
          setConfirmConfig(prev => ({ ...prev, loading: false }));
        }
      }
    });
  };

  const handleDelete = (id) => {
    const po = plannings.find(p => p.id === id);
    const poNum = po?.planning_number || `#${id}`;
    setConfirmConfig({
      isOpen: true,
      title: 'Batalkan Pembelian (PO)',
      message: (
        <span>
          Apakah Anda yakin ingin membatalkan/menghapus <strong>{poNum}</strong>?
          <br /><br />
          <span style={{ fontSize: '0.85rem', color: 'var(--danger)' }}>
            Tindakan ini permanen dan tidak dapat dikembalikan.
          </span>
        </span>
      ),
      confirmText: 'Ya, Batalkan PO',
      cancelText: 'Kembali',
      confirmVariant: 'danger',
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, loading: true }));
        try {
          await api.delete(`/product-plannings/${id}`);
          toast.success('PO berhasil dibatalkan');
          setConfirmConfig(prev => ({ ...prev, isOpen: false, loading: false }));
          fetchPlannings();
        } catch (error) {
          const errorMsg = error.response?.data?.message || 'Gagal membatalkan PO';
          toast.error(errorMsg);
          console.error(error);
          setConfirmConfig(prev => ({ ...prev, loading: false }));
        }
      }
    });
  };

  const handleOpenReturnModal = async (po) => {
    setReturnPo(po);
    // Inisialisasi item retur dari detail PO, kurangi dengan jumlah yang sudah pernah diretur
    const items = (po.details || []).map(detail => {
      const alreadyReturnedQty = (po.returns || []).reduce((sum, ret) => {
        const matching = (ret.details || []).filter(d => 
          String(d.returnable_id) === String(detail.purchasable_id) && 
          String(d.returnable_type) === String(detail.purchasable_type)
        );
        return sum + matching.reduce((s, d) => s + (parseFloat(d.quantity) || 0), 0);
      }, 0);
      const maxQuantity = Math.max(0, parseFloat(detail.quantity || 0) - alreadyReturnedQty);

      return {
        detail_id: detail.id,
        name: detail.purchasable?.name || 'Item',
        unit: detail.purchasable?.unit || '',
        purchased_quantity: parseFloat(detail.quantity || 0),
        already_returned_quantity: alreadyReturnedQty,
        max_quantity: maxQuantity,
        price_per_unit: parseFloat(detail.price_per_unit || 0),
        quantity: 0,
        purchasable_type: detail.purchasable_type || '',
      };
    });
    setReturnItems(items);
    setReturnNotes('');

    if (po.payment_status === 'paid') {
      const pickDefaultAccount = (accList) => {
        const eligible = accList.filter(acc => Boolean(acc.is_cash_account));
        const cashAcc = eligible.find(a => String(a.code) === '1101');
        return cashAcc ? String(cashAcc.id) : (eligible[0] ? String(eligible[0].id) : '');
      };
      setReturnAccountId(pickDefaultAccount(accounts));
      setShowReturnModal(true);
      try {
        const accRes = await api.get('/accounts');
        const accList = accRes.data?.data || accRes.data || [];
        setAccounts(accList);
        setReturnAccountId((prev) => prev || pickDefaultAccount(accList));
      } catch (e) {
        console.error('Failed to refresh accounts for return:', e);
      }
    } else {
      setReturnAccountId('');
      setShowReturnModal(true);
    }
  };

  const handleCloseReturnModal = () => {
    if (returnSubmitting) return;
    setShowReturnModal(false);
    setReturnPo(null);
    setReturnItems([]);
    setReturnNotes('');
    setReturnAccountId('');
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (returnSubmitting) return;

    const itemsToReturn = returnItems.filter(i => i.quantity !== '' && Number(i.quantity) > 0);
    if (itemsToReturn.length === 0) {
      return toast.error('Masukkan jumlah retur minimal untuk satu item.');
    }

    for (const item of itemsToReturn) {
      const qty = Number(item.quantity);
      const isProduct = Boolean(item.purchasable_type?.includes('Product'));
      if (!Number.isFinite(qty) || qty > item.max_quantity) {
        return toast.error(`Jumlah retur untuk ${item.name} melebihi batas maksimal (${item.max_quantity}).`);
      }
      if (isProduct) {
        if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) {
          return toast.error(`Jumlah retur produk ${item.name} harus berupa bilangan bulat antara 1 hingga 1.000.000.`);
        }
      } else {
        if (qty < 0.0001 || qty > 1000000) {
          return toast.error(`Jumlah retur bahan ${item.name} harus antara 0,0001 hingga 1.000.000.`);
        }
      }
    }

    const trimmedReturnNotes = returnNotes.trim();
    if (trimmedReturnNotes.length > 1000) {
      return toast.error('Catatan retur maksimal 1000 karakter.');
    }

    if (returnPo?.payment_status === 'paid' && !returnAccountId) {
      return toast.error('Pilih akun kas/bank penerima dana retur terlebih dahulu.');
    }

    setReturnSubmitting(true);
    try {
      const payload = {
        notes: trimmedReturnNotes,
        items: itemsToReturn.map(i => ({ detail_id: i.detail_id, quantity: Number(i.quantity) })),
      };
      if (returnPo?.payment_status === 'paid' && returnAccountId) {
        payload.account_id = returnAccountId;
      }
      await api.post(`/product-plannings/${returnPo.id}/returns`, payload);
      toast.success('Retur pembelian berhasil dicatat!');
      setShowReturnModal(false);
      setReturnPo(null);
      setReturnItems([]);
      setReturnNotes('');
      setReturnAccountId('');
      fetchPlannings();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mencatat retur pembelian');
      console.error(error);
    } finally {
      setReturnSubmitting(false);
    }
  };

  const handleOpenPayModal = async (po) => {
    setSelectedPo(po);
    refreshOpenSessions();
    setShowPayModal(true);
    try {
      const accRes = await api.get('/accounts');
      const accList = accRes.data?.data || accRes.data || [];
      setAccounts(accList);

      const eligible = accList.filter(acc => Boolean(acc.is_cash_account));
      const poOriginalAmount = parseFloat(po?.total_amount || 0);
      const poReturnedAmount = parseFloat(po?.total_returned_amount || (po?.returns || []).reduce((sum, r) => sum + (parseFloat(r.total_amount) || 0), 0) || 0);
      const poAmount = Math.max(0, poOriginalAmount - poReturnedAmount);
      const cashAcc = eligible.find(a => String(a.code) === '1101');

      if (cashAcc && (cashAcc.balance || 0) >= poAmount) {
        setPayAccountId(cashAcc.id);
      } else {
        const sufficientAcc = eligible.find(a => (a.balance || 0) >= poAmount);
        if (sufficientAcc) {
          setPayAccountId(sufficientAcc.id);
        } else if (cashAcc) {
          setPayAccountId(cashAcc.id);
        } else if (eligible.length > 0) {
          setPayAccountId(eligible[0].id);
        }
      }
    } catch (e) {
      console.error('Failed to load accounts for payment:', e);
    }
  };

  const handleClosePayModal = () => {
    if (submitting) return;
    setShowPayModal(false);
    setSelectedPo(null);
    setPayAccountId('');
  };

  const handlePay = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!payAccountId) return toast.error('Pilih akun pembayaran');

    const selectedAccount = accounts.find(a => String(a.id) === String(payAccountId));
    if (hasOpenSession && String(selectedAccount?.code) === '1101') {
      return toast.error(payCash1101LockMessage);
    }
    const poOriginalAmount = parseFloat(selectedPo?.total_amount || 0);
    const poReturnedAmount = parseFloat(selectedPo?.total_returned_amount || (selectedPo?.returns || []).reduce((sum, r) => sum + (parseFloat(r.total_amount) || 0), 0) || 0);
    const poAmount = Math.max(0, poOriginalAmount - poReturnedAmount);
    if (selectedAccount && (selectedAccount.balance || 0) < poAmount) {
      return toast.error(`Saldo ${selectedAccount.name} tidak mencukupi untuk melakukan pembayaran`);
    }

    setSubmitting(true);
    try {
      await api.post(`/payments/purchase/${selectedPo.id}`, { account_id: payAccountId });
      toast.success('Pembayaran PO berhasil dilunasi');
      setShowPayModal(false);
      setSelectedPo(null);
      setPayAccountId('');
      fetchPlannings();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal melakukan pembayaran');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDetail = () => {
    if (submitting) return;
    setFormData(prev => ({
      ...prev,
      details: [
        ...prev.details,
        { item_type: 'material', item_id: '', quantity: 1, price_per_unit: 0 }
      ]
    }));
  };

  const handleDetailChange = (index, field, value) => {
    if (submitting) return;
    const newDetails = formData.details.map((item) => ({ ...item }));

    if (field === 'item_id' && value !== '' && value !== null && value !== undefined) {
      const currentType = newDetails[index].item_type;
      const isDuplicate = newDetails.some(
        (d, idx) => idx !== index && d.item_type === currentType && String(d.item_id) === String(value)
      );
      if (isDuplicate) {
        toast.error('Barang/bahan ini sudah ada di daftar pembelian! Ubah jumlah pada baris yang sudah ada.');
        return;
      }
    }

    newDetails[index][field] = value;

    // Reset item_id if item_type changes
    if (field === 'item_type') {
      newDetails[index].item_id = '';
    }

    setFormData(prev => ({ ...prev, details: newDetails }));
  };

  const handleRemoveDetail = (index) => {
    if (submitting) return;
    const newDetails = formData.details.filter((_, i) => i !== index);
    setFormData(prev => ({ ...prev, details: newDetails }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!formData.supplier_id) {
      return toast.error('Silakan pilih supplier terlebih dahulu');
    }
    if (formData.details.length === 0) {
      return toast.error('Silakan tambahkan minimal 1 item pembelian');
    }

    // Validasi setiap baris detail & cegah item duplikat
    const seenItems = new Set();
    for (let i = 0; i < formData.details.length; i++) {
      const d = formData.details[i];
      if (!d.item_id) {
        return toast.error(`Baris ke-${i + 1}: Silakan pilih barang/bahan yang akan dibeli`);
      }
      const itemKey = `${d.item_type}:${d.item_id}`;
      if (seenItems.has(itemKey)) {
        return toast.error(`Baris ke-${i + 1}: Barang/bahan duplikat tidak diperbolehkan dalam satu PO`);
      }
      seenItems.add(itemKey);

      const qty = Number(d.quantity);
      if (d.quantity === '' || !Number.isFinite(qty) || !Number.isInteger(qty) || qty < 1 || qty > 1000000) {
        return toast.error(`Baris ke-${i + 1}: Jumlah beli harus berupa bilangan bulat antara 1 hingga 1.000.000`);
      }
      const price = Number(d.price_per_unit);
      if (d.price_per_unit === undefined || d.price_per_unit === '' || !Number.isFinite(price) || price < 0 || price > 999999999999) {
        return toast.error(`Baris ke-${i + 1}: Harga satuan harus antara Rp 0 hingga Rp 999.999.999.999`);
      }
    }

    const trimmedNotes = String(formData.notes || '').trim();
    if (trimmedNotes.length > 1000) {
      return toast.error('Catatan tambahan maksimal 1000 karakter');
    }

    const payload = {
      supplier_id: formData.supplier_id,
      notes: trimmedNotes,
      details: formData.details.map((d) => ({
        item_type: d.item_type,
        item_id: d.item_id,
        quantity: Number(d.quantity),
        price_per_unit: Number(d.price_per_unit),
      })),
    };

    setSubmitting(true);
    try {
      await api.post('/product-plannings', payload);
      toast.success('Purchase order berhasil dibuat');
      setShowModal(false);
      setFormData(initialFormState);
      fetchPlannings();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal membuat purchase order');
    } finally {
      setSubmitting(false);
    }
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

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount || 0);
  };

  const filteredPlannings = plannings.filter(po => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return po.planning_number?.toLowerCase().includes(q) || 
      po.supplier?.name?.toLowerCase().includes(q) || 
      po.notes?.toLowerCase().includes(q) || 
      po.status?.toLowerCase().includes(q);
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [showDateFilter, setShowDateFilter] = useState(false);
  const totalPages = Math.max(1, Math.ceil(filteredPlannings.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredPlannings.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <PageHeader
        title="Pembelian (PO)"
        description="Kelola daftar pembelian barang dan bahan baku ke supplier."
        actions={
          <button type="button" onClick={handleOpenCreateModal} className="btn-primary">
            <Plus size={16} />
            <span>Buat PO Baru</span>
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
                placeholder="Cari nomor PO, supplier, catatan..."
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
          <table className="dt-table" style={{ minWidth: '940px' }}>
            <thead>
              <tr>
                <th style={{ width: '140px' }}>Nomor PO</th>
                <th>Supplier</th>
                <th>Item Pembelian</th>
                <th style={{ width: '145px' }}>Tanggal</th>
                <th>Catatan</th>
                <th className="dt-num" style={{ width: '150px' }}>Total Biaya</th>
                <th style={{ width: '125px' }}>Status</th>
                <th className="text-right" style={{ width: '175px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={8} />
              ) : paginatedData.length === 0 ? (
                <EmptyState
                  icon={ShoppingCart}
                  title="Tidak ada data pembelian"
                  description={searchQuery || startDate || endDate ? 'Tidak ada pembelian yang cocok dengan filter / pencarian.' : 'Buat Purchase Order baru untuk mencatat pembelian barang.'}
                  colSpan={8}
                />
              ) : (
                paginatedData.map(po => (
                  <tr key={po.id}>
                    <td>
                      <span className="dt-code">{po.planning_number}</span>
                    </td>
                    <td>
                      <div className="dt-cell-title">{po.supplier?.name || '-'}</div>
                    </td>
                    <td style={{ maxWidth: '250px' }}>
                      {(po.details || []).length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {(po.details || []).map((detail, idx) => {
                            const detailReturnedQty = (po.returns || []).reduce((sum, ret) => {
                              const matching = (ret.details || []).filter(d =>
                                String(d.returnable_id) === String(detail.purchasable_id) &&
                                String(d.returnable_type) === String(detail.purchasable_type)
                              );
                              return sum + matching.reduce((s, d) => s + (parseFloat(d.quantity) || 0), 0);
                            }, 0);

                            return (
                              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <StatusBadge variant="info" size="sm">
                                  {detail.purchasable?.name || '-'}
                                </StatusBadge>
                                <span className="tabular-nums" style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                  ×{Number(detail.quantity).toLocaleString('id-ID')} {detail.purchasable?.unit || ''}
                                </span>
                                {detailReturnedQty > 0 && (
                                  <StatusBadge variant="warning" size="sm">
                                    {detailReturnedQty} diretur
                                  </StatusBadge>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>-</span>
                      )}
                    </td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>{formatDateTime(po.created_at)}</td>
                    <td style={{ color: 'var(--text-muted)', maxWidth: '180px' }}>
                      <div className="dt-cell-sub" title={po.notes || ''}>{po.notes || '-'}</div>
                    </td>
                    <td className="dt-num">
                      {(() => {
                        const totalReturned = parseFloat(po.total_returned_amount || (po.returns || []).reduce((sum, r) => sum + (parseFloat(r.total_amount) || 0), 0) || 0);
                        const netTotal = Math.max(0, parseFloat(po.total_amount) - totalReturned);

                        if (totalReturned > 0) {
                          return (
                            <div>
                              <div>Rp {netTotal.toLocaleString('id-ID')}</div>
                              <div style={{ fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px', marginTop: '2px', flexWrap: 'wrap', fontWeight: 500 }}>
                                <span style={{ textDecoration: 'line-through', color: 'var(--text-muted)' }}>
                                  Rp {parseFloat(po.total_amount).toLocaleString('id-ID')}
                                </span>
                                <span style={{ color: 'var(--warning)', fontWeight: 600 }}>
                                  (-Rp {totalReturned.toLocaleString('id-ID')})
                                </span>
                              </div>
                            </div>
                          );
                        }

                        return <span>Rp {parseFloat(po.total_amount).toLocaleString('id-ID')}</span>;
                      })()}
                    </td>
                    <td>
                      <StatusBadge
                        variant={po.status?.toLowerCase() === 'completed' ? 'success' : po.status?.toLowerCase() === 'pending' ? 'warning' : 'neutral'}
                        icon={po.status?.toLowerCase() === 'completed' ? CheckCircle : Clock}
                        style={{ textTransform: 'capitalize' }}
                      >
                        {po.status}
                      </StatusBadge>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {po.status?.toLowerCase() === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleReceive(po.id)}
                              title="Terima Barang"
                              className="dt-action-btn primary"
                            >
                              <CheckCircle size={13} />
                              <span>Terima</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(po.id)}
                              title="Batal / Hapus PO"
                              className="dt-action-btn danger"
                            >
                              <X size={13} />
                              <span>Batal</span>
                            </button>
                          </>
                        )}
                        {po.status?.toLowerCase() === 'completed' && po.payment_status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleOpenPayModal(po)}
                            title="Bayar PO"
                            className="dt-action-btn primary"
                          >
                            <CreditCard size={13} />
                            <span>Bayar</span>
                          </button>
                        )}
                        {po.payment_status === 'paid' && (
                          <StatusBadge variant="success" icon={CheckCircle} size="sm">
                            Lunas
                          </StatusBadge>
                        )}
                        {po.status?.toLowerCase() === 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleOpenReturnModal(po)}
                            title="Retur Pembelian"
                            className="dt-action-btn"
                          >
                            <RotateCcw size={13} />
                            <span>Retur</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredPlannings.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="pembelian"
        />
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={handleCloseCreateModal} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1050 }}>
          <div className="modal-content ui-card animate-slide-up custom-scrollbar" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', borderRadius: '14px', position: 'relative' }}>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCloseCreateModal}
              className="btn-icon"
              style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px', opacity: submitting ? 0.5 : 1 }}
              aria-label="Tutup"
            >
              <X size={16} />
            </button>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-main)' }}>Buat PO Baru</h2>
            
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Supplier <span style={{color: 'var(--danger)'}}>*</span></label>
                <CustomSelect 
                  value={formData.supplier_id}
                  onChange={(e) => setFormData({...formData, supplier_id: e.target.value})}
                  options={suppliers.map(s => ({ value: s.id, label: s.name }))}
                  placeholder={loadingDeps ? 'Memuat supplier...' : 'Pilih Supplier...'}
                  searchable={true}
                  disabled={submitting || loadingDeps}
                  required
                />
              </div>

              <div style={{ padding: '1.5rem', borderRadius: '16px', background: 'var(--bg-main)', border: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.1rem' }}>Daftar Barang</h3>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleAddDetail}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.1)', color: 'var(--accent)', border: 'none', fontWeight: 'bold', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.6 : 1, transition: 'all 0.2s' }}
                  >
                    <Plus size={16} /> Tambah Barang
                  </button>
                </div>

                {formData.details.length > 0 && (
                  <div style={{ display: 'flex', gap: '10px', marginBottom: '8px', paddingRight: '44px' }}>
                    <div style={{ flex: '1 1 20%', fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>Jenis</div>
                    <div style={{ flex: '1 1 40%', fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>Nama Barang</div>
                    <div style={{ flex: '1 1 15%', fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>Jumlah</div>
                    <div style={{ flex: '1 1 20%', fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>Harga/Unit</div>
                  </div>
                )}

                {formData.details.map((detail, index) => (
                  <div key={index} style={{ display: 'flex', gap: '10px', marginBottom: '12px', alignItems: 'flex-start' }}>
                    <div style={{ flex: '1 1 20%' }}>
                      <CustomSelect 
                        value={detail.item_type}
                        onChange={(e) => handleDetailChange(index, 'item_type', e.target.value)}
                        options={[
                          { value: 'material', label: 'Bahan Baku' },
                          { value: 'product', label: 'Produk' }
                        ]}
                        disabled={submitting}
                      />
                    </div>
                    <div style={{ flex: '1 1 40%' }}>
                      <CustomSelect
                        value={detail.item_id}
                        onChange={(e) => handleDetailChange(index, 'item_id', e.target.value)}
                        options={detail.item_type === 'material'
                          ? materials.map(m => ({ value: m.id, label: m.name }))
                          : products.map(p => ({ value: p.id, label: p.name }))
                        }
                        placeholder={loadingDeps ? 'Memuat daftar...' : 'Pilih Barang...'}
                        searchable={true}
                        disabled={submitting || loadingDeps}
                        required
                      />
                    </div>
                    <div style={{ flex: '1 1 15%' }}>
                      <input 
                        type="number"
                        className="premium-input"
                        style={{ width: '100%', padding: '8px' }}
                        placeholder="Jumlah"
                        value={detail.quantity}
                        onChange={(e) => handleDetailChange(index, 'quantity', e.target.value)}
                        min="1"
                        max="1000000"
                        step="1"
                        disabled={submitting}
                        required
                      />
                    </div>
                    <div style={{ flex: '1 1 20%' }}>
                      <CurrencyInput 
                        value={detail.price_per_unit}
                        onChange={(val) => handleDetailChange(index, 'price_per_unit', val)}
                        placeholder="Harga"
                        disabled={submitting}
                        required
                        style={{ padding: '8px' }}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      style={{ padding: '0.5rem', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', border: 'none', borderRadius: '8px', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.5 : 1 }}
                      onClick={() => handleRemoveDetail(index)}
                    >
                      <Trash2 size={20} />
                    </button>
                  </div>
                ))}
                {formData.details.length === 0 && (
                  <p style={{ color: 'var(--text-muted)', textAlign: 'center', fontStyle: 'italic', padding: '1rem 0' }}>Belum ada barang ditambahkan. Klik 'Tambah Barang'.</p>
                )}
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Catatan Tambahan</label>
                <textarea
                  className="premium-input"
                  value={formData.notes}
                  onChange={(e) => setFormData({...formData, notes: e.target.value})}
                  rows="3"
                  maxLength={1000}
                  disabled={submitting}
                  placeholder="Catatan opsional (opsional)..."
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button 
                  type="button" 
                  disabled={submitting} 
                  onClick={handleCloseCreateModal} 
                  className="btn-outline" 
                  style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.6 : 1 }}
                >
                  Batal
                </button>
                <button 
                  type="submit" 
                  disabled={submitting} 
                  style={{ flex: 1, background: submitting ? 'var(--text-muted)' : 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: submitting ? 'not-allowed' : 'pointer', transition: 'all 0.2s', boxShadow: submitting ? 'none' : '0 4px 12px rgba(59,130,246,0.3)', opacity: submitting ? 0.8 : 1 }}
                >
                  {submitting ? 'Menyimpan...' : 'Simpan PO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPayModal && (() => {
        const eligibleAccounts = accounts.filter(acc => Boolean(acc.is_cash_account));
        const selectedAccount = accounts.find(a => String(a.id) === String(payAccountId));
        const poOriginalAmount = parseFloat(selectedPo?.total_amount || 0);
        const poReturnedAmount = parseFloat(selectedPo?.total_returned_amount || (selectedPo?.returns || []).reduce((sum, r) => sum + (parseFloat(r.total_amount) || 0), 0) || 0);
        const poAmount = Math.max(0, poOriginalAmount - poReturnedAmount);
        const accBalance = selectedAccount ? (selectedAccount.balance || 0) : 0;
        const isSufficient = selectedAccount ? (accBalance >= poAmount) : false;
        const remainingBalance = accBalance - poAmount;

        return (
          <div 
            className="modal-overlay" 
            onClick={handleClosePayModal} 
            style={{ 
              position: 'fixed', 
              top: 0, 
              left: 0, 
              right: 0, 
              bottom: 0, 
              backgroundColor: 'rgba(9, 9, 11, 0.55)', 
              display: 'flex', 
              justifyContent: 'center', 
              alignItems: 'flex-start', 
              paddingTop: 'clamp(2rem, 5vh, 4rem)',
              overflowY: 'auto',
              zIndex: 1050, 
              padding: '1rem' 
            }}
          >
            <div 
              className="modal-content ui-card animate-slide-up" 
              onClick={(e) => e.stopPropagation()} 
              style={{ 
                width: '100%', 
                maxWidth: '520px', 
                maxHeight: '92vh',
                overflowY: 'auto',
                padding: '1.5rem', 
                borderRadius: '14px', 
                position: 'relative' 
              }}
            >
              {/* Tombol Tutup */}
              <button 
                type="button"
                disabled={submitting}
                onClick={handleClosePayModal} 
                style={{ 
                  position: 'absolute', 
                  right: '1.25rem', 
                  top: '1.25rem', 
                  background: 'transparent', 
                  border: 'none', 
                  color: 'var(--text-muted)', 
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.5 : 1,
                  padding: '4px',
                  borderRadius: '8px'
                }}
              >
                <X size={22} />
              </button>

              {/* Header Modal */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1.25rem' }}>
                <div style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: 'rgba(59, 130, 246, 0.12)',
                  color: 'var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <CreditCard size={24} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
                    Bayar Tagihan Pembelian (PO)
                  </h2>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Pelunasan tagihan barang / bahan baku yang telah diterima
                  </p>
                </div>
              </div>

              {/* 1. Kartu Ringkasan Tagihan */}
              <div style={{
                padding: '14px 16px',
                borderRadius: '14px',
                backgroundColor: 'var(--bg-main)',
                border: '1px solid var(--border)',
                marginBottom: '1.25rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '4px' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', color: 'var(--accent)', letterSpacing: '0.5px' }}>
                    Informasi Tagihan
                  </span>
                  <span className="badge badge-neutral" style={{ fontSize: '0.72rem', fontWeight: '600' }}>
                    {selectedPo?.planning_number}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', fontSize: '0.82rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Supplier / Pemasok:</span>
                  <span style={{ fontWeight: '600', color: 'var(--text-main)' }}>
                    {selectedPo?.supplier?.name || 'Tanpa Supplier (Pembelian Bebas)'}
                  </span>
                </div>

                {/* Ringkasan Barang Masuk jika ada */}
                {selectedPo?.details && selectedPo.details.length > 0 && (
                  <div style={{
                    backgroundColor: 'var(--bg-panel)',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    margin: '8px 0',
                    fontSize: '0.78rem',
                    border: '1px solid var(--border)'
                  }}>
                    <div style={{ fontWeight: '600', color: 'var(--text-main)', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Package size={14} style={{ color: 'var(--accent)' }} /> Barang / Bahan Masuk:
                    </div>
                    <div style={{ maxHeight: '110px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {selectedPo.details.map((item, idx) => {
                        const returnedQty = (selectedPo.returns || []).reduce((sum, ret) => {
                          const match = (ret.details || []).filter(d => 
                            String(d.returnable_id) === String(item.purchasable_id) && 
                            String(d.returnable_type) === String(item.purchasable_type)
                          );
                          return sum + match.reduce((s, d) => s + (parseFloat(d.quantity) || 0), 0);
                        }, 0);

                        return (
                          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-main)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <span style={{ color: 'var(--text-secondary)' }}>• {item.purchasable?.name || 'Item'} (x{item.quantity})</span>
                              {returnedQty > 0 && (
                                <span style={{ fontSize: '10px', color: '#ea580c', background: 'rgba(234, 88, 12, 0.1)', padding: '0px 4px', borderRadius: '4px', fontWeight: '700' }}>
                                  ({returnedQty} diretur)
                                </span>
                              )}
                            </div>
                            <span style={{ fontWeight: '600' }}>{formatCurrency(item.subtotal || ((item.price_per_unit || 0) * (item.quantity || 1)))}</span>
                          </div>
                        );
                      })}
                    </div>
                    {poReturnedAmount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#ea580c', fontWeight: '700', marginTop: '6px', paddingTop: '6px', borderTop: '1px dashed var(--border)', fontSize: '0.78rem' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <RotateCcw size={13} /> Pengurangan Retur:
                        </span>
                        <span>- {formatCurrency(poReturnedAmount)}</span>
                      </div>
                    )}
                  </div>
                )}

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: '8px',
                  borderTop: '1px dashed var(--border)',
                  marginTop: '8px'
                }}>
                  <div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-muted)', display: 'block' }}>
                      Total Tagihan {poReturnedAmount > 0 && <span style={{ color: '#ea580c', fontSize: '0.72rem', fontWeight: '700' }}>(Netto / Bersih)</span>}:
                    </span>
                    {poReturnedAmount > 0 && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Awal: <span style={{ textDecoration: 'line-through' }}>{formatCurrency(poOriginalAmount)}</span> · Potong retur: {formatCurrency(poReturnedAmount)}
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--accent)' }}>
                    {formatCurrency(poAmount)}
                  </span>
                </div>
              </div>

              {/* Form Pembayaran */}
              <form onSubmit={handlePay} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* 2. Pilihan Sumber Dana */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <label style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
                      PILIH SUMBER DANA PEMBAYARAN <span style={{ color: 'var(--danger)' }}>*</span>
                    </label>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Klik akun yang ingin dipotong
                    </span>
                  </div>

                  {eligibleAccounts.length === 0 ? (
                    <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--danger)', backgroundColor: 'rgba(239, 68, 68, 0.08)', borderRadius: '12px' }}>
                      Tidak ada akun kas atau bank yang aktif.
                    </div>
                  ) : (
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: eligibleAccounts.length === 1 ? '1fr' : 'repeat(auto-fit, minmax(200px, 1fr))',
                      gap: '0.5rem'
                    }}>
                      {eligibleAccounts.map((acc) => {
                        const isSelected = String(payAccountId) === String(acc.id);
                        const hasEnough = (acc.balance || 0) >= poAmount;
                        const isKasFisik = String(acc.code) === '1101';

                        return (
                          <div
                            key={acc.id}
                            onClick={() => { if (!submitting) setPayAccountId(acc.id); }}
                            style={{
                              padding: '10px 12px',
                              borderRadius: '12px',
                              border: isSelected 
                                ? '2px solid var(--accent)' 
                                : hasEnough 
                                  ? '1px solid var(--border)' 
                                  : '1px solid rgba(239, 68, 68, 0.25)',
                              backgroundColor: isSelected 
                                ? 'rgba(59, 130, 246, 0.08)' 
                                : 'var(--bg-main)',
                              cursor: submitting ? 'not-allowed' : 'pointer',
                              opacity: submitting ? 0.65 : 1,
                              transition: 'all 0.2s ease',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px'
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <div style={{
                                  width: '30px',
                                  height: '30px',
                                  borderRadius: '8px',
                                  backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-input)',
                                  color: isSelected ? '#ffffff' : 'var(--accent)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0
                                }}>
                                  {isKasFisik ? <Wallet size={16} /> : <CreditCard size={16} />}
                                </div>
                                <div>
                                  <div style={{ fontWeight: '700', fontSize: '0.82rem', color: isSelected ? 'var(--accent)' : 'var(--text-main)' }}>
                                    {acc.name}
                                  </div>
                                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                    {isKasFisik ? 'Kas Laci Kasir' : 'Rekening Bank'} ({acc.code})
                                  </div>
                                </div>
                              </div>
                              {isSelected && (
                                <div style={{
                                  width: '18px',
                                  height: '18px',
                                  borderRadius: '50%',
                                  backgroundColor: 'var(--accent)',
                                  color: '#fff',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0
                                }}>
                                  <Check size={12} />
                                </div>
                              )}
                            </div>

                            <div style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginTop: '2px',
                              paddingTop: '6px',
                              borderTop: '1px dashed var(--border)',
                              fontSize: '0.74rem'
                            }}>
                              <span style={{ color: 'var(--text-muted)' }}>Saldo:</span>
                              <span style={{ fontWeight: '700', color: hasEnough ? 'var(--text-main)' : 'var(--danger)' }}>
                                {formatCurrency(acc.balance || 0)}
                              </span>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                              <StatusBadge
                                variant={hasEnough ? 'success' : 'danger'}
                                icon={hasEnough ? CheckCircle : AlertTriangle}
                                size="sm"
                              >
                                {hasEnough ? 'Saldo Cukup' : 'Saldo Kurang'}
                              </StatusBadge>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {isPayCash1101OutflowLocked && (
                  <Cash1101LockBanner message={payCash1101LockMessage} />
                )}

                {/* 3. Kartu Simulasi & Dampak Saldo Real-Time */}
                {selectedAccount && (
                  <div style={{
                    padding: '12px 14px',
                    borderRadius: '12px',
                    backgroundColor: isSufficient ? 'var(--success-soft)' : 'var(--danger-bg)',
                    border: `1px solid ${isSufficient ? 'var(--success-border)' : 'var(--danger-border)'}`
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', marginBottom: '8px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>
                        Alur: <strong>{selectedAccount.name}</strong> → <strong>Pelunasan Tagihan PO</strong>
                      </span>
                      <span style={{ color: isSufficient ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                        {isSufficient ? 'Kas Terpotong Sah' : 'Saldo Tidak Cukup'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Saldo {selectedAccount.name} Sekarang:</span>
                        <span className="tabular-nums" style={{ fontWeight: 600 }}>{formatCurrency(accBalance)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Nominal Tagihan PO:</span>
                        <span className="tabular-nums" style={{ color: 'var(--danger)', fontWeight: 600 }}>- {formatCurrency(poAmount)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', paddingTop: '6px', borderTop: '1px dashed var(--border)', marginTop: '2px' }}>
                        <span style={{ fontWeight: 600, color: isSufficient ? 'var(--text-main)' : 'var(--danger)' }}>
                          {isSufficient ? 'Sisa Saldo Setelah Bayar:' : 'Kekurangan Uang:'}
                        </span>
                        <strong className="tabular-nums" style={{ fontSize: '0.95rem', color: isSufficient ? 'var(--success)' : 'var(--danger)' }}>
                          {isSufficient
                            ? formatCurrency(remainingBalance)
                            : `- ${formatCurrency(poAmount - accBalance)}`
                          }
                        </strong>
                      </div>
                    </div>

                    {isSufficient ? (
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', fontSize: '0.75rem', color: 'var(--success)', marginTop: '8px', paddingTop: '6px', borderTop: '1px dashed var(--success-border)', lineHeight: '1.4' }}>
                        <Info size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                        <span>Saldo <strong>{selectedAccount.name}</strong> akan otomatis terpotong <strong>{formatCurrency(poAmount)}</strong> dan status tagihan PO ini berubah menjadi <strong>Lunas</strong>.</span>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', fontSize: '0.75rem', color: 'var(--danger)', marginTop: '8px', paddingTop: '6px', borderTop: '1px dashed var(--danger-border)', lineHeight: '1.4', fontWeight: 500 }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                        <span>Saldo di <strong>{selectedAccount.name}</strong> tidak mencukupi untuk melunasi tagihan ini. Silakan pilih rekening lain yang saldonya cukup atau lakukan suntik modal terlebih dahulu.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* 4. Action Buttons */}
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleClosePayModal}
                    className="btn-outline"
                    style={{ flex: 1 }}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !payAccountId || !isSufficient || isPayCash1101OutflowLocked}
                    className="btn-primary"
                    style={{ flex: 2 }}
                  >
                    {submitting ? (
                      'Memproses...'
                    ) : !payAccountId ? (
                      'Pilih Rekening / Sumber Dana'
                    ) : isPayCash1101OutflowLocked ? (
                      <>
                        <Lock size={15} />
                        <span>Kas Fisik (1101) Dikunci</span>
                      </>
                    ) : !isSufficient ? (
                      <>
                        <AlertTriangle size={15} />
                        <span>Saldo Tidak Cukup</span>
                      </>
                    ) : (
                      <>
                        <Check size={15} />
                        <span>Konfirmasi Bayar ({formatCurrency(poAmount)})</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
      {/* ═══════════════════════════════════════════════════════
          MODAL: RETUR PEMBELIAN
      ═══════════════════════════════════════════════════════ */}
      {showReturnModal && returnPo && (() => {
        const totalRetur = returnItems.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0) * item.price_per_unit, 0);
        const hasItems = returnItems.some(i => parseFloat(i.quantity) > 0);
        const eligibleRefundAccounts = accounts.filter(acc => Boolean(acc.is_cash_account));
        const canSubmitReturn = hasItems && (returnPo.payment_status !== 'paid' || Boolean(returnAccountId));
        return (
          <div className="modal-overlay" onClick={handleCloseReturnModal} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1050 }}>
            <div className="modal-content ui-card animate-slide-up custom-scrollbar" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '620px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', borderRadius: '14px', position: 'relative' }}>
              <button type="button" disabled={returnSubmitting} onClick={handleCloseReturnModal} className="btn-icon" style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px', opacity: returnSubmitting ? 0.5 : 1 }} aria-label="Tutup"><X size={16} /></button>

              {/* Header */}
              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                  <div style={{ background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', borderRadius: '10px', padding: '8px', display: 'flex' }}>
                    <RotateCcw size={18} style={{ color: 'var(--warning)' }} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-main)' }}>Retur Pembelian (PO)</h2>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Kembalikan barang rusak / cacat / salah kirim ke pihak supplier
                    </p>
                  </div>
                </div>

                <div style={{
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: returnPo.payment_status === 'paid' ? 'var(--success-soft)' : 'var(--warning-soft)',
                  border: `1px solid ${returnPo.payment_status === 'paid' ? 'var(--success-border)' : 'var(--warning-border)'}`,
                  fontSize: '0.82rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>No. Faktur PO:</span>
                    <span className="dt-code">{returnPo.planning_number}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Status Tagihan:</span>
                    {returnPo.payment_status === 'paid' ? (
                      <span style={{ color: 'var(--success)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <CheckCircle size={13} /> Sudah Dibayar — dana retur masuk kembali ke akun kas/bank yang dipilih
                      </span>
                    ) : (
                      <span style={{ color: 'var(--warning)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={13} /> Belum Dibayar — sisa tagihan PO ke supplier otomatis berkurang
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmitReturn} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {returnPo.payment_status === 'paid' && (
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '700', color: 'var(--text-main)', fontSize: '13.5px' }}>
                      Akun Penerima Dana Retur <span style={{ color: 'var(--danger)' }}>*</span>
                    </label>
                    <CustomSelect
                      value={returnAccountId}
                      onChange={(e) => setReturnAccountId(e.target.value)}
                      options={eligibleRefundAccounts.map(acc => ({
                        value: String(acc.id),
                        label: `${acc.name} (${acc.code})`,
                        sublabel: `Saldo: ${formatCurrency(acc.balance || 0)}`,
                      }))}
                      placeholder="Pilih akun Kas / Bank penerima dana retur..."
                      disabled={returnSubmitting}
                      required
                    />
                  </div>
                )}
                {/* Item List */}
                <div>
                  <label style={{ display: 'block', marginBottom: '0.75rem', fontWeight: '700', color: 'var(--text-main)', fontSize: '14px' }}>Item yang Ingin Diretur</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {returnItems.map((item, idx) => {
                      const isFullyReturned = item.max_quantity <= 0;

                      return (
                        <div key={item.detail_id} style={{
                          background: isFullyReturned ? 'rgba(100, 116, 139, 0.08)' : 'var(--bg-input)',
                          borderRadius: '12px',
                          padding: '12px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          border: parseFloat(item.quantity) > 0 ? '1.5px solid rgba(249, 115, 22, 0.5)' : '1.5px solid transparent',
                          opacity: isFullyReturned ? 0.75 : 1,
                          transition: 'border 0.2s'
                        }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: '600', color: 'var(--text-main)', fontSize: '13.5px' }}>{item.name}</div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Beli: {Number(item.purchased_quantity || item.max_quantity).toLocaleString('id-ID')} {item.unit} · @{formatCurrency(item.price_per_unit)}
                              {item.already_returned_quantity > 0 && (
                                <span style={{ color: '#ea580c', marginLeft: '6px', fontWeight: '600' }}>
                                  ({item.already_returned_quantity} diretur sebelumnya)
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11.5px', color: isFullyReturned ? 'var(--text-muted)' : 'var(--text-secondary)', marginTop: '2px' }}>
                              Sisa bisa diretur: <strong>{Number(item.max_quantity).toLocaleString('id-ID')} {item.unit}</strong>
                            </div>
                          </div>

                          {isFullyReturned ? (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600', background: 'var(--bg-panel)', padding: '4px 8px', borderRadius: '6px' }}>
                              Sudah Diretur Semua
                            </span>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <label style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Retur:</label>
                              <input
                                type="number"
                                min="0"
                                max={item.max_quantity}
                                step={item.purchasable_type?.includes('Product') ? '1' : 'any'}
                                value={item.quantity}
                                disabled={returnSubmitting}
                                onChange={e => {
                                  const raw = e.target.value;
                                  let val = raw;
                                  if (raw !== '') {
                                    const num = Number(raw);
                                    if (item.purchasable_type?.includes('Product')) {
                                      val = Number.isFinite(num) ? Math.floor(num) : 0;
                                      if (val < 0) val = 0;
                                      if (val > item.max_quantity) val = Math.floor(item.max_quantity);
                                    } else {
                                      if (!Number.isFinite(num) || num < 0) {
                                        val = 0;
                                      } else if (num > item.max_quantity) {
                                        val = item.max_quantity;
                                      }
                                    }
                                  }
                                  setReturnItems(prev => {
                                    const updated = [...prev];
                                    updated[idx] = { ...updated[idx], quantity: val };
                                    return updated;
                                  });
                                }}
                                style={{ width: '80px', padding: '6px 8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-panel)', color: 'var(--text-main)', fontWeight: '600', textAlign: 'center' }}
                              />
                              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{item.unit}</span>
                            </div>
                          )}

                          {parseFloat(item.quantity) > 0 && (
                            <div style={{ fontSize: '12px', color: '#f97316', fontWeight: '700', whiteSpace: 'nowrap' }}>
                              -{formatCurrency(parseFloat(item.quantity) * item.price_per_unit)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Total Summary */}
                {hasItems && (
                  <div style={{ background: 'rgba(249, 115, 22, 0.08)', border: '1px solid rgba(249, 115, 22, 0.25)', borderRadius: '12px', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: '600', color: 'var(--text-secondary)' }}>Total Nilai Retur</span>
                    <span style={{ fontWeight: '800', fontSize: '1.1rem', color: '#f97316' }}>{formatCurrency(totalRetur)}</span>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '13px' }}>Alasan / Catatan Retur (opsional)</label>
                  <textarea
                    value={returnNotes}
                    onChange={e => setReturnNotes(e.target.value)}
                    placeholder="Misal: Barang rusak, jumlah tidak sesuai, dsb."
                    rows={3}
                    maxLength={1000}
                    disabled={returnSubmitting}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text-main)', fontSize: '13px', resize: 'vertical', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <button type="button" disabled={returnSubmitting} onClick={handleCloseReturnModal} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }}>Batal</button>
                  <button
                    type="submit"
                    disabled={returnSubmitting || !canSubmitReturn}
                    style={{ flex: 2, background: canSubmitReturn ? '#f97316' : 'var(--bg-input)', color: canSubmitReturn ? 'white' : 'var(--text-muted)', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: canSubmitReturn && !returnSubmitting ? 'pointer' : 'not-allowed', transition: 'all 0.2s', boxShadow: canSubmitReturn ? '0 4px 12px rgba(249,115,22,0.3)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  >
                    {returnSubmitting ? 'Memproses...' : <><RotateCcw size={16} /> Konfirmasi Retur {hasItems ? `(${formatCurrency(totalRetur)})` : ''}</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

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

export default ProductPlannings;
