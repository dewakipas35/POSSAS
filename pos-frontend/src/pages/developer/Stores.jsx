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
  AlertCircle, 
  Coins, 
  TrendingUp, 
  Store, 
  Key, 
  X, 
  Save, 
  Loader2,
  Shield,
  UserCheck
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import CustomSelect from '../../components/CustomSelect';

const Stores = () => {
  const [activeTab, setActiveTab] = useState('stores'); // 'stores' | 'users'
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Stores State
  const [stores, setStores] = useState([]);
  const [totalStores, setTotalStores] = useState(0);
  const [totalVolume, setTotalVolume] = useState(0);

  // Users State
  const [users, setUsers] = useState([]);

  // Modals State
  const [isStoreModalOpen, setIsStoreModalOpen] = useState(false);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Store Form State
  const [storeForm, setStoreForm] = useState({
    store_name: '',
    store_address: '',
    owner_name: '',
    owner_email: '',
    password: '',
    payout_bank_name: 'BCA',
    payout_account_number: '',
    payout_account_holder: '',
  });

  // User Form State
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    roles: ['Kasir'],
  });

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [storesRes, usersRes] = await Promise.all([
        api.get('/developer/stores'),
        api.get('/users')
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
      toast.error('Gagal memuat data Toko & Pengguna');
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
    setIsSubmitting(true);
    try {
      if (editingStore) {
        await api.put(`/developer/stores/${editingStore.id}`, storeForm);
        toast.success('Data Toko & Rekening berhasil diperbarui!');
      } else {
        await api.post('/developer/stores', storeForm);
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
      store_address: store.store_address !== '-' ? store.store_address : '',
      owner_name: store.owner_name || '',
      owner_email: store.owner_email || '',
      password: '',
      payout_bank_name: store.payout_bank_name || 'BCA',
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
      payout_bank_name: 'BCA',
      payout_account_number: '',
      payout_account_holder: '',
    });
    setIsStoreModalOpen(true);
  };

  // Handle User Submit
  const handleUserSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (editingUser) {
        await api.put(`/users/${editingUser.id}`, userForm);
        toast.success('Akun Pengguna berhasil diperbarui!');
      } else {
        await api.post('/users', userForm);
        toast.success('Pengguna baru berhasil ditambahkan!');
      }
      setIsUserModalOpen(false);
      setEditingUser(null);
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menyimpan pengguna');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Yakin ingin menghapus pengguna ini?')) return;
    try {
      await api.delete(`/users/${userId}`);
      toast.success('Pengguna berhasil dihapus');
      fetchData(true);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal menghapus pengguna');
    }
  };

  const filteredStores = stores.filter(s => 
    s.store_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.owner_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.owner_email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.payout_bank_name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredUsers = users.filter(u => 
    u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.email?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const cardStyle = {
    background: 'var(--bg-panel, #ffffff)',
    border: '1px solid var(--border, #e2e8f0)',
    borderRadius: '16px',
    padding: '1.5rem',
    boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.1))',
  };

  const statCardStyle = {
    ...cardStyle,
    display: 'flex',
    alignItems: 'center',
    gap: '1.25rem',
    flex: 1,
    minWidth: '220px',
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      {/* Header */}
      <div style={{ marginBottom: '1.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>
            Kelola Toko & Pengguna
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '0.3rem 0 0 0', fontSize: '0.95rem' }}>
            Daftar seluruh toko / merchant terdaftar, rekening pencairan bank, dan akun pengguna platform.
          </p>
        </div>

        {activeTab === 'stores' ? (
          <button
            onClick={openCreateStore}
            style={{
              background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
              color: 'white',
              border: 'none',
              padding: '0.75rem 1.25rem',
              borderRadius: '12px',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              boxShadow: '0 4px 12px rgba(245, 158, 11, 0.3)'
            }}
          >
            <Plus size={18} />
            Tambah Toko Baru
          </button>
        ) : (
          <button
            onClick={() => {
              setEditingUser(null);
              setUserForm({ name: '', email: '', password: '', roles: ['Kasir'] });
              setIsUserModalOpen(true);
            }}
            style={{
              background: 'var(--accent)',
              color: 'white',
              border: 'none',
              padding: '0.75rem 1.25rem',
              borderRadius: '12px',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <Plus size={18} />
            Tambah Pengguna
          </button>
        )}
      </div>

      {/* Top Metrics Cards */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        <div style={statCardStyle}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.12)', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Total Toko Terdaftar</div>
            <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--text-main)' }}>{totalStores}</div>
            <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: '600' }}>● Semua Terhubung ke QRIS</div>
          </div>
        </div>

        <div style={statCardStyle}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(99, 102, 241, 0.1)', color: '#6366f1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <TrendingUp size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Total Omzet Seluruh Toko</div>
            <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Rp {(totalVolume || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Akumulasi Penjualan Kasir</div>
          </div>
        </div>

        <div style={statCardStyle}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(2, 132, 199, 0.1)', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Users size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Total Pengguna Platform</div>
            <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--text-main)' }}>{users.length}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Superadmin, Kasir, Developer</div>
          </div>
        </div>
      </div>

      {/* Tab Switcher & Search Bar */}
      <div style={{ ...cardStyle, padding: '1rem 1.25rem', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', background: 'var(--bg-hover)', padding: '4px', borderRadius: '12px', border: '1px solid var(--border)' }}>
          <button
            onClick={() => setActiveTab('stores')}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'stores' ? 'var(--bg-panel)' : 'transparent',
              color: activeTab === 'stores' ? 'var(--text-main)' : 'var(--text-muted)',
              fontWeight: activeTab === 'stores' ? '700' : '600',
              boxShadow: activeTab === 'stores' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.9rem'
            }}
          >
            <Building2 size={16} />
            Daftar Toko & Merchant ({stores.length})
          </button>

          <button
            onClick={() => setActiveTab('users')}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'users' ? 'var(--bg-panel)' : 'transparent',
              color: activeTab === 'users' ? 'var(--text-main)' : 'var(--text-muted)',
              fontWeight: activeTab === 'users' ? '700' : '600',
              boxShadow: activeTab === 'users' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.9rem'
            }}
          >
            <Users size={16} />
            Semua Pengguna ({users.length})
          </button>
        </div>

        <div style={{ position: 'relative', minWidth: '260px', flex: 1, maxWidth: '400px' }}>
          <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder={activeTab === 'stores' ? "Cari nama toko, pemilik, atau bank..." : "Cari nama atau email pengguna..."}
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="premium-input"
            style={{ paddingLeft: '2.5rem', width: '100%' }}
          />
        </div>
      </div>

      {/* Tab 1: Daftar Toko / Merchant */}
      {activeTab === 'stores' && (
        <div style={cardStyle}>
          {filteredStores.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '12px' }}>TOKO / BISNIS</th>
                    <th style={{ padding: '12px' }}>PEMILIK (SUPERADMIN)</th>
                    <th style={{ padding: '12px' }}>REKENING PENCAIRAN BANK</th>
                    <th style={{ padding: '12px' }}>STATUS GATEWAY</th>
                    <th style={{ padding: '12px' }}>TOTAL PENJUALAN</th>
                    <th style={{ padding: '12px' }}>TERDAFTAR</th>
                    <th style={{ padding: '12px', textAlign: 'center' }}>AKSI</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStores.map((store) => (
                    <tr key={store.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '14px 12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: '800' }}>
                            <Store size={18} />
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: '700', color: 'var(--text-main)', fontSize: '0.95rem' }}>
                                {store.store_name}
                              </span>
                              {store.code && (
                                <span style={{ fontSize: '0.72rem', fontWeight: '700', padding: '1px 6px', borderRadius: '4px', background: 'var(--bg-hover)', color: 'var(--accent)', border: '1px solid var(--border)' }}>
                                  {store.code}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              {store.store_address}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td style={{ padding: '14px 12px' }}>
                        <div style={{ fontWeight: '600', color: 'var(--text-main)' }}>{store.owner_name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{store.owner_email}</div>
                      </td>

                      <td style={{ padding: '14px 12px' }}>
                        {store.payout_bank_name ? (
                          <div>
                            <span style={{ background: 'rgba(2, 132, 199, 0.1)', color: '#0284c7', padding: '2px 8px', borderRadius: '6px', fontWeight: '700', fontSize: '0.78rem' }}>
                              {store.payout_bank_name}
                            </span>
                            <div style={{ fontWeight: '600', marginTop: '3px' }}>{store.payout_account_number || '-'}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>a.n. {store.payout_account_holder || '-'}</div>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                            Belum diisi oleh toko
                          </span>
                        )}
                      </td>

                      <td style={{ padding: '14px 12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <CheckCircle2 size={16} color="#16a34a" />
                          <span style={{ color: '#16a34a', fontWeight: '700', fontSize: '0.82rem' }}>
                            QRIS Otomatis
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: '14px 12px' }}>
                        <div style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                          Rp {(store.total_sales_volume || 0).toLocaleString('id-ID')}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {store.total_sales_count} transaksi
                          {store.returns_volume > 0 && (
                            <span style={{ display: 'block', color: '#ef4444', fontSize: '0.72rem', fontWeight: '600' }}>
                              Retur: -Rp {store.returns_volume.toLocaleString('id-ID')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={{ padding: '14px 12px', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        {store.created_at}
                      </td>

                      <td style={{ padding: '14px 12px', textAlign: 'center' }}>
                        <button
                          onClick={() => openEditStore(store)}
                          style={{
                            background: 'var(--bg-hover)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-main)',
                            padding: '6px 12px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.8rem',
                            fontWeight: '600'
                          }}
                        >
                          <Edit size={14} />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
              Tidak ada toko yang cocok dengan pencarian.
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Semua Pengguna */}
      {activeTab === 'users' && (
        <div style={cardStyle}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '12px' }}>NAMA</th>
                  <th style={{ padding: '12px' }}>EMAIL</th>
                  <th style={{ padding: '12px' }}>ROLE / HAK AKSES</th>
                  <th style={{ padding: '12px' }}>TANGGAL DIBUAT</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>AKSI</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '12px', fontWeight: '700', color: 'var(--text-main)' }}>
                      {u.name}
                    </td>
                    <td style={{ padding: '12px', color: 'var(--text-muted)' }}>
                      {u.email}
                    </td>
                    <td style={{ padding: '12px' }}>
                      {u.roles?.map((r) => {
                        const roleName = typeof r === 'string' ? r : r.name;
                        const isDev = roleName === 'Developer';
                        const isSuper = roleName === 'Superadmin';
                        return (
                          <span
                            key={roleName}
                            style={{
                              padding: '3px 10px',
                              borderRadius: '20px',
                              fontSize: '0.75rem',
                              fontWeight: '700',
                              marginRight: '4px',
                              background: isDev ? 'rgba(245, 158, 11, 0.12)' : (isSuper ? 'rgba(99, 102, 241, 0.12)' : 'rgba(16, 185, 129, 0.12)'),
                              color: isDev ? '#d97706' : (isSuper ? '#6366f1' : '#10b981'),
                              border: `1px solid ${isDev ? '#f59e0b' : (isSuper ? '#6366f1' : '#10b981')}`
                            }}
                          >
                            {roleName}
                          </span>
                        );
                      })}
                    </td>
                    <td style={{ padding: '12px', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      {u.created_at ? new Date(u.created_at).toLocaleDateString('id-ID') : '-'}
                    </td>
                    <td style={{ padding: '12px', textAlign: 'center' }}>
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '6px' }}>
                        <button
                          onClick={() => {
                            setEditingUser(u);
                            setUserForm({
                              name: u.name,
                              email: u.email,
                              password: '',
                              roles: u.roles?.map(r => typeof r === 'string' ? r : r.name) || ['Kasir']
                            });
                            setIsUserModalOpen(true);
                          }}
                          style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', padding: '4px' }}
                          title="Edit"
                        >
                          <Edit size={16} />
                        </button>
                        <button
                          onClick={() => handleDeleteUser(u.id)}
                          style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '4px' }}
                          title="Hapus"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal 1: Tambah / Edit Toko */}
      {isStoreModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto', zIndex: 99999, padding: '1rem' }}>
          <div className="animate-scale-up" style={{ background: 'var(--bg-panel)', borderRadius: '16px', border: '1px solid var(--border)', maxWidth: '520px', width: '100%', padding: '1.75rem', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Building2 size={22} color="#d97706" />
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800' }}>
                  {editingStore ? 'Edit Data Toko & Rekening' : 'Tambah Toko Baru'}
                </h3>
              </div>
              <button onClick={() => setIsStoreModalOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleStoreSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nama Toko / Usaha *</label>
                <input
                  type="text"
                  required
                  value={storeForm.store_name}
                  onChange={e => setStoreForm({ ...storeForm, store_name: e.target.value })}
                  className="premium-input"
                  placeholder="Contoh: Toko Berkah Jaya"
                />
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Alamat Toko</label>
                <input
                  type="text"
                  value={storeForm.store_address}
                  onChange={e => setStoreForm({ ...storeForm, store_address: e.target.value })}
                  className="premium-input"
                  placeholder="Contoh: Jl. Ahmad Yani No. 45, Jakarta"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nama Pemilik *</label>
                  <input
                    type="text"
                    required
                    value={storeForm.owner_name}
                    onChange={e => setStoreForm({ ...storeForm, owner_name: e.target.value })}
                    className="premium-input"
                    placeholder="Budi Santoso"
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Email Pemilik *</label>
                  <input
                    type="email"
                    required
                    value={storeForm.owner_email}
                    onChange={e => setStoreForm({ ...storeForm, owner_email: e.target.value })}
                    className="premium-input"
                    placeholder="budi@email.com"
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>
                  {editingStore ? 'Password Baru (Kosongkan jika tidak diubah)' : 'Password Akun Toko *'}
                </label>
                <input
                  type="password"
                  required={!editingStore}
                  value={storeForm.password}
                  onChange={e => setStoreForm({ ...storeForm, password: e.target.value })}
                  className="premium-input"
                  placeholder="Minimal 6 karakter"
                />
              </div>

              {/* Rekening Pencairan */}
              <div style={{ background: 'var(--bg-hover)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ fontWeight: '700', fontSize: '0.85rem', color: '#d97706', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <CreditCard size={16} />
                  Rekening Bank Pencairan Toko
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nama Bank</label>
                  <CustomSelect
                    value={storeForm.payout_bank_name}
                    onChange={e => setStoreForm({ ...storeForm, payout_bank_name: e.target.value })}
                    options={[
                      { value: 'BCA', label: 'BCA (Bank Central Asia)' },
                      { value: 'Mandiri', label: 'Bank Mandiri' },
                      { value: 'BRI', label: 'BRI (Bank Rakyat Indonesia)' },
                      { value: 'BNI', label: 'BNI (Bank Negara Indonesia)' },
                      { value: 'BSI', label: 'BSI (Bank Syariah Indonesia)' },
                      { value: 'CIMB Niaga', label: 'CIMB Niaga' },
                      { value: 'Permata', label: 'Bank Permata' },
                      { value: 'Danamon', label: 'Bank Danamon' },
                      { value: 'Bank Jago', label: 'Bank Jago' },
                      { value: 'SeaBank', label: 'SeaBank' },
                      { value: 'Lainnya', label: 'Bank Lainnya' }
                    ]}
                    placeholder="Pilih Bank..."
                    searchable={true}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nomor Rekening</label>
                    <input
                      type="text"
                      value={storeForm.payout_account_number}
                      onChange={e => setStoreForm({ ...storeForm, payout_account_number: e.target.value })}
                      className="premium-input"
                      placeholder="8820192812"
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nama Pemilik Rekening</label>
                    <input
                      type="text"
                      value={storeForm.payout_account_holder}
                      onChange={e => setStoreForm({ ...storeForm, payout_account_holder: e.target.value })}
                      className="premium-input"
                      placeholder="Budi Santoso"
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsStoreModalOpen(false)}
                  style={{ flex: 1, padding: '0.75rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer', fontWeight: '600' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{ flex: 1, padding: '0.75rem', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', color: 'white', cursor: isSubmitting ? 'not-allowed' : 'pointer', fontWeight: '700' }}
                >
                  {isSubmitting ? 'Menyimpan...' : (editingStore ? 'Simpan Perubahan' : 'Daftarkan Toko')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Tambah / Edit Pengguna */}
      {isUserModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto', zIndex: 99999, padding: '1rem' }}>
          <div className="animate-scale-up" style={{ background: 'var(--bg-panel)', borderRadius: '16px', border: '1px solid var(--border)', maxWidth: '440px', width: '100%', padding: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800' }}>
                {editingUser ? 'Edit Pengguna' : 'Tambah Pengguna'}
              </h3>
              <button onClick={() => setIsUserModalOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUserSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  value={userForm.name}
                  onChange={e => setUserForm({ ...userForm, name: e.target.value })}
                  className="premium-input"
                  placeholder="Nama Pengguna"
                />
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Email *</label>
                <input
                  type="email"
                  required
                  value={userForm.email}
                  onChange={e => setUserForm({ ...userForm, email: e.target.value })}
                  className="premium-input"
                  placeholder="email@pos.com"
                />
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>
                  {editingUser ? 'Password Baru (Kosongkan jika tidak diubah)' : 'Password *'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  value={userForm.password}
                  onChange={e => setUserForm({ ...userForm, password: e.target.value })}
                  className="premium-input"
                  placeholder="Minimal 6 karakter"
                />
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Role / Hak Akses</label>
                <CustomSelect
                  value={userForm.roles[0] || 'Kasir'}
                  onChange={e => setUserForm({ ...userForm, roles: [e.target.value] })}
                  options={[
                    { value: 'Kasir', label: 'Kasir', sublabel: 'Akses Kasir POS' },
                    { value: 'Superadmin', label: 'Superadmin', sublabel: 'Pemilik Toko' },
                    { value: 'Developer', label: 'Developer', sublabel: 'Platform Owner' }
                  ]}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  style={{ flex: 1, padding: '0.75rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer', fontWeight: '600' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{ flex: 1, padding: '0.75rem', borderRadius: '10px', border: 'none', background: 'var(--accent)', color: 'white', cursor: isSubmitting ? 'not-allowed' : 'pointer', fontWeight: '700' }}
                >
                  {isSubmitting ? 'Menyimpan...' : (editingUser ? 'Simpan' : 'Tambah')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Stores;
