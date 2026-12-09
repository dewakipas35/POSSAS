/**
 * Date & time helpers using the browser's local timezone (e.g. WIB / UTC+7)
 * so dates never shift backwards by 1 day between 00:00 and 06:59 local time.
 */

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Format a Date object (default: now) as local `YYYY-MM-DD`.
 */
export function formatLocalDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Alias for formatLocalDate — returns local `YYYY-MM-DD`.
 */
export function getLocalDateString(date = new Date()) {
  return formatLocalDate(date);
}

/**
 * Local `YYYY-MM-DD` for today.
 */
export function getLocalToday() {
  return formatLocalDate(new Date());
}

/**
 * First day of the current local month as `YYYY-MM-DD`.
 */
export function getLocalFirstDayOfMonth(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return formatLocalDate(new Date(d.getFullYear(), d.getMonth(), 1));
}

/**
 * Last day of the current local month as `YYYY-MM-DD`.
 */
export function getLocalLastDayOfMonth(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return formatLocalDate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

/**
 * Convert an ISO / SQL datetime string to local `YYYY-MM-DDTHH:mm`
 * suitable for `<input type="datetime-local">`.
 */
export function toLocalDateTimeInputValue(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
