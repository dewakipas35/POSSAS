import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ChevronsRight, Check, Loader2 } from 'lucide-react';

const SlideToConfirm = ({
  onConfirm,
  text = 'Geser ke kanan untuk konfirmasi',
  successText = 'Terkonfirmasi!',
  isLoading = false,
  disabled = false,
  resetTrigger = 0
}) => {
  const containerRef = useRef(null);
  const [dragProgress, setDragProgress] = useState(0); // 0 to 1
  const [isDragging, setIsDragging] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const startXRef = useRef(0);
  const maxDragRef = useRef(0);
  const confirmedRef = useRef(false);
  const dragProgressRef = useRef(0);
  const onConfirmRef = useRef(onConfirm);

  useEffect(() => {
    onConfirmRef.current = onConfirm;
  }, [onConfirm]);

  // Reset slider if resetTrigger changes or when disabled
  useEffect(() => {
    confirmedRef.current = false;
    dragProgressRef.current = 0;
    setDragProgress(0);
    setIsConfirmed(false);
    setIsDragging(false);
  }, [resetTrigger, disabled]);

  const handleStart = (clientX) => {
    if (disabled || isLoading || confirmedRef.current || isConfirmed) return;
    const container = containerRef.current;
    if (!container) return;

    const thumbWidth = 48;
    const maxDrag = container.clientWidth - thumbWidth - 8; // 8px for 4px padding each side
    maxDragRef.current = Math.max(0, maxDrag);
    startXRef.current = clientX;
    setIsDragging(true);
  };

  const handleMove = useCallback((clientX) => {
    if (!isDragging || disabled || isLoading || confirmedRef.current) return;
    const maxDrag = maxDragRef.current;
    if (maxDrag <= 0) return;

    const deltaX = clientX - startXRef.current;
    const progress = Math.min(Math.max(deltaX / maxDrag, 0), 1);
    dragProgressRef.current = progress;
    setDragProgress(progress);

    if (progress >= 0.92 && !confirmedRef.current) {
      confirmedRef.current = true;
      dragProgressRef.current = 1;
      setIsDragging(false);
      setDragProgress(1);
      setIsConfirmed(true);
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(50);
      }
      if (typeof onConfirmRef.current === 'function') {
        onConfirmRef.current();
      }
    }
  }, [isDragging, disabled, isLoading]);

  const handleEnd = useCallback(() => {
    if (!isDragging) return;
    setIsDragging(false);
    if (!confirmedRef.current && dragProgressRef.current < 0.92) {
      dragProgressRef.current = 0;
      setDragProgress(0);
    }
  }, [isDragging]);

  // Mouse Listeners
  const onMouseDown = (e) => {
    handleStart(e.clientX);
  };

  // Touch Listeners
  const onTouchStart = (e) => {
    if (e.touches && e.touches[0]) {
      handleStart(e.touches[0].clientX);
    }
  };

  useEffect(() => {
    const onMouseMove = (e) => handleMove(e.clientX);
    const onMouseUp = () => handleEnd();
    const onTouchMove = (e) => {
      if (e.touches && e.touches[0]) {
        handleMove(e.touches[0].clientX);
      }
    };
    const onTouchEnd = () => handleEnd();

    if (isDragging) {
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('touchmove', onTouchMove);
      window.addEventListener('touchend', onTouchEnd);
      window.addEventListener('touchcancel', onTouchEnd);
    }

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isDragging, handleMove, handleEnd]);

  const thumbOffset = dragProgress * (maxDragRef.current || 0);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '56px',
        backgroundColor: isConfirmed ? 'rgba(239, 68, 68, 0.95)' : 'var(--bg-hover)',
        border: isConfirmed ? '2px solid #dc2626' : '2px dashed #f87171',
        borderRadius: '28px',
        overflow: 'hidden',
        userSelect: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '4px',
        boxSizing: 'border-box',
        boxShadow: isConfirmed 
          ? '0 0 20px rgba(239, 68, 68, 0.4)' 
          : 'inset 0 2px 6px rgba(0,0,0,0.06)',
        opacity: disabled ? 0.6 : 1,
        cursor: disabled ? 'not-allowed' : (isDragging ? 'grabbing' : 'pointer'),
        transition: isDragging ? 'none' : 'background-color 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease'
      }}
    >
      {/* Background Fill showing progress */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: `${dragProgress * 100}%`,
          backgroundColor: 'rgba(239, 68, 68, 0.25)',
          background: 'linear-gradient(90deg, rgba(239, 68, 68, 0.15) 0%, rgba(239, 68, 68, 0.45) 100%)',
          transition: isDragging ? 'none' : 'width 0.3s cubic-bezier(0.18, 0.89, 0.32, 1.28)',
          pointerEvents: 'none',
        }}
      />

      {/* Instructional Center Text */}
      <div
        style={{
          position: 'absolute',
          width: '100%',
          textAlign: 'center',
          fontSize: '0.88rem',
          fontWeight: '700',
          color: isConfirmed ? '#ffffff' : '#dc2626',
          letterSpacing: '0.3px',
          opacity: isConfirmed ? 1 : Math.max(0.15, 1 - dragProgress * 1.5),
          transition: isDragging ? 'none' : 'opacity 0.2s ease',
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          paddingLeft: '48px', // Space for thumb at start
          paddingRight: '16px'
        }}
      >
        {isLoading ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            <span>Mereset Data...</span>
          </>
        ) : isConfirmed ? (
          <>
            <Check size={18} strokeWidth={3} />
            <span>{successText}</span>
          </>
        ) : (
          <span>{text}</span>
        )}
      </div>

      {/* Draggable Knob / Thumb */}
      <div
        onMouseDown={onMouseDown}
        onTouchStart={onTouchStart}
        style={{
          position: 'absolute',
          left: '4px',
          top: '4px',
          bottom: '4px',
          width: '48px',
          height: '48px',
          transform: `translateX(${thumbOffset}px)`,
          transition: isDragging ? 'none' : 'transform 0.3s cubic-bezier(0.18, 0.89, 0.32, 1.28)',
          borderRadius: '50%',
          backgroundColor: isConfirmed ? '#ffffff' : '#dc2626',
          color: isConfirmed ? '#dc2626' : '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 3px 10px rgba(220, 38, 38, 0.35)',
          cursor: disabled ? 'not-allowed' : (isDragging ? 'grabbing' : 'grab'),
          zIndex: 2,
        }}
      >
        {isLoading ? (
          <Loader2 size={20} className="animate-spin" />
        ) : isConfirmed ? (
          <Check size={24} strokeWidth={3} />
        ) : (
          <ChevronsRight 
            size={22} 
            strokeWidth={2.5}
            style={{
              animation: isDragging ? 'none' : 'pulse 1.5s infinite',
            }} 
          />
        )}
      </div>
    </div>
  );
};

export default SlideToConfirm;
