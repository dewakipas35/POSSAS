import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { Plus, Edit2, Trash2, Search, X, Users as UsersIcon, Shield, ShieldCheck, Building2, Copy, Check, KeyRound, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { useAuth } from '../../AuthContext';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const Users = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [selectedUser, setSelectedUser] = useState(null);
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpTarget, setOtpTarget] = useState('');
  const [debugOtp, setDebugOtp] = useState(null);
  const [pendingPayload, setPendingPayload] = useState(null);

  const initialFormState = { id: null, name: '', username: '', email: '', phone: '', current_password: '', password: '', role: 'Kasir' };
  const [formData, setFormData] = useState(initialFormState);

  const fetchUsers = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/users');
      setUsers(res.data.data || res.data || []);
    } catch (error) {
      if (!silent) toast.error('Gagal mengambil data pengguna');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  useAutoRefresh(fetchUsers, 15000);

  const handleOpenModal = (user = null) => {
    if (user) {
      const isPeerSuperadmin =
        (user.roles || []).includes('Superadmin') &&
        String(user.id) !== String(currentUser?.id);
      if (isPeerSuperadmin) {
        return toast.error('Akun Superadmin lain tidak dapat diubah.');
      }
      setSelectedUser(user);
      setFormData({
        id: user.id,
        name: user.name,
        username: user.username || '',
        email: user.email || '',
        phone: user.phone || '',
        current_password: '',
        password: '',
        role: (user.roles && user.roles[0]) || 'Kasir'
      });
    } else {
      setSelectedUser(null);
      setFormData(initialFormState);
    }
    setIsModalOpen(true);
  };

  const resetAndCloseModal = () => {
    setIsModalOpen(false);
    setIsOtpModalOpen(false);
    setSelectedUser(null);
    setOtpCode('');
    setOtpTarget('');
    setDebugOtp(null);
    setPendingPayload(null);
    setFormData(initialFormState);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    resetAndCloseModal();
  };

  const isEditingSelf = Boolean(formData.id && currentUser && String(formData.id) === String(currentUser.id));
  const isPrivilegedRole = formData.role === 'Superadmin' || formData.role === 'Developer';
  const minPasswordLength = isPrivilegedRole ? 8 : 6;
  const hasExistingContact = Boolean((selectedUser?.email || '').trim() || (selectedUser?.phone || '').trim());

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = (formData.name || '').trim();
    if (!trimmedName) return toast.error('Nama wajib diisi!');
    if (trimmedName.length > 255) return toast.error('Nama maksimal 255 karakter!');

    const trimmedUsername = (formData.username || '').trim();
    const trimmedEmail = (formData.email || '').trim();
    const trimmedPhone = (formData.phone || '').trim();

    if (trimmedUsername.length > 50) {
      return toast.error('Username maksimal 50 karakter!');
    }

    if (trimmedPhone) {
      if (trimmedPhone.length > 25) {
        return toast.error('Nomor HP maksimal 25 karakter!');
      }
      const phoneDigits = trimmedPhone.replace(/[\s\-+()]/g, '');
      if (!/^\d{8,15}$/.test(phoneDigits)) {
        return toast.error('Nomor HP harus terdiri dari 8 hingga 15 digit angka!');
      }
    }

    if (!trimmedUsername && !trimmedEmail && !trimmedPhone) {
      return toast.error('Minimal satu identitas login (Username, Email, atau Nomor HP) wajib diisi!');
    }

    if (isEditingSelf) {
      const originalSelfRole = (selectedUser?.roles && selectedUser.roles[0]) || currentUser?.roles?.[0] || 'Superadmin';
      if (formData.role !== originalSelfRole) {
        return toast.error('Anda tidak dapat mengubah role akun Anda sendiri!');
      }
    }

    if (!formData.id && !formData.password) return toast.error('PIN / Password wajib diisi untuk pengguna baru!');
    if (formData.password) {
      if (isPrivilegedRole && formData.password.length < 8) {
        return toast.error('Password Superadmin minimal 8 karakter!');
      }
      if (!isPrivilegedRole && formData.password.length < 6) {
        return toast.error('PIN / Password Kasir minimal 6 karakter!');
      }
    }

    // Cek apakah akun Superadmin/Pemilik sedang mengubah password atau kontak
    const isSuperadminOrSelf = Boolean(
      selectedUser &&
      ((selectedUser.roles && selectedUser.roles.includes('Superadmin')) ||
        String(selectedUser.id) === String(currentUser?.id))
    );
    const isEmailChanging = Boolean(selectedUser && trimmedEmail !== (selectedUser.email || '').trim());
    const isPhoneChanging = Boolean(selectedUser && trimmedPhone !== (selectedUser.phone || '').trim());

    if (formData.id && isSuperadminOrSelf && formData.password && !formData.current_password) {
      return toast.error('Password Lama wajib diisi untuk mengubah password Superadmin.');
    }

    if (formData.id && isSuperadminOrSelf && (isEmailChanging || isPhoneChanging) && !hasExistingContact && !formData.current_password) {
      return toast.error('Password Lama wajib diisi untuk menambahkan Email atau Nomor HP pertama kali pada akun Superadmin.');
    }

    if (isSubmitting) return;

    try {
      const payload = {
        name: trimmedName,
        username: trimmedUsername || (formData.id ? '' : undefined),
        email: trimmedEmail || (formData.id ? '' : undefined),
        phone: trimmedPhone || (formData.id ? '' : undefined),
        roles: [formData.role],
      };

      if (formData.password) {
        payload.password = formData.password;
      }
      if (formData.current_password) {
        payload.current_password = formData.current_password;
      }

      if (formData.id && isSuperadminOrSelf && (isEmailChanging || isPhoneChanging) && hasExistingContact) {
        setIsSubmitting(true);
        try {
          const otpRes = await api.post('/users/request-contact-otp');
          setOtpTarget(otpRes.data.target || 'kontak terdaftar');
          setDebugOtp(otpRes.data.debug_otp || null);
          setPendingPayload(payload);
          setIsOtpModalOpen(true);
          setOtpCode('');
          return;
        } catch (err) {
          toast.error(err.response?.data?.message || 'Gagal meminta kode OTP verifikasi.');
          return;
        } finally {
          setIsSubmitting(false);
        }
      }

      // Untuk Kasir, perubahan non-kontak, atau Superadmin yang belum memiliki kontak terdaftar: Simpan langsung tanpa OTP!
      setIsSubmitting(true);
      if (formData.id) {
        await api.put(`/users/${formData.id}`, payload);
        toast.success('Pengguna berhasil diperbarui!');
      } else {
        await api.post('/users', payload);
        toast.success('Pengguna / Kasir berhasil ditambahkan!');
      }
      resetAndCloseModal();
      fetchUsers();
    } catch (error) {
      const msg = error.response?.data?.message || 'Gagal menyimpan pengguna';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmOtpAndSave = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    const trimmedOtp = (otpCode || '').trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      return toast.error('Mohon masukkan 6 digit kode OTP.');
    }
    setIsSubmitting(true);
    try {
      const payloadWithOtp = { ...pendingPayload, otp: trimmedOtp };
      await api.put(`/users/${formData.id}`, payloadWithOtp);
      toast.success('Kontak dan data Superadmin berhasil diperbarui!');
      resetAndCloseModal();
      fetchUsers();
    } catch (error) {
      const msg = error.response?.data?.message || 'Kode OTP salah atau telah kadaluarsa.';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (user) => {
    if (currentUser && String(currentUser.id) === String(user.id)) {
      return toast.error('Anda tidak bisa menghapus akun Anda sendiri!');
    }
    const isPeerSuperadmin =
      (user.roles || []).includes('Superadmin') &&
      String(user.id) !== String(currentUser?.id);
    if (isPeerSuperadmin) {
      return toast.error('Akun Superadmin lain tidak dapat dihapus!');
    }
    setDeleteTarget({ id: user.id, name: user.name });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isConfirmLoading) return;
    setIsConfirmLoading(true);
    try {
      await api.delete(`/users/${deleteTarget.id}`);
      toast.success('Pengguna berhasil dihapus');
      fetchUsers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menghapus pengguna');
    } finally {
      setIsConfirmLoading(false);
      setDeleteTarget(null);
    }
  };

  const storeCode = currentUser?.store?.code || '';

  const copyStoreCode = async () => {
    if (!storeCode) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(storeCode);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = storeCode;
        textArea.style.position = 'fixed';
        textArea.style.left = '-9999px';
        textArea.style.top = '-9999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(textArea);
        if (!copied) throw new Error('Copy fallback failed');
      }
      setCopiedCode(true);
      toast.success('Kode Toko berhasil disalin!');
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      toast.error('Gagal menyalin Kode Toko secara otomatis. Silakan salin secara manual.');
    }
  };

  const filteredUsers = users.filter(u => 
    u.name?.toLowerCase().includes(search.toLowerCase()) ||
    u.username?.toLowerCase().includes(search.toLowerCase()) ||
    u.email?.toLowerCase().includes(search.toLowerCase())
  );
  
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredUsers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const getRoleBadge = (roles) => {
    const role = (roles && roles[0]) || 'Unknown';
    const isSuperadmin = role === 'Superadmin';
    const isDev = role === 'Developer';
    const variant = isDev ? 'warning' : isSuperadmin ? 'info' : 'success';
    return (
      <StatusBadge variant={variant} icon={Shield}>
        {role}
      </StatusBadge>
    );
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <PageHeader
        title="Pengguna & Kasir"
        description="Kelola akun kasir dan hak akses pengguna toko Anda."
        actions={
          <button type="button" onClick={() => handleOpenModal()} className="btn-primary">
            <Plus size={16} />
            <span>Tambah Kasir / Pengguna</span>
          </button>
        }
      />

      {/* Store Code Callout Banner */}
      {storeCode && (
        <div
          className="ui-card"
          style={{
            padding: '1rem 1.25rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            borderColor: 'var(--accent-border)',
            background: 'var(--bg-panel)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Building2 size={18} />
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>Kode Toko Anda (Untuk Login Kasir):</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '3px' }}>
                <span className="dt-code" style={{ fontSize: '1rem', padding: '3px 10px', letterSpacing: '0.08em', color: 'var(--accent)', borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)' }}>
                  {storeCode}
                </span>
                <button type="button" onClick={copyStoreCode} className="dt-action-btn">
                  {copiedCode ? <Check size={13} style={{ color: 'var(--success)' }} /> : <Copy size={13} />}
                  <span>{copiedCode ? 'Tersalin' : 'Salin Kode'}</span>
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '12.5px', color: 'var(--text-muted)', maxWidth: '380px' }}>
            <Info size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
            <span>Berikan <strong style={{ color: 'var(--text-main)' }}>Kode Toko</strong> ini kepada kasir Anda untuk login di tablet kasir bersama Username dan PIN kasir.</span>
          </div>
        </div>
      )}

      {/* Main DataTable Card */}
      <div className="dt-card">
        <div className="dt-toolbar">
          <div className="dt-toolbar-left">
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari nama, username, atau email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>
        </div>

        <div className="dt-table-wrap">
          <table className="dt-table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Username Kasir</th>
                <th>Email</th>
                <th style={{ width: '140px' }}>Role</th>
                <th style={{ width: '140px' }}>Tanggal Dibuat</th>
                <th className="text-right" style={{ width: '110px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={6} />
              ) : paginatedData.length === 0 ? (
                <EmptyState
                  icon={UsersIcon}
                  title="Tidak ada pengguna yang ditemukan"
                  description={search ? 'Coba kata kunci pencarian lain.' : 'Tambahkan kasir atau pengguna baru.'}
                  colSpan={6}
                />
              ) : (
                paginatedData.map(user => {
                  const isPeerSuperadmin =
                    (user.roles || []).includes('Superadmin') &&
                    String(user.id) !== String(currentUser?.id);
                  return (
                  <tr key={user.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ width: '30px', height: '30px', borderRadius: '9999px', background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '12px', flexShrink: 0 }}>
                          {user.name?.charAt(0).toUpperCase()}
                        </div>
                        <span className="dt-cell-title">{user.name}</span>
                      </div>
                    </td>
                    <td>
                      <span className="dt-code">{user.username || '-'}</span>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{user.email || '-'}</td>
                    <td>{getRoleBadge(user.roles)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12.5px' }}>
                      {user.created_at ? new Date(user.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions">
                        {!isPeerSuperadmin ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenModal(user)}
                              className="dt-action-btn icon-only"
                              title="Edit Pengguna"
                              aria-label="Edit Pengguna"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(user)}
                              className="dt-action-btn icon-only danger"
                              title="Hapus Pengguna"
                              aria-label="Hapus Pengguna"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        ) : (
                          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }} title="Akun Superadmin lain dilindungi">
                            Terproteksi
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredUsers.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="pengguna"
        />
      </div>

      {/* Modal Tambah / Edit Pengguna */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1050, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up ui-card custom-scrollbar" onClick={(e) => e.stopPropagation()} style={{ padding: '1.5rem', borderRadius: '14px', width: '100%', maxWidth: '500px', position: 'relative', maxHeight: '90vh', overflowY: 'auto' }}>
            <button type="button" onClick={handleCloseModal} disabled={isSubmitting} className="btn-icon" style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px', opacity: isSubmitting ? 0.5 : 1 }} aria-label="Tutup">
              <X size={16} />
            </button>
            <h2 style={{ margin: '0 0 1.25rem 0', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {formData.id ? 'Edit Kasir / Pengguna' : 'Tambah Kasir Baru'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Nama Kasir / Pengguna <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  className="premium-input"
                  maxLength={255}
                  required
                  disabled={isSubmitting}
                  placeholder="Contoh: Siti Kasir Pagi"
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Username Kasir (Untuk Login di Kasir)
                </label>
                <input
                  type="text"
                  value={formData.username}
                  onChange={e => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                  className="premium-input"
                  maxLength={50}
                  disabled={isSubmitting}
                  placeholder="Contoh: kasir / kasir1 / siti"
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                  Kasir cukup mengetik username ini + PIN untuk login.
                </span>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Email (Opsional untuk Kasir)
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className="premium-input"
                  disabled={isSubmitting}
                  placeholder="siti@pos.local (Opsional)"
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Nomor HP / WhatsApp (Untuk Login & Lupa Sandi)
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={e => setFormData({ ...formData, phone: e.target.value })}
                  className="premium-input"
                  maxLength={25}
                  disabled={isSubmitting}
                  placeholder="Contoh: 08123456789"
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Role</label>
                <CustomSelect
                  value={formData.role}
                  onChange={e => setFormData({ ...formData, role: e.target.value })}
                  options={[
                    { value: 'Kasir', label: 'Kasir', sublabel: 'Hanya Akses Mesin Kasir' },
                    { value: 'Superadmin', label: 'Superadmin', sublabel: 'Akses Penuh Manajemen Toko' }
                  ]}
                  disabled={isSubmitting || isEditingSelf}
                />
                {isEditingSelf && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                    Role akun Anda sendiri tidak dapat diubah.
                  </span>
                )}
              </div>

              {/* Field Password Lama (Khusus Akun Superadmin yang sedang diedit) */}
              {formData.id && (formData.role === 'Superadmin' || selectedUser?.roles?.includes('Superadmin') || String(selectedUser?.id) === String(currentUser?.id)) && (
                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                    Password Lama <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 'normal' }}>({hasExistingContact ? 'Wajib jika ingin mengganti password Superadmin' : 'Wajib untuk mengganti password atau menambah Email/HP pertama kali'})</span>
                  </label>
                  <input
                    type="password"
                    value={formData.current_password}
                    onChange={e => setFormData({ ...formData, current_password: e.target.value })}
                    className="premium-input"
                    disabled={isSubmitting}
                    placeholder="Masukkan password lama Superadmin"
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  {formData.id
                    ? (isPrivilegedRole ? 'Password Baru Superadmin (Kosongkan jika tidak diubah)' : 'PIN / Password Baru Kasir (Kosongkan jika tidak diubah)')
                    : (isPrivilegedRole ? 'Password Superadmin *' : 'PIN / Password Kasir *')
                  }
                </label>
                <input
                  type="password"
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                  className="premium-input"
                  disabled={isSubmitting}
                  placeholder={
                    formData.id
                      ? (isPrivilegedRole ? 'Min. 8 karakter (Kosongkan jika tidak diubah)' : 'Contoh: 123456 (Langsung ganti PIN kasir, min. 6 karakter)')
                      : (isPrivilegedRole ? 'Minimal 8 karakter' : 'Contoh: 123456 (Min. 6 angka/karakter)')
                  }
                  minLength={minPasswordLength}
                />
              </div>

              {formData.id && (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem', color: 'var(--text-muted)', background: 'var(--bg-subtle)', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <Info size={14} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
                  <span>
                    {formData.role === 'Kasir'
                      ? 'Superadmin dapat langsung mereset PIN kasir tanpa perlu mengetahui PIN lama kasir.'
                      : 'Kosongkan kolom password jika tidak ingin mengubah password akun Superadmin.'}
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem', justifyContent: 'flex-end' }}>
                <button type="button" onClick={handleCloseModal} className="btn-outline" disabled={isSubmitting}>Batal</button>
                <button type="submit" className="btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Memproses...' : (formData.id ? 'Simpan Perubahan' : 'Tambah Kasir')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Verifikasi OTP Khusus Superadmin */}
      {isOtpModalOpen && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(9, 9, 11, 0.55)', zIndex: 1100, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up ui-card" style={{ padding: '1.5rem', borderRadius: '14px', width: '100%', maxWidth: '440px', position: 'relative' }}>
            <button type="button" disabled={isSubmitting} onClick={() => { if (!isSubmitting) setIsOtpModalOpen(false); }} className="btn-icon" style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', width: '32px', height: '32px', opacity: isSubmitting ? 0.5 : 1 }} aria-label="Tutup">
              <X size={16} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--purple-soft)', color: 'var(--purple)', border: '1px solid var(--purple-border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ShieldCheck size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  Verifikasi Pemilik Toko
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Kode OTP dikirimkan ke <strong>{otpTarget}</strong>
                </span>
              </div>
            </div>

            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: '1.5', marginBottom: '1rem' }}>
              Demi keamanan akun Pemilik Toko (Superadmin), mohon masukkan 6 digit kode OTP verifikasi untuk mengonfirmasi perubahan Email atau Nomor HP.
            </p>

            <form onSubmit={handleConfirmOtpAndSave} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <input
                  type="text"
                  maxLength={6}
                  required
                  disabled={isSubmitting}
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  className="premium-input"
                  placeholder="123456"
                  style={{
                    textAlign: 'center',
                    fontSize: '1.5rem',
                    letterSpacing: '8px',
                    fontWeight: 700,
                    padding: '0.6rem',
                  }}
                  autoFocus
                />
              </div>

              {debugOtp && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '8px 12px', background: 'var(--success-soft)', border: '1px solid var(--success-border)', borderRadius: '8px', fontSize: '0.82rem', color: 'var(--success)' }}>
                  <KeyRound size={14} />
                  <span><strong>Kode OTP Verifikasi:</strong></span>
                  <span className="dt-code" style={{ fontSize: '0.95rem', letterSpacing: '2px' }}>{debugOtp}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => { if (!isSubmitting) setIsOtpModalOpen(false); }}
                  className="btn-outline"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || otpCode.length < 6}
                  className="btn-primary"
                >
                  {isSubmitting ? 'Memverifikasi...' : 'Konfirmasi & Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Pengguna"
        message={
          deleteTarget ? (
            <>
              <p style={{ margin: '0 0 0.35rem 0' }}>
                Yakin ingin menghapus pengguna <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>?
              </p>
              <p style={{ margin: 0, color: 'var(--danger)', fontSize: '0.82rem' }}>
                Tindakan ini tidak dapat dibatalkan.
              </p>
            </>
          ) : ''
        }
        confirmText="Ya, Hapus"
        cancelText="Batal"
        confirmVariant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => { if (!isConfirmLoading) setDeleteTarget(null); }}
        loading={isConfirmLoading}
      />
    </div>
  );
};

export default Users;
