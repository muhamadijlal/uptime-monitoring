import assert from 'node:assert/strict';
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
