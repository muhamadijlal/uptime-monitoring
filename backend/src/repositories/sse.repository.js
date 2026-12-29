import { performance } from 'node:perf_hooks';
import { createReadOnlyPool } from '../lib/read-only-mysql.js';
import { fromWibDateTime, toWibDateTime } from '../lib/wib-time.js';

const RECENT_LIMIT = 7;
const CLOCK_TOLERANCE_MS = 5 * 60_000;

async function withSseDb(access, timeoutMs, run) {
  const db = createReadOnlyPool({ ...access, connectionLimit: 1, connectTimeoutMs: timeoutMs });
  try {
    return await run(db);
  } finally {
    await db.close();
  }
}

const findRecent = async (db) => {
  const rows = await db.query('SELECT id, ent_waktu FROM tbl_transaksi ORDER BY id DESC LIMIT ?', [
    RECENT_LIMIT,
  ]);
  return rows.map((row) => ({ id: row.id, at: fromWibDateTime(row.ent_waktu) }));
};

const findPending = async (db, coreLastEntryAt, nowMs) => {
  const [row] = await db.query(
    `SELECT COUNT(*) AS total, MIN(ent_waktu) AS oldest FROM tbl_transaksi
     WHERE ent_waktu > ? AND ent_waktu <= ?`,
    [toWibDateTime(coreLastEntryAt), toWibDateTime(nowMs + CLOCK_TOLERANCE_MS)],
  );
  return { total: Number(row.total), oldestAt: fromWibDateTime(row.oldest) };
};

/**
 * Reads one SSE database. `coreLastEntryAt` is the newest entry of this area in core;
 * everything newer in the SSE has not reached core yet.
 */
export function readSseDatabase({ access, timeoutMs, coreLastEntryAt, nowMs }) {
  const startedAt = performance.now();
  return withSseDb(access, timeoutMs, async (db) => {
    const recent = await findRecent(db);
    const ms = Math.max(1, Math.round(performance.now() - startedAt));
    const pending = coreLastEntryAt === null ? null : await findPending(db, coreLastEntryAt, nowMs);
    return { ms, recent, pending };
  });
}
