import React, { useRef } from 'react';
import { X, Printer, CheckCircle } from 'lucide-react';
import { useSettings } from '../../SettingsContext';

const ReceiptModal = ({ isOpen, onClose, sale, cart, total, cashReceived, changeAmount }) => {
  const printRef = useRef(null);
  const { settings } = useSettings();

  if (!isOpen || !sale) return null;

  const handlePrint = () => {
    const printContent = printRef.current.innerHTML;
    const printWindow = window.open('', '', 'width=350,height=600');
    printWindow.document.write(`
      <html>
        <head>
          <title>Cetak Struk</title>
          <style>
            body { font-family: monospace; padding: 20px; color: #000; font-size: 12px; }
            .header { text-align: center; margin-bottom: 20px; }
            .header h2 { margin: 0; font-size: 18px; }
            .divider { border-bottom: 1px dashed #000; margin: 10px 0; }
            .item { display: flex; justify-content: space-between; margin-bottom: 5px; }
            .total-row { display: flex; justify-content: space-between; font-weight: bold; margin-top: 10px; font-size: 14px; }
          </style>
        </head>
        <body>${printContent}</body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(12px)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1rem', paddingTop: 'clamp(2rem, 5vh, 4rem)', overflowY: 'auto' }}>
      <div className="modal-content animate-slide-up glass" onClick={(e) => e.stopPropagation()} style={{ padding: '2.5rem', borderRadius: '24px', width: '100%', maxWidth: '420px', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.5rem', position: 'relative' }}>
          <button onClick={onClose} style={{ position: 'absolute', right: '-10px', top: '-10px', background: 'var(--bg-hover)', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={20} /></button>
          
          <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', boxShadow: '0 10px 25px rgba(16, 185, 129, 0.4)', marginBottom: '1rem' }}>
            <CheckCircle size={32} />
          </div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)' }}>Transaksi Berhasil</h2>
          <p style={{ color: 'var(--text-muted)', margin: '0.25rem 0 0 0', fontSize: '0.9rem' }}>
            Kembalian diserahkan: <strong style={{color: 'var(--success)'}}>Rp {(changeAmount || 0).toLocaleString()}</strong>
          </p>
        </div>

        <div style={{ background: 'var(--bg-primary)', padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
          <div ref={printRef} style={{ color: 'var(--text-main)' }}>
            <div className="header" style={{ textAlign: 'center', marginBottom: '20px' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontFamily: 'monospace', fontWeight: 'bold', color: 'var(--text-main)' }}>{settings?.store_name || 'POS'}</h2>
              {settings?.store_address && (
                <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>{settings.store_address}</div>
              )}
              <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>TRX-{sale.id} | {new Date(sale.created_at || new Date()).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
            </div>
            <div className="divider" style={{ borderBottom: '1px dashed var(--border-color)', margin: '10px 0' }}></div>
            {cart.map((item, idx) => (
              <div key={idx} className="item" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem', fontFamily: 'monospace' }}>
                <div style={{ color: 'var(--text-main)' }}>{item.name} x{item.qty}</div>
                <div style={{ color: 'var(--text-main)' }}>Rp {(item.price * item.qty).toLocaleString()}</div>
              </div>
            ))}
            <div className="divider" style={{ borderBottom: '1px dashed var(--border-color)', margin: '10px 0' }}></div>
            <div className="total-row" style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '1.1rem', fontFamily: 'monospace', marginTop: '10px' }}>
              <div style={{ color: 'var(--text-main)' }}>TOTAL</div>
              <div style={{ color: 'var(--text-main)' }}>Rp {total.toLocaleString()}</div>
            </div>
            {changeAmount > 0 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1rem', fontFamily: 'monospace', marginTop: '5px', color: 'var(--text-main)' }}>
                  <div>TUNAI</div>
                  <div>Rp {Number(cashReceived || 0).toLocaleString('id-ID')}</div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1rem', fontFamily: 'monospace', marginTop: '5px', color: 'var(--text-main)' }}>
                  <div>KEMBALI</div>
                  <div>Rp {Number(changeAmount || 0).toLocaleString('id-ID')}</div>
                </div>
              </>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', fontFamily: 'monospace', marginTop: '5px', color: 'var(--text-muted)' }}>
              <div>Diskon / PPN</div>
              <div>Tercatat di sistem</div>
            </div>
            <div className="divider" style={{ borderBottom: '1px dashed var(--border-color)', margin: '10px 0' }}></div>
            <div style={{ textAlign: 'center', fontSize: '0.85rem', fontFamily: 'monospace', marginTop: '20px', color: 'var(--text-muted)' }}>
              {settings?.receipt_footer || 'Terima kasih atas kunjungan Anda!'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '1rem' }}>
          <button onClick={onClose} className="btn-outline" style={{ flex: 1, padding: '1.1rem', borderRadius: '12px', fontWeight: 'bold' }}>Tutup</button>
          <button onClick={handlePrint} className="checkout-btn" style={{ flex: 1, background: 'linear-gradient(135deg, var(--accent) 0%, #2563eb 100%)', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', boxShadow: '0 8px 20px rgba(59, 130, 246, 0.3)' }}>
            <Printer size={20} /> Cetak Struk
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReceiptModal;
