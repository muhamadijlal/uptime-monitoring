import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCoreRepository } from '../src/repositories/core.repository.js';

test('notran counts exits with status 4 or 5 per area', async () => {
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
  assert.match(calls[0].sql, /exit_waktu >= \? AND exit_waktu <= \? AND exit_status IN \(\?\)/);
  assert.deepEqual(calls[0].values, ['2026-12-29 00:00:00', '2026-12-29 14:05:00', [4, 5]]);
});
