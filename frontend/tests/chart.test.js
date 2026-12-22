import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildLinePath,
  buildTicks,
  findOutages,
  getRange,
  groupEntries,
} from '../src/lib/chart.js';
import { formatClock, formatDuration, formatMoment } from '../src/lib/format.js';

const MINUTE = 60_000;
const range = getRange(1, 60 * MINUTE);

test('a failed reading breaks the line and becomes an outage', () => {
  const rows = [10, null, null, 12].map((ms, index) => ({ at: index * 15 * MINUTE, ms }));
  const path = buildLinePath(rows, { key: 'ms', range, minTop: 60 });
  assert.equal(path.match(/M/g).length, 2);
  const [outage] = findOutages(rows, { key: 'ms', range });
  assert.deepEqual([outage.left, outage.width, outage.isOngoing], [25, 50, false]);
});

test('an outage without recovery runs until now', () => {
  const rows = [
    { at: 0, ms: 5 },
    { at: 30 * MINUTE, ms: null },
  ];
  assert.equal(findOutages(rows, { key: 'ms', range })[0].isOngoing, true);
});

test('empty data gives empty paths', () => {
  assert.equal(buildLinePath([], { key: 'ms', range, minTop: 60 }), '');
  assert.deepEqual(findOutages([], { key: 'ms', range }), []);
});

test('ticks fall on whole clock times', () => {
  assert.ok(buildTicks(getRange(3, 1_797_929_107_929)).every(({ at }) => at % (30 * MINUTE) === 0));
});

test('entries are grouped per 10 minutes in the 24-hour view', () => {
  const entries = [1, 2, 12].map((minute) => ({ at: minute * MINUTE, total: 2 }));
  assert.deepEqual(
    groupEntries(entries, { fromMs: 0, hours: 24 }).bars.map((bar) => bar.total),
    [4, 2],
  );
});

test('times are shown in WIB with colons', () => {
  const now = Date.UTC(2026, 11, 22, 7, 32);
  assert.equal(formatClock(now), '14:32');
  assert.equal(formatMoment(now - 86_400_000, { now, hasSeconds: false }), '21 Des 14:32');
  assert.equal(formatDuration(97 * MINUTE), '1 j 37 mnt');
});
