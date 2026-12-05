import React, { useState, useEffect } from 'react';
import Pagination from '../../components/Pagination';
import CustomSelect from '../../components/CustomSelect';
import { CreditCard, Edit, Trash2, Plus, X, Search, CheckCircle, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const PaymentMethods = () => {
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [formData, setFormData] = useState({
    id: null,
    name: '',
    type: 'cash',
    is_active: true
  });

  const fetchPaymentMethods = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get('/payment-methods');
      setPaymentMethods(response.data.data || response.data);
    } catch (error) {
      toast.error('Gagal mengambil data metode pembayaran');
      console.error(error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentMethods();
  }, []);

  useAutoRefresh(fetchPaymentMethods, 15000);

  const openModal = (method = null) => {
    if (method) {
      setFormData({
        id: method.id,
        name: method.name,
        type: method.type,
        is_active: method.is_active === 1 || method.is_active === true
      });
    } else {
      setFormData({
        id: null,
        name: '',
        type: 'non-cash',
        is_active: true
      });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (formData.id) {
        await api.put(`/payment-methods/${formData.id}`, formData);
        toast.success('Metode pembayaran berhasil diperbarui');
      } else {
        await api.post('/payment-methods', formData);
        toast.success('Metode pembayaran berhasil ditambahkan');
      }
      fetchPaymentMethods();
      closeModal();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Terjadi kesalahan saat menyimpan data');
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    toast((t) => (
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontWeight: 'bold', marginBottom: '1rem' }}>Yakin ingin menghapus metode pembayaran ini?</p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button className="btn-outline" onClick={() => toast.dismiss(t.id)} style={{ padding: '0.5rem 1rem', borderRadius: '8px', flex: 1 }}>Batal</button>
          <button onClick={async () => {
            toast.dismiss(t.id);
            try {
              await api.delete(`/payment-methods/${id}`);
              toast.success('Metode pembayaran berhasil dihapus');
              fetchPaymentMethods();
            } catch (error) {
              toast.error(error.response?.data?.message || 'Metode pembayaran ini sedang digunakan dan tidak dapat dihapus');
            }
          }} style={{ background: 'var(--danger)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold' }}>Ya, Hapus</button>
        </div>
      </div>
    ), { duration: Infinity, id: 'delete-payment-method' });
  };

  const filteredMethods = paymentMethods.filter(method => 
    method.name.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const paginatedData = filteredMethods.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  useEffect(() => { setCurrentPage(1); }, [searchQuery]);


  return (
    <div className="animate-fade-in" style={{ padding: '24px', color: 'var(--text-main)', minHeight: '100vh', paddingBottom: '100px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CreditCard size={24} style={{ color: 'var(--accent)' }}/>
            Metode Pembayaran
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '4px 0 0 0' }}>Kelola opsi pembayaran untuk kasir</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="hover-scale"
          style={{ 
            padding: '12px 24px', 
            borderRadius: '12px', 
            backgroundColor: 'var(--accent)', 
            color: 'white', 
            border: 'none', 
            display: 'flex', 
            alignItems: 'center', 
            gap: '8px', 
            fontWeight: '600',
            cursor: 'pointer'
          }}
        >
          <Plus size={18} />
          Tambah Metode
        </button>
      </div>

      <div className="glass" style={{ padding: '20px', borderRadius: '16px', marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: '400px' }}>
          <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Cari metode pembayaran..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="premium-input"
            style={{ width: '100%', padding: '12px 12px 12px 40px', borderRadius: '12px', border: '1px solid var(--border)' }}
          />
        </div>
      </div>

      <div className="table-card">
        <Pagination 
          position="top"
          currentPage={currentPage} 
          totalItems={filteredMethods.length} 
          itemsPerPage={itemsPerPage} 
          onPageChange={setCurrentPage} 
          onItemsPerPageChange={setItemsPerPage}
          label="metode bayar"
        />
        <div className="table-responsive">
          <table className="modern-table">
            <thead>
              <tr>
                <th style={{ width: '40%' }}>Nama Metode</th>
                <th>Tipe</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th style={{ width: '100px', textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="4" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    Memuat data...
                  </td>
                </tr>
              ) : paginatedData.length > 0 ? (
                paginatedData.map((method) => (
                  <tr key={method.id}>
                    <td style={{ fontWeight: '600', color: 'var(--text-main)' }}>{method.name}</td>
                    <td>
                      <span className={`badge ${method.type === 'cash' ? 'badge-success' : 'badge-info'}`}>
                        {method.type === 'cash' ? 'Tunai' : 'Non-Tunai'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`badge ${method.is_active ? 'badge-success' : 'badge-danger'}`}>
                        {method.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '4px' }}>
                        <button
                          onClick={() => openModal(method)}
                          className="table-action-btn edit"
                          title="Edit"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          onClick={() => handleDelete(method.id)}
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
                  <td colSpan="4" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <CreditCard size={48} style={{ opacity: 0.2, margin: '0 auto 16px auto', display: 'block' }} />
                    Tidak ada metode pembayaran
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination 
          position="bottom"
          currentPage={currentPage} 
          totalItems={filteredMethods.length} 
          itemsPerPage={itemsPerPage} 
          onPageChange={setCurrentPage} 
        />
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div 
          onClick={() => { if (!isSubmitting) closeModal(); }}
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)', backdropFilter: 'blur(4px)',
            display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
            paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto',
            zIndex: 50, padding: '24px'
          }}
        >
          <div className="glass animate-slide-up" onClick={(e) => e.stopPropagation()} style={{
            backgroundColor: 'var(--bg-panel)', borderRadius: '16px',
            width: '100%', maxWidth: '450px', boxShadow: 'var(--shadow-lg)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '24px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CreditCard size={24} style={{ color: 'var(--accent)' }} />
                {formData.id ? 'Edit Metode Pembayaran' : 'Tambah Metode Pembayaran'}
              </h2>
              <button 
                type="button"
                disabled={isSubmitting}
                onClick={() => { if (!isSubmitting) closeModal(); }} 
                style={{ background: 'none', border: 'none', cursor: isSubmitting ? 'not-allowed' : 'pointer', color: 'var(--text-muted)', opacity: isSubmitting ? 0.5 : 1 }}
              >
                <X size={24} />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} style={{ padding: '24px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '500' }}>Nama Metode Pembayaran</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: QRIS / Midtrans atau EDC BCA"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    className="premium-input"
                    style={{ width: '100%', padding: '12px 16px', borderRadius: '12px', border: '1px solid var(--border)' }}
                  />
                </div>
                
                <div>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '500' }}>Tipe Pembayaran</label>
                  <CustomSelect
                    value={formData.type}
                    onChange={(e) => setFormData({...formData, type: e.target.value})}
                    options={[
                      { value: 'cash', label: 'Tunai (Uang Fisik Laci)' },
                      { value: 'non-cash', label: 'Non-Tunai (QRIS / EDC / Transfer / E-Wallet)' }
                    ]}
                    required
                  />
                </div>

                <div style={{ padding: '10px 14px', background: 'var(--bg-hover)', borderRadius: '10px', fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: '1.4', border: '1px solid var(--border)' }}>
                  💡 <b>Tips Integrasi:</b> Beri nama mengandung kata <b>QRIS</b> atau <b>Midtrans</b> jika ingin sistem otomatis memunculkan barcode QRIS di layar kasir. Beri nama <b>EDC / Transfer</b> untuk transaksi mesin kartu fisik manual.
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                  <input
                    type="checkbox"
                    id="is_active"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({...formData, is_active: e.target.checked})}
                    style={{ width: '18px', height: '18px', accentColor: 'var(--accent)', cursor: 'pointer' }}
                  />
                  <label htmlFor="is_active" style={{ fontSize: '14px', fontWeight: '500', cursor: 'pointer' }}>Aktif (Tersedia untuk kasir)</label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '32px' }}>
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  className="btn-outline hover-bg"
                  style={{ padding: '12px 24px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer', color: 'var(--text-main)' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="hover-scale"
                  style={{ padding: '12px 24px', borderRadius: '12px', backgroundColor: 'var(--accent)', color: 'white', border: 'none', cursor: isSubmitting ? 'not-allowed' : 'pointer', fontWeight: '600' }}
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentMethods;
