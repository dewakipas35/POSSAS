import React from 'react';

const CurrencyInput = ({ value, onChange, placeholder = '0', className = 'premium-input', required = false, disabled = false, style = {} }) => {
  const handleChange = (e) => {
    const rawValue = e.target.value.replace(/\D/g, '');
    if (onChange) {
      onChange(rawValue ? parseInt(rawValue, 10) : '');
    }
  };

  const displayValue = value ? new Intl.NumberFormat('id-ID').format(value) : '';

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
      <span style={{ position: 'absolute', left: '12px', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.85rem' }}>Rp</span>
      <input
        type="text"
        className={`${className} tabular-nums`}
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        style={{ ...style, paddingLeft: '38px', width: '100%' }}
      />
    </div>
  );
};

export default CurrencyInput;
