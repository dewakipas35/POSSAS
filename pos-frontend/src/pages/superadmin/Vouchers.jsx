import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import { Plus, Edit2, Trash2, Search, X, Ticket } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

export default function Vouchers() {
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState(null);
  
  // Form state
  const [formData, setFormData] = useState({
    code: '',
    type: 'fixed',
    value: '',
    max_uses: '',
    valid_from: '',
    valid_to: '',
    is_active: true
  });
  const [saving, setSaving] = useState(false);

  const fetchVouchers = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (!silent) setLoading(true);
      const res = await api.get('/vouchers');
      setVouchers(res.data.data || []);
    } catch (error) {
      toast.error('Gagal mengambil data voucher');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchVouchers();
  }, []);

  useAutoRefresh(fetchVouchers, 15000);

  const handleOpenModal = (voucher = null) => {
    if (voucher) {
      setEditingVoucher(voucher);
      setFormData({
        code: voucher.code,
        type: voucher.type,
        value: voucher.value,
        max_uses: voucher.max_uses || '',
        valid_from: voucher.valid_from ? voucher.valid_from.substring(0, 16) : '',
        valid_to: voucher.valid_to ? voucher.valid_to.substring(0, 16) : '',
        is_active: voucher.is_active
      });
    } else {
      setEditingVoucher(null);
      setFormData({
        code: '',
        type: 'fixed',
        value: '',
        max_uses: '',
        valid_from: '',
        valid_to: '',
        is_active: true
      });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingVoucher(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    try {
      setSaving(true);
      
      const payload = {
        ...formData,
        value: Number(formData.value),
        max_uses: formData.max_uses ? Number(formData.max_uses) : null,
        valid_from: formData.valid_from || null,
        valid_to: formData.valid_to || null
      };

      if (editingVoucher) {
        await api.put(`/vouchers/${editingVoucher.id}`, payload);
        toast.success('Voucher berhasil diperbarui');
      } else {
        await api.post('/vouchers', payload);
        toast.success('Voucher berhasil ditambahkan');
      }
      handleCloseModal();
      fetchVouchers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Terjadi kesalahan saat menyimpan voucher');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    toast((t) => (
      <div>
        <p style={{ marginBottom: '10px', color: 'var(--text-main)', fontWeight: 500 }}>
          Yakin ingin menghapus voucher ini?
        </p>
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            onClick={() => toast.dismiss(t.id)}
            style={{
              padding: '6px 12px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'transparent',
              color: 'var(--text-main)',
              cursor: 'pointer'
            }}
          >
            Batal
          </button>
          <button
            onClick={async () => {
              toast.dismiss(t.id);
              try {
                await api.delete(`/vouchers/${id}`);
                toast.success('Voucher berhasil dihapus');
                fetchVouchers();
              } catch (error) {
                toast.error('Gagal menghapus voucher');
              }
            }}
            style={{
              padding: '6px 12px',
              borderRadius: 'var(--radius-sm)',
              border: 'none',
              background: 'var(--danger)',
              color: 'white',
              cursor: 'pointer'
            }}
          >
            Hapus
          </button>
        </div>
      </div>
    ), { duration: 5000 });
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return date.toLocaleDateString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const filteredVouchers = vouchers.filter(v => 
    v.code.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const paginatedData = filteredVouchers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  useEffect(() => { setCurrentPage(1); }, [searchQuery]);


  return (
    <div className="animate-fade-in" style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Header & Actions */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '24px',
        gap: '16px',
        flexWrap: 'wrap'
      }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '4px' }}>
            Manajemen Voucher
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            Kelola kode diskon dan promosi
          </p>
        </div>

        <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search 
              size={18} 
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              placeholder="Cari voucher..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="premium-input"
              style={{ paddingLeft: '36px', width: '250px' }}
            />
          </div>
          <button 
            className="btn-outline"
            onClick={() => handleOpenModal()}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '8px',
              background: 'var(--accent)',
              color: 'white',
              border: 'none',
              padding: '10px 16px',
              borderRadius: 'var(--radius-md)',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            <Plus size={18} />
            Tambah Voucher
          </button>
        </div>
      </div>

      {/* Table Card */}
      <div className="table-card animate-slide-up">
        <Pagination 
          position="top"
          currentPage={currentPage} 
          totalItems={filteredVouchers.length} 
          itemsPerPage={itemsPerPage} 
          onPageChange={setCurrentPage} 
          onItemsPerPageChange={setItemsPerPage}
          label="voucher"
        />
        <div className="table-responsive">
          <table className="modern-table">
            <thead>
              <tr>
                <th>Kode Voucher</th>
                <th>Tipe</th>
                <th>Potongan</th>
                <th>Penggunaan</th>
                <th>Masa Berlaku</th>
                <th>Status</th>
                <th style={{ width: '100px', textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    Memuat data...
                  </td>
                </tr>
              ) : paginatedData.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    Tidak ada voucher ditemukan
                  </td>
                </tr>
              ) : (
                paginatedData.map((voucher) => (
                  <tr key={voucher.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Ticket size={15} style={{ color: 'var(--accent)' }} />
                        <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{voucher.code}</span>
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${voucher.type === 'percent' ? 'badge-info' : 'badge-success'}`}>
                        {voucher.type === 'percent' ? 'Persentase' : 'Nominal'}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                      {voucher.type === 'percent' ? `${voucher.value}%` : formatCurrency(voucher.value)}
                    </td>
                    <td style={{ color: 'var(--text-main)', fontSize: '13px' }}>
                      {voucher.used_count || 0} / {voucher.max_uses ? voucher.max_uses : '∞'}
                    </td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                      {(!voucher.valid_from && !voucher.valid_to) ? 'Selamanya' : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span>Mulai: {formatDate(voucher.valid_from)}</span>
                          <span>Hingga: {formatDate(voucher.valid_to)}</span>
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${voucher.is_active ? 'badge-success' : 'badge-danger'}`}>
                        {voucher.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                        <button
                          onClick={() => handleOpenModal(voucher)}
                          className="table-action-btn edit"
                          title="Edit"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          onClick={() => handleDelete(voucher.id)}
                          className="table-action-btn delete"
                          title="Hapus"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination 
          position="bottom"
          currentPage={currentPage} 
          totalItems={filteredVouchers.length} 
          itemsPerPage={itemsPerPage} 
          onPageChange={setCurrentPage} 
        />
      </div>

      {/* Modal Form */}
      {isModalOpen && (
        <div 
          onClick={() => { if (!saving) handleCloseModal(); }}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.4)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            paddingTop: 'clamp(2rem, 5vh, 4rem)',
            overflowY: 'auto',
            zIndex: 50,
            padding: '16px'
          }}
        >
          <div className="glass animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
            background: 'var(--bg-panel)',
            padding: '24px',
            borderRadius: 'var(--radius-lg)',
            width: '100%',
            maxWidth: '500px',
            boxShadow: 'var(--shadow-lg)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-main)' }}>
                {editingVoucher ? 'Edit Voucher' : 'Tambah Voucher'}
              </h2>
              <button 
                type="button"
                disabled={saving}
                onClick={() => { if (!saving) handleCloseModal(); }}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.5 : 1 }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-main)' }}>
                  Kode Voucher *
                </label>
                <input
                  type="text"
                  required
                  value={formData.code}
                  onChange={(e) => setFormData({...formData, code: e.target.value.toUpperCase()})}
                  className="premium-input"
                  style={{ width: '100%' }}
                  placeholder="Contoh: DISKON10"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-main)' }}>
                    Tipe Diskon *
                  </label>
                  <CustomSelect
                    value={formData.type}
                    onChange={(e) => setFormData({...formData, type: e.target.value, value: ''})}
                    options={[
                      { value: 'fixed', label: 'Nominal (Rp)' },
                      { value: 'percent', label: 'Persentase (%)' }
                    ]}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-main)' }}>
                    Nilai *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max={formData.type === 'percent' ? 100 : undefined}
                    value={formData.value}
                    onChange={(e) => setFormData({...formData, value: e.target.value})}
                    className="premium-input"
                    style={{ width: '100%' }}
                    placeholder={formData.type === 'percent' ? 'Maks 100' : 'Rp 10.000'}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-main)' }}>
                  Maksimal Pakai (Opsional)
                </label>
                <input
                  type="number"
                  min="1"
                  value={formData.max_uses}
                  onChange={(e) => setFormData({...formData, max_uses: e.target.value})}
                  className="premium-input"
                  style={{ width: '100%' }}
                  placeholder="Kosongkan untuk tanpa batas"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-main)' }}>
                    Berlaku Dari (Opsional)
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.valid_from}
                    onChange={(e) => setFormData({...formData, valid_from: e.target.value})}
                    className="premium-input"
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500, color: 'var(--text-main)' }}>
                    Berlaku Sampai (Opsional)
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.valid_to}
                    onChange={(e) => setFormData({...formData, valid_to: e.target.value})}
                    className="premium-input"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginTop: '8px' }}>
                <input
                  type="checkbox"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({...formData, is_active: e.target.checked})}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--accent)' }}
                />
                <span style={{ fontSize: '14px', color: 'var(--text-main)', fontWeight: 500 }}>Voucher Aktif</span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px' }}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => { if (!saving) handleCloseModal(); }}
                  className="btn-outline"
                  style={{ padding: '10px 16px', borderRadius: 'var(--radius-md)', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1 }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    background: 'var(--accent)',
                    color: 'white',
                    border: 'none',
                    padding: '10px 16px',
                    borderRadius: 'var(--radius-md)',
                    fontWeight: 500,
                    cursor: saving ? 'not-allowed' : 'pointer',
                    opacity: saving ? 0.7 : 1
                  }}
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
