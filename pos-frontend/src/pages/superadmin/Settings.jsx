import React, { useState, useEffect, useRef } from 'react';
import { Save, Store, Receipt, Upload, Trash2, CreditCard, ShieldAlert, CheckCircle2, Eye, EyeOff, Copy, AlertTriangle, ChevronDown, ChevronRight, FlaskConical, Rocket } from 'lucide-react';
import CustomSelect from '../../components/CustomSelect';
import { PageHeader, StatusBadge } from '../../components/ui/DataTableUI';
import toast from 'react-hot-toast';
import api from '../../api';
import { useSettings } from '../../SettingsContext';
import SlideToConfirm from '../../components/SlideToConfirm';

const Settings = () => {
  const { updateSettingsState } = useSettings();
  const fileInputRef = useRef(null);
  const [showServerKey, setShowServerKey] = useState(false);
  const [showAdvancedApi, setShowAdvancedApi] = useState(false);
  const [hasCustomMidtransKey, setHasCustomMidtransKey] = useState(false);
  const [hasCustomMidtransClientKey, setHasCustomMidtransClientKey] = useState(false);
  const [isClearingMidtransKeys, setIsClearingMidtransKeys] = useState(false);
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
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [sliderResetKey, setSliderResetKey] = useState(0);

  const fetchSettings = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/settings');
      const data = res.data || {};
      const hasVal = (v) => v !== undefined && v !== null && v !== '';
      const resolvedTaxRate = hasVal(data.tax_rate_percent)
        ? String(data.tax_rate_percent)
        : hasVal(data.ppn_percentage)
        ? String(data.ppn_percentage)
        : '11';
      setHasCustomMidtransKey(Boolean(data.has_custom_midtrans_key));
      setHasCustomMidtransClientKey(Boolean(data.has_custom_midtrans_client_key));
      setSettings({
        store_name: data.store_name || '',
        store_code: data.store_code || '',
        store_logo: data.store_logo || '',
        store_address: data.store_address || '',
        tax_rate_percent: resolvedTaxRate,
        ppn_percentage: resolvedTaxRate,
        receipt_footer: data.receipt_footer || '',
        payout_bank_name: data.payout_bank_name || '',
        payout_account_number: data.payout_account_number || '',
        payout_account_holder: data.payout_account_holder || '',
        // Jangan pernah isi input rahasia dengan nilai lama; isi hanya jika ingin mengganti
        midtrans_server_key: '',
        midtrans_client_key: '',
        midtrans_is_production: data.midtrans_is_production === 'true' || data.midtrans_is_production === true,
        midtrans_merchant_id: data.midtrans_merchant_id || '',
      });
    } catch (error) {
      if (!silent) toast.error('Gagal mengambil pengaturan');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      e.target.value = '';
      toast.error('File harus berupa gambar PNG, JPG, GIF, atau WebP (SVG tidak diizinkan demi keamanan).');
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      e.target.value = '';
      toast.error('Ukuran gambar maksimal 3MB');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      e.target.value = '';
      toast.error('Gagal membaca file gambar. Silakan coba file lain.');
    };
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => {
        e.target.value = '';
        toast.error('File gambar tidak valid atau rusak.');
      };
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
        if (base64.length > 524288) {
          e.target.value = '';
          toast.error('Ukuran logo setelah diproses terlalu besar (maksimal 512KB). Gunakan gambar yang lebih sederhana.');
          return;
        }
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

    const trimmedStoreName = (settings.store_name || '').trim();
    if (!trimmedStoreName) {
      toast.error('Nama toko wajib diisi.');
      return;
    }
    if (trimmedStoreName.length > 150) {
      toast.error('Nama toko maksimal 150 karakter.');
      return;
    }

    const rawTax = String(settings.tax_rate_percent ?? '').trim();
    const parsedTax = Number(rawTax);
    if (rawTax === '' || Number.isNaN(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      toast.error('Persentase PPN harus berupa angka antara 0 hingga 100.');
      return;
    }

    const bankName = (settings.payout_bank_name || '').trim();
    const accountNumber = (settings.payout_account_number || '').trim();
    const accountHolder = (settings.payout_account_holder || '').trim();
    const hasAnyBankField = Boolean(bankName || accountNumber || accountHolder);
    if (hasAnyBankField) {
      if (!bankName || !accountNumber || !accountHolder) {
        toast.error('Lengkapi Nama Bank, Nomor Rekening, dan Nama Pemilik Rekening jika ingin mengisi rekening pencairan.');
        return;
      }
      if (!/^\d+$/.test(accountNumber)) {
        toast.error('Nomor rekening bank harus berupa angka.');
        return;
      }
      if (accountNumber.length < 5 || accountNumber.length > 30) {
        toast.error('Nomor rekening bank harus terdiri dari 5 hingga 30 digit.');
        return;
      }
      if (accountHolder.length > 100) {
        toast.error('Nama pemilik rekening maksimal 100 karakter.');
        return;
      }
    }

    if ((settings.store_address || '').length > 500) {
      toast.error('Alamat toko maksimal 500 karakter.');
      return;
    }
    if ((settings.receipt_footer || '').length > 500) {
      toast.error('Catatan kaki struk maksimal 500 karakter.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        store_name: trimmedStoreName,
        store_logo: settings.store_logo,
        store_address: settings.store_address,
        tax_rate_percent: String(parsedTax),
        ppn_percentage: String(parsedTax),
        receipt_footer: settings.receipt_footer,
        payout_bank_name: bankName,
        payout_account_number: accountNumber,
        payout_account_holder: accountHolder,
        midtrans_is_production: settings.midtrans_is_production ? 'true' : 'false',
        midtrans_merchant_id: settings.midtrans_merchant_id,
      };

      // JANGAN kirim key kosong agar kredensial Midtrans mandiri yang sudah tersimpan tidak terhapus diam-diam
      const trimmedServerKey = (settings.midtrans_server_key || '').trim();
      const trimmedClientKey = (settings.midtrans_client_key || '').trim();
      if (trimmedServerKey !== '') {
        payload.midtrans_server_key = trimmedServerKey;
      }
      if (trimmedClientKey !== '') {
        payload.midtrans_client_key = trimmedClientKey;
      }

      await api.post('/settings', { settings: payload });
      const {
        midtrans_server_key: _serverKey,
        midtrans_client_key: _clientKey,
        ...safeSettingsState
      } = payload;
      updateSettingsState(safeSettingsState);
      toast.success('Pengaturan & identitas toko berhasil disimpan!');
      fetchSettings(true);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan pengaturan');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearCustomMidtransKeys = async () => {
    if (isClearingMidtransKeys) return;
    setIsClearingMidtransKeys(true);
    try {
      await api.post('/settings', {
        settings: { clear_custom_midtrans_keys: true },
      });
      setHasCustomMidtransKey(false);
      setHasCustomMidtransClientKey(false);
      setSettings((prev) => ({
        ...prev,
        midtrans_server_key: '',
        midtrans_client_key: '',
        midtrans_is_production: false,
      }));
      toast.success('Kunci Midtrans mandiri dihapus. Toko kini menggunakan Master Gateway Platform.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mereset kunci Midtrans mandiri.');
    } finally {
      setIsClearingMidtransKeys(false);
    }
  };

  const handleResetStore = async () => {
    if (!resetPassword.trim()) {
      toast.error('Masukkan kata sandi akun Anda terlebih dahulu untuk konfirmasi reset.');
      setSliderResetKey(prev => prev + 1);
      return;
    }
    setIsResetting(true);
    try {
      const res = await api.post('/settings/reset-store', {
        mode: resetMode,
        current_password: resetPassword,
      });
      toast.success(res.data?.message || 'Data toko berhasil di-reset bersih!');
      setResetPassword('');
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
        <PageHeader
          title="Pengaturan"
          description="Memuat pengaturan sistem..."
        />
        <div className="ui-card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)', maxWidth: '720px' }}>
          Memuat data...
        </div>
      </div>
    );
  }

  const sectionCardStyle = {
    padding: '1.5rem',
    marginBottom: '1.25rem',
  };

  const sectionHeaderStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    marginBottom: '1.25rem',
    paddingBottom: '0.85rem',
    borderBottom: '1px solid var(--border)',
  };

  const sectionIconStyle = {
    width: '38px',
    height: '38px',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  };

  const labelStyle = {
    display: 'block',
    marginBottom: '0.4rem',
    fontWeight: 600,
    color: 'var(--text-secondary)',
    fontSize: '0.85rem',
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '3rem' }}>
      <PageHeader
        title="Pengaturan"
        description="Konfigurasi identitas toko, tarif pajak, rekening pencairan QRIS, dan reset data."
        actions={
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="btn-primary"
          >
            <Save size={15} />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        }
      />

      <div style={{ maxWidth: '740px' }}>
        {/* Section 1: Informasi Toko */}
        <div className="ui-card" style={sectionCardStyle}>
          <div style={sectionHeaderStyle}>
            <div style={{ ...sectionIconStyle, background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}>
              <Store size={18} />
            </div>
            <div>
              <h3 className="section-title">Informasi Toko</h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Data ini akan tampil di header struk belanja dan sidebar.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Logo Toko */}
            <div>
              <label style={labelStyle}>Logo Toko</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                <div style={{
                  width: '76px',
                  height: '76px',
                  borderRadius: '12px',
                  border: '1.5px dashed var(--border)',
                  backgroundColor: 'var(--bg-subtle)',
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
                    <Store size={28} style={{ color: 'var(--text-muted)' }} />
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleLogoUpload}
                      accept="image/png, image/jpeg, image/webp, image/gif"
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-outline"
                    >
                      <Upload size={15} />
                      <span>{settings.store_logo ? 'Ganti Logo' : 'Upload Logo'}</span>
                    </button>

                    {settings.store_logo && (
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="btn-outline"
                        style={{ color: 'var(--danger)', borderColor: 'var(--danger-border)', backgroundColor: 'var(--danger-bg)' }}
                      >
                        <Trash2 size={15} />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Format PNG, JPG, GIF, atau WebP. Logo akan tampil di sidebar, tab browser (favicon), dan struk.
                  </span>
                </div>
              </div>
            </div>

            {settings.store_code && (
              <div style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap'
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    KODE TOKO (KASIR LOGIN)
                  </div>
                  <div style={{ marginTop: '4px' }}>
                    <span className="dt-code" style={{ fontSize: '1.05rem', padding: '3px 10px', letterSpacing: '0.08em', color: 'var(--accent)', borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)' }}>
                      {settings.store_code}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Berikan kode ini kepada kasir Anda saat login di perangkat kasir.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      if (!navigator.clipboard?.writeText) {
                        throw new Error('Clipboard API tidak tersedia');
                      }
                      await navigator.clipboard.writeText(settings.store_code);
                      toast.success(`Kode Toko "${settings.store_code}" berhasil disalin!`);
                    } catch {
                      toast.error('Gagal menyalin kode toko ke clipboard. Silakan salin secara manual.');
                    }
                  }}
                  className="btn-outline"
                >
                  <Copy size={14} style={{ color: 'var(--accent)' }} />
                  <span>Salin Kode</span>
                </button>
              </div>
            )}

            <div>
              <label style={labelStyle}>Nama Toko</label>
              <input
                type="text"
                maxLength={150}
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
                maxLength={500}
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
        <div className="ui-card" style={sectionCardStyle}>
          <div style={sectionHeaderStyle}>
            <div style={{ ...sectionIconStyle, background: 'var(--success-soft)', color: 'var(--success)', border: '1px solid var(--success-border)' }}>
              <Receipt size={18} />
            </div>
            <div>
              <h3 className="section-title">Keuangan & Struk</h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Atur tarif pajak PPN dan catatan kaki struk.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            <div>
              <label style={labelStyle}>Persentase PPN (%)</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="number"
                  value={settings.tax_rate_percent}
                  onChange={e => setSettings({ ...settings, tax_rate_percent: e.target.value })}
                  className="premium-input tabular-nums"
                  placeholder="11"
                  min="0"
                  max="100"
                  step="0.5"
                  style={{ paddingRight: '2.5rem' }}
                />
                <span style={{ position: 'absolute', right: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.9rem' }}>%</span>
              </div>
            </div>
            <div>
              <label style={labelStyle}>Catatan Kaki Struk</label>
              <input
                type="text"
                maxLength={500}
                value={settings.receipt_footer}
                onChange={e => setSettings({ ...settings, receipt_footer: e.target.value })}
                className="premium-input"
                placeholder="Contoh: Terima kasih telah berkunjung!"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Rekening Pencairan Dana & Pembayaran Digital */}
        <div className="ui-card" style={sectionCardStyle}>
          <div style={sectionHeaderStyle}>
            <div style={{ ...sectionIconStyle, background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}>
              <CreditCard size={18} />
            </div>
            <div>
              <h3 className="section-title">Rekening Pencairan Dana (QRIS & Digital)</h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Uang hasil penjualan QRIS pelanggan akan otomatis masuk & dicairkan ke rekening ini.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {/* Status Banner Otomatis */}
            <div style={{
              background: 'var(--success-soft)',
              border: '1px solid var(--success-border)',
              borderRadius: '10px',
              padding: '0.75rem 1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}>
              <StatusBadge variant="success" icon={CheckCircle2}>
                QRIS Dinamis Kasir: AKTIF & Siap Pakai
              </StatusBadge>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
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
                  { value: '', label: '-- Belum Diatur / Kosongkan --' },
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
                placeholder="-- Pilih Bank Rekening --"
                searchable={true}
              />
            </div>

            {/* Nomor Rekening */}
            <div>
              <label style={labelStyle}>Nomor Rekening Bank</label>
              <input
                type="text"
                maxLength={30}
                value={settings.payout_account_number}
                onChange={e => setSettings({ ...settings, payout_account_number: e.target.value })}
                className="premium-input tabular-nums"
                placeholder="Contoh: 8820192831"
              />
            </div>

            {/* Nama Pemilik Rekening */}
            <div>
              <label style={labelStyle}>Nama Pemilik Rekening (Sesuai Buku Tabungan)</label>
              <input
                type="text"
                maxLength={100}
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
            <div style={{ marginTop: '0.25rem', borderTop: '1px dashed var(--border)', paddingTop: '1rem' }}>
              <button
                type="button"
                onClick={() => setShowAdvancedApi(!showAdvancedApi)}
                className="dt-action-btn"
              >
                {showAdvancedApi ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>{showAdvancedApi ? 'Sembunyikan Kunci API Mandiri' : 'Pengaturan Kunci API Mandiri (Opsional untuk Developer)'}</span>
              </button>

              {showAdvancedApi && (
                <div style={{
                  marginTop: '1rem',
                  background: 'var(--bg-subtle)',
                  borderRadius: '10px',
                  padding: '1.15rem',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Gunakan bagian ini HANYA jika toko/perusahaan Anda ingin menghubungkan akun Midtrans Merchant milik sendiri.
                    </p>
                    {(hasCustomMidtransKey || hasCustomMidtransClientKey) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <StatusBadge variant="success" size="sm" icon={CheckCircle2}>
                          Kunci Mandiri Aktif
                        </StatusBadge>
                        <button
                          type="button"
                          onClick={handleClearCustomMidtransKeys}
                          disabled={isClearingMidtransKeys}
                          className="dt-action-btn danger"
                          style={{ height: '28px', fontSize: '12px' }}
                        >
                          <Trash2 size={12} />
                          <span>{isClearingMidtransKeys ? 'Mereset...' : 'Reset ke Gateway Platform'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Mode Lingkungan */}
                  <div>
                    <label style={labelStyle}>Mode Lingkungan (Environment)</label>
                    <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                      <label style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: !settings.midtrans_is_production ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                        backgroundColor: !settings.midtrans_is_production ? 'var(--accent-soft)' : 'var(--bg-panel)',
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        color: !settings.midtrans_is_production ? 'var(--accent)' : 'var(--text-main)',
                      }}>
                        <input
                          type="radio"
                          name="midtrans_is_production"
                          checked={!settings.midtrans_is_production}
                          onChange={() => setSettings({ ...settings, midtrans_is_production: false })}
                        />
                        <FlaskConical size={14} />
                        <span>Sandbox</span>
                      </label>

                      <label style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: settings.midtrans_is_production ? '1.5px solid var(--success)' : '1px solid var(--border)',
                        backgroundColor: settings.midtrans_is_production ? 'var(--success-soft)' : 'var(--bg-panel)',
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        color: settings.midtrans_is_production ? 'var(--success)' : 'var(--text-main)',
                      }}>
                        <input
                          type="radio"
                          name="midtrans_is_production"
                          checked={settings.midtrans_is_production}
                          onChange={() => setSettings({ ...settings, midtrans_is_production: true })}
                        />
                        <Rocket size={14} />
                        <span>Production (Live)</span>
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
                        placeholder={hasCustomMidtransKey ? 'Tersimpan — kosongkan jika tidak ingin mengubah' : 'Default Master Gateway'}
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
                      placeholder={hasCustomMidtransClientKey ? 'Tersimpan — kosongkan jika tidak ingin mengubah' : 'Default Master Gateway'}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Save Button */}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="btn-primary"
          style={{ width: '100%', minHeight: '42px', fontSize: '0.92rem', marginBottom: '1.5rem' }}
        >
          <Save size={16} />
          <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
        </button>

        {/* Zona Berbahaya: Reset Data Toko */}
        <div
          className="ui-card"
          style={{
            padding: '1.5rem',
            borderColor: 'var(--danger-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: 'var(--danger-bg)',
              color: 'var(--danger)',
              border: '1px solid var(--danger-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <AlertTriangle size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--danger)' }}>
                Zona Berbahaya: Reset Data Toko
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Fitur ini akan menghapus data operasional toko secara permanen. Geser slider di bawah untuk konfirmasi guna mencegah klik tidak sengaja.
              </p>
            </div>
          </div>

          {/* Opsi Mode Reset */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px', marginBottom: '18px' }}>
            <div
              onClick={() => !isResetting && setResetMode('all_data')}
              style={{
                padding: '14px 16px',
                borderRadius: '10px',
                border: resetMode === 'all_data' ? '1.5px solid var(--danger)' : '1px solid var(--border)',
                background: resetMode === 'all_data' ? 'var(--danger-bg)' : 'var(--bg-subtle)',
                cursor: isResetting ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
                display: 'flex',
                gap: '10px',
                alignItems: 'flex-start'
              }}
            >
              <input
                type="radio"
                name="reset_mode"
                checked={resetMode === 'all_data'}
                onChange={() => setResetMode('all_data')}
                disabled={isResetting}
                style={{ marginTop: '3px', accentColor: 'var(--danger)', cursor: 'pointer' }}
              />
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: resetMode === 'all_data' ? 'var(--danger)' : 'var(--text-main)' }}>
                  Reset Total Semua Data (Rekomendasi Pabrik)
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.45 }}>
                  Menghapus <strong>seluruh</strong> riwayat transaksi penjualan, retur, kasir, jurnal, pengeluaran, serta <strong>master produk, kategori, bahan, supplier, dan voucher</strong>. Toko kembali bersih total. Akun login Anda tetap aman.
                </div>
              </div>
            </div>

            <div
              onClick={() => !isResetting && setResetMode('transactions_only')}
              style={{
                padding: '14px 16px',
                borderRadius: '10px',
                border: resetMode === 'transactions_only' ? '1.5px solid var(--warning)' : '1px solid var(--border)',
                background: resetMode === 'transactions_only' ? 'var(--warning-soft)' : 'var(--bg-subtle)',
                cursor: isResetting ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
                display: 'flex',
                gap: '10px',
                alignItems: 'flex-start'
              }}
            >
              <input
                type="radio"
                name="reset_mode"
                checked={resetMode === 'transactions_only'}
                onChange={() => setResetMode('transactions_only')}
                disabled={isResetting}
                style={{ marginTop: '3px', accentColor: 'var(--warning)', cursor: 'pointer' }}
              />
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: resetMode === 'transactions_only' ? 'var(--warning)' : 'var(--text-main)' }}>
                  Reset Transaksi & Pembukuan Saja
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.45 }}>
                  Hanya menghapus riwayat penjualan, retur, sesi kasir, jurnal, mutasi stok, dan biaya. <strong>Master produk & kategori Anda tetap tersimpan</strong> (stok otomatis dinolkan).
                </div>
              </div>
            </div>
          </div>

          {/* Konfirmasi Password Akun Superadmin */}
          <div style={{ marginTop: '14px', marginBottom: '14px' }}>
            <label style={{ ...labelStyle, color: 'var(--danger)' }}>
              Konfirmasi Kata Sandi Akun <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showResetPassword ? 'text' : 'password'}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                disabled={isResetting}
                autoComplete="current-password"
                className="premium-input"
                placeholder="Masukkan kata sandi login Anda untuk membuka kunci reset..."
                style={{ paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowResetPassword(!showResetPassword)}
                disabled={isResetting}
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
                {showResetPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
              Demi keamanan, kata sandi akun Superadmin wajib diisi sebelum menggeser slider konfirmasi.
            </span>
          </div>

          {/* Validasi Seret dari Kiri ke Kanan */}
          <div style={{ marginTop: '14px' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--danger)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldAlert size={15} />
              <span>Validasi Pengaman: Seret tombol bulat merah dari Kiri ke Kanan untuk Reset</span>
            </div>
            <SlideToConfirm
              onConfirm={handleResetStore}
              isLoading={isResetting}
              disabled={isResetting || !resetPassword.trim()}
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
