export const STATUS_FILTERS = [
  { value: 'all', label: 'Semua' },
  { value: 'ok', label: 'Aktif' },
  { value: 'bad', label: 'Nonaktif' },
  { value: 'unknown', label: 'Belum terbaca' },
];

/** Page numbers to show: first, last and the neighbours of the current page, with 'gap' between. */
export function pageNumbers(page, pageCount) {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const numbers = [...wanted].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  return numbers.flatMap((n, i) => (i > 0 && n - numbers[i - 1] > 1 ? ['gap', n] : [n]));
}

export const PAGE_SIZES = [12, 24, 48];

// An area with late sync still serves vehicles, so it counts as active (see toHeadline).
const toFilterKind = (area) => (area.status.kind === 'warn' ? 'ok' : area.status.kind);

/** Counts per status filter, so each choice can show how many areas it holds. */
export function countByStatus(areas) {
  const counts = { all: areas.length, ok: 0, bad: 0, unknown: 0 };
  for (const area of areas) counts[toFilterKind(area)] += 1;
  return counts;
}

/** Matches the name, the area number ("01" or "#01") and the address. */
export function filterAreas(areas, { query, status }) {
  const needle = query.trim().toLowerCase().replace(/^#/, '');
  return areas.filter((area) => {
    if (status !== 'all' && toFilterKind(area) !== status) return false;
    if (needle === '') return true;
    return [area.name, area.id, area.address ?? ''].some((text) =>
      text.toLowerCase().includes(needle),
    );
  });
}

/** `page` is 1-based and is held inside the real range, so a shrinking list never shows nothing. */
export function paginate(items, page, pageSize) {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const from = (current - 1) * pageSize;
  return {
    items: items.slice(from, from + pageSize),
    page: current,
    pageCount,
    from: items.length === 0 ? 0 : from + 1,
    to: Math.min(from + pageSize, items.length),
    total: items.length,
  };
}
