import { createPortal } from 'react-dom';

/**
 * Merender modal langsung ke document.body agar 100% terbebas dari
 * stacking context / overflow: hidden milik layout parent.
 */
export default function ModalPortal({ children }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
