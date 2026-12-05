import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import { Plus, Edit2, Trash2, Search, X, Users as UsersIcon, Shield, ShieldCheck, Building2, Copy, Check, KeyRound } from 'lucide-react';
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
      toast.error('Gagal mengambil data pengguna');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  useAutoRefresh(fetchUsers, 15000);

  const handleOpenModal = (user = null) => {
    setSelectedUser(user);
    if (user) {
      setFormData({
        id: user.id,
        name: user.name,
        username: user.username || '',
        email: user.email,
        phone: user.phone || '',
        current_password: '',
        password: '',
        role: (user.roles && user.roles[0]) || 'Kasir'
      });
    } else {
      setFormData(initialFormState);
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setIsOtpModalOpen(false);
    setSelectedUser(null);
    setOtpCode('');
    setPendingPayload(null);
    setFormData(initialFormState);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name) return toast.error('Nama wajib diisi!');
    if (!formData.id && !formData.password) return toast.error('PIN / Password wajib diisi untuk pengguna baru!');
    if (formData.password && formData.password.length < 4) return toast.error('PIN / Password minimal 4 karakter!');

    if (isSubmitting) return;

    try {
      const payload = {
        name: formData.name,
        username: formData.username || undefined,
        email: formData.email || undefined,
        phone: formData.phone || undefined,
        roles: [formData.role],
      };

      if (formData.password) {
        payload.password = formData.password;
        if (formData.current_password) {
          payload.current_password = formData.current_password;
        }
      }

      // Cek apakah akun Superadmin/Pemilik sedang mengubah Email atau Nomor HP
      const isSuperadminOrSelf = selectedUser && ((selectedUser.roles && selectedUser.roles.includes('Superadmin')) || selectedUser.id === currentUser?.id);
      const isEmailChanging = selectedUser && formData.email && formData.email !== selectedUser.email;
      const isPhoneChanging = selectedUser && formData.phone !== (selectedUser.phone || '');

      if (formData.id && isSuperadminOrSelf && (isEmailChanging || isPhoneChanging)) {
        setIsSubmitting(true);
        try {
          const otpRes = await api.post('/users/request-contact-otp');
          setOtpTarget(otpRes.data.target || 'kontak terdaftar');
          if (otpRes.data.debug_otp) setDebugOtp(otpRes.data.debug_otp);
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

      // Untuk Kasir atau perubahan non-kontak: Simpan langsung tanpa OTP!
      setIsSubmitting(true);
      if (formData.id) {
        await api.put(`/users/${formData.id}`, payload);
        toast.success('Pengguna berhasil diperbarui!');
      } else {
        await api.post('/users', payload);
        toast.success('Pengguna / Kasir berhasil ditambahkan!');
      }
      handleCloseModal();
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
    if (!otpCode || otpCode.length !== 6) {
      return toast.error('Mohon masukkan 6 digit kode OTP.');
    }
    setIsSubmitting(true);
    try {
      const payloadWithOtp = { ...pendingPayload, otp: otpCode.trim() };
      await api.put(`/users/${formData.id}`, payloadWithOtp);
      toast.success('Kontak dan data Superadmin berhasil diperbarui!');
      setIsOtpModalOpen(false);
      handleCloseModal();
      fetchUsers();
    } catch (error) {
      const msg = error.response?.data?.message || 'Kode OTP salah atau telah kadaluarsa.';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, name) => {
    if (currentUser && currentUser.id === id) {
      return toast.error('Anda tidak bisa menghapus akun Anda sendiri!');
    }
    toast((t) => (
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 'bold', marginBottom: '1rem' }}>Yakin ingin menghapus pengguna "{name}"?</p>
        <p style={{ color: 'var(--danger)', fontSize: '0.85rem', marginBottom: '1rem' }}>Tindakan ini tidak dapat dibatalkan.</p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
          <button
            onClick={async () => {
              toast.dismiss(t.id);
              try {
                await api.delete(`/users/${id}`);
                toast.success('Pengguna berhasil dihapus');
                fetchUsers();
              } catch (error) {
                toast.error(error.response?.data?.message || 'Gagal menghapus pengguna');
              }
            }}
            style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}
          >
            Ya, Hapus
          </button>
        </div>
      </div>
    ), { duration: Infinity, id: 'delete-user' });
  };

  const storeCode = currentUser?.store?.code || 'TOKO01';

  const copyStoreCode = () => {
    navigator.clipboard.writeText(storeCode);
    setCopiedCode(true);
    toast.success('Kode Toko berhasil disalin!');
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const filteredUsers = users.filter(u => 
    u.name?.toLowerCase().includes(search.toLowerCase()) ||
    u.username?.toLowerCase().includes(search.toLowerCase()) ||
    u.email?.toLowerCase().includes(search.toLowerCase())
  );
  
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const paginatedData = filteredUsers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  useEffect(() => { setCurrentPage(1); }, [search]);

  const getRoleBadge = (roles) => {
    const role = (roles && roles[0]) || 'Unknown';
    const isSuperadmin = role === 'Superadmin';
    const isDev = role === 'Developer';
    return (
      <span style={{
        background: isDev ? 'rgba(245, 158, 11, 0.12)' : (isSuperadmin ? 'rgba(59, 130, 246, 0.12)' : 'rgba(16, 185, 129, 0.12)'),
        color: isDev ? '#d97706' : (isSuperadmin ? 'var(--accent)' : '#10b981'),
        padding: '0.25rem 0.75rem',
        borderRadius: '12px',
        fontWeight: 'bold',
        fontSize: '0.82rem',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem'
      }}>
        <Shield size={14} />
        {role}
      </span>
    );
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>Pengguna & Kasir</h1>
          <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Kelola akun kasir dan hak akses pengguna toko Anda.</p>
        </div>
        <button
          onClick={() => handleOpenModal()}
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem 1.25rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)' }}
          className="hover-scale"
        >
          <Plus size={20} />
          Tambah Kasir / Pengguna
        </button>
      </div>

      {/* Store Code Callout Banner */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(168, 85, 247, 0.08) 100%)',
        border: '1px solid rgba(59, 130, 246, 0.25)',
        borderRadius: '16px',
        padding: '1.25rem 1.5rem',
        marginBottom: '1.5rem',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '1rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'var(--accent)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600' }}>Kode Toko Anda (Untuk Login Kasir):</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '2px' }}>
              <span style={{ fontSize: '1.4rem', fontWeight: '900', letterSpacing: '2px', color: 'var(--accent)', fontFamily: 'monospace' }}>
                {storeCode}
              </span>
              <button
                onClick={copyStoreCode}
                style={{
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-main)',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                {copiedCode ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
                {copiedCode ? 'Tersalin' : 'Salin Kode'}
              </button>
            </div>
          </div>
        </div>

        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', maxWidth: '380px' }}>
          💡 Berikan <strong>Kode Toko</strong> ini kepada kasir Anda untuk login di tablet kasir bersama Username dan PIN kasir.
        </div>
      </div>

      {/* Main Table Container */}
      <div className="glass" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border)', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <div style={{ position: 'relative', flex: 1, maxWidth: '400px' }}>
            <Search size={18} style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Cari nama, username, atau email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="premium-input"
              style={{ paddingLeft: '2.5rem', width: '100%' }}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>Memuat data...</div>
        ) : paginatedData.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
            <UsersIcon size={48} style={{ opacity: 0.3, marginBottom: '1rem' }} />
            <p>Tidak ada pengguna yang ditemukan.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <Pagination 
              position="top"
              currentPage={currentPage} 
              totalItems={filteredUsers.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
              onItemsPerPageChange={setItemsPerPage}
              label="pengguna"
            />
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Username Kasir</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Tanggal Dibuat</th>
                  <th style={{ width: '100px', textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedData.map(user => (
                  <tr key={user.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent) 0%, #a855f7 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 'bold', fontSize: '0.8rem', flexShrink: 0 }}>
                          {user.name?.charAt(0).toUpperCase()}
                        </div>
                        <span style={{ fontWeight: '600', color: 'var(--text-main)' }}>{user.name}</span>
                      </div>
                    </td>
                    <td>
                      <span style={{ background: 'var(--bg-hover)', padding: '2px 8px', borderRadius: '6px', fontWeight: '700', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                        {user.username || '-'}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{user.email}</td>
                    <td>{getRoleBadge(user.roles)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                      {user.created_at ? new Date(user.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                        <button onClick={() => handleOpenModal(user)} className="table-action-btn edit" title="Edit"><Edit2 size={15} /></button>
                        <button onClick={() => handleDelete(user.id, user.name)} className="table-action-btn delete" title="Hapus"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination 
              position="bottom"
              currentPage={currentPage} 
              totalItems={filteredUsers.length} 
              itemsPerPage={itemsPerPage} 
              onPageChange={setCurrentPage} 
            />
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Pengguna */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={handleCloseModal} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass custom-scrollbar" onClick={(e) => e.stopPropagation()} style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '500px', position: 'relative', maxHeight: '90vh', overflowY: 'auto' }}>
            <button onClick={handleCloseModal} style={{ position: 'absolute', right: '1.5rem', top: '1.5rem', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={24} /></button>
            <h2 style={{ margin: '0 0 1.5rem 0', fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)' }}>
              {formData.id ? 'Edit Kasir / Pengguna' : 'Tambah Kasir Baru'}
            </h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Nama Kasir / Pengguna <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  className="premium-input"
                  required
                  disabled={isSubmitting}
                  placeholder="Contoh: Siti Kasir Pagi"
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Username Kasir (Untuk Login di Kasir)
                </label>
                <input
                  type="text"
                  value={formData.username}
                  onChange={e => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                  className="premium-input"
                  disabled={isSubmitting}
                  placeholder="Contoh: kasir / kasir1 / siti"
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                  Kasir cukup mengetik username ini + PIN untuk login.
                </span>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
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
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Nomor HP / WhatsApp (Untuk Login & Lupa Sandi)
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={e => setFormData({ ...formData, phone: e.target.value })}
                  className="premium-input"
                  disabled={isSubmitting}
                  placeholder="Contoh: 08123456789"
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Role</label>
                <CustomSelect
                  value={formData.role}
                  onChange={e => setFormData({ ...formData, role: e.target.value })}
                  options={[
                    { value: 'Kasir', label: 'Kasir', sublabel: 'Hanya Akses Mesin Kasir' },
                    { value: 'Superadmin', label: 'Superadmin', sublabel: 'Akses Penuh Manajemen Toko' }
                  ]}
                  disabled={isSubmitting}
                />
              </div>

              {/* Field Password Lama (Khusus Akun Superadmin yang sedang diedit) */}
              {formData.id && (formData.role === 'Superadmin' || selectedUser?.roles?.includes('Superadmin') || selectedUser?.id === currentUser?.id) && (
                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                    Password Lama <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 'normal' }}>(Wajib jika ingin mengganti password Superadmin)</span>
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
                <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: '600', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  {formData.id 
                    ? (formData.role === 'Kasir' ? 'PIN / Password Baru Kasir (Kosongkan jika tidak diubah)' : 'Password Baru Superadmin (Kosongkan jika tidak diubah)')
                    : 'PIN / Password *'
                  }
                </label>
                <input
                  type="password"
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                  className="premium-input"
                  disabled={isSubmitting}
                  placeholder={formData.id ? (formData.role === 'Kasir' ? 'Contoh: 123456 (Langsung ganti PIN kasir)' : 'Kosongkan jika tidak diubah') : 'Contoh: 123456 (Min. 4 angka/karakter)'}
                  minLength={4}
                />
              </div>

              {formData.id && (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontStyle: 'italic' }}>
                  {formData.role === 'Kasir' 
                    ? '💡 Superadmin dapat langsung mereset PIN kasir tanpa perlu mengetahui PIN lama kasir.' 
                    : '💡 Kosongkan kolom password jika tidak ingin mengubah password akun Superadmin.'}
                </p>
              )}

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={handleCloseModal} className="btn-outline" style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }} disabled={isSubmitting}>Batal</button>
                <button type="submit" style={{ flex: 1, background: 'var(--accent)', color: 'white', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(59,130,246,0.3)' }} disabled={isSubmitting}>
                  {isSubmitting ? 'Memproses...' : (formData.id ? 'Simpan Perubahan' : 'Tambah Kasir')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Verifikasi OTP Khusus Superadmin */}
      {isOtpModalOpen && (
        <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(8px)', zIndex: 10000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
          <div className="modal-content animate-slide-up glass" style={{ padding: '2rem', borderRadius: '24px', width: '100%', maxWidth: '440px', position: 'relative' }}>
            <button onClick={() => setIsOtpModalOpen(false)} style={{ position: 'absolute', right: '1.25rem', top: '1.25rem', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={20} /></button>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(168, 85, 247, 0.12)', color: '#a855f7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ShieldCheck size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', color: 'var(--text-main)' }}>
                  Verifikasi Pemilik Toko
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Kode OTP dikirimkan ke <b>{otpTarget}</b>
                </span>
              </div>
            </div>

            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: '1.4', marginBottom: '1.2rem' }}>
              Demi keamanan akun Pemilik Toko (Superadmin), mohon masukkan 6 digit kode OTP verifikasi untuk mengonfirmasi perubahan Email atau Nomor HP.
            </p>

            <form onSubmit={handleConfirmOtpAndSave} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <input
                  type="text"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  className="premium-input"
                  placeholder="123456"
                  style={{
                    textAlign: 'center',
                    fontSize: '1.6rem',
                    letterSpacing: '8px',
                    fontWeight: '800',
                    padding: '0.6rem',
                    borderRadius: '12px'
                  }}
                  autoFocus
                />
              </div>

              {debugOtp && (
                <div style={{ padding: '8px 12px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '10px', fontSize: '0.82rem', color: '#059669', textAlign: 'center' }}>
                  🔑 <b>Kode OTP Verifikasi:</b> <span style={{ fontFamily: 'monospace', fontWeight: 'bold', fontSize: '1rem', letterSpacing: '2px' }}>{debugOtp}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setIsOtpModalOpen(false)}
                  className="btn-outline"
                  style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', fontWeight: 'bold' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || otpCode.length < 6}
                  style={{
                    flex: 2,
                    background: 'var(--accent)',
                    color: 'white',
                    border: 'none',
                    padding: '0.75rem',
                    borderRadius: '12px',
                    fontWeight: 'bold',
                    cursor: (isSubmitting || otpCode.length < 6) ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 12px rgba(59,130,246,0.3)'
                  }}
                >
                  {isSubmitting ? 'Memverifikasi...' : 'Konfirmasi & Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Users;
