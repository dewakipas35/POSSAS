import React from 'react';

const MAX_CURRENCY_DIGITS = 12;
const MAX_CURRENCY_VALUE = 999999999999;

const parseDigitsCapped = (digits) => {
  const trimmed = String(digits || '').slice(0, MAX_CURRENCY_DIGITS);
  if (!trimmed) return '';
  const parsed = parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? '' : Math.min(MAX_CURRENCY_VALUE, Math.max(0, parsed));
};

const clampRoundedNumber = (parsed) => {
  if (!Number.isFinite(parsed)) return '';
  const rounded = Math.round(parsed);
  return Math.min(MAX_CURRENCY_VALUE, Math.max(0, rounded));
};

const parseCurrencyValue = (raw, { isPaste = false, prevDisplay = '' } = {}) => {
  const cleaned = String(raw ?? '').trim().replace(/[^\d.,]/g, '');
  if (!cleaned) return '';

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      // Indonesian format: 15.000,50
      const normalized = cleaned.replace(/\./g, '').replace(',', '.');
      return clampRoundedNumber(parseFloat(normalized));
    }
    // US/English format: 15,000.50
    const normalized = cleaned.replace(/,/g, '');
    return clampRoundedNumber(parseFloat(normalized));
  }

  if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
      return parseDigitsCapped(cleaned.replace(/,/g, ''));
    }
    if (/^\d+,\d{1,2}$/.test(cleaned)) {
      return clampRoundedNumber(parseFloat(cleaned.replace(',', '.')));
    }
    return parseDigitsCapped(cleaned.replace(/,/g, ''));
  }

  if (hasDot) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount === 1) {
      const [, fracPart] = cleaned.split('.');
      const isDecimal =
        fracPart.length > 0 &&
        fracPart.length <= 2 &&
        (isPaste || prevDisplay === '');

      if (isDecimal) {
        return clampRoundedNumber(parseFloat(cleaned));
      }
    }
    return parseDigitsCapped(cleaned.replace(/\./g, ''));
  }

  return parseDigitsCapped(cleaned);
};

const CurrencyInput = ({ value, onChange, placeholder = '0', className = 'premium-input', required = false, disabled = false, style = {} }) => {
  const hasValue = value !== '' && value !== null && value !== undefined;
  const numericValue = hasValue ? Number(value) : NaN;
  const displayValue =
    hasValue && !Number.isNaN(numericValue)
      ? new Intl.NumberFormat('id-ID').format(Math.round(numericValue))
      : '';

  const handleChange = (e) => {
    const parsed = parseCurrencyValue(e.target.value, {
      isPaste: false,
      prevDisplay: displayValue,
    });
    if (onChange) {
      onChange(parsed);
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pastedText = e.clipboardData?.getData('text') ?? '';
    const input = e.target;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? displayValue.length;
    const isFullReplace = displayValue === '' || (start === 0 && end === displayValue.length);
    const nextRaw = isFullReplace
      ? pastedText
      : displayValue.slice(0, start) + pastedText + displayValue.slice(end);

    const parsed = parseCurrencyValue(nextRaw, {
      isPaste: true,
      prevDisplay: displayValue,
    });
    if (onChange) {
      onChange(parsed);
    }
  };

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
      <span style={{ position: 'absolute', left: '12px', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.85rem' }}>Rp</span>
      <input
        type="text"
        inputMode="numeric"
        className={`${className} tabular-nums`}
        value={displayValue}
        onChange={handleChange}
        onPaste={handlePaste}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        style={{ ...style, paddingLeft: '38px', width: '100%' }}
      />
    </div>
  );
};

export default CurrencyInput;
