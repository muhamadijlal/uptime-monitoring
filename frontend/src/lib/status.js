import { formatDuration } from './format.js';

export const FILL = {
  ok: 'bg-ok text-ok-ink',
  unknown: '',
  bad: 'bg-bad text-bad-ink',
  warn: 'bg-warn text-warn-ink',
};

export const OUTLINED = {
  ...FILL,
  unknown: 'text-mute shadow-[inset_0_0_0_1px_var(--line)]',
};

/** JMParking Sync is one service for all areas; the Core and SSE menus show the same status. */
export const SYNC_SERVICE = {
  ok: { kind: 'ok', label: 'Aktif' },
  late: { kind: 'warn', label: 'Sebagian terlambat' },
  stopped: { kind: 'bad', label: 'Mati' },
  unknown: { kind: 'unknown', label: 'Tidak terbaca' },
};

/** Red states show how long they last; it is the first thing an operator asks. */
export const describeStatus = (status, now) =>
  status.kind === 'bad' ? `${status.label} ${formatDuration(now - status.since)}` : status.label;
