import { useEffect, useRef } from 'react';

/**
 * Custom hook untuk auto-refresh data secara berkala (SILENT / tanpa loading indicator).
 * - Pause otomatis saat tab browser tidak aktif (hemat server).
 * - Cleanup otomatis saat komponen unmount.
 * - Menerima fetchFn yang bisa menerima parameter `silent` (boolean).
 *   Jika fetchFn menerima parameter, auto-refresh akan memanggil fetchFn(true)
 *   agar fungsi fetch bisa SKIP setLoading(true).
 * 
 * @param {Function} fetchFn - Fungsi fetch. Jika menerima param (silent), panggil dgn true.
 * @param {number} intervalMs - Interval dalam milidetik (default: 15 detik)
 * @param {boolean} enabled - Aktifkan/nonaktifkan polling (default: true)
 */
const useAutoRefresh = (fetchFn, intervalMs = 15000, enabled = true) => {
  const savedFetchFn = useRef(fetchFn);

  // Selalu simpan referensi terbaru fetchFn tanpa trigger re-render
  useEffect(() => {
    savedFetchFn.current = fetchFn;
  }, [fetchFn]);

  useEffect(() => {
    if (!enabled) return;

    const tick = () => {
      // Hanya fetch jika tab aktif (tidak hidden)
      if (!document.hidden) {
        // Panggil dengan parameter silent=true agar skip loading indicator
        savedFetchFn.current(true);
      }
    };

    const id = setInterval(tick, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);
};

export default useAutoRefresh;
