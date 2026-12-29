import { fromWibDateTime, toWibDateTime } from '../lib/wib-time.js';

// Rows with a wrong clock (future time) would otherwise hide every newer transaction.
const CLOCK_TOLERANCE_MS = 5 * 60_000;
const LOOKBACK_MS = 7 * 86_400_000;

/** area_id is '01' in tbl_area but can be stored as 1 elsewhere. */
export const toAreaKey = (areaId) => {
  const text = String(areaId).trim();
  return /^\d+$/.test(text) ? String(Number(text)) : text;
};
const toIdVariants = (areaId) => [...new Set([String(areaId), toAreaKey(areaId)])];

/** Read-only access to db_core. */
export function createCoreRepository(db) {
  return {
    ping: () => db.query('SELECT 1'),

    findActiveAreas: () =>
      db.query(
        "SELECT area_id, area_name, sseconn FROM tbl_area WHERE is_active = 'T' ORDER BY area_id",
      ),

    async findTransactionStats({ fromMs, nowMs }) {
      const rows = await db.query(
        `SELECT area_id, COUNT(*) AS total, MAX(ent_waktu) AS last_entry,
          MAX(GREATEST(ent_waktu, COALESCE(pay_waktu, ent_waktu), COALESCE(exit_waktu, ent_waktu))) AS last_activity
         FROM tbl_transaksi WHERE ent_waktu >= ? AND ent_waktu <= ? GROUP BY area_id`,
        [toWibDateTime(fromMs), toWibDateTime(nowMs + CLOCK_TOLERANCE_MS)],
      );
      return rows.map((row) => ({
        areaKey: toAreaKey(row.area_id),
        total: Number(row.total),
        lastEntryAt: fromWibDateTime(row.last_entry),
        lastActivityAt: fromWibDateTime(row.last_activity),
      }));
    },

    /**
     * Detections at exit gates (even gate ids) without a transaction that are not validated yet.
     * Same rule as the view vValidasi, without its joins, which only add columns.
     */
    async findNotranCounts({ fromMs, nowMs }) {
      const rows = await db.query(
        `SELECT area_id, COUNT(*) AS total FROM tbl_deteksi
         WHERE waktu >= ? AND waktu <= ? AND jenis > 1 AND gate_id MOD 2 = 0
           AND (final_pengesahan = 0 OR final_pengesahan IS NULL) GROUP BY area_id`,
        [toWibDateTime(fromMs), toWibDateTime(nowMs + CLOCK_TOLERANCE_MS)],
      );
      return rows.map((row) => ({ areaKey: toAreaKey(row.area_id), total: Number(row.total) }));
    },

    /** Used only for areas without a transaction today. */
    async findLastEntryAt(areaId, nowMs) {
      const [row] = await db.query(
        `SELECT MAX(ent_waktu) AS last_entry FROM tbl_transaksi
         WHERE area_id IN (?) AND ent_waktu >= ? AND ent_waktu <= ?`,
        [
          toIdVariants(areaId),
          toWibDateTime(nowMs - LOOKBACK_MS),
          toWibDateTime(nowMs + CLOCK_TOLERANCE_MS),
        ],
      );
      return fromWibDateTime(row?.last_entry);
    },

    async findRecentTransactions({ areaId = null, fromMs, nowMs, limit }) {
      const areaFilter = areaId === null ? '' : 'AND area_id IN (?)';
      const rows = await db.query(
        `SELECT id, area_id, ent_waktu FROM tbl_transaksi
         WHERE ent_waktu >= ? AND ent_waktu <= ? ${areaFilter} ORDER BY ent_waktu DESC LIMIT ?`,
        [
          toWibDateTime(fromMs),
          toWibDateTime(nowMs + CLOCK_TOLERANCE_MS),
          ...(areaId === null ? [] : [toIdVariants(areaId)]),
          limit,
        ],
      );
      return rows.map((row) => ({
        id: row.id,
        areaKey: toAreaKey(row.area_id),
        at: fromWibDateTime(row.ent_waktu),
      }));
    },

    /** Vehicles that entered and left one area, per minute. */
    async findTrafficPerMinute({ areaId, fromMs, nowMs }) {
      const countPerMinute = async (column) => {
        const rows = await db.query(
          `SELECT DATE_FORMAT(${column}, '%Y-%m-%d %H:%i:00') AS minute, COUNT(*) AS total
           FROM tbl_transaksi WHERE area_id IN (?) AND ${column} >= ? AND ${column} <= ? GROUP BY minute`,
          [toIdVariants(areaId), toWibDateTime(fromMs), toWibDateTime(nowMs)],
        );
        return rows.map((row) => ({ at: fromWibDateTime(row.minute), total: Number(row.total) }));
      };
      const [entries, exits] = await Promise.all([
        countPerMinute('ent_waktu'),
        countPerMinute('exit_waktu'),
      ]);
      return { entries, exits };
    },
  };
}
