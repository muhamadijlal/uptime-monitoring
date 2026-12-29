import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { parseConfig } from '../src/config/index.js';
import { createContainer } from '../src/container.js';
import { createHistoryRepository } from '../src/repositories/history.repository.js';

const SECRET = 'jangan-bocor';
const logger = { info() {}, warn() {}, error() {} };
const config = parseConfig({ CORE_DB_HOST: 'core', CORE_DB_NAME: 'db', CORE_DB_USER: 'u' });
const encode = (ipsse) =>
  Buffer.from(JSON.stringify({ ipsse, dbsse: 'd', usersse: 'u', passsse: SECRET })).toString(
    'base64',
  );
const now = Date.now();

const core = {
  ping: async () => [],
  findActiveAreas: async () => [
    { area_id: '01', area_name: 'Kantor Pusat', sseconn: encode('10.0.0.1') },
    { area_id: '02', area_name: 'JMTC', sseconn: encode('10.0.0.2') },
    { area_id: '03', area_name: 'Tanpa IP', sseconn: encode('') },
  ],
  findTransactionStats: async () => [
    { areaKey: '1', total: 5, lastEntryAt: now - 1000, lastActivityAt: now - 500 },
  ],
  findNotranCounts: async () => [{ areaKey: '1', total: 2 }],
  findLastEntryAt: async () => null,
  findRecentTransactions: async () => [{ id: 9, areaKey: '1', at: now - 1000 }],
  findEntriesPerMinute: async () => [],
};
const probes = {
  probeTcp: async () => ({ isHostUp: true, ms: 3, code: null }),
  probeSse: async ({ host }) =>
    host === '10.0.0.2'
      ? { result: 'down', ms: null, detail: 'Koneksi ditolak' }
      : { result: 'ok', ms: 12, detail: 'OK' },
  readSseDatabase: async () => ({
    ms: 4,
    recent: [{ id: 9, at: now - 1000 }],
    pending: { total: 0, oldestAt: null },
  }),
  readSseEntriesPerMinute: async () => [],
};

let container;
let server;
let baseUrl;
const request = async (path, options) => {
  const response = await fetch(baseUrl + path, options);
  const text = await response.text();
  assert.ok(!text.includes(SECRET), `${path} leaks SSE credentials`);
  return { status: response.status, body: JSON.parse(text) };
};

before(async () => {
  container = createContainer({
    config,
    logger,
    core,
    probes,
    history: createHistoryRepository(':memory:'),
  });
  for (let index = 0; index < 3; index += 1) {
    await container.monitor.checkNow();
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const app = createApp({ ...container, logger, frontendDir: '/tidak-ada' });
  await new Promise((resolve) => (server = app.listen(0, '127.0.0.1', resolve)));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  server.close();
  await container.close();
});

test('overview combines core data, area status and open incidents', async () => {
  const { body } = await request('/overview');
  const [first, second] = body.data.areas;
  assert.equal(first.status.kind, 'ok');
  assert.equal(first.transactionsToday, 5);
  assert.equal(first.notranToday, 2);
  assert.equal(second.status.type, 'sse_down');
  assert.equal(body.data.openIncidents[0].name, 'JMTC');
  assert.equal(body.data.core.sync, 'ok');
});

test('an area without an SSE address is hidden', async () => {
  const { body } = await request('/overview');
  assert.deepEqual(
    body.data.areas.map((area) => area.id),
    ['01', '02'],
  );
  assert.equal((await request('/areas/03')).status, 404);
});

test('area detail explains the problem', async () => {
  const { body } = await request('/areas/02?hours=1');
  assert.equal(body.data.analysis.head, 'Service SSE berhenti');
  assert.equal(body.data.database, 'ok');
  assert.equal(body.data.heartbeats.at(-1).ms, null);
});

test('invalid requests get a clear error', async () => {
  assert.equal((await request('/areas/99')).status, 404);
  assert.equal((await request('/areas/01?hours=5')).status, 400);
  assert.equal((await request('/tidak-ada')).status, 404);
});

test('the stream tells the browser when a check has finished', async () => {
  const response = await fetch(`${baseUrl}/stream`);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  await container.monitor.checkNow();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  while (!text.includes('event: change')) text += (await reader.read()).value;
  await reader.cancel();
});
