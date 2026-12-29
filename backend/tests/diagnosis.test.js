import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagnoseArea, isMassOutage, summarizeSync } from '../src/services/diagnosis.service.js';

const MINUTE = 60_000;
const limits = { nowMs: 100 * MINUTE, syncLateMs: 10 * MINUTE };
const probe = (result) => ({ result });
const okDb = (oldestAt = null) => ({ state: 'ok', pending: { total: oldestAt ? 5 : 0, oldestAt } });
const diagnose = (reading) =>
  diagnoseArea(
    { probe: probe('ok'), database: okDb(), wasDbReadable: true, openType: null, ...reading },
    limits,
  );

test('tells an unreachable IP apart from a dead or faulty SSE', () => {
  assert.equal(diagnose({ probe: probe('unreachable') }), 'unreachable');
  assert.equal(diagnose({ probe: probe('down') }), 'sse_down');
  assert.equal(diagnose({ probe: probe('error') }), 'sse_error');
  assert.equal(diagnose({}), null);
});

test('reports a dead database only when it was readable before', () => {
  const database = { state: 'failed', pending: null };
  assert.equal(diagnose({ database }), 'db_down');
  assert.equal(diagnose({ database, wasDbReadable: false }), null);
});

test('reports late sync only after the allowed delay', () => {
  assert.equal(diagnose({ database: okDb(95 * MINUTE) }), null);
  assert.equal(diagnose({ database: okDb(80 * MINUTE) }), 'sync_late');
});

test('keeps an open sync incident while the pending count is unknown', () => {
  const database = { state: 'ok', pending: null };
  assert.equal(diagnose({ database, openType: 'sync_late' }), 'sync_late');
  assert.equal(diagnose({ database, openType: 'sse_down' }), null);
});

test('detects a mass outage from three areas and at least half', () => {
  const down = 'unreachable';
  assert.equal(isMassOutage([down, down, down, undefined]), true);
  assert.equal(isMassOutage([down, down]), false);
  assert.equal(isMassOutage([down, down, down, ...Array(9).fill(undefined)]), false);
});

test('summarizes sync over readable areas', () => {
  const late = { pending: { oldestAt: 10 * MINUTE } };
  const fine = { pending: { oldestAt: null } };
  assert.equal(summarizeSync([{ pending: null }], limits), 'unknown');
  assert.equal(summarizeSync([fine, fine], limits), 'ok');
  assert.equal(summarizeSync([fine, late], limits), 'late');
  assert.equal(summarizeSync([late, late], limits), 'stopped');
  assert.equal(summarizeSync([fine, fine], { ...limits, service: 'stopped' }), 'stopped');
  assert.equal(summarizeSync([fine, late], { ...limits, service: 'running' }), 'late');
  assert.equal(summarizeSync([], { ...limits, service: 'running' }), 'ok');
});
