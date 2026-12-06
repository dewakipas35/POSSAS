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
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(9, 9, 11, 0.55)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '1rem',
        paddingTop: 'clamp(2rem, 6vh, 4rem)',
        overflowY: 'auto',
      }}
    >
      <div
        className="animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          borderRadius: '14px',
          width: '100%',
          maxWidth: '420px',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.15rem 1.35rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'var(--success-soft)',
                border: '1px solid var(--success-border)',
                color: 'var(--success)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CheckCircle size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Transaksi Berhasil
              </h2>
              <p className="tabular-nums" style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.8rem' }}>
                Kembalian: <strong style={{ color: 'var(--success)' }}>Rp {(changeAmount || 0).toLocaleString('id-ID')}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn-ghost"
            style={{ width: '32px', height: '32px', minHeight: '32px', padding: 0 }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Thermal Receipt Preview Body */}
        <div style={{ padding: '1.25rem 1.35rem' }}>
          <div
            style={{
              background: 'var(--bg-subtle)',
              padding: '1.25rem',
              borderRadius: '10px',
              border: '1px solid var(--border)',
            }}
          >
            <div ref={printRef} style={{ color: 'var(--text-main)' }}>
              <div className="header" style={{ textAlign: 'center', marginBottom: '16px' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontFamily: 'monospace', fontWeight: 'bold', color: 'var(--text-main)' }}>
                  {settings?.store_name || 'POS'}
                </h2>
                {settings?.store_address && (
                  <div style={{ fontSize: '0.8rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                    {settings.store_address}
                  </div>
                )}
                <div style={{ fontSize: '0.8rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                  TRX-{sale.id} |{' '}
                  {new Date(sale.created_at || new Date()).toLocaleString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
              <div className="divider" style={{ borderBottom: '1px dashed var(--border-hover)', margin: '10px 0' }} />
              {cart.map((item, idx) => (
                <div
                  key={idx}
                  className="item tabular-nums"
                  style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.86rem', fontFamily: 'monospace' }}
                >
                  <div style={{ color: 'var(--text-main)' }}>
                    {item.name} x{item.qty}
                  </div>
                  <div style={{ color: 'var(--text-main)' }}>Rp {(item.price * item.qty).toLocaleString('id-ID')}</div>
                </div>
              ))}
              <div className="divider" style={{ borderBottom: '1px dashed var(--border-hover)', margin: '10px 0' }} />
              <div
                className="total-row tabular-nums"
                style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '1rem', fontFamily: 'monospace', marginTop: '8px' }}
              >
                <div style={{ color: 'var(--text-main)' }}>TOTAL</div>
                <div style={{ color: 'var(--text-main)' }}>Rp {total.toLocaleString('id-ID')}</div>
              </div>
              {changeAmount > 0 && (
                <>
                  <div
                    className="tabular-nums"
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', fontFamily: 'monospace', marginTop: '4px', color: 'var(--text-main)' }}
                  >
                    <div>TUNAI</div>
                    <div>Rp {Number(cashReceived || 0).toLocaleString('id-ID')}</div>
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', fontFamily: 'monospace', marginTop: '4px', color: 'var(--text-main)' }}
                  >
                    <div>KEMBALI</div>
                    <div>Rp {Number(changeAmount || 0).toLocaleString('id-ID')}</div>
                  </div>
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontFamily: 'monospace', marginTop: '6px', color: 'var(--text-muted)' }}>
                <div>Diskon / PPN</div>
                <div>Tercatat di sistem</div>
              </div>
              <div className="divider" style={{ borderBottom: '1px dashed var(--border-hover)', margin: '10px 0' }} />
              <div style={{ textAlign: 'center', fontSize: '0.8rem', fontFamily: 'monospace', marginTop: '14px', color: 'var(--text-muted)' }}>
                {settings?.receipt_footer || 'Terima kasih atas kunjungan Anda!'}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            gap: '0.6rem',
            padding: '0.9rem 1.35rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <button type="button" onClick={onClose} className="btn-outline" style={{ flex: 1 }}>
            Tutup
          </button>
          <button type="button" onClick={handlePrint} className="btn-primary" style={{ flex: 1 }}>
            <Printer size={16} />
            <span>Cetak Struk</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReceiptModal;
