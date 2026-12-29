// Tests the core connection and lists what the monitor needs. Read-only; prints no credentials.
import { loadConfig } from '../src/config/index.js';
import { createReadOnlyPool } from '../src/lib/read-only-mysql.js';
import { parseSseConnection } from '../src/lib/sse-connection.js';

const REQUIRED_COLUMNS = {
  tbl_area: ['area_id', 'area_name', 'is_active', 'sseconn'],
  tbl_transaksi: ['id', 'area_id', 'ent_waktu', 'pay_waktu', 'exit_waktu'],
  tbl_deteksi: ['area_id', 'gate_id', 'waktu', 'jenis', 'final_pengesahan'],
};
const TIME_COLUMNS = { tbl_transaksi: 'ent_waktu', tbl_deteksi: 'waktu' };

async function checkTable(db, table, columns) {
  const rows = await db.query(
    'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table],
  );
  const names = new Set(rows.map((row) => row.name));
  const missing = columns.filter((column) => !names.has(column));
  console.log(missing.length ? `KURANG  ${table}: ${missing.join(', ')}` : `OK      ${table}`);
  if (!TIME_COLUMNS[table] || missing.length) return;
  const indexes = await db.query(
    'SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND SEQ_IN_INDEX = 1',
    [table, TIME_COLUMNS[table]],
  );
  if (indexes.length === 0) {
    console.log(`CATATAN ${table}.${TIME_COLUMNS[table]} belum punya index, query bisa lambat`);
  }
}

async function listAreas(db, sseConfig) {
  const areas = await db.query(
    "SELECT area_id, area_name, sseconn FROM tbl_area WHERE is_active = 'T' ORDER BY area_id",
  );
  console.log(`\n${areas.length} area aktif:`);
  for (const area of areas) {
    const { host, port, db: access } = parseSseConnection(area.sseconn, sseConfig);
    const address = host ? `${host}:${port}` : 'IP belum diatur';
    console.log(
      `- ${area.area_id} ${area.area_name}: ${address}, akses DB ${access ? 'ada' : 'tidak ada'}`,
    );
  }
}

const config = loadConfig();
const db = createReadOnlyPool({ ...config.coreDb, connectionLimit: 1 });
try {
  await db.query('SELECT 1');
  console.log('OK      koneksi database core');
  for (const [table, columns] of Object.entries(REQUIRED_COLUMNS)) {
    await checkTable(db, table, columns);
  }
  await listAreas(db, config.sse);
} catch (error) {
  console.error(`GAGAL   ${error.code ?? error.message}`);
  process.exitCode = 1;
} finally {
  await db.close();
}
