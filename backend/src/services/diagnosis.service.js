/** What an event is about. The names match the titles on the SSE page. */
export const EVENT_CATEGORIES = {
  response: 'Respons SSE',
  database: 'Koneksi database',
  sync: 'Sync ke core',
  core: 'Server core',
};

/** Everything the UI says about a problem lives here, so wording and rules stay in one place. */
export const INCIDENTS = {
  unreachable: {
    category: 'response',
    kind: 'bad',
    label: 'Tidak terjangkau',
    icon: 'network',
    cause: 'Listrik server atau jaringan area putus',
    head: 'IP tidak bisa dijangkau',
    why: 'Ping dan port SSE sama-sama tidak menjawab, jadi masalahnya di server atau jaringan, bukan hanya di service SSE.',
    steps: [
      'Hubungi petugas area, pastikan server menyala.',
      'Cek switch, kabel, dan VPN atau jaringan ke area.',
      'Setelah jaringan kembali, tekan Cek ulang.',
    ],
  },
  sse_down: {
    category: 'response',
    kind: 'bad',
    label: 'Mati',
    icon: 'server',
    cause: 'Service SSE berhenti, server masih menyala',
    head: 'Service SSE berhenti',
    why: 'Server masih menjawab di jaringan, tapi port SSE tidak menerima koneksi.',
    steps: [
      'Masuk ke server area.',
      'Cek web server (Apache atau Nginx) dan PHP, lalu jalankan ulang.',
      'Buka /?m=ping di browser server, pastikan status 0.',
    ],
  },
  sse_error: {
    category: 'response',
    kind: 'bad',
    label: 'Error',
    icon: 'server',
    cause: 'SSE menjawab, tapi jawabannya error',
    head: 'SSE menjawab dengan error',
    why: 'Port SSE terbuka, tapi m=ping tidak membalas status 0.',
    steps: [
      'Buka /?m=ping di browser, lihat pesan errornya.',
      'Cek log error PHP dan web server.',
      'Pastikan IP dan port di data area mengarah ke jmparking-core.',
    ],
  },
  db_down: {
    category: 'database',
    kind: 'bad',
    label: 'DB mati',
    icon: 'database',
    cause: 'Database SSE berhenti, service masih menyala',
    head: 'Database SSE tidak bisa dibaca',
    why: 'm=ping masih menjawab, tapi database yang sebelumnya bisa dibaca sekarang gagal.',
    steps: [
      'Masuk ke server area, cek service MySQL atau MariaDB.',
      'Cek sisa disk, database sering berhenti karena disk penuh.',
      'Jalankan ulang database, lalu tekan Cek ulang.',
    ],
  },
  sync_late: {
    category: 'sync',
    kind: 'warn',
    label: 'Sync mati',
    icon: 'sync',
    cause: 'Sync ke core berhenti, transaksi tetap tercatat',
    head: 'Sync ke core berhenti',
    why: 'SSE dan databasenya normal, tapi transaksi baru belum sampai di core.',
    steps: [
      'Cek service JMParking Sync di server area, jalankan ulang bila berhenti.',
      'Lihat log sync, cari error koneksi ke core.',
      'Pantau angka belum sync sampai kembali 0.',
    ],
  },
  core_down: {
    category: 'core',
    kind: 'bad',
    label: 'Mati',
    icon: 'server',
    cause: 'Server core tidak bisa dijangkau',
    head: 'Server core tidak bisa dijangkau',
    why: 'Port database core tidak menjawab dari server monitor.',
    steps: ['Cek server core.', 'Cek jaringan dari server monitor ke core.'],
  },
  core_db_down: {
    category: 'database',
    kind: 'bad',
    label: 'DB mati',
    icon: 'database',
    cause: 'Database core tidak bisa dibaca',
    head: 'Database core tidak bisa dibaca',
    why: 'Server core menyala, tapi database menolak atau gagal menjawab.',
    steps: ['Cek service database di server core.', 'Cek akun dan izin akses di .env monitor.'],
  },
};

/** Replaces the text of `sync_late` while the backlog is shrinking. */
export const CATCHING_UP = {
  label: 'Sedang sync',
  head: 'Sync sedang mengejar',
  why: 'Transaksi yang tertunda sedang dikirim ke core dan jumlahnya terus berkurang.',
  steps: ['Tunggu sampai angka belum sync kembali 0.', 'Tidak perlu menjalankan ulang sync.'],
};

const PROBE_INCIDENTS = { unreachable: 'unreachable', down: 'sse_down', error: 'sse_error' };
// These can only be ruled out by reading the SSE database.
const NEEDS_DB_READING = new Set(['db_down', 'sync_late']);
const MASS_OUTAGE_MIN_AREAS = 3;

export const isDbProblem = (type) => NEEDS_DB_READING.has(type);

export const isBacklogLate = (pending, { nowMs, syncLateMs }) =>
  Boolean(pending?.oldestAt) && nowMs - pending.oldestAt > syncLateMs;

/**
 * Compares two readings of one area to see whether a late backlog is shrinking.
 * @param {{at: number, pending: object|null}|null} previous
 * @param {{at: number, pending: object|null}} current
 * @returns {{etaMs: number}|null} time left at the current speed, or null when it is not shrinking.
 */
export function measureCatchUp(previous, current, { syncLateMs }) {
  if (!isBacklogLate(current.pending, { nowMs: current.at, syncLateMs })) return null;
  const sent = (previous?.pending?.total ?? 0) - current.pending.total;
  if (sent <= 0) return null;
  return { etaMs: Math.round((current.pending.total / sent) * (current.at - previous.at)) };
}

/**
 * Picks the most serious problem of one area, or null when it is healthy.
 * @param {object} reading `{ probe, database, wasDbReadable, openType, suspectedType, catchUp }`
 * @returns {string|null|undefined} undefined: a suspected database problem that this reading can
 * neither confirm nor rule out, so it must not touch the failure count.
 */
export function diagnoseArea(
  { probe, database, wasDbReadable, openType, suspectedType = openType, catchUp = null },
  { nowMs, syncLateMs },
) {
  if (probe.result !== 'ok') return PROBE_INCIDENTS[probe.result];
  if (database.state === 'failed' && wasDbReadable) return 'db_down';
  if (isBacklogLate(database.pending, { nowMs, syncLateMs })) {
    // A shrinking backlog is no new problem, but an open one ends only when it is gone.
    return catchUp && openType !== 'sync_late' ? null : 'sync_late';
  }
  const isStillUnknown = database.state !== 'ok' || database.pending === null;
  if (!isStillUnknown) return null;
  if (isDbProblem(openType)) return openType;
  return isDbProblem(suspectedType) ? undefined : null;
}

/** Many areas unreachable at once points at the monitor's own network rather than at the areas. */
export function isMassOutage(areaTypes) {
  const total = areaTypes.filter((type) => type === 'unreachable').length;
  return total >= MASS_OUTAGE_MIN_AREAS && total * 2 >= areaTypes.length;
}

/**
 * The service itself decides when systemd can tell that it stopped: without new transactions a
 * dead sync leaves no backlog. The backlog still tells whether a running sync does its work.
 * @returns {'ok'|'late'|'stopped'|'unknown'} state of JMParking Sync over all readable areas.
 */
export function summarizeSync(areas, { nowMs, syncLateMs, service = 'unknown' }) {
  if (service === 'stopped') return 'stopped';
  const readable = areas.filter((area) => area.pending !== null && area.pending !== undefined);
  if (readable.length === 0) return service === 'running' ? 'ok' : 'unknown';
  const late = readable.filter(({ pending }) => isBacklogLate(pending, { nowMs, syncLateMs }));
  if (late.length === 0) return 'ok';
  return late.length === readable.length && late.length > 1 ? 'stopped' : 'late';
}
