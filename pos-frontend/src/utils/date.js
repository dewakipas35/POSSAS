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
 * Safely parse a `YYYY-MM-DD` date string into a local-timezone Date at 00:00:00
 * (avoiding `new Date("YYYY-MM-DD")` UTC parsing which shifts dates in non-UTC zones).
 */
export function parseLocalDate(ymd) {
  if (!ymd) return null;
  if (ymd instanceof Date) return Number.isNaN(ymd.getTime()) ? null : ymd;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd).trim());
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const d = new Date(ymd);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Convert an ISO / SQL datetime string to local `YYYY-MM-DDTHH:mm`
 * suitable for `<input type="datetime-local">`.
 */
export function toLocalDateTimeInputValue(value) {
  if (!value) return '';
  let d;
  if (value instanceof Date) {
    d = value;
  } else {
    const str = String(value).trim();
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (dateOnlyMatch) {
      d = new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]), 0, 0);
    } else {
      const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str) ? str.replace(' ', 'T') : str;
      d = new Date(normalized);
    }
  }
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
