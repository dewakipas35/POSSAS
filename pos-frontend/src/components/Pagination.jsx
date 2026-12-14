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
  resetPageOnLimitChange = true,
  style = {},
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safePage = Math.min(Math.max(1, Number(currentPage) || 1), totalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * itemsPerPage + 1;
  const endItem = Math.min(totalItems, safePage * itemsPerPage);

  const handlePerPageChange = (e) => {
    const newLimit = Number(e.target.value);
    if (onItemsPerPageChange) onItemsPerPageChange(newLimit);
    if (resetPageOnLimitChange && onPageChange) onPageChange(1);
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
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {showItemsPerPage && onItemsPerPageChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12.5px', color: 'var(--text-muted)', fontWeight: 500 }}>Baris:</span>
            <CustomSelect
              value={itemsPerPage}
              onChange={handlePerPageChange}
              options={itemsPerPageOptions.map((opt) => ({
                value: opt,
                label: `${opt} / hal`,
              }))}
              style={{ width: '108px' }}
            />
          </div>
        )}
      </div>

      <div className="tabular-nums" style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
        {totalItems === 0 ? (
          <span>
            Menampilkan <strong style={{ color: 'var(--text-main)' }}>0</strong> {label}
          </span>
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
  onItemsPerPageChange,
  itemsPerPageOptions = [10, 25, 50],
  label = 'data',
  showItemsPerPage = true,
  resetPageOnLimitChange = true,
  style = {},
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safePage = Math.min(Math.max(1, Number(currentPage) || 1), totalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * itemsPerPage + 1;
  const endItem = Math.min(totalItems, safePage * itemsPerPage);

  if (totalItems === 0) return null;
  if (!onItemsPerPageChange && totalPages <= 1) return null;

  const handlePerPageChange = (e) => {
    const newLimit = Number(e.target.value);
    if (onItemsPerPageChange) onItemsPerPageChange(newLimit);
    if (resetPageOnLimitChange && onPageChange) onPageChange(1);
  };

  const getPageNumbers = () => {
    if (totalPages <= 4) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const showLeftEllipsis = safePage > 3;
    const showRightEllipsis = safePage < totalPages - 2;
    if (!showLeftEllipsis && showRightEllipsis) return [1, 2, 3, '...', totalPages];
    if (showLeftEllipsis && !showRightEllipsis) return [1, '...', totalPages - 2, totalPages - 1, totalPages];
    return [1, '...', safePage - 1, safePage, safePage + 1, '...', totalPages];
  };

  const pageNumbers = getPageNumbers();

  const navBtnStyle = (disabled) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '30px',
    height: '30px',
    borderRadius: '7px',
    border: '1px solid var(--border)',
    backgroundColor: 'var(--bg-panel)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    color: 'var(--text-secondary)',
    opacity: disabled ? 0.4 : 1,
    transition: 'background-color 140ms ease, color 140ms ease',
  });

  return (
    <div className="dt-footer" style={style}>
      {/* Left: Showing range */}
      <div className="tabular-nums" style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
        Menampilkan <strong style={{ color: 'var(--text-main)' }}>{startItem}–{endItem}</strong> dari{' '}
        <strong style={{ color: 'var(--text-main)' }}>{totalItems}</strong> {label}
      </div>

      {/* Right: Rows per page + Page X of Y + Nav buttons */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
        {showItemsPerPage && onItemsPerPageChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
              Baris / hal
            </span>
            <CustomSelect
              value={itemsPerPage}
              onChange={handlePerPageChange}
              options={itemsPerPageOptions.map((opt) => ({
                value: opt,
                label: `${opt}`,
              }))}
              style={{ width: '74px' }}
            />
          </div>
        )}

        <span className="tabular-nums" style={{ fontSize: '12.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          Hal <strong style={{ color: 'var(--text-main)' }}>{safePage}</strong> dari{' '}
          <strong style={{ color: 'var(--text-main)' }}>{totalPages}</strong>
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            onClick={() => onPageChange(1)}
            disabled={safePage <= 1}
            title="Halaman Pertama"
            aria-label="Halaman Pertama"
            style={navBtnStyle(safePage <= 1)}
          >
            <ChevronsLeft size={14} />
          </button>

          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            disabled={safePage <= 1}
            title="Halaman Sebelumnya"
            aria-label="Halaman Sebelumnya"
            style={navBtnStyle(safePage <= 1)}
          >
            <ChevronLeft size={14} />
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
                    width: '22px',
                    height: '30px',
                    color: 'var(--text-muted)',
                    fontSize: '12px',
                    userSelect: 'none',
                  }}
                >
                  •••
                </span>
              );
            }

            const isActive = item === safePage;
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
                  minWidth: '30px',
                  height: '30px',
                  padding: '0 7px',
                  borderRadius: '7px',
                  fontSize: '12.5px',
                  fontWeight: isActive ? 700 : 500,
                  border: isActive ? '1px solid var(--accent)' : '1px solid var(--border)',
                  backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-panel)',
                  color: isActive ? 'var(--accent-foreground)' : 'var(--text-main)',
                  cursor: 'pointer',
                  transition: 'background-color 140ms ease, border-color 140ms ease',
                }}
              >
                {item}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            disabled={safePage >= totalPages}
            title="Halaman Berikutnya"
            aria-label="Halaman Berikutnya"
            style={navBtnStyle(safePage >= totalPages)}
          >
            <ChevronRight size={14} />
          </button>

          <button
            type="button"
            onClick={() => onPageChange(totalPages)}
            disabled={safePage >= totalPages}
            title="Halaman Terakhir"
            aria-label="Halaman Terakhir"
            style={navBtnStyle(safePage >= totalPages)}
          >
            <ChevronsRight size={14} />
          </button>
        </div>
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
