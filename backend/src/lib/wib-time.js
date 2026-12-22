// tbl_transaksi stores DATETIME in WIB without a zone, so conversions are explicit here
// and never depend on the timezone of the machine that runs the monitor.
const WIB_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

/** @returns {string} 'YYYY-MM-DD HH:mm:ss' in WIB. */
export const toWibDateTime = (timestampMs) =>
  new Date(timestampMs + WIB_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ');

/** @returns {number|null} epoch ms, or null for empty and zero dates. */
export function fromWibDateTime(text) {
  if (!text) return null;
  const timestampMs = Date.parse(`${String(text).slice(0, 19).replace(' ', 'T')}Z`);
  return Number.isNaN(timestampMs) ? null : timestampMs - WIB_OFFSET_MS;
}

/** @returns {number} epoch ms of 00:00 WIB on the day of the given moment. */
export const getWibDayStart = (timestampMs) =>
  Math.floor((timestampMs + WIB_OFFSET_MS) / DAY_MS) * DAY_MS - WIB_OFFSET_MS;
