import React, { useState, useEffect } from 'react';
import {
  Building2,
  Users,
  Plus,
  Edit,
  Trash2,
  Search,
  CreditCard,
  CheckCircle2,
  TrendingUp,
  Store,
  X,
  Loader2,
  Shield,
  UserCheck,
  RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { useAuth } from '../../AuthContext';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import CustomSelect from '../../components/CustomSelect';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';

const Stores = () => {
  const { user: currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState('stores'); // 'stores' | 'users'
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Stores State
  const [stores, setStores] = useState([]);
  const [totalStores, setTotalStores] = useState(0);
  const [totalVolume, setTotalVolume] = useState(0);

  // Users State
  const [users, setUsers] = useState([]);

  // Pagination State
  const [storesPage, setStoresPage] = useState(1);
  const [storesPerPage, setStoresPerPage] = useState(10);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPerPage, setUsersPerPage] = useState(10);

  // Modals State
  const [isStoreModalOpen, setIsStoreModalOpen] = useState(false);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Store Form State
  const [storeForm, setStoreForm] = useState({
    store_name: '',
    store_address: '',
    owner_name: '',
    owner_email: '',
    password: '',
    payout_bank_name: '',
    payout_account_number: '',
    payout_account_holder: '',
  });

  // User Form State
  const [userForm, setUserForm] = useState({
    name: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    current_password: '',
    otp: '',
    roles: ['Kasir'],
    store_id: '',
  });
  const [contactOtpSent, setContactOtpSent] = useState(false);
  const [contactOtpTarget, setContactOtpTarget] = useState('');
  const [isSendingContactOtp, setIsSendingContactOtp] = useState(false);

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [storesRes, usersRes] = await Promise.all([
        api.get('/developer/stores'),
        api.get('/users'),
      ]);

      if (storesRes.data) {
        setStores(storesRes.data.stores || []);
        setTotalStores(storesRes.data.total_stores || 0);
        setTotalVolume(storesRes.data.total_volume || 0);
      }

      if (usersRes.data) {
        setUsers(usersRes.data.data || usersRes.data || []);
      }
    } catch (e) {
      if (!silent) toast.error('Gagal memuat data Toko & Pengguna');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, 15000);

  // Handle Store Form Submit
  const handleStoreSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedStoreName = (storeForm.store_name || '').trim();
    const trimmedStoreAddress = (storeForm.store_address || '').trim();
    const trimmedOwnerName = (storeForm.owner_name || '').trim();
    const trimmedOwnerEmail = (storeForm.owner_email || '').trim();
    const requiresOwnerFields = !editingStore || Boolean(editingStore.owner_id);

    if (!trimmedStoreName) {
      return toast.error('Nama toko wajib diisi!');
    }
    if (trimmedStoreName.length > 100) {
      return toast.error('Nama toko maksimal 100 karakter.');
    }
    if (trimmedStoreAddress.length > 255) {
      return toast.error('Alamat toko maksimal 255 karakter.');
    }
    if (requiresOwnerFields && !trimmedOwnerName) {
      return toast.error('Nama pemilik toko wajib diisi!');
    }
    if (trimmedOwnerName.length > 100) {
      return toast.error('Nama pemilik maksimal 100 karakter.');
    }
    if (requiresOwnerFields && !trimmedOwnerEmail) {
      return toast.error('Email pemilik toko wajib diisi!');
    }
    if (trimmedOwnerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedOwnerEmail)) {
      return toast.error('Format email pemilik tidak valid!');
    }
    if (!editingStore && (!storeForm.password || storeForm.password.length < 8)) {
      return toast.error('Password minimal 8 karakter untuk role Superadmin/Developer!');
    }
    if (editingStore && storeForm.password && storeForm.password.length < 8) {
      return toast.error('Password minimal 8 karakter untuk role Superadmin/Developer!');
    }

    const bankName = (storeForm.payout_bank_name || '').trim();
    const bankNumber = (storeForm.payout_account_number || '').trim();
    const bankHolder = (storeForm.payout_account_holder || '').trim();
    const hasAnyBankField = Boolean(bankName || bankNumber || bankHolder);
    const hasAllBankFields = Boolean(bankName && bankNumber && bankHolder);
    if (hasAnyBankField && !hasAllBankFields) {
      return toast.error('Lengkapi ketiga data rekening bank (Nama Bank, Nomor Rekening, dan Nama Pemilik) atau kosongkan semuanya!');
    }
    if (bankNumber && !/^\d{5,30}$/.test(bankNumber)) {
      return toast.error('Nomor rekening harus berupa 5–30 digit angka.');
    }

    setIsSubmitting(true);
    try {
      const payload = {
        store_name: trimmedStoreName,
        store_address: trimmedStoreAddress,
        owner_name: trimmedOwnerName || undefined,
        owner_email: trimmedOwnerEmail || undefined,
        password: storeForm.password || undefined,
        payout_bank_name: bankName,
        payout_account_number: bankNumber,
        payout_account_holder: bankHolder,
      };
      if (editingStore) {
        await api.put(`/developer/stores/${editingStore.id}`, payload);
        toast.success('Data Toko & Rekening berhasil diperbarui!');
      } else {
        await api.post('/developer/stores', payload);
        toast.success('Toko & Akun Pemilik baru berhasil didaftarkan!');
      }
      setIsStoreModalOpen(false);
      setEditingStore(null);
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menyimpan data Toko');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Edit Store Modal
  const openEditStore = (store) => {
    setEditingStore(store);
    setStoreForm({
      store_name: store.store_name || '',
      store_address: store.store_address && store.store_address !== '-' ? store.store_address : '',
      owner_name: store.owner_name && store.owner_name !== 'Belum Ada Akun' ? store.owner_name : '',
      owner_email: store.owner_email && store.owner_email !== '-' ? store.owner_email : '',
      password: '',
      payout_bank_name: store.payout_bank_name || '',
      payout_account_number: store.payout_account_number || '',
      payout_account_holder: store.payout_account_holder || '',
    });
    setIsStoreModalOpen(true);
  };

  // Open Create Store Modal
  const openCreateStore = () => {
    setEditingStore(null);
    setStoreForm({
      store_name: '',
      store_address: '',
      owner_name: '',
      owner_email: '',
      password: '',
      payout_bank_name: '',
      payout_account_number: '',
      payout_account_holder: '',
    });
    setIsStoreModalOpen(true);
  };

  const isEditingSelf = Boolean(
    editingUser && currentUser && String(editingUser.id) === String(currentUser.id)
  );
  const isSelfEmailChanged = Boolean(
    isEditingSelf &&
      (userForm.email || '').trim().toLowerCase() !== (editingUser?.email || '').trim().toLowerCase()
  );
  const isSelfPhoneChanged = Boolean(
    isEditingSelf &&
      (userForm.phone || '').trim() !== (editingUser?.phone || '').trim()
  );
  const isSelfContactChanged = Boolean(isSelfEmailChanged || isSelfPhoneChanged);
  const hasExistingContact = Boolean(
    (editingUser?.email || '').trim() || (editingUser?.phone || '').trim()
  );
  const requiresSelfContactOtp = Boolean(isSelfContactChanged && hasExistingContact);
  const requiresCurrentPassword = Boolean(
    isEditingSelf && (userForm.password || (isSelfContactChanged && !hasExistingContact))
  );

  const handleRequestSelfContactOtp = async () => {
    if (!hasExistingContact) {
      return toast.error('Akun belum memiliki kontak terdaftar. Gunakan Password Saat Ini untuk menyimpan kontak baru.');
    }
    if (isSendingContactOtp) return;
    setIsSendingContactOtp(true);
    try {
      const res = await api.post('/users/request-contact-otp');
      setContactOtpSent(true);
      setContactOtpTarget(res.data?.target || '');
      toast.success(res.data?.message || 'Kode OTP telah dikirim ke kontak terdaftar Anda.');
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal mengirim OTP verifikasi kontak.');
    } finally {
      setIsSendingContactOtp(false);
    }
  };

  // Handle User Submit
  const handleUserSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const selectedRole = userForm.roles?.[0] || 'Kasir';
    const isPrivilegedRole = selectedRole === 'Superadmin' || selectedRole === 'Developer';
    const minPasswordLength = isPrivilegedRole ? 8 : 6;
    const minPasswordError = isPrivilegedRole
      ? 'Password minimal 8 karakter untuk role Superadmin/Developer!'
      : 'PIN / Password Kasir minimal 6 karakter!';

    const trimmedName = (userForm.name || '').trim();
    const trimmedUsername = (userForm.username || '').trim();
    const trimmedEmail = (userForm.email || '').trim();
    const trimmedPhone = (userForm.phone || '').trim();

    if (!trimmedName) return toast.error('Nama lengkap wajib diisi!');
    if (!trimmedUsername && !trimmedEmail && !trimmedPhone) {
      return toast.error('Minimal salah satu dari Username, Email, atau No. Handphone harus diisi!');
    }
    if (selectedRole !== 'Kasir' && !trimmedEmail) {
      return toast.error('Email wajib diisi untuk role Superadmin/Developer!');
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return toast.error('Format email tidak valid!');
    }
    if (trimmedPhone) {
      const phoneDigits = trimmedPhone.replace(/\D/g, '');
      if (phoneDigits.length < 8 || phoneDigits.length > 15) {
        return toast.error('Nomor HP harus terdiri dari 8 hingga 15 digit angka.');
      }
    }
    if (!editingUser && (!userForm.password || userForm.password.length < minPasswordLength)) {
      return toast.error(minPasswordError);
    }
    if (editingUser && userForm.password && userForm.password.length < minPasswordLength) {
      return toast.error(minPasswordError);
    }
    if (requiresCurrentPassword && !userForm.current_password) {
      return toast.error(
        isSelfContactChanged && !hasExistingContact
          ? 'Password saat ini wajib diisi untuk menambahkan kontak pertama kali.'
          : 'Password saat ini wajib diisi untuk mengubah password akun Anda sendiri.'
      );
    }
    if (requiresSelfContactOtp) {
      const trimmedOtp = (userForm.otp || '').trim();
      if (!/^\d{6}$/.test(trimmedOtp)) {
        return toast.error('Masukkan 6 digit kode OTP yang dikirim ke kontak terdaftar Anda.');
      }
    }

    if (selectedRole !== 'Developer' && !userForm.store_id) {
      return toast.error('Pilih toko untuk pengguna dengan role Kasir atau Superadmin!');
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        username: trimmedUsername === '' ? null : trimmedUsername,
        email: trimmedEmail === '' ? null : trimmedEmail,
        phone: trimmedPhone === '' ? null : trimmedPhone,
        roles: [selectedRole],
        store_id: selectedRole === 'Developer' ? null : Number(userForm.store_id),
      };
      if (userForm.password) {
        payload.password = userForm.password;
      }
      if (isEditingSelf && userForm.current_password) {
        payload.current_password = userForm.current_password;
      }
      if (requiresSelfContactOtp && (userForm.otp || '').trim()) {
        payload.otp = userForm.otp.trim();
      }

      if (editingUser) {
        await api.put(`/users/${editingUser.id}`, payload);
        toast.success('Akun Pengguna berhasil diperbarui!');
      } else {
        await api.post('/users', payload);
        toast.success('Pengguna baru berhasil ditambahkan!');
      }
      setIsUserModalOpen(false);
      setEditingUser(null);
      setContactOtpSent(false);
      setContactOtpTarget('');
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menyimpan pengguna');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = (userId, userName) => {
    if (currentUser && String(currentUser.id) === String(userId)) {
      return toast.error('Anda tidak bisa menghapus akun Anda sendiri!');
    }
    setDeleteUserTarget({ id: userId, name: userName });
  };

  const confirmDeleteUser = async () => {
    if (!deleteUserTarget || isDeletingUser) return;
    setIsDeletingUser(true);
    try {
      await api.delete(`/users/${deleteUserTarget.id}`);
      toast.success('Pengguna berhasil dihapus');
      setDeleteUserTarget(null);
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menghapus pengguna');
      setDeleteUserTarget(null);
    } finally {
      setIsDeletingUser(false);
    }
  };

  const q = searchQuery.toLowerCase();
  const filteredStores = stores.filter(
    (s) =>
      s.store_name?.toLowerCase().includes(q) ||
      s.code?.toLowerCase().includes(q) ||
      s.owner_name?.toLowerCase().includes(q) ||
      s.owner_email?.toLowerCase().includes(q) ||
      s.payout_bank_name?.toLowerCase().includes(q)
  );

  const filteredUsers = users.filter(
    (u) =>
      u.name?.toLowerCase().includes(q) ||
      u.username?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.phone?.toLowerCase().includes(q)
  );

  const storesTotalPages = Math.max(1, Math.ceil(filteredStores.length / storesPerPage));
  const safeStoresPage = Math.min(storesPage, storesTotalPages);
  const usersTotalPages = Math.max(1, Math.ceil(filteredUsers.length / usersPerPage));
  const safeUsersPage = Math.min(usersPage, usersTotalPages);

  useEffect(() => {
    if (storesPage > storesTotalPages) {
      setStoresPage(storesTotalPages);
    }
  }, [storesPage, storesTotalPages]);

  useEffect(() => {
    if (usersPage > usersTotalPages) {
      setUsersPage(usersTotalPages);
    }
  }, [usersPage, usersTotalPages]);

  const paginatedStores = filteredStores.slice(
    (safeStoresPage - 1) * storesPerPage,
    safeStoresPage * storesPerPage
  );

  const paginatedUsers = filteredUsers.slice(
    (safeUsersPage - 1) * usersPerPage,
    safeUsersPage * usersPerPage
  );

  const labelStyle = {
    fontSize: '0.82rem',
    fontWeight: 600,
    color: 'var(--text-secondary)',
    display: 'block',
    marginBottom: '5px',
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2.5rem', color: 'var(--text-main)' }}>
      {/* Header */}
      <PageHeader
        title="Kelola Toko & Pengguna"
        description="Daftar seluruh toko / merchant terdaftar, rekening pencairan bank, dan akun pengguna platform."
        actions={
          activeTab === 'stores' ? (
            <button type="button" onClick={openCreateStore} className="btn-primary">
              <Plus size={15} />
              <span>Tambah Toko Baru</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingUser(null);
                setContactOtpSent(false);
                setContactOtpTarget('');
                setUserForm({
                  name: '',
                  username: '',
                  email: '',
                  phone: '',
                  password: '',
                  current_password: '',
                  otp: '',
                  roles: ['Kasir'],
                  store_id: '',
                });
                setIsUserModalOpen(true);
              }}
              className="btn-primary"
            >
              <Plus size={15} />
              <span>Tambah Pengguna</span>
            </button>
          )
        }
      />

      {/* Top Metrics Cards */}
      <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              Total Toko Terdaftar
            </span>
            <Building2 size={16} style={{ color: 'var(--warning)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {totalStores}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--success)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <CheckCircle2 size={12} />
            <span>Semua Terhubung ke QRIS</span>
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              Total Omzet Seluruh Toko
            </span>
            <TrendingUp size={16} style={{ color: 'var(--purple)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            Rp {(totalVolume || 0).toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Akumulasi Penjualan Kasir
          </div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              Total Pengguna Platform
            </span>
            <Users size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {users.length}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Superadmin, Kasir, Developer
          </div>
        </div>
      </div>

      {/* Main DataTable Card */}
      <div className="dt-card">
        {/* Toolbar: Tabs + Search */}
        <div className="dt-toolbar">
          <div className="dt-toolbar-left" style={{ flex: '1 1 320px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('stores');
                  setStoresPage(1);
                }}
                className={`dt-action-btn ${activeTab === 'stores' ? 'primary' : ''}`}
                style={{ height: '34px', padding: '0 12px', fontSize: '12.5px' }}
              >
                <Building2 size={14} />
                <span>Daftar Toko & Merchant</span>
                <span className="tabular-nums" style={{ opacity: 0.75, fontSize: '11.5px' }}>
                  ({stores.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('users');
                  setUsersPage(1);
                }}
                className={`dt-action-btn ${activeTab === 'users' ? 'primary' : ''}`}
                style={{ height: '34px', padding: '0 12px', fontSize: '12.5px' }}
              >
                <Users size={14} />
                <span>Semua Pengguna</span>
                <span className="tabular-nums" style={{ opacity: 0.75, fontSize: '11.5px' }}>
                  ({users.length})
                </span>
              </button>
            </div>
          </div>

          <div className="dt-toolbar-right" style={{ flex: '1 1 260px', justifyContent: 'flex-end' }}>
            <div className="dt-search">
              <span className="dt-search-icon">
                <Search size={14} />
              </span>
              <input
                type="text"
                placeholder={
                  activeTab === 'stores'
                    ? 'Cari nama toko, kode, pemilik, atau bank...'
                    : 'Cari nama atau email pengguna...'
                }
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setStoresPage(1);
                  setUsersPage(1);
                }}
              />
            </div>

            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStoresPage(1);
                  setUsersPage(1);
                }}
                className="dt-action-btn"
                style={{ height: '34px' }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Tab 1: Daftar Toko / Merchant */}
        {activeTab === 'stores' && (
          <>
            <div className="dt-table-wrap">
              <table className="dt-table">
                <thead>
                  <tr>
                    <th>Toko / Bisnis</th>
                    <th>Pemilik (Superadmin)</th>
                    <th>Rekening Pencairan Bank</th>
                    <th>Status Gateway</th>
                    <th className="dt-num">Total Penjualan</th>
                    <th>Terdaftar</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableSkeleton rows={6} cols={7} />
                  ) : paginatedStores.length > 0 ? (
                    paginatedStores.map((store) => (
                      <tr key={store.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div
                              style={{
                                width: '34px',
                                height: '34px',
                                borderRadius: '9px',
                                background: 'var(--warning-soft)',
                                border: '1px solid var(--warning-border)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'var(--warning)',
                                flexShrink: 0,
                              }}
                            >
                              <Store size={16} />
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span className="dt-cell-title">{store.store_name}</span>
                                {store.code && <span className="dt-code">{store.code}</span>}
                              </div>
                              <div className="dt-cell-sub" title={store.store_address}>
                                {store.store_address}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <div className="dt-cell-title">{store.owner_name}</div>
                          <div className="dt-cell-sub">{store.owner_email}</div>
                        </td>

                        <td>
                          {store.payout_bank_name ? (
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <StatusBadge variant="info" size="sm">
                                  {store.payout_bank_name}
                                </StatusBadge>
                                <span className="dt-code">{store.payout_account_number || '-'}</span>
                              </div>
                              <div className="dt-cell-sub">a.n. {store.payout_account_holder || '-'}</div>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '12px', fontStyle: 'italic' }}>
                              Belum diisi oleh toko
                            </span>
                          )}
                        </td>

                        <td>
                          <StatusBadge variant="success" icon={CheckCircle2}>
                            QRIS Otomatis
                          </StatusBadge>
                        </td>

                        <td className="dt-num">
                          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                            Rp {(store.total_sales_volume || 0).toLocaleString('id-ID')}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 500 }}>
                            {store.total_sales_count} transaksi
                          </div>
                          {store.returns_volume > 0 && (
                            <div style={{ color: 'var(--danger)', fontSize: '11px', fontWeight: 600 }}>
                              Retur: -Rp {store.returns_volume.toLocaleString('id-ID')}
                            </div>
                          )}
                        </td>

                        <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                          {store.created_at}
                        </td>

                        <td style={{ textAlign: 'right' }}>
                          <div className="dt-actions">
                            <button
                              type="button"
                              onClick={() => openEditStore(store)}
                              className="dt-action-btn"
                              title="Edit Data Toko & Rekening"
                            >
                              <Edit size={13} />
                              <span>Edit</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <EmptyState
                      colSpan={7}
                      icon={Store}
                      title="Tidak ada toko ditemukan"
                      description={
                        searchQuery
                          ? 'Tidak ada toko yang cocok dengan kata kunci pencarian Anda.'
                          : 'Belum ada toko atau merchant yang terdaftar di platform.'
                      }
                    />
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={safeStoresPage}
              totalItems={filteredStores.length}
              itemsPerPage={storesPerPage}
              onPageChange={setStoresPage}
              onItemsPerPageChange={setStoresPerPage}
              label="toko"
            />
          </>
        )}

        {/* Tab 2: Semua Pengguna */}
        {activeTab === 'users' && (
          <>
            <div className="dt-table-wrap">
              <table className="dt-table">
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Email</th>
                    <th>Role / Hak Akses</th>
                    <th>Tanggal Dibuat</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableSkeleton rows={6} cols={5} />
                  ) : paginatedUsers.length > 0 ? (
                    paginatedUsers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div className="dt-cell-title">{u.name}</div>
                          {u.username && (
                            <div className="dt-cell-sub">@{u.username}</div>
                          )}
                        </td>
                        <td style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          <div>{u.email || '-'}</div>
                          {u.phone && (
                            <div className="dt-cell-sub">{u.phone}</div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {u.roles?.map((r) => {
                              const roleName = typeof r === 'string' ? r : r.name;
                              const isDev = roleName === 'Developer';
                              const isSuper = roleName === 'Superadmin';
                              return (
                                <StatusBadge
                                  key={roleName}
                                  variant={isDev ? 'warning' : isSuper ? 'purple' : 'success'}
                                  icon={isDev ? Shield : UserCheck}
                                  size="sm"
                                >
                                  {roleName}
                                </StatusBadge>
                              );
                            })}
                          </div>
                        </td>
                        <td style={{ color: 'var(--text-muted)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                          {u.created_at ? new Date(u.created_at).toLocaleDateString('id-ID') : '-'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="dt-actions">
                            <button
                              type="button"
                              onClick={() => {
                                const resolvedStoreId = u.store_id ?? u.store?.id ?? '';
                                setEditingUser(u);
                                setContactOtpSent(false);
                                setContactOtpTarget('');
                                setUserForm({
                                  name: u.name || '',
                                  username: u.username || '',
                                  email: u.email || '',
                                  phone: u.phone || '',
                                  password: '',
                                  current_password: '',
                                  otp: '',
                                  roles:
                                    u.roles?.map((r) => (typeof r === 'string' ? r : r.name)) || [
                                      'Kasir',
                                    ],
                                  store_id: resolvedStoreId !== '' ? String(resolvedStoreId) : '',
                                });
                                setIsUserModalOpen(true);
                              }}
                              className="dt-action-btn icon-only"
                              title="Edit Pengguna"
                              aria-label="Edit Pengguna"
                            >
                              <Edit size={14} />
                            </button>
                            {(!currentUser || String(currentUser.id) !== String(u.id)) && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u.id, u.name)}
                                className="dt-action-btn icon-only danger"
                                title="Hapus Pengguna"
                                aria-label="Hapus Pengguna"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <EmptyState
                      colSpan={5}
                      icon={Users}
                      title="Tidak ada pengguna ditemukan"
                      description={
                        searchQuery
                          ? 'Tidak ada pengguna yang cocok dengan kata kunci pencarian Anda.'
                          : 'Belum ada pengguna yang terdaftar di platform.'
                      }
                    />
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={safeUsersPage}
              totalItems={filteredUsers.length}
              itemsPerPage={usersPerPage}
              onPageChange={setUsersPage}
              onItemsPerPageChange={setUsersPerPage}
              label="pengguna"
            />
          </>
        )}
      </div>

      {/* Modal 1: Tambah / Edit Toko */}
      {isStoreModalOpen && (
        <div
          onClick={() => !isSubmitting && setIsStoreModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2rem, 5vh, 4rem)',
            overflowY: 'auto',
            zIndex: 1050,
          }}
        >
          <div
            className="animate-scale-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              borderRadius: '14px',
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: '520px',
              width: '100%',
              padding: '1.5rem',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1.15rem',
                paddingBottom: '0.85rem',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Building2 size={18} style={{ color: 'var(--warning)' }} />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {editingStore ? 'Edit Data Toko & Rekening' : 'Tambah Toko Baru'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => !isSubmitting && setIsStoreModalOpen(false)}
                className="btn-icon"
                style={{ width: '30px', height: '30px' }}
                aria-label="Tutup modal"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleStoreSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
              <div>
                <label style={labelStyle}>Nama Toko / Usaha *</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={storeForm.store_name}
                  onChange={(e) => setStoreForm({ ...storeForm, store_name: e.target.value })}
                  className="premium-input"
                  placeholder="Contoh: Toko Berkah Jaya"
                />
              </div>

              <div>
                <label style={labelStyle}>Alamat Toko</label>
                <input
                  type="text"
                  maxLength={255}
                  value={storeForm.store_address}
                  onChange={(e) => setStoreForm({ ...storeForm, store_address: e.target.value })}
                  className="premium-input"
                  placeholder="Contoh: Jl. Ahmad Yani No. 45, Jakarta"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={labelStyle}>
                    Nama Pemilik {!editingStore || Boolean(editingStore.owner_id) ? '*' : '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    required={!editingStore || Boolean(editingStore.owner_id)}
                    maxLength={100}
                    value={storeForm.owner_name}
                    onChange={(e) => setStoreForm({ ...storeForm, owner_name: e.target.value })}
                    className="premium-input"
                    placeholder="Budi Santoso"
                  />
                </div>
                <div>
                  <label style={labelStyle}>
                    Email Pemilik {!editingStore || Boolean(editingStore.owner_id) ? '*' : '(Opsional)'}
                  </label>
                  <input
                    type="email"
                    required={!editingStore || Boolean(editingStore.owner_id)}
                    maxLength={255}
                    value={storeForm.owner_email}
                    onChange={(e) => setStoreForm({ ...storeForm, owner_email: e.target.value })}
                    className="premium-input"
                    placeholder="budi@email.com"
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>
                  {editingStore ? 'Password Baru (Kosongkan jika tidak diubah)' : 'Password Akun Toko *'}
                </label>
                <input
                  type="password"
                  required={!editingStore}
                  minLength={8}
                  maxLength={128}
                  value={storeForm.password}
                  onChange={(e) => setStoreForm({ ...storeForm, password: e.target.value })}
                  className="premium-input"
                  placeholder="Minimal 8 karakter"
                />
              </div>

              {/* Rekening Pencairan */}
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  padding: '1rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '12.5px',
                    color: 'var(--warning)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <CreditCard size={15} />
                  <span>Rekening Bank Pencairan Toko</span>
                </div>

                <div>
                  <label style={labelStyle}>Nama Bank</label>
                  <CustomSelect
                    value={storeForm.payout_bank_name}
                    onChange={(e) => setStoreForm({ ...storeForm, payout_bank_name: e.target.value })}
                    options={[
                      { value: '', label: 'Tidak ada / Kosongkan' },
                      { value: 'BCA', label: 'BCA (Bank Central Asia)' },
                      { value: 'Mandiri', label: 'Bank Mandiri' },
                      { value: 'BRI', label: 'BRI (Bank Rakyat Indonesia)' },
                      { value: 'BNI', label: 'BNI (Bank Negara Indonesia)' },
                      { value: 'BSI', label: 'BSI (Bank Syariah Indonesia)' },
                      { value: 'CIMB Niaga', label: 'CIMB Niaga' },
                      { value: 'Permata', label: 'Bank Permata' },
                      { value: 'Danamon', label: 'Bank Danamon' },
                      { value: 'BTN', label: 'Bank Tabungan Negara (BTN)' },
                      { value: 'Bank Jago', label: 'Bank Jago' },
                      { value: 'SeaBank', label: 'SeaBank Indonesia' },
                      { value: 'Maybank', label: 'Maybank Indonesia' },
                      { value: 'OCBC', label: 'Bank OCBC NISP' },
                      { value: 'Panin', label: 'Bank Panin' },
                      { value: 'UOB', label: 'Bank UOB Indonesia' },
                      { value: 'HSBC', label: 'Bank HSBC Indonesia' },
                      { value: 'Bank Mega', label: 'Bank Mega' },
                      { value: 'Sinarmas', label: 'Bank Sinarmas' },
                      { value: 'KB Bukopin', label: 'KB Bank (Bukopin)' },
                      { value: 'GoPay', label: 'GoPay' },
                      { value: 'OVO', label: 'OVO' },
                      { value: 'DANA', label: 'DANA' },
                      { value: 'ShopeePay', label: 'ShopeePay' },
                      { value: 'LinkAja', label: 'LinkAja' },
                    ]}
                    placeholder="Pilih Bank..."
                    searchable={true}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={labelStyle}>Nomor Rekening</label>
                    <input
                      type="text"
                      maxLength={30}
                      value={storeForm.payout_account_number}
                      onChange={(e) =>
                        setStoreForm({ ...storeForm, payout_account_number: e.target.value.replace(/\D/g, '') })
                      }
                      className="premium-input tabular-nums"
                      placeholder="8820192812"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Nama Pemilik Rekening</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={storeForm.payout_account_holder}
                      onChange={(e) =>
                        setStoreForm({ ...storeForm, payout_account_holder: e.target.value })
                      }
                      className="premium-input"
                      placeholder="Budi Santoso"
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '0.35rem' }}>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => !isSubmitting && setIsStoreModalOpen(false)}
                  className="btn-outline"
                  style={{ flex: 1 }}
                >
                  Batal
                </button>
                <button type="submit" disabled={isSubmitting} className="btn-primary" style={{ flex: 1 }}>
                  {isSubmitting && <Loader2 size={15} className="animate-spin" />}
                  <span>
                    {isSubmitting ? 'Menyimpan...' : editingStore ? 'Simpan Perubahan' : 'Daftarkan Toko'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Tambah / Edit Pengguna */}
      {isUserModalOpen && (
        <div
          onClick={() => !isSubmitting && setIsUserModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.55)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(2rem, 5vh, 4rem)',
            overflowY: 'auto',
            zIndex: 1050,
          }}
        >
          <div
            className="animate-scale-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              borderRadius: '14px',
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: '460px',
              width: '100%',
              padding: '1.5rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1.15rem',
                paddingBottom: '0.85rem',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                {editingUser ? 'Edit Pengguna' : 'Tambah Pengguna'}
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => !isSubmitting && setIsUserModalOpen(false)}
                className="btn-icon"
                style={{ width: '30px', height: '30px' }}
                aria-label="Tutup modal"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleUserSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
              <div>
                <label style={labelStyle}>Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  className="premium-input"
                  placeholder="Nama Pengguna"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={labelStyle}>
                    Username {(userForm.roles[0] || 'Kasir') === 'Kasir' ? '(Untuk Login Kasir)' : '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={50}
                    value={userForm.username}
                    onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                    className="premium-input"
                    placeholder="Contoh: kasir1"
                  />
                </div>
                <div>
                  <label style={labelStyle}>No. Handphone / WA</label>
                  <input
                    type="tel"
                    maxLength={25}
                    value={userForm.phone}
                    onChange={(e) => {
                      setUserForm({ ...userForm, phone: e.target.value, otp: '' });
                      setContactOtpSent(false);
                    }}
                    className="premium-input"
                    placeholder="08123456789"
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>
                  Email {(userForm.roles[0] || 'Kasir') === 'Kasir' ? '(Opsional untuk Kasir)' : '*'}
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="email"
                    required={(userForm.roles[0] || 'Kasir') !== 'Kasir'}
                    maxLength={255}
                    value={userForm.email}
                    onChange={(e) => {
                      setUserForm({ ...userForm, email: e.target.value, otp: '' });
                      setContactOtpSent(false);
                    }}
                    className="premium-input"
                    placeholder="email@pos.com"
                  />
                  {requiresSelfContactOtp && (
                    <button
                      type="button"
                      onClick={handleRequestSelfContactOtp}
                      disabled={isSendingContactOtp}
                      className="btn-outline"
                      style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                    >
                      {isSendingContactOtp ? 'Mengirim...' : contactOtpSent ? 'Kirim Ulang OTP' : 'Kirim OTP'}
                    </button>
                  )}
                </div>
              </div>

              {requiresSelfContactOtp && (
                <div>
                  <label style={labelStyle}>
                    Kode OTP Verifikasi Kontak Terdaftar{' '}
                    {contactOtpTarget ? `(${contactOtpTarget})` : ''} *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={userForm.otp}
                    onChange={(e) => setUserForm({ ...userForm, otp: e.target.value.replace(/\D/g, '') })}
                    className="premium-input tabular-nums"
                    placeholder="Masukkan 6 digit kode OTP"
                  />
                  <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                    Kode OTP dikirim ke kontak (No. HP / Email) yang sebelumnya terdaftar pada akun Anda.
                  </span>
                </div>
              )}

              {requiresCurrentPassword && (
                <div>
                  <label style={labelStyle}>Password Saat Ini (Konfirmasi Keamanan) *</label>
                  <input
                    type="password"
                    required
                    maxLength={128}
                    value={userForm.current_password}
                    onChange={(e) => setUserForm({ ...userForm, current_password: e.target.value })}
                    className="premium-input"
                    placeholder="Masukkan password Anda saat ini"
                  />
                </div>
              )}

              <div>
                <label style={labelStyle}>
                  {editingUser ? 'Password Baru (Kosongkan jika tidak diubah)' : 'Password *'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  maxLength={128}
                  minLength={
                    (userForm.roles[0] || 'Kasir') === 'Superadmin' ||
                    (userForm.roles[0] || 'Kasir') === 'Developer'
                      ? 8
                      : 6
                  }
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  className="premium-input"
                  placeholder={
                    (userForm.roles[0] || 'Kasir') === 'Superadmin' ||
                    (userForm.roles[0] || 'Kasir') === 'Developer'
                      ? 'Minimal 8 karakter (Superadmin / Developer)'
                      : 'Minimal 6 karakter (PIN / Password Kasir)'
                  }
                />
              </div>

              <div>
                <label style={labelStyle}>Role / Hak Akses</label>
                {isEditingSelf ? (
                  <div
                    className="premium-input"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {userForm.roles[0] || 'Developer'} (Tidak dapat mengubah role akun sendiri)
                  </div>
                ) : (
                  <CustomSelect
                    value={userForm.roles[0] || 'Kasir'}
                    onChange={(e) => {
                      const nextRole = e.target.value;
                      setUserForm({
                        ...userForm,
                        roles: [nextRole],
                        store_id: nextRole === 'Developer' ? '' : userForm.store_id,
                      });
                    }}
                    options={[
                      { value: 'Kasir', label: 'Kasir', sublabel: 'Akses Kasir POS' },
                      { value: 'Superadmin', label: 'Superadmin', sublabel: 'Pemilik Toko' },
                      { value: 'Developer', label: 'Developer', sublabel: 'Platform Owner' },
                    ]}
                  />
                )}
              </div>

              {(userForm.roles[0] || 'Kasir') !== 'Developer' && (
                <div>
                  <label style={labelStyle}>Toko / Merchant *</label>
                  <CustomSelect
                    value={userForm.store_id}
                    onChange={(e) => setUserForm({ ...userForm, store_id: e.target.value })}
                    options={stores.map((s) => ({
                      value: String(s.id),
                      label: s.store_name,
                      sublabel: s.code ? `Kode: ${s.code}` : undefined,
                    }))}
                    placeholder="Pilih Toko..."
                    searchable={true}
                    required
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', marginTop: '0.35rem' }}>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => !isSubmitting && setIsUserModalOpen(false)}
                  className="btn-outline"
                  style={{ flex: 1 }}
                >
                  Batal
                </button>
                <button type="submit" disabled={isSubmitting} className="btn-primary" style={{ flex: 1 }}>
                  {isSubmitting && <Loader2 size={15} className="animate-spin" />}
                  <span>{isSubmitting ? 'Menyimpan...' : editingUser ? 'Simpan' : 'Tambah'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteUserTarget)}
        title="Hapus Pengguna"
        message={
          <>
            Yakin ingin menghapus pengguna{' '}
            <strong style={{ color: 'var(--text-main)' }}>&ldquo;{deleteUserTarget?.name}&rdquo;</strong>?
            <br />
            <span style={{ color: 'var(--danger)', fontSize: '0.82rem' }}>
              Tindakan ini tidak dapat dibatalkan.
            </span>
          </>
        }
        confirmText="Ya, Hapus"
        cancelText="Batal"
        confirmVariant="danger"
        onConfirm={confirmDeleteUser}
        onCancel={() => !isDeletingUser && setDeleteUserTarget(null)}
        loading={isDeletingUser}
      />
    </div>
  );
};

export default Stores;
