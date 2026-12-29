import { performance } from 'node:perf_hooks';
import { createLimiter } from '../lib/limiter.js';
import { UNKNOWN_SERVICE } from '../lib/service-probe.js';
import { parseSseConnection } from '../lib/sse-connection.js';
import { getWibDayStart } from '../lib/wib-time.js';
import { toAreaKey } from '../repositories/core.repository.js';
import {
  INCIDENTS,
  diagnoseArea,
  isBacklogLate,
  isDbProblem,
  measureCatchUp,
} from './diagnosis.service.js';

export const CORE_TARGET = 'core';
const FEED_LIMIT = 7;
const DAY_MS = 86_400_000;
const SLOW_QUERY_MS = 1000;
const MIN_PAUSE_MS = 1000;
const UNREADABLE = { state: 'unread', ms: null, recent: [], pending: null };

/** Logs only error codes: driver messages can contain host and user names. */
const getErrorCode = (error) => error.code ?? error.name;

/** The machine answered when MySQL itself replied with an error, or when the port was refused. */
const isAnswer = (code) => code.startsWith('ER_') || code === 'ECONNREFUSED';

/**
 * Checks core and every SSE on a fixed interval and keeps the latest result in memory.
 * `probes` is injected so tests can run without a network. `onChange` runs whenever there is
 * something new to show.
 */
export function createMonitor({
  config,
  core,
  history,
  tracker,
  probes,
  logger,
  onChange = () => {},
}) {
  const runProbe = createLimiter(config.probeConcurrency);
  const runDbRead = createLimiter(config.dbConcurrency);
  const state = {
    revision: 0,
    checkedAt: null,
    core: {
      server: null,
      database: null,
      syncService: UNKNOWN_SERVICE,
      lastActivityAt: null,
      stats: new Map(),
      notran: null,
    },
    areas: new Map(history.findAreas().map((row) => [row.id, { ...row, db: null }])),
    feed: [],
  };
  let runningCheck = null;
  let isRunningFull = false;
  let lastFullAt = 0;
  let lastStatsAt = 0;
  let areStatsSlow = false;
  let notranDayMs = null; // The day that was last counted; null means it must be counted again.
  let timer = null;
  let lastCleanupAt = 0;

  function markChanged() {
    state.revision += 1;
    onChange();
  }

  /**
   * One query answers for both the server and its database. MySQL counts a connection that closes
   * without a login as an error and blocks the host after `max_connect_errors` of them, so the
   * bare port is only probed when nothing answered.
   */
  async function pingCore() {
    const startedAt = performance.now();
    const getMs = () => Math.max(1, Math.round(performance.now() - startedAt));
    try {
      await core.ping();
      return { server: { isHostUp: true, ms: getMs() }, database: { isOk: true, code: null } };
    } catch (error) {
      const code = getErrorCode(error);
      const { host, port } = config.coreDb;
      const server = isAnswer(code)
        ? { isHostUp: true, ms: getMs() }
        : await probes.probeTcp({ host, port, timeoutMs: config.sse.timeoutMs });
      logger.warn({ code }, 'Database core tidak bisa dibaca');
      return { server, database: { isOk: false, code } };
    }
  }

  async function checkCoreHealth(atMs) {
    const [{ server, database }, syncService] = await Promise.all([
      pingCore(),
      config.syncServiceName ? probes.probeService(config.syncServiceName) : UNKNOWN_SERVICE,
    ]);
    state.core.syncService = syncService;
    state.core.server = { isOk: server.isHostUp, ms: server.ms };
    state.core.database = database;
    if (!database.isOk) {
      state.core.notran = null;
      notranDayMs = null;
    }
    history.addHeartbeat({ target: CORE_TARGET, at: atMs, ms: server.ms });
    const dbType = database.isOk ? null : 'core_db_down';
    tracker.record({
      target: CORE_TARGET,
      type: server.isHostUp ? dbType : 'core_down',
      detail: `database core ${database.code ?? server.code}`,
      atMs,
    });
    return database.isOk;
  }

  async function refreshAreas() {
    const rows = await core.findActiveAreas();
    const previous = state.areas;
    state.areas = new Map(
      rows.map((row) => {
        const id = String(row.area_id);
        const connection = parseSseConnection(row.sseconn, config.sse);
        return [id, { ...previous.get(id), id, name: row.area_name, ...connection }];
      }),
    );
    history.replaceAreas([...state.areas.values()]);
  }

  /** Reads a large table without an index on its time, so only full checks and a new day count it. */
  async function refreshNotran(range, isFull) {
    if (!isFull && notranDayMs === range.fromMs) return;
    notranDayMs = range.fromMs;
    try {
      const rows = await core.findNotranCounts(range);
      state.core.notran = new Map(rows.map((row) => [row.areaKey, row.total]));
    } catch (error) {
      state.core.notran = null;
      logger.warn({ code: getErrorCode(error) }, 'Notran tidak terbaca');
    }
  }

  async function refreshStats(nowMs, isFull) {
    const range = { fromMs: getWibDayStart(nowMs), nowMs };
    const startedAt = Date.now();
    lastStatsAt = nowMs;
    areStatsSlow = true; // Stays true when the query fails, so a struggling core is left alone.
    const [stats, feed] = await Promise.all([
      core.findTransactionStats(range),
      core.findRecentTransactions({ ...range, limit: FEED_LIMIT }),
    ]);
    areStatsSlow = Date.now() - startedAt > SLOW_QUERY_MS;
    if (areStatsSlow) logger.warn('Query transaksi core lambat, dikurangi ke jadwal cek penuh');
    state.core.stats = new Map(stats.map((row) => [row.areaKey, row]));
    const newest = Math.max(...stats.map((row) => row.lastActivityAt), 0);
    if (newest > 0) state.core.lastActivityAt = newest;
    state.feed = feed;
    await Promise.all([...state.areas.values()].map((area) => refreshLastEntry(area, nowMs)));
    await refreshNotran(range, isFull);
  }

  async function refreshLastEntry(area, nowMs) {
    const today = state.core.stats.get(toAreaKey(area.id));
    if (today) {
      area.coreLastEntryAt = today.lastEntryAt;
      area.coreEntryReadAt = nowMs;
    }
    // Looked up once per area; undefined means "not asked yet", null means "none found".
    else if (area.coreLastEntryAt === undefined) await lookUpLastEntry(area, nowMs);
  }

  async function lookUpLastEntry(area, nowMs) {
    area.coreLastEntryAt = await core.findLastEntryAt(area.id, nowMs);
    area.coreEntryReadAt = nowMs;
  }

  /**
   * Counts what has not reached core. An older core value can count rows that did arrive since,
   * for example yesterday's rows of an area without a transaction today, so it is renewed first.
   */
  async function readPending(area, { isCoreReadable, nowMs }) {
    const read = () =>
      probes.readSseDatabase({
        access: area.db,
        timeoutMs: config.sse.timeoutMs,
        coreLastEntryAt: isCoreReadable ? (area.coreLastEntryAt ?? null) : null,
        nowMs,
      });
    const reading = await read();
    const isSettled = reading.pending?.total === 0;
    if (!isCoreReadable || isSettled || area.coreEntryReadAt === nowMs) return reading;
    const before = area.coreLastEntryAt;
    try {
      await lookUpLastEntry(area, nowMs);
    } catch (error) {
      // The SSE database did answer, so a failing core must not be reported as a dead SSE database.
      logger.warn({ areaId: area.id, code: getErrorCode(error) }, 'Transaksi core tidak terbaca');
      return { ...reading, pending: null };
    }
    return area.coreLastEntryAt === before ? reading : read();
  }

  async function readDatabase(area, { isCoreReadable, nowMs }) {
    area.dbReadAt = nowMs;
    try {
      return { state: 'ok', ...(await readPending(area, { isCoreReadable, nowMs })) };
    } catch (error) {
      return { ...UNREADABLE, state: 'failed', code: getErrorCode(error) };
    }
  }

  /** Only tells whether the database answers; the rows and the count stay as last read. */
  async function pingDatabase(area, nowMs) {
    area.dbReadAt = nowMs;
    try {
      const { ms } = await probes.pingSseDatabase({
        access: area.db,
        timeoutMs: config.sse.timeoutMs,
      });
      return { ...UNREADABLE, state: 'ok', ms };
    } catch (error) {
      return { ...UNREADABLE, state: 'failed', code: getErrorCode(error) };
    }
  }

  /**
   * A full check reads every database. In between only areas that need watching are read: a
   * problem that is suspected or open, a late backlog, or an SSE that just came back. The other
   * databases that could be read are pinged.
   * @returns {'read'|'ping'|null}
   */
  function pickDbCheck(area, { probe, isFull, nowMs }) {
    if (!config.sse.isDbCheckEnabled || !area.db || probe.result === 'unreachable') return null;
    // A dead service on a live server can still have a readable database.
    if (isFull) return 'read';
    if (probe.result !== 'ok') return null;
    // Half a heartbeat of slack, because the timer never lands on the exact time.
    const slackMs = config.heartbeatIntervalMs / 2;
    if (nowMs - (area.dbReadAt ?? 0) < config.followUpIntervalMs - slackMs) return null;
    const needsWatching =
      area.isBackOnline ||
      isDbProblem(tracker.getSuspectedType(area.id)) ||
      isBacklogLate(area.database?.pending, { nowMs, syncLateMs: config.syncLateMs });
    if (needsWatching) return 'read';
    return area.database?.state === 'ok' ? 'ping' : null;
  }

  function checkDatabase(area, check, { isCoreReadable, nowMs }) {
    if (check === null) return UNREADABLE;
    return runDbRead(() =>
      check === 'ping' ? pingDatabase(area, nowMs) : readDatabase(area, { isCoreReadable, nowMs }),
    );
  }

  /** Keeps the last known rows and count: during an outage they are what the operator needs. */
  function rememberReading(area, database, atMs) {
    area.database = database;
    if (database.state !== 'ok') {
      area.catchUp = null;
      return;
    }
    const reading = { ...database, at: atMs };
    area.catchUp = measureCatchUp(area.lastReading ?? null, reading, config);
    area.lastReading = reading;
    area.isBackOnline = false;
  }

  async function checkArea(area, { atMs, isCoreReadable, isFull }) {
    if (!area.host) return;
    const probe = await runProbe(() =>
      probes.probeSse({ host: area.host, port: area.port, timeoutMs: config.sse.timeoutMs }),
    );
    const isSseUp = probe.result === 'ok';
    const openType = tracker.findOpen(area.id)?.type ?? null;
    if (!isSseUp) area.isBackOnline = true; // Its backlog is read as soon as it answers again.
    const check = pickDbCheck(area, { probe, isFull, nowMs: atMs });
    const database = await checkDatabase(area, check, { isCoreReadable, nowMs: atMs });
    // A ping that succeeds has no rows, so it must not replace the last reading.
    const isNews = check === 'read' || database.state === 'failed';
    if (isNews || isFull) rememberReading(area, database, atMs);
    Object.assign(area, { probe, checkedAt: atMs });
    const reading = {
      probe,
      database,
      wasDbReadable: database.state === 'failed' && history.hasDbReading(area.id),
      openType,
      suspectedType: tracker.getSuspectedType(area.id),
      catchUp: check === 'read' ? area.catchUp : null,
    };
    const type = diagnoseArea(reading, { nowMs: atMs, syncLateMs: config.syncLateMs });
    history.addHeartbeat({
      target: area.id,
      at: atMs,
      ms: isSseUp ? probe.ms : null,
      dbMs: database.ms,
      pending: database.pending?.total ?? null,
    });
    if (type === undefined) return;
    tracker.record({
      target: area.id,
      type,
      detail: isSseUp && type ? INCIDENTS[type].cause : probe.detail,
      atMs,
    });
    // Show a new or solved incident now instead of after the slowest area.
    if ((tracker.findOpen(area.id)?.type ?? null) !== openType) markChanged();
  }

  function cleanUpHistory(atMs) {
    if (atMs - lastCleanupAt < DAY_MS / 24) return;
    history.deleteBefore(atMs - config.historyDays * DAY_MS);
    lastCleanupAt = atMs;
  }

  // The timer drifts a little, so a job is due slightly before its exact time.
  const isDueAfter = (lastAt, intervalMs) =>
    Date.now() - lastAt >= intervalMs - config.heartbeatIntervalMs / 2;

  /** One query for all areas, so it runs more often, unless core needs long to answer it. */
  const areStatsDue = () =>
    isDueAfter(lastStatsAt, areStatsSlow ? config.checkIntervalMs : config.coreStatsIntervalMs);

  /**
   * A heartbeat checks core and pings every SSE, and reads the few databases that need watching.
   * Once a minute it also pings the others.
   * A full check reads all of them.
   */
  async function runCheck(isFull) {
    const atMs = Date.now();
    let isCoreReadable = await checkCoreHealth(atMs);
    if (isFull) lastFullAt = atMs;
    if (isCoreReadable && (isFull || areStatsDue())) {
      try {
        if (isFull) {
          await refreshAreas();
          // An area whose address was removed is no longer checked, so its incident ends too.
          const checked = [...state.areas.values()].filter((area) => area.host);
          tracker.closeMissing(new Set([CORE_TARGET, ...checked.map(({ id }) => id)]), atMs);
        }
        await refreshStats(atMs, isFull);
        markChanged();
      } catch (error) {
        isCoreReadable = false;
        state.core.database = { isOk: true, code: getErrorCode(error), isQueryFailed: true };
        logger.error({ code: getErrorCode(error) }, 'Query ke database core gagal');
      }
    }
    await Promise.all(
      [...state.areas.values()].map((area) => checkArea(area, { atMs, isCoreReadable, isFull })),
    );
    state.checkedAt = atMs;
    markChanged();
    cleanUpHistory(atMs);
  }

  /** Starts a check, or joins the one that is already running (a full check outranks a heartbeat). */
  function startCheck(isFull) {
    if (runningCheck) {
      return isFull && !isRunningFull ? runningCheck.then(() => startCheck(true)) : runningCheck;
    }
    isRunningFull = isFull;
    runningCheck = runCheck(isFull).finally(() => {
      runningCheck = null;
    });
    return runningCheck;
  }

  /** Manual or startup check: always a full one. */
  const checkNow = () => startCheck(true);

  function scheduleNext(delayMs) {
    timer = setTimeout(async () => {
      const startedAt = Date.now();
      try {
        await startCheck(isDueAfter(lastFullAt, config.checkIntervalMs));
      } catch (error) {
        logger.error({ err: error }, 'Pengecekan gagal');
      }
      // The check itself counts as waiting time, so dead areas do not stretch the interval.
      const elapsedMs = Date.now() - startedAt;
      if (timer) scheduleNext(Math.max(config.heartbeatIntervalMs - elapsedMs, MIN_PAUSE_MS));
    }, delayMs);
  }

  return {
    checkNow,
    checkHeartbeat: () => startCheck(false),
    getState: () => state,
    start() {
      scheduleNext(config.heartbeatIntervalMs);
      checkNow().catch((error) => logger.error({ err: error }, 'Pengecekan gagal'));
    },
    stop() {
      clearTimeout(timer);
      timer = null;
    },
  };
}
