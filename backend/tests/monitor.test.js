import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { parseConfig } from '../src/config/index.js';
import { createContainer } from '../src/container.js';
import { createHistoryRepository } from '../src/repositories/history.repository.js';

const MINUTE = 60_000;
const SYNC_PATH = '/etc/systemd/system/jmparking-sync.service';
const logger = { info() {}, warn() {}, error() {} };
const config = parseConfig({
  CORE_DB_HOST: 'core',
  CORE_DB_NAME: 'db',
  CORE_DB_USER: 'u',
  SYNC_SERVICE_NAME: 'jmparking-sync.service',
});
const sseconn = (ipsse) =>
  Buffer.from(JSON.stringify({ ipsse, dbsse: 'd', usersse: 'u', passsse: 'p' })).toString('base64');

let container;
beforeEach(() => mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 22, 5) }));
afterEach(async () => {
  await container.close();
  mock.timers.reset();
});

/** `world` is what the fake network answers; tests change it while the monitor runs. */
function build({ areaCount = 1 } = {}) {
  const world = {
    probe: { result: 'ok', ms: 5, detail: 'OK' },
    isDbDead: false,
    address: '10.0.0.1',
    syncService: 'running',
    pending: { total: 0, oldestAt: null },
    coreEntryAt: Date.now(),
    hasTodayStats: true,
    dbReads: 0,
    statsQueries: 0,
    notranQueries: 0,
    running: 0,
    maxRunning: 0,
  };
  const ids = Array.from({ length: areaCount }, (_, index) => String(index + 1));
  const core = {
    ping: async () => {
      if (world.corePingCode) throw Object.assign(new Error('x'), { code: world.corePingCode });
      return [];
    },
    findActiveAreas: async () =>
      ids.map((id) => ({ area_id: id, area_name: `Area ${id}`, sseconn: sseconn(world.address) })),
    findTransactionStats: async () => {
      world.statsQueries += 1;
      if (!world.hasTodayStats) return [];
      const at = world.coreEntryAt;
      return ids.map((id) => ({ areaKey: id, total: 1, lastEntryAt: at, lastActivityAt: at }));
    },
    findNotranCounts: async () => {
      world.notranQueries += 1;
      return [];
    },
    findLastEntryAt: async () => world.coreEntryAt,
    findRecentTransactions: async () => [],
  };
  const probes = {
    probeService: async () => ({ state: world.syncService, path: SYNC_PATH }),
    probeTcp: async () => {
      world.tcpProbes = (world.tcpProbes ?? 0) + 1;
      return { isHostUp: false, ms: null, code: 'ETIMEDOUT' };
    },
    probeSse: async () => {
      world.running += 1;
      world.maxRunning = Math.max(world.maxRunning, world.running);
      await new Promise((resolve) => setImmediate(resolve));
      world.running -= 1;
      return world.probe;
    },
    pingSseDatabase: async () => {
      world.dbPings = (world.dbPings ?? 0) + 1;
      if (world.isDbDead) throw Object.assign(new Error('mati'), { code: 'ECONNREFUSED' });
      return { ms: 2 };
    },
    readSseDatabase: async ({ coreLastEntryAt }) => {
      world.dbReads += 1;
      if (world.isDbDead) throw Object.assign(new Error('mati'), { code: 'ECONNREFUSED' });
      const { pending } = world;
      return {
        ms: 2,
        recent: [],
        pending: typeof pending === 'function' ? pending(coreLastEntryAt) : pending,
      };
    },
  };
  const history = createHistoryRepository(':memory:');
  container = createContainer({ config, logger, core, probes, history });
  const { monitor, dashboard } = container;
  const beat = async (times = 1) => {
    for (let index = 0; index < times; index += 1) {
      mock.timers.tick(30_000);
      await monitor.checkHeartbeat();
    }
  };
  const getType = () => dashboard.getOverview().areas[0].status.type;
  return { world, monitor, dashboard, beat, getType };
}

test('between full checks healthy databases are only pinged, once a minute', async () => {
  const { world, monitor, beat } = build({ areaCount: 100 });
  await monitor.checkNow();
  assert.equal(world.dbReads, 100);
  await beat(10);
  assert.equal(world.dbReads, 100);
  assert.equal(world.dbPings, 500);
  assert.equal(world.statsQueries, 6); // Core: the full check, then once a minute.
  assert.equal(world.notranQueries, 1); // Heavy query: full checks only.
  assert.equal(world.maxRunning, config.probeConcurrency);
});

test('heartbeats between two readings do not reset the count of a dead database', async () => {
  const { world, monitor, beat, getType } = build();
  await monitor.checkNow();
  world.isDbDead = true;
  mock.timers.tick(10 * MINUTE);
  await monitor.checkNow();
  await beat(4); // Two follow-up readings, one minute apart.
  assert.equal(getType(), 'db_down');
  world.isDbDead = false;
  await beat(2);
  assert.equal(getType(), undefined);
});

test('a database that dies between full checks is reported within minutes', async () => {
  const { world, monitor, dashboard, beat, getType } = build();
  await monitor.checkNow();
  await beat(2);
  assert.equal(dashboard.getOverview().areas[0].pending, 0); // A ping keeps the last count.
  world.isDbDead = true;
  await beat(6); // Three failures, one minute apart.
  assert.equal(getType(), 'db_down');
  world.isDbDead = false;
  await beat(2);
  assert.equal(getType(), undefined);
  assert.equal((await dashboard.getAreaDetail('1', 3)).database, 'ok');
});

test('a database that was never readable is not pinged', async () => {
  const { world, monitor, beat } = build();
  world.isDbDead = true;
  await monitor.checkNow();
  await beat(6);
  assert.equal(world.dbPings, undefined);
});

test('a stopped sync service shows on the next heartbeat, without any backlog', async () => {
  const { world, monitor, dashboard, beat } = build();
  await monitor.checkNow();
  assert.equal(dashboard.getOverview().core.sync, 'ok');
  world.syncService = 'stopped';
  await beat();
  assert.equal(dashboard.getOverview().core.sync, 'stopped');
  assert.equal(dashboard.getOverview().core.syncPath, SYNC_PATH);
  world.syncService = 'running';
  await beat();
  assert.equal(dashboard.getOverview().core.sync, 'ok');
});

test('the core port is probed only when nothing answered', async () => {
  const { world, monitor, dashboard, beat } = build();
  const getCore = () => dashboard.getOverview().core;
  await monitor.checkNow();
  world.corePingCode = 'ER_HOST_IS_BLOCKED';
  await beat();
  assert.deepEqual([getCore().server.isOk, getCore().database.isOk], [true, false]);
  assert.equal(world.tcpProbes, undefined);
  world.corePingCode = 'ETIMEDOUT';
  await beat();
  assert.equal(getCore().server.isOk, false);
  assert.equal(world.tcpProbes, 1);
});

test('removing the address of a dead SSE hides the area and ends its incident', async () => {
  const { world, monitor, dashboard, beat, getType } = build();
  await monitor.checkNow();
  world.probe = { result: 'down', ms: null, detail: 'Koneksi ditolak' };
  await beat(3);
  assert.equal(getType(), 'sse_down');
  world.address = '';
  await monitor.checkNow();
  assert.deepEqual(dashboard.getOverview().areas, []);
  assert.deepEqual(dashboard.getOverview().openIncidents, []);
});

test('an SSE that comes back is read right away, and its backlog is followed to zero', async () => {
  const { world, monitor, dashboard, beat, getType } = build();
  const backlog = (total) => ({ total, oldestAt: Date.now() - 60 * MINUTE });
  await monitor.checkNow();
  world.probe = { result: 'down', ms: null, detail: 'Koneksi ditolak' };
  await beat(3);
  assert.equal(getType(), 'sse_down');

  world.probe = { result: 'ok', ms: 5, detail: 'OK' };
  world.pending = backlog(1200);
  await beat();
  assert.equal(dashboard.getOverview().areas[0].pending, 1200);

  world.pending = backlog(900);
  await beat(2);
  const detail = await dashboard.getAreaDetail('1', 3);
  assert.equal(detail.sync, 'catching_up');
  assert.equal(detail.syncEtaMs, 3 * MINUTE);
  assert.equal(getType(), undefined); // Shrinking, so sync is not reported as dead.

  world.pending = { total: 0, oldestAt: null };
  await beat(2);
  assert.equal((await dashboard.getAreaDetail('1', 3)).sync, 'ok');
  const reads = world.dbReads;
  await beat(6);
  assert.equal(world.dbReads, reads);
});

test('a backlog that does not shrink is a dead sync until it is gone', async () => {
  const { world, monitor, dashboard, beat, getType } = build();
  await monitor.checkNow();
  const oldestAt = Date.now() - 60 * MINUTE;
  world.pending = { total: 50, oldestAt };
  mock.timers.tick(10 * MINUTE);
  await monitor.checkNow();
  await beat(4);
  assert.equal(getType(), 'sync_late');
  world.pending = { total: 20, oldestAt };
  await beat(2);
  assert.equal(getType(), 'sync_late');
  assert.equal(dashboard.getOverview().areas[0].status.label, 'Sedang sync');
  world.pending = { total: 0, oldestAt: null };
  await beat(2);
  assert.equal(getType(), undefined);
});

test('rows of yesterday that reached core later are not counted as pending', async () => {
  const { world, monitor, dashboard } = build();
  const lastRowAt = Date.now() - 24 * 60 * MINUTE;
  world.hasTodayStats = false;
  world.coreEntryAt = lastRowAt - 60 * MINUTE;
  world.pending = (coreLastEntryAt) =>
    coreLastEntryAt < lastRowAt ? { total: 5, oldestAt: lastRowAt } : { total: 0, oldestAt: null };
  await monitor.checkNow();
  assert.equal(dashboard.getOverview().areas[0].pending, 5);
  world.coreEntryAt = lastRowAt;
  mock.timers.tick(10 * MINUTE);
  await monitor.checkNow();
  assert.equal(dashboard.getOverview().areas[0].pending, 0);
});

test('many open pages share one overview', async () => {
  const { monitor, dashboard, beat } = build();
  await monitor.checkNow();
  assert.equal(dashboard.getOverview(), dashboard.getOverview());
  const before = dashboard.getOverview();
  await beat();
  assert.notEqual(dashboard.getOverview(), before);
});
