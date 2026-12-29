export const VIEW_WIDTH = 1000;
export const VIEW_HEIGHT = 34;
const BASELINE = 31;
const PLOT_HEIGHT = 28;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const TICK_COUNTS = { 1: 6, 3: 6, 24: 8 };

const toX = (at, { fromMs, toMs }) => ((at - fromMs) / (toMs - fromMs)) * VIEW_WIDTH;
const toY = (value, top) => BASELINE - Math.min(value / top, 1) * PLOT_HEIGHT;

export const getRange = (hours, toMs) => ({ fromMs: toMs - hours * HOUR_MS, toMs, hours });

/** A pause much longer than the usual spacing means the monitor itself was not running. */
function getMaxSpacing(rows) {
  const spacings = rows.slice(1).map((row, index) => row.at - rows[index].at);
  const sorted = spacings.sort((a, b) => a - b);
  return Math.max((sorted[Math.floor(sorted.length / 2)] ?? 0) * 4, 3 * MINUTE_MS);
}

/**
 * Line path for `row[key]`. The line breaks where a value is missing, or after a pause that is
 * longer than both the usual spacing and `minSpacingMs`.
 */
export function buildLinePath(rows, { key, range, minTop, minSpacingMs = 0 }) {
  const visible = rows.filter((row) => row.at >= range.fromMs && row.at <= range.toMs);
  const top = Math.max(minTop, ...visible.map((row) => (row[key] ?? 0) * 1.15));
  const maxSpacing = Math.max(getMaxSpacing(visible), minSpacingMs);
  let path = '';
  let previousAt = null;
  for (const row of visible) {
    if (row[key] === null) {
      previousAt = null;
      continue;
    }
    const isConnected = previousAt !== null && row.at - previousAt <= maxSpacing;
    path += `${isConnected ? 'L' : 'M'}${toX(row.at, range).toFixed(1)} ${toY(row[key], top).toFixed(1)}`;
    previousAt = row.at;
  }
  return path;
}

/** Stretches of failed readings, as percentages of the chart width. */
export function findOutages(rows, { key, range }) {
  const outages = [];
  let startedAt = null;
  const close = (endedAt) => {
    if (startedAt === null) return;
    const left = Math.max(0, toX(startedAt, range) / 10);
    outages.push({
      left,
      width: Math.min(100, toX(endedAt, range) / 10) - left,
      durationMs: endedAt - startedAt,
      isOngoing: endedAt === range.toMs,
    });
    startedAt = null;
  };
  for (const row of rows) {
    if (row[key] === null) startedAt ??= row.at;
    else close(row.at);
  }
  close(range.toMs);
  return outages;
}

/** Ticks on whole clock times, as percentages. */
export function buildTicks({ fromMs, toMs, hours }) {
  const stepMs = (hours * HOUR_MS) / TICK_COUNTS[hours];
  const first = Math.ceil(fromMs / stepMs) * stepMs;
  const count = Math.max(0, Math.floor((toMs - first) / stepMs) + 1);
  return Array.from({ length: count }, (_, index) => {
    const at = first + index * stepMs;
    return { at, left: toX(at, { fromMs, toMs }) / 10 };
  });
}

/** @returns the row closest to `at`, or null when none lies within `maxDistanceMs`. */
export function findNearest(rows, at, maxDistanceMs) {
  let nearest = null;
  for (const row of rows) {
    if (!nearest || Math.abs(row.at - at) < Math.abs(nearest.at - at)) nearest = row;
  }
  return nearest && Math.abs(nearest.at - at) <= maxDistanceMs ? nearest : null;
}
