import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import ConfirmModal from '../../components/ConfirmModal';
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from '../../components/ui/DataTableUI';
import { Plus, Edit2, Trash2, Search, X, Ticket, Percent, Banknote, CheckCircle, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { toLocalDateTimeInputValue } from '../../utils/date';

export default function Vouchers() {
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);
  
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
      const res = await api.get('/vouchers');
      setVouchers(res.data.data || []);
    } catch (error) {
      if (!silent) toast.error('Gagal mengambil data voucher');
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
        valid_from: toLocalDateTimeInputValue(voucher.valid_from),
        valid_to: toLocalDateTimeInputValue(voucher.valid_to),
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

  const resetAndCloseModal = () => {
    setIsModalOpen(false);
    setEditingVoucher(null);
  };

  const handleCloseModal = () => {
    if (saving) return;
    resetAndCloseModal();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const trimmedCode = String(formData.code || '').trim();
    if (!trimmedCode) {
      toast.error('Kode voucher wajib diisi.');
      return;
    }
    if (trimmedCode.length > 50) {
      toast.error('Kode voucher maksimal 50 karakter.');
      return;
    }

    const numericValue = Number(formData.value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      toast.error('Nilai potongan harus lebih besar dari 0.');
      return;
    }
    if (formData.type === 'percent' && numericValue > 100) {
      toast.error('Persentase potongan tidak boleh melebihi 100%.');
      return;
    }
    if (numericValue > 999999999999) {
      toast.error('Nilai potongan melebihi batas maksimal yang diizinkan.');
      return;
    }

    const rawMaxUses = String(formData.max_uses ?? '').trim();
    let parsedMaxUses = null;
    if (rawMaxUses !== '') {
      const numericMaxUses = Number(rawMaxUses);
      if (
        !Number.isFinite(numericMaxUses) ||
        !Number.isInteger(numericMaxUses) ||
        numericMaxUses < 1 ||
        numericMaxUses > 2147483647
      ) {
        toast.error('Maksimal pakai harus berupa bilangan bulat antara 1 hingga 2.147.483.647.');
        return;
      }
      parsedMaxUses = numericMaxUses;
    }

    if (formData.valid_from && formData.valid_to) {
      const fromDate = new Date(formData.valid_from);
      const toDate = new Date(formData.valid_to);
      if (toDate < fromDate) {
        toast.error('Tanggal "Berlaku Sampai" tidak boleh lebih awal dari "Berlaku Dari".');
        return;
      }
    }

    try {
      setSaving(true);
      
      const payload = {
        ...formData,
        code: trimmedCode,
        value: numericValue,
        max_uses: parsedMaxUses,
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
      resetAndCloseModal();
      fetchVouchers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Terjadi kesalahan saat menyimpan voucher');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id, code = '') => {
    setDeleteTarget({ id, code });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isConfirmLoading) return;
    setIsConfirmLoading(true);
    try {
      await api.delete(`/vouchers/${deleteTarget.id}`);
      toast.success('Voucher berhasil dihapus');
      fetchVouchers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menghapus voucher');
    } finally {
      setIsConfirmLoading(false);
      setDeleteTarget(null);
    }
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(amount || 0);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '-';
    return date.toLocaleDateString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const filteredVouchers = vouchers.filter(v => 
    (v.code || '').toLowerCase().includes(searchQuery.toLowerCase())
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const totalPages = Math.max(1, Math.ceil(filteredVouchers.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = filteredVouchers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <PageHeader
        title="Manajemen Voucher"
        description="Kelola kode diskon, potongan harga, dan promosi toko."
        actions={
          <button type="button" className="btn-primary" onClick={() => handleOpenModal()}>
            <Plus size={16} />
            <span>Tambah Voucher</span>
          </button>
        }
      />

      {/* DataTable Card */}
      <div className="dt-card">
        <div className="dt-toolbar">
          <div className="dt-toolbar-left">
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari kode voucher..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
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
                <th>Kode Voucher</th>
                <th style={{ width: '140px' }}>Tipe</th>
                <th className="dt-num" style={{ width: '140px' }}>Potongan</th>
                <th className="dt-num" style={{ width: '130px' }}>Penggunaan</th>
                <th>Masa Berlaku</th>
                <th style={{ width: '120px' }}>Status</th>
                <th className="text-right" style={{ width: '110px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={7} />
              ) : paginatedData.length === 0 ? (
                <EmptyState
                  icon={Ticket}
                  title="Tidak ada voucher ditemukan"
                  description={searchQuery ? 'Coba kata kunci pencarian lain.' : 'Tambahkan kode voucher baru untuk mulai promo.'}
                  colSpan={7}
                />
              ) : (
                paginatedData.map((voucher) => (
                  <tr key={voucher.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Ticket size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                        <span className="dt-code">{voucher.code}</span>
                      </div>
                    </td>
                    <td>
                      <StatusBadge
                        variant={voucher.type === 'percent' ? 'info' : 'success'}
                        icon={voucher.type === 'percent' ? Percent : Banknote}
                      >
                        {voucher.type === 'percent' ? 'Persentase' : 'Nominal'}
                      </StatusBadge>
                    </td>
                    <td className="dt-num">
                      {voucher.type === 'percent' ? `${voucher.value}%` : formatCurrency(voucher.value)}
                    </td>
                    <td className="dt-num dt-num-muted">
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
                      <StatusBadge
                        variant={voucher.is_active ? 'success' : 'danger'}
                        icon={voucher.is_active ? CheckCircle : XCircle}
                      >
                        {voucher.is_active ? 'Aktif' : 'Nonaktif'}
                      </StatusBadge>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="dt-actions">
                        <button
                          type="button"
                          onClick={() => handleOpenModal(voucher)}
                          className="dt-action-btn icon-only"
                          title="Edit Voucher"
                          aria-label="Edit Voucher"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(voucher.id, voucher.code)}
                          className="dt-action-btn icon-only danger"
                          title="Hapus Voucher"
                          aria-label="Hapus Voucher"
                        >
                          <Trash2 size={14} />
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
          currentPage={currentPage}
          totalItems={filteredVouchers.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={setItemsPerPage}
          label="voucher"
        />
      </div>

      {/* Modal Form */}
      {isModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => { if (!saving) handleCloseModal(); }}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(9, 9, 11, 0.55)',
            zIndex: 1050,
          }}
        >
          <div className="ui-card animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
            background: 'var(--bg-panel)',
            padding: '22px',
            borderRadius: '14px',
            width: '100%',
            maxWidth: '500px',
            boxShadow: 'var(--shadow-lg)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>
                {editingVoucher ? 'Edit Voucher' : 'Tambah Voucher'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => { if (!saving) handleCloseModal(); }}
                className="btn-icon"
                style={{ width: '32px', height: '32px', opacity: saving ? 0.5 : 1 }}
                aria-label="Tutup"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Kode Voucher <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  disabled={saving}
                  value={formData.code}
                  onChange={(e) => setFormData({...formData, code: e.target.value.toUpperCase()})}
                  className="premium-input"
                  placeholder="Contoh: DISKON10"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Tipe Diskon <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <CustomSelect
                    disabled={saving}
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
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Nilai <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <input
                    type="number"
                    required
                    disabled={saving}
                    step="any"
                    min="0.01"
                    max={formData.type === 'percent' ? 100 : 999999999999}
                    value={formData.value}
                    onChange={(e) => setFormData({...formData, value: e.target.value})}
                    className="premium-input"
                    placeholder={formData.type === 'percent' ? 'Maks 100' : 'Rp 10.000'}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Maksimal Pakai (Opsional)
                </label>
                <input
                  type="number"
                  disabled={saving}
                  step="1"
                  min="1"
                  max={2147483647}
                  value={formData.max_uses}
                  onChange={(e) => setFormData({...formData, max_uses: e.target.value})}
                  className="premium-input"
                  placeholder="Kosongkan untuk tanpa batas"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Berlaku Dari (Opsional)
                  </label>
                  <input
                    type="datetime-local"
                    disabled={saving}
                    value={formData.valid_from}
                    onChange={(e) => setFormData({...formData, valid_from: e.target.value})}
                    className="premium-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Berlaku Sampai (Opsional)
                  </label>
                  <input
                    type="datetime-local"
                    disabled={saving}
                    value={formData.valid_to}
                    onChange={(e) => setFormData({...formData, valid_to: e.target.value})}
                    className="premium-input"
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.65 : 1, marginTop: '4px' }}>
                <input
                  type="checkbox"
                  disabled={saving}
                  checked={formData.is_active}
                  onChange={(e) => setFormData({...formData, is_active: e.target.checked})}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--accent)' }}
                />
                <span style={{ fontSize: '13.5px', color: 'var(--text-main)', fontWeight: 500 }}>Voucher Aktif</span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '14px' }}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => { if (!saving) handleCloseModal(); }}
                  className="btn-outline"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Voucher"
        message={
          deleteTarget?.code ? (
            <>
              Yakin ingin menghapus voucher <strong>&ldquo;{deleteTarget.code}&rdquo;</strong>?
            </>
          ) : (
            'Yakin ingin menghapus voucher ini?'
          )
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
}
