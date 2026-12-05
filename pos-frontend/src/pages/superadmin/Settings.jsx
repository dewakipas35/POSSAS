import React, { useState, useEffect, useRef } from 'react';
import { Save, Store, Receipt, Image as ImageIcon, Upload, Trash2, CreditCard, ShieldAlert, CheckCircle2, Eye, EyeOff, Copy, AlertTriangle } from 'lucide-react';
import CustomSelect from '../../components/CustomSelect';
import toast from 'react-hot-toast';
import api from '../../api';
import { useSettings } from '../../SettingsContext';
import SlideToConfirm from '../../components/SlideToConfirm';

const Settings = () => {
  const { updateSettingsState } = useSettings();
  const fileInputRef = useRef(null);
  const [showServerKey, setShowServerKey] = useState(false);
  const [showAdvancedApi, setShowAdvancedApi] = useState(false);
  const [settings, setSettings] = useState({
    store_name: '',
    store_code: '',
    store_logo: '',
    store_address: '',
    tax_rate_percent: '',
    ppn_percentage: '',
    receipt_footer: '',
    payout_bank_name: '',
    payout_account_number: '',
    payout_account_holder: '',
    midtrans_server_key: '',
    midtrans_client_key: '',
    midtrans_is_production: false,
    midtrans_merchant_id: '',
  });
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [resetMode, setResetMode] = useState('all_data'); // 'all_data' | 'transactions_only'
  const [isResetting, setIsResetting] = useState(false);
  const [sliderResetKey, setSliderResetKey] = useState(0);

  useEffect(() => {
    const fetchSettings = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.get('/settings');
        const data = res.data || {};
        setSettings({
          store_name: data.store_name || '',
          store_code: data.store_code || '',
          store_logo: data.store_logo || '',
          store_address: data.store_address || '',
          tax_rate_percent: data.tax_rate_percent || data.ppn_percentage || '11',
          ppn_percentage: data.ppn_percentage || data.tax_rate_percent || '11',
          receipt_footer: data.receipt_footer || '',
          payout_bank_name: data.payout_bank_name || '',
          payout_account_number: data.payout_account_number || '',
          payout_account_holder: data.payout_account_holder || '',
          midtrans_server_key: data.midtrans_server_key || '',
          midtrans_client_key: data.midtrans_client_key || '',
          midtrans_is_production: data.midtrans_is_production === 'true' || data.midtrans_is_production === true,
          midtrans_merchant_id: data.midtrans_merchant_id || '',
        });
      } catch (error) {
        toast.error('Gagal mengambil pengaturan');
      } finally {
        if (!silent) setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar (PNG, JPG, WebP, SVG)');
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      toast.error('Ukuran gambar maksimal 3MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_SIZE = 256;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_SIZE) {
            height *= MAX_SIZE / width;
            width = MAX_SIZE;
          }
        } else {
          if (height > MAX_SIZE) {
            width *= MAX_SIZE / height;
            height = MAX_SIZE;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const base64 = canvas.toDataURL('image/png', 0.9);
        setSettings(prev => ({ ...prev, store_logo: base64 }));
        toast.success('Logo berhasil dipilih. Jangan lupa klik Simpan Pengaturan!');
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setSettings(prev => ({ ...prev, store_logo: '' }));
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success('Logo dihapus. Klik Simpan Pengaturan untuk menerapkan.');
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const payload = {
        store_name: settings.store_name,
        store_logo: settings.store_logo,
        store_address: settings.store_address,
        tax_rate_percent: settings.tax_rate_percent,
        ppn_percentage: settings.tax_rate_percent,
        receipt_footer: settings.receipt_footer,
        payout_bank_name: settings.payout_bank_name,
        payout_account_number: settings.payout_account_number,
        payout_account_holder: settings.payout_account_holder,
        midtrans_server_key: settings.midtrans_server_key,
        midtrans_client_key: settings.midtrans_client_key,
        midtrans_is_production: settings.midtrans_is_production ? 'true' : 'false',
        midtrans_merchant_id: settings.midtrans_merchant_id,
      };

      await api.post('/settings', { settings: payload });
      updateSettingsState(payload);
      toast.success('Pengaturan & identitas toko berhasil disimpan!');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan pengaturan');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetStore = async () => {
    setIsResetting(true);
    try {
      const res = await api.post('/settings/reset-store', { mode: resetMode });
      toast.success(res.data?.message || 'Data toko berhasil di-reset bersih!');
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Gagal mereset data toko.');
      setSliderResetKey(prev => prev + 1);
    } finally {
      setIsResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>Pengaturan</h1>
          <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Memuat pengaturan sistem...</p>
        </div>
        <div className="glass" style={{ padding: '3rem', borderRadius: '16px', border: '1px solid var(--border)', textAlign: 'center', color: 'var(--text-muted)' }}>
          Memuat data...
        </div>
      </div>
    );
  }

  const sectionStyle = {
    marginBottom: '2rem',
  };

  const sectionHeaderStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    marginBottom: '1.25rem',
    paddingBottom: '0.75rem',
    borderBottom: '1px solid var(--border)',
  };

  const sectionIconStyle = {
    width: '40px',
    height: '40px',
    borderRadius: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'white',
    flexShrink: 0,
  };

  const labelStyle = {
    display: 'block',
    marginBottom: '0.5rem',
    fontWeight: '600',
    color: 'var(--text-muted)',
    fontSize: '0.9rem',
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>Pengaturan</h1>
        <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>Konfigurasi informasi toko dan parameter keuangan.</p>
      </div>

      <div className="glass" style={{ padding: '2rem', borderRadius: '16px', border: '1px solid var(--border)', maxWidth: '700px' }}>

        {/* Section 1: Informasi Toko */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>
            <div style={{ ...sectionIconStyle, background: 'linear-gradient(135deg, var(--accent) 0%, #6366f1 100%)' }}>
              <Store size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: 'var(--text-main)' }}>Informasi Toko</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Data ini akan tampil di header struk belanja.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Logo Toko */}
            <div>
              <label style={labelStyle}>Logo Toko</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                <div style={{
                  width: '80px',
                  height: '80px',
                  borderRadius: '16px',
                  border: '2px dashed var(--border)',
                  backgroundColor: 'var(--bg-hover)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  flexShrink: 0,
                  position: 'relative'
                }}>
                  {settings.store_logo ? (
                    <img 
                      src={settings.store_logo} 
                      alt="Logo Toko" 
                      style={{ width: '100%', height: '100%', objectFit: 'contain', padding: '4px' }} 
                    />
                  ) : (
                    <Store size={32} style={{ color: 'var(--text-muted)' }} />
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleLogoUpload} 
                      accept="image/png, image/jpeg, image/webp, image/svg+xml" 
                      style={{ display: 'none' }} 
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-outline hover-bg"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 16px',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--bg-panel)',
                        color: 'var(--text-main)',
                        fontSize: '13px',
                        fontWeight: '600',
                        cursor: 'pointer'
                      }}
                    >
                      <Upload size={16} />
                      {settings.store_logo ? 'Ganti Logo' : 'Upload Logo'}
                    </button>

                    {settings.store_logo && (
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '8px 14px',
                          borderRadius: '8px',
                          border: '1px solid var(--danger)',
                          backgroundColor: 'var(--danger-bg, rgba(239, 68, 68, 0.1))',
                          color: 'var(--danger)',
                          fontSize: '13px',
                          fontWeight: '600',
                          cursor: 'pointer'
                        }}
                      >
                        <Trash2 size={16} />
                        Hapus
                      </button>
                    )}
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Format PNG, JPG, WebP, atau SVG. Logo akan tampil di sidebar, tab browser (favicon), dan struk.
                  </span>
                </div>
              </div>
            </div>

            {settings.store_code && (
              <div style={{
                background: 'var(--bg-hover)',
                border: '1px solid var(--border)',
                borderRadius: '14px',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    KODE TOKO (KASIR LOGIN)
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: '800', color: 'var(--accent)', letterSpacing: '1.5px', marginTop: '2px' }}>
                    {settings.store_code}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Berikan kode ini kepada kasir Anda saat login di perangkat kasir.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(settings.store_code);
                    toast.success(`Kode Toko "${settings.store_code}" berhasil disalin!`);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--border)',
                    padding: '10px 16px',
                    borderRadius: '10px',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    color: 'var(--text-main)',
                    boxShadow: 'var(--shadow-sm)',
                    flexShrink: 0
                  }}
                >
                  <Copy size={16} color="var(--accent)" />
                  Salin Kode
                </button>
              </div>
            )}

            <div>
              <label style={labelStyle}>Nama Toko</label>
              <input
                type="text"
                value={settings.store_name}
                onChange={e => setSettings({ ...settings, store_name: e.target.value })}
                className="premium-input"
                placeholder="Contoh: Seafood 88 / Cafe Nusantara"
              />
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Nama toko otomatis mengubah judul tab browser, sidebar admin, kasir, dan struk belanja.
              </span>
            </div>
            <div>
              <label style={labelStyle}>Alamat Toko</label>
              <textarea
                value={settings.store_address}
                onChange={e => setSettings({ ...settings, store_address: e.target.value })}
                className="premium-input"
                rows="3"
                placeholder="Contoh: Jl. Sudirman No. 123, Jakarta"
                style={{ resize: 'vertical' }}
              />
            </div>
          </div>
        </div>

        {/* Section 2: Keuangan & Struk */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>
            <div style={{ ...sectionIconStyle, background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)' }}>
              <Receipt size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: 'var(--text-main)' }}>Keuangan & Struk</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Atur tarif pajak dan catatan kaki struk.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <label style={labelStyle}>Persentase PPN (%)</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="number"
                  value={settings.tax_rate_percent}
                  onChange={e => setSettings({ ...settings, tax_rate_percent: e.target.value })}
                  className="premium-input"
                  placeholder="11"
                  min="0"
                  max="100"
                  step="0.5"
                  style={{ paddingRight: '2.5rem' }}
                />
                <span style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 'bold', fontSize: '1rem' }}>%</span>
              </div>
            </div>
            <div>
              <label style={labelStyle}>Catatan Kaki Struk</label>
              <input
                type="text"
                value={settings.receipt_footer}
                onChange={e => setSettings({ ...settings, receipt_footer: e.target.value })}
                className="premium-input"
                placeholder="Contoh: Terima kasih telah berkunjung!"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Rekening Pencairan Dana & Pembayaran Digital */}
        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>
            <div style={{ ...sectionIconStyle, background: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)' }}>
              <CreditCard size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: 'var(--text-main)' }}>Rekening Pencairan Dana (QRIS & Digital)</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Uang hasil penjualan QRIS pelanggan akan otomatis masuk & dicairkan ke rekening ini.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Status Banner Otomatis */}
            <div style={{
              background: 'rgba(22, 163, 74, 0.1)',
              border: '1px solid rgba(22, 163, 74, 0.3)',
              borderRadius: '12px',
              padding: '0.85rem 1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle2 size={20} color="#16a34a" />
                <span style={{ fontWeight: '700', fontSize: '0.9rem', color: '#16a34a' }}>
                  QRIS Dinamis Kasir: AKTIF & Siap Pakai
                </span>
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Otomatis terhubung ke Master Gateway
              </span>
            </div>

            {/* Pilihan Bank */}
            <div>
              <label style={labelStyle}>Nama Bank Penampung</label>
              <CustomSelect
                value={settings.payout_bank_name}
                onChange={e => setSettings({ ...settings, payout_bank_name: e?.target?.value ?? e })}
                options={[
                  { value: 'BCA', label: 'Bank Central Asia (BCA)' },
                  { value: 'Mandiri', label: 'Bank Mandiri' },
                  { value: 'BRI', label: 'Bank Rakyat Indonesia (BRI)' },
                  { value: 'BNI', label: 'Bank Negara Indonesia (BNI)' },
                  { value: 'BSI', label: 'Bank Syariah Indonesia (BSI)' },
                  { value: 'CIMB Niaga', label: 'Bank CIMB Niaga' },
                  { value: 'Permata', label: 'Bank Permata' },
                  { value: 'Danamon', label: 'Bank Danamon' },
                  { value: 'BTN', label: 'Bank Tabungan Negara (BTN)' },
                  { value: 'Bank Jago', label: 'Bank Jago' },
                  { value: 'SeaBank', label: 'SeaBank Indonesia' },
                  { value: 'Blu BCA', label: 'Blu by BCA Digital' },
                  { value: 'Allo Bank', label: 'Allo Bank' },
                  { value: 'Lainnya', label: 'Bank Lainnya' }
                ]}
                placeholder="-- Pilih Bank Rekening --"
                searchable={true}
              />
            </div>

            {/* Nomor Rekening */}
            <div>
              <label style={labelStyle}>Nomor Rekening Bank</label>
              <input
                type="text"
                value={settings.payout_account_number}
                onChange={e => setSettings({ ...settings, payout_account_number: e.target.value })}
                className="premium-input"
                placeholder="Contoh: 8820192831"
              />
            </div>

            {/* Nama Pemilik Rekening */}
            <div>
              <label style={labelStyle}>Nama Pemilik Rekening (Sesuai Buku Tabungan)</label>
              <input
                type="text"
                value={settings.payout_account_holder}
                onChange={e => setSettings({ ...settings, payout_account_holder: e.target.value })}
                className="premium-input"
                placeholder="Contoh: Budi Santoso / PT Sejahtera Makmur"
              />
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                Pastikan nama sama persis dengan nama pada rekening buku tabungan agar pencairan dana lancar.
              </span>
            </div>

            {/* Collapsible Advanced API Settings */}
            <div style={{ marginTop: '0.5rem', borderTop: '1px dashed var(--border)', paddingTop: '1rem' }}>
              <button
                type="button"
                onClick={() => setShowAdvancedApi(!showAdvancedApi)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--accent)',
                  fontWeight: '600',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                {showAdvancedApi ? '▼ Sembunyikan Kunci API Mandiri' : '▶ Pengaturan Kunci API Mandiri (Opsional untuk Developer)'}
              </button>

              {showAdvancedApi && (
                <div style={{
                  marginTop: '1rem',
                  background: 'var(--bg-hover)',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem'
                }}>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Gunakan bagian ini HANYA jika toko/perusahaan Anda ingin menghubungkan akun Midtrans Merchant milik sendiri.
                  </p>

                  {/* Mode Lingkungan */}
                  <div>
                    <label style={labelStyle}>Mode Lingkungan (Environment)</label>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <label style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: !settings.midtrans_is_production ? '2px solid #0284c7' : '1px solid var(--border)',
                        backgroundColor: !settings.midtrans_is_production ? 'rgba(2, 132, 199, 0.1)' : 'var(--bg-card)',
                        cursor: 'pointer',
                        fontWeight: '600',
                        fontSize: '0.85rem',
                        color: !settings.midtrans_is_production ? '#0284c7' : 'var(--text-main)',
                      }}>
                        <input
                          type="radio"
                          name="midtrans_is_production"
                          checked={!settings.midtrans_is_production}
                          onChange={() => setSettings({ ...settings, midtrans_is_production: false })}
                        />
                        <span>🧪 Sandbox</span>
                      </label>

                      <label style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: settings.midtrans_is_production ? '2px solid #16a34a' : '1px solid var(--border)',
                        backgroundColor: settings.midtrans_is_production ? 'rgba(22, 163, 74, 0.1)' : 'var(--bg-card)',
                        cursor: 'pointer',
                        fontWeight: '600',
                        fontSize: '0.85rem',
                        color: settings.midtrans_is_production ? '#16a34a' : 'var(--text-main)',
                      }}>
                        <input
                          type="radio"
                          name="midtrans_is_production"
                          checked={settings.midtrans_is_production}
                          onChange={() => setSettings({ ...settings, midtrans_is_production: true })}
                        />
                        <span>🚀 Production (Live)</span>
                      </label>
                    </div>
                  </div>

                  {/* Server Key */}
                  <div>
                    <label style={labelStyle}>Server Key</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showServerKey ? 'text' : 'password'}
                        value={settings.midtrans_server_key}
                        onChange={e => setSettings({ ...settings, midtrans_server_key: e.target.value })}
                        className="premium-input"
                        placeholder="Default Master Gateway"
                        style={{ paddingRight: '2.5rem' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowServerKey(!showServerKey)}
                        style={{
                          position: 'absolute',
                          right: '0.75rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          display: 'flex'
                        }}
                      >
                        {showServerKey ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  {/* Client Key */}
                  <div>
                    <label style={labelStyle}>Client Key</label>
                    <input
                      type="text"
                      value={settings.midtrans_client_key}
                      onChange={e => setSettings({ ...settings, midtrans_client_key: e.target.value })}
                      className="premium-input"
                      placeholder="Default Master Gateway"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Save Button */}
        <button
          onClick={handleSave}
          disabled={isSaving}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
            width: '100%',
            background: isSaving ? 'var(--text-muted)' : 'linear-gradient(135deg, var(--accent) 0%, #6366f1 100%)',
            color: 'white',
            border: 'none',
            padding: '0.85rem',
            borderRadius: '12px',
            fontWeight: 'bold',
            fontSize: '1rem',
            cursor: isSaving ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s',
            boxShadow: isSaving ? 'none' : '0 4px 12px rgba(59,130,246,0.3)',
          }}
        >
          <Save size={20} />
          {isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
        </button>

        {/* Zona Berbahaya: Reset Data Toko */}
        <div style={{
          marginTop: '3rem',
          padding: '24px',
          background: 'var(--bg-card)',
          borderRadius: '16px',
          border: '1.5px solid rgba(239, 68, 68, 0.35)',
          boxShadow: '0 4px 20px rgba(239, 68, 68, 0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#ef4444',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <AlertTriangle size={24} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: '#ef4444' }}>
                Zona Berbahaya: Reset Data Toko
              </h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Fitur ini akan menghapus data operasional toko secara permanen. Geser slider di bawah untuk konfirmasi guna mencegah klik tidak sengaja.
              </p>
            </div>
          </div>

          {/* Opsi Mode Reset */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px', marginBottom: '20px' }}>
            <div 
              onClick={() => !isResetting && setResetMode('all_data')}
              style={{
                padding: '14px 16px',
                borderRadius: '12px',
                border: resetMode === 'all_data' ? '2px solid #ef4444' : '1px solid var(--border)',
                background: resetMode === 'all_data' ? 'rgba(239, 68, 68, 0.06)' : 'var(--bg-hover)',
                cursor: isResetting ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
                display: 'flex',
                gap: '12px',
                alignItems: 'flex-start'
              }}
            >
              <input 
                type="radio" 
                name="reset_mode" 
                checked={resetMode === 'all_data'} 
                onChange={() => setResetMode('all_data')}
                disabled={isResetting}
                style={{ marginTop: '3px', accentColor: '#ef4444', cursor: 'pointer' }}
              />
              <div>
                <div style={{ fontSize: '0.92rem', fontWeight: '800', color: resetMode === 'all_data' ? '#ef4444' : 'var(--text-main)' }}>
                  Reset Total Semua Data (Rekomendasi Pabrik)
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.4 }}>
                  Menghapus <b>seluruh</b> riwayat transaksi penjualan, retur, kasir, jurnal, pengeluaran, serta <b>master produk, kategori, bahan, supplier, dan voucher</b>. Toko kembali bersih total. Akun login Anda tetap aman.
                </div>
              </div>
            </div>

            <div 
              onClick={() => !isResetting && setResetMode('transactions_only')}
              style={{
                padding: '14px 16px',
                borderRadius: '12px',
                border: resetMode === 'transactions_only' ? '2px solid #f97316' : '1px solid var(--border)',
                background: resetMode === 'transactions_only' ? 'rgba(249, 115, 22, 0.06)' : 'var(--bg-hover)',
                cursor: isResetting ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
                display: 'flex',
                gap: '12px',
                alignItems: 'flex-start'
              }}
            >
              <input 
                type="radio" 
                name="reset_mode" 
                checked={resetMode === 'transactions_only'} 
                onChange={() => setResetMode('transactions_only')}
                disabled={isResetting}
                style={{ marginTop: '3px', accentColor: '#f97316', cursor: 'pointer' }}
              />
              <div>
                <div style={{ fontSize: '0.92rem', fontWeight: '800', color: resetMode === 'transactions_only' ? '#ea580c' : 'var(--text-main)' }}>
                  Reset Transaksi & Pembukuan Saja
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.4 }}>
                  Hanya menghapus riwayat penjualan, retur, sesi kasir, jurnal, mutasi stok, dan biaya. <b>Master produk & kategori Anda tetap tersimpan</b> (stok otomatis dinolkan).
                </div>
              </div>
            </div>
          </div>

          {/* Validasi Seret dari Kiri ke Kanan */}
          <div style={{ marginTop: '16px' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: '700', color: '#dc2626', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldAlert size={16} />
              <span>Validasi Pengaman: Seret tombol bulat merah dari Kiri ke Kanan untuk Reset</span>
            </div>
            <SlideToConfirm 
              onConfirm={handleResetStore}
              isLoading={isResetting}
              disabled={isResetting}
              resetTrigger={sliderResetKey}
              text="Seret ke kanan untuk Reset Data Toko >>>"
              successText="Memulai Reset Data Toko..."
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;
