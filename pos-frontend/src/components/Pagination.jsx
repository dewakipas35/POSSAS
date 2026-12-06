import React from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import CustomSelect from './CustomSelect';

export const PaginationTop = ({
  currentPage = 1,
  totalItems = 0,
  itemsPerPage = 10,
  onPageChange,
  onItemsPerPageChange,
  itemsPerPageOptions = [10, 25, 50, 100],
  label = 'data',
  showItemsPerPage = true,
  style = {}
}) => {
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(totalItems, currentPage * itemsPerPage);

  const handlePerPageChange = (e) => {
    const newLimit = Number(e.target.value);
    if (onItemsPerPageChange) onItemsPerPageChange(newLimit);
    if (onPageChange) onPageChange(1);
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '10px 16px',
        borderBottom: '1px solid var(--border)',
        backgroundColor: 'var(--bg-panel)',
        ...style
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {showItemsPerPage && onItemsPerPageChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 500 }}>Baris:</span>
            <CustomSelect
              value={itemsPerPage}
              onChange={handlePerPageChange}
              options={itemsPerPageOptions.map((opt) => ({
                value: opt,
                label: `${opt} / hal`
              }))}
              style={{ width: '112px' }}
            />
          </div>
        )}
      </div>

      <div className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        {totalItems === 0 ? (
          <span>Menampilkan <strong style={{ color: 'var(--text-main)' }}>0</strong> {label}</span>
        ) : (
          <span>
            Menampilkan <strong style={{ color: 'var(--text-main)' }}>{startItem}–{endItem}</strong> dari{' '}
            <strong style={{ color: 'var(--text-main)' }}>{totalItems}</strong> {label}
          </span>
        )}
      </div>
    </div>
  );
};

export const PaginationBottom = ({
  currentPage = 1,
  totalItems = 0,
  itemsPerPage = 10,
  onPageChange,
  style = {}
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));

  if (totalItems === 0 || totalPages <= 1) return null;

  const getPageNumbers = () => {
    if (totalPages <= 4) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const showLeftEllipsis = currentPage > 3;
    const showRightEllipsis = currentPage < totalPages - 2;
    if (!showLeftEllipsis && showRightEllipsis) return [1, 2, 3, '...', totalPages];
    if (showLeftEllipsis && !showRightEllipsis) return [1, '...', totalPages - 2, totalPages - 1, totalPages];
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  };

  const pageNumbers = getPageNumbers();

  const navBtnStyle = (disabled) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: '7px',
    border: '1px solid var(--border)',
    backgroundColor: 'var(--bg-panel)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    color: 'var(--text-secondary)',
    opacity: disabled ? 0.4 : 1,
    transition: 'background-color 140ms ease, color 140ms ease'
  });

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '10px',
        padding: '10px 16px',
        borderTop: '1px solid var(--border)',
        backgroundColor: 'var(--bg-panel)',
        ...style
      }}
    >
      <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
        Halaman <strong style={{ color: 'var(--text-main)' }}>{currentPage}</strong> dari{' '}
        <strong style={{ color: 'var(--text-main)' }}>{totalPages}</strong>
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={currentPage === 1}
          title="Halaman Pertama"
          style={navBtnStyle(currentPage === 1)}
        >
          <ChevronsLeft size={15} />
        </button>

        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          title="Halaman Sebelumnya"
          style={navBtnStyle(currentPage === 1)}
        >
          <ChevronLeft size={15} />
        </button>

        {pageNumbers.map((item, idx) => {
          if (item === '...') {
            return (
              <span
                key={`ellipsis-${idx}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '24px',
                  height: '32px',
                  color: 'var(--text-muted)',
                  fontSize: '0.78rem',
                  userSelect: 'none'
                }}
              >
                •••
              </span>
            );
          }

          const isActive = item === currentPage;
          return (
            <button
              key={`page-${item}`}
              type="button"
              onClick={() => onPageChange(item)}
              className="tabular-nums"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '32px',
                height: '32px',
                padding: '0 8px',
                borderRadius: '7px',
                fontSize: '0.8rem',
                fontWeight: isActive ? 700 : 500,
                border: isActive ? '1px solid var(--accent)' : '1px solid var(--border)',
                backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-panel)',
                color: isActive ? 'var(--accent-foreground)' : 'var(--text-main)',
                cursor: 'pointer',
                transition: 'background-color 140ms ease, border-color 140ms ease'
              }}
            >
              {item}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          title="Halaman Berikutnya"
          style={navBtnStyle(currentPage === totalPages)}
        >
          <ChevronRight size={15} />
        </button>

        <button
          type="button"
          onClick={() => onPageChange(totalPages)}
          disabled={currentPage === totalPages}
          title="Halaman Terakhir"
          style={navBtnStyle(currentPage === totalPages)}
        >
          <ChevronsRight size={15} />
        </button>
      </div>
    </div>
  );
};

const Pagination = ({ position = 'bottom', ...props }) => {
  if (position === 'top') {
    return <PaginationTop {...props} />;
  }
  return <PaginationBottom {...props} />;
};

Pagination.Top = PaginationTop;
Pagination.Bottom = PaginationBottom;

export default Pagination;
