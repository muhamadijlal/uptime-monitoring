import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS heartbeats (
    target TEXT NOT NULL, at INTEGER NOT NULL, ms INTEGER, db_ms INTEGER, pending INTEGER,
    PRIMARY KEY (target, at)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY, target TEXT NOT NULL, type TEXT NOT NULL,
    started_at INTEGER NOT NULL, ended_at INTEGER, handled_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_incidents_time ON incidents (started_at);
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY, target TEXT NOT NULL, at INTEGER NOT NULL, text TEXT NOT NULL,
    category TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_events_target ON events (target, at);
  CREATE TABLE IF NOT EXISTS areas (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, host TEXT, port INTEGER
  );`;

// Files from before events had a category: it is read from the text once. A recovery does not say
// what recovered, so it takes the category of the event before it.
const ADD_EVENT_CATEGORY = `
  BEGIN;
  ALTER TABLE events ADD COLUMN category TEXT;
  UPDATE events SET category = CASE
    WHEN text LIKE '%server core%' THEN 'core'
    WHEN text LIKE '%: database %' THEN 'database'
    WHEN text LIKE '%: sync ke core%' THEN 'sync'
    WHEN text LIKE 'Gagal pertama:%' OR text LIKE 'Dipastikan:%' OR text LIKE 'Berubah:%'
      OR text = 'SSE menjawab lagi' THEN 'response'
  END;
  UPDATE events SET category = (
    SELECT before.category FROM events AS before
    WHERE before.target = events.target AND before.id < events.id AND before.category IS NOT NULL
    ORDER BY before.id DESC LIMIT 1
  ) WHERE text = 'Kembali normal';
  COMMIT;`;

function migrate(db) {
  const columns = db.prepare('PRAGMA table_info(events)').all();
  if (!columns.some(({ name }) => name === 'category')) db.exec(ADD_EVENT_CATEGORY);
}

const INCIDENT_COLUMNS = 'id, target, type, started_at AS startedAt, ended_at AS endedAt';

function prepareStatements(db) {
  return {
    addHeartbeat: db.prepare('INSERT OR REPLACE INTO heartbeats VALUES (?, ?, ?, ?, ?)'),
    heartbeats: db.prepare(
      'SELECT at, ms, db_ms AS dbMs, pending FROM heartbeats WHERE target = ? AND at >= ? ORDER BY at',
    ),
    hasDbReading: db.prepare(
      'SELECT 1 FROM heartbeats WHERE target = ? AND db_ms IS NOT NULL LIMIT 1',
    ),
    openIncident: db.prepare('INSERT INTO incidents (target, type, started_at) VALUES (?, ?, ?)'),
    changeType: db.prepare('UPDATE incidents SET type = ? WHERE id = ?'),
    closeIncident: db.prepare('UPDATE incidents SET ended_at = ? WHERE id = ?'),
    incident: db.prepare(`SELECT ${INCIDENT_COLUMNS} FROM incidents WHERE id = ?`),
    openIncidents: db.prepare(`SELECT ${INCIDENT_COLUMNS} FROM incidents WHERE ended_at IS NULL`),
    incidentsSince: db.prepare(
      `SELECT ${INCIDENT_COLUMNS} FROM incidents
       WHERE ended_at IS NULL OR ended_at >= ? ORDER BY ended_at IS NOT NULL, started_at DESC`,
    ),
    addEvent: db.prepare('INSERT INTO events (target, at, category, text) VALUES (?, ?, ?, ?)'),
    events: db.prepare(
      'SELECT at, category, text FROM events WHERE target = ? ORDER BY at DESC, id DESC LIMIT ?',
    ),
    addArea: db.prepare('INSERT INTO areas VALUES (?, ?, ?, ?)'),
    areas: db.prepare('SELECT id, name, host, port FROM areas ORDER BY rowid'),
  };
}

/** Stores heartbeats, incidents and events in a local SQLite file. db_core is never written. */
export function createHistoryRepository(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  const sql = prepareStatements(db);
  return {
    addHeartbeat: ({ target, at, ms, dbMs = null, pending = null }) =>
      sql.addHeartbeat.run(target, at, ms, dbMs, pending),
    findHeartbeats: (target, fromMs) => sql.heartbeats.all(target, fromMs),
    hasDbReading: (target) => sql.hasDbReading.get(target) !== undefined,
    openIncident: ({ target, type, startedAt }) =>
      Number(sql.openIncident.run(target, type, startedAt).lastInsertRowid),
    changeIncidentType: (id, type) => sql.changeType.run(type, id),
    closeIncident: (id, endedAt) => sql.closeIncident.run(endedAt, id),
    findIncident: (id) => sql.incident.get(id) ?? null,
    findOpenIncidents: () => sql.openIncidents.all(),
    findIncidentsSince: (fromMs) => sql.incidentsSince.all(fromMs),
    addEvent: ({ target, at, category, text }) => sql.addEvent.run(target, at, category, text),
    findEvents: (target, limit) => sql.events.all(target, limit),
    /** Remembers names and addresses (no credentials) for when core cannot be read at startup. */
    replaceAreas(areas) {
      db.exec('BEGIN');
      db.exec('DELETE FROM areas');
      for (const area of areas) sql.addArea.run(area.id, area.name, area.host, area.port);
      db.exec('COMMIT');
    },
    findAreas: () => sql.areas.all(),
    deleteBefore(cutoffMs) {
      db.prepare('DELETE FROM heartbeats WHERE at < ?').run(cutoffMs);
      db.prepare('DELETE FROM events WHERE at < ?').run(cutoffMs);
      db.prepare('DELETE FROM incidents WHERE ended_at < ?').run(cutoffMs);
    },
    close: () => db.close(),
  };
}
