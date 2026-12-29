import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCoreRepository } from '../src/repositories/core.repository.js';

test('notran counts unvalidated detections without a transaction per area', async () => {
  const calls = [];
  const core = createCoreRepository({
    query: async (sql, values) => {
      calls.push({ sql, values });
      return [{ area_id: '02', total: '3' }];
    },
  });
  const fromMs = Date.parse('2026-12-29T00:00:00+07:00');
  const nowMs = Date.parse('2026-12-29T14:00:00+07:00');

  assert.deepEqual(await core.findNotranCounts({ fromMs, nowMs }), [{ areaKey: '2', total: 3 }]);
  assert.match(
    calls[0].sql,
    /FROM tbl_deteksi\s+WHERE waktu >= \? AND waktu <= \? AND jenis > 1 AND gate_id MOD 2 = 0/,
  );
  assert.deepEqual(calls[0].values, ['2026-12-29 00:00:00', '2026-12-29 14:05:00']);
});
