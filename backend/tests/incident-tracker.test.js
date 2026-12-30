import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createHistoryRepository } from '../src/repositories/history.repository.js';
import { createIncidentTracker } from '../src/services/incident-tracker.js';

const build = (history = createHistoryRepository(':memory:')) => ({
  history,
  tracker: createIncidentTracker({ history, failureThreshold: 3 }),
});
const fail = (tracker, atMs, type = 'sse_down') =>
  tracker.record({ target: '01', type, detail: 'Koneksi ditolak', atMs });

test('opens an incident on the third failure, dated from the first', () => {
  const { tracker } = build();
  fail(tracker, 1000);
  fail(tracker, 2000);
  assert.equal(tracker.findOpen('01'), null);
  fail(tracker, 3000);
  assert.equal(tracker.findOpen('01').startedAt, 1000);
});

test('one good reading resets the count and closes the incident', () => {
  const { tracker, history } = build();
  fail(tracker, 1000);
  fail(tracker, 2000);
  tracker.record({ target: '01', type: null, atMs: 2500 });
  fail(tracker, 3000);
  assert.equal(tracker.findOpen('01'), null);
  fail(tracker, 4000);
  fail(tracker, 5000);
  tracker.record({ target: '01', type: null, atMs: 6000 });
  assert.equal(tracker.findOpen('01'), null);
  assert.equal(history.findIncidentsSince(0)[0].endedAt, 6000);
});

test('keeps one incident when its type changes, and survives a restart', () => {
  const { tracker, history } = build();
  for (const at of [1, 2, 3]) fail(tracker, at);
  fail(tracker, 4, 'unreachable');
  assert.equal(history.findIncidentsSince(0).length, 1);
  assert.equal(build(history).tracker.findOpen('01').type, 'unreachable');
});

test('every event says what it is about, also when the problem moves on', () => {
  const { tracker, history } = build();
  for (const at of [1, 2, 3]) fail(tracker, at);
  for (const at of [4, 5, 6]) fail(tracker, at, 'db_down');
  tracker.record({ target: '01', type: null, atMs: 7 });
  assert.deepEqual(
    history
      .findEvents('01', 10)
      .reverse()
      .map(({ category, text }) => [category, text.split(':')[0]]),
    [
      ['response', 'Gagal pertama'],
      ['response', 'Dipastikan'],
      ['response', 'SSE menjawab lagi'],
      ['database', 'Gagal pertama'],
      ['database', 'Dipastikan'],
      ['database', 'Kembali normal'],
    ],
  );
});

test('events of an older history file get a category once', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE events (
      id INTEGER PRIMARY KEY, target TEXT NOT NULL, at INTEGER NOT NULL, text TEXT NOT NULL);
    INSERT INTO events (target, at, text) VALUES
      ('01', 1, 'Gagal pertama: Ping dan port tidak menjawab'),
      ('02', 2, 'Gagal pertama: Database SSE berhenti, service masih menyala'),
      ('01', 3, 'Kembali normal'),
      ('02', 4, 'Kembali normal'),
      ('02', 5, 'Dipastikan: sync ke core berhenti, transaksi tetap tercatat'),
      ('02', 6, 'Ditandai sedang ditangani')`);
  old.close();
  createHistoryRepository(file).close();
  const history = createHistoryRepository(file);
  const read = (target) => history.findEvents(target, 10).map((event) => event.category);
  assert.deepEqual(read('01'), ['response', 'response']);
  assert.deepEqual(read('02'), [null, 'sync', 'database', 'database']);
  history.close();
});
