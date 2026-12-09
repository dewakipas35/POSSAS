import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Search } from 'lucide-react';

const CustomSelect = ({
  value,
  onChange,
  options = [],
  placeholder = 'Pilih opsi...',
  required = false,
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Cari...',
  className = '',
  style = {},
  name = '',
  id = ''
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const normalizedOptions = options.map((opt) => {
    if (typeof opt === 'object' && opt !== null) {
      return {
        value: opt.value ?? opt.id,
        label: opt.label ?? opt.name ?? String(opt.value ?? opt.id),
        sublabel: opt.sublabel ?? (opt.code ? `(${opt.code})` : null)
      };
    }
    return { value: opt, label: String(opt) };
  });

  const selectedOption = normalizedOptions.find(
    (opt) => String(opt.value) === String(value)
  );

  const filteredOptions = searchable && searchQuery.trim()
    ? normalizedOptions.filter((opt) => {
        const q = searchQuery.trim().toLowerCase();
        return (
          String(opt.label).toLowerCase().includes(q) ||
          (opt.sublabel && String(opt.sublabel).toLowerCase().includes(q))
        );
      })
    : normalizedOptions;

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      return;
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    if (searchable && searchInputRef.current) {
      searchInputRef.current.focus();
    }

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, searchable]);

  const handleSelect = (val) => {
    if (disabled) return;
    if (onChange) {
      onChange({ target: { name, value: val } });
    }
    setSearchQuery('');
    setIsOpen(false);
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        ...style
      }}
      className={`custom-select-container ${className}`}
    >
      {required && (
        <input
          tabIndex={-1}
          autoComplete="off"
          style={{
            opacity: 0,
            width: '1px',
            height: '1px',
            position: 'absolute',
            pointerEvents: 'none'
          }}
          value={value ?? ''}
          onChange={() => {}}
          required={required}
        />
      )}

      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        style={{
          width: '100%',
          minHeight: '38px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.45rem 0.8rem',
          borderRadius: '8px',
          border: isOpen ? '1px solid var(--accent)' : '1px solid var(--border)',
          background: disabled ? 'var(--bg-subtle)' : 'var(--bg-input)',
          color: selectedOption ? 'var(--text-main)' : 'var(--text-muted)',
          fontSize: '0.875rem',
          fontWeight: 500,
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease',
          boxShadow: isOpen ? '0 0 0 3px var(--ring)' : 'var(--shadow-sm)',
          textAlign: 'left',
          gap: '8px'
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
          {selectedOption ? (
            <span>
              <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>{selectedOption.label}</span>
              {selectedOption.sublabel && (
                <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginLeft: '6px' }}>
                  {selectedOption.sublabel}
                </span>
              )}
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>{placeholder}</span>
          )}
        </span>

        <ChevronDown
          size={16}
          style={{
            color: isOpen ? 'var(--accent)' : 'var(--text-muted)',
            transition: 'transform 150ms ease',
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            flexShrink: 0
          }}
        />
      </button>

      {isOpen && (
        <div
          className="custom-select-menu animate-slide-up"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 99999,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: '10px',
            boxShadow: 'var(--shadow-lg)',
            padding: '4px',
            maxHeight: searchable ? '300px' : '260px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}
        >
          {searchable && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                padding: '4px 4px 6px 4px',
                borderBottom: '1px solid var(--border)',
                marginBottom: '4px',
                position: 'relative',
                flexShrink: 0
              }}
            >
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-55%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none'
                }}
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setIsOpen(false);
                    setSearchQuery('');
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                placeholder={searchPlaceholder}
                style={{
                  width: '100%',
                  height: '32px',
                  padding: '4px 8px 4px 30px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-main)',
                  fontSize: '0.82rem',
                  outline: 'none'
                }}
              />
            </div>
          )}

          <div
            style={{
              overflowY: 'auto',
              maxHeight: '248px',
              display: 'flex',
              flexDirection: 'column',
              gap: '2px'
            }}
          >
            {filteredOptions.length === 0 ? (
              <div
                style={{
                  padding: '12px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: '0.84rem'
                }}
              >
                {searchable && searchQuery.trim() ? 'Tidak ada hasil yang cocok' : 'Tidak ada pilihan'}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                return (
                  <div
                    key={opt.value}
                    onClick={() => handleSelect(opt.value)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: '7px',
                      cursor: 'pointer',
                      fontSize: '0.86rem',
                      fontWeight: isSelected ? 600 : 500,
                      background: isSelected ? 'var(--accent-soft)' : 'transparent',
                      color: isSelected ? 'var(--accent)' : 'var(--text-main)',
                      transition: 'background-color 120ms ease'
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'var(--bg-hover)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opt.label}</span>
                      {opt.sublabel && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '1px' }}>
                          {opt.sublabel}
                        </span>
                      )}
                    </div>

                    {isSelected && (
                      <Check size={15} style={{ color: 'var(--accent)', marginLeft: '8px', flexShrink: 0 }} />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomSelect;
