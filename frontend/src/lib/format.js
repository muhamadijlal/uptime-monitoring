const TIME_ZONE = 'Asia/Jakarta';
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const WIB_OFFSET_MS = 7 * 3_600_000;
export const EMPTY = '–';

const createFormatter = (options) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: TIME_ZONE, hourCycle: 'h23', ...options });
const clockFormat = createFormatter({ hour: '2-digit', minute: '2-digit' });
const timeFormat = createFormatter({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dayFormat = createFormatter({ day: 'numeric', month: 'short' });
const headerFormat = createFormatter({ weekday: 'long', day: 'numeric', month: 'short' });
const numberFormat = new Intl.NumberFormat('id-ID');

// The Indonesian locale writes 14.32; the clock on site and in the logs uses 14:32.
const withColons = (text) => text.replaceAll('.', ':');

export const getDayStart = (at) =>
  Math.floor((at + WIB_OFFSET_MS) / DAY_MS) * DAY_MS - WIB_OFFSET_MS;
export const formatClock = (at) => withColons(clockFormat.format(at));
export const formatHeaderDate = (at) => `${headerFormat.format(at)}, ${formatClock(at)}`;
export const formatNumber = (value) => (value === null ? EMPTY : numberFormat.format(value));

/** Time today; with the date when the moment is on another day. */
export function formatMoment(at, { now = Date.now(), hasSeconds = true } = {}) {
  if (!at) return EMPTY;
  const time = withColons((hasSeconds ? timeFormat : clockFormat).format(at));
  return getDayStart(at) === getDayStart(now) ? time : `${dayFormat.format(at)} ${time}`;
}

export function formatDuration(durationMs) {
  const minutes = Math.floor(durationMs / MINUTE_MS);
  if (minutes < 1) return '< 1 mnt';
  if (minutes < 60) return `${minutes} mnt`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} j ${minutes % 60} mnt`;
  return `${Math.floor(hours / 24)} hr ${hours % 24} j`;
}
