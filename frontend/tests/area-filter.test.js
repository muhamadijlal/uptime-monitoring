import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countByStatus, filterAreas, paginate } from '../src/lib/area-filter.js';

const area = (id, name, kind, address = null) => ({ id, name, address, status: { kind } });
const AREAS = [
  area('01', 'PT Jasa Marga', 'ok', '173.16.11.244:80'),
  area('02', 'Travoy Hub TMII', 'warn', '173.16.13.11:80'),
  area('03', 'Universitas Parahyangan', 'bad'),
  area('10', 'Pelabuhan Gilimanuk', 'unknown'),
];

test('filters by name, area number and address', () => {
  const ids = (query) => filterAreas(AREAS, { query, status: 'all' }).map((item) => item.id);
  assert.deepEqual(ids('marga'), ['01']);
  assert.deepEqual(ids('#03'), ['03']);
  assert.deepEqual(ids('10'), ['10']);
  assert.deepEqual(ids('173.16.13'), ['02']);
  assert.deepEqual(ids('  '), ['01', '02', '03', '10']);
  assert.deepEqual(ids('tidak ada'), []);
});

test('late sync counts as active and the filters combine', () => {
  assert.deepEqual(countByStatus(AREAS), { all: 4, ok: 2, bad: 1, unknown: 1 });
  const ids = filterAreas(AREAS, { query: 'travoy', status: 'ok' }).map((item) => item.id);
  assert.deepEqual(ids, ['02']);
  assert.deepEqual(filterAreas(AREAS, { query: 'travoy', status: 'bad' }), []);
});

test('paginate keeps the page inside the range', () => {
  const items = Array.from({ length: 25 }, (_, index) => index);
  assert.deepEqual(paginate(items, 3, 12), {
    items: [24],
    page: 3,
    pageCount: 3,
    from: 25,
    to: 25,
    total: 25,
  });
  assert.equal(paginate(items, 9, 12).page, 3);
  assert.equal(paginate(items, 0, 12).page, 1);
  assert.deepEqual(paginate([], 1, 12), {
    items: [],
    page: 1,
    pageCount: 1,
    from: 0,
    to: 0,
    total: 0,
  });
});
