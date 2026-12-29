import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildBarPath,
  buildLinePath,
  buildTicks,
  findOutages,
  getRange,
  groupBars,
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

test('rare readings stay connected when a longer pause is allowed', () => {
  const rows = [0, 1, 2, 3, 13, 23].map((minute) => ({ at: minute * MINUTE, dbMs: 5 }));
  const countLines = (options) =>
    buildLinePath(rows, { key: 'dbMs', range, minTop: 60, ...options }).match(/M/g).length;
  assert.equal(countLines({}), 3);
  assert.equal(countLines({ minSpacingMs: 25 * MINUTE }), 1);
});

test('empty data gives empty paths', () => {
  assert.equal(buildLinePath([], { key: 'ms', range, minTop: 60 }), '');
  assert.deepEqual(findOutages([], { key: 'ms', range }), []);
});

test('ticks fall on whole clock times', () => {
  assert.ok(buildTicks(getRange(3, 1_797_929_107_929)).every(({ at }) => at % (30 * MINUTE) === 0));
});

test('bars are wider in longer views and stay inside the chart', () => {
  const rows = [1, 2, 12, 70].map((minute) => ({ at: minute * MINUTE, total: 2 }));
  const totals = (hours) => groupBars(rows, { fromMs: 0, hours }).bars.map((bar) => bar.total);
  assert.deepEqual(totals(3), [4, 2, 2]);
  assert.deepEqual(totals(24), [6, 2]);
  const cut = { bars: [{ at: 55 * MINUTE, total: 3 }], sizeMs: 10 * MINUTE };
  assert.match(buildBarPath(cut, range), /H1000\.0V34Z$/);
  assert.equal(buildBarPath({ bars: [], sizeMs: MINUTE }, range), '');
});

test('times are shown in WIB with colons', () => {
  const now = Date.UTC(2026, 11, 22, 7, 32);
  assert.equal(formatClock(now), '14:32');
  assert.equal(formatMoment(now - 86_400_000, { now, hasSeconds: false }), '21 Des 14:32');
  assert.equal(formatDuration(97 * MINUTE), '1 j 37 mnt');
});
