import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRows } from '../src/repositories/sse.repository.js';

const nowMs = Date.parse('2026-12-29T15:00:00+07:00');
const coreLastEntryAt = Date.parse('2026-12-29T14:50:00+07:00');

/** Answers the newest rows first, then the count. */
function createDb({ newest, count }) {
  const queries = [];
  const query = async (sql) => {
    queries.push(sql);
    if (queries.length === 1) return [{ id: 1, ent_waktu: newest }];
    return count();
  };
  return { queries, query };
}

test('the slow count is skipped when the newest rows are in core', async () => {
  const db = createDb({ newest: '2026-12-29 14:50:00' });
  const { pending } = await readRows(db, { coreLastEntryAt, nowMs });
  assert.deepEqual(pending, { total: 0, oldestAt: null });
  assert.equal(db.queries.length, 1);
});

test('newer rows are counted, and a failed count is not a dead database', async () => {
  const newest = '2026-12-29 14:55:00';
  const counted = createDb({ newest, count: async () => [{ total: '2', oldest: newest }] });
  assert.equal((await readRows(counted, { coreLastEntryAt, nowMs })).pending.total, 2);

  const slow = createDb({ newest, count: () => Promise.reject(new Error('timeout')) });
  const reading = await readRows(slow, { coreLastEntryAt, nowMs });
  assert.equal(reading.pending, null);
  assert.equal(reading.recent.length, 1);
});
