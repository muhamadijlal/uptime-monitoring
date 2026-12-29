import { NotFoundError } from '../errors/index.js';
import { createTimedCache } from '../lib/timed-cache.js';
import { getWibDayStart } from '../lib/wib-time.js';
import { toAreaKey } from '../repositories/core.repository.js';
import { CATCHING_UP, INCIDENTS, isMassOutage, summarizeSync } from './diagnosis.service.js';
import { CORE_TARGET } from './monitor.service.js';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const SPARK_HOURS = 3;
const SPARK_POINTS = 60;
const DETAIL_POINTS = 240;
const FEED_LIMIT = 6;
const EVENT_LIMIT = 12;
const TRAFFIC_CACHE_MS = 60_000;

const MASS_OUTAGE_NOTE =
  'Banyak area putus bersamaan, periksa dulu jaringan server monitor sebelum mendatangi area.';

/**
 * Reduces readings to at most `points` buckets. A bucket keeps its worst answer: any failed
 * reading inside makes it a gap, so short outages stay visible in the 24-hour view.
 */
export function downsample(rows, { fromMs, toMs, points }) {
  const size = (toMs - fromMs) / points;
  const buckets = new Map();
  for (const row of rows) {
    const index = Math.min(points - 1, Math.floor((row.at - fromMs) / size));
    const current = buckets.get(index);
    const isWorse = !current || (current.ms !== null && (row.ms === null || row.ms > current.ms));
    if (isWorse) buckets.set(index, row);
  }
  return [...buckets.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
}

const toDatabaseStatus = (area, openType) => {
  if (openType === 'db_down') return 'down';
  return area.database?.state === 'ok' ? 'ok' : 'unknown';
};

const toSyncStatus = (area, openType) => {
  if (area.catchUp) return 'catching_up';
  if (openType === 'sync_late') return 'late';
  const isReadable = area.database?.pending !== null && area.database?.pending !== undefined;
  return isReadable ? 'ok' : 'unknown';
};

/** Builds what the web app shows from the monitor state and the stored history. */
export function createDashboard({ config, core, history, tracker, monitor, logger }) {
  // Every open page asks for the same charts, so one query to core serves them all.
  const cacheTraffic = createTimedCache(TRAFFIC_CACHE_MS);
  let latestOverview = { revision: null, data: null };

  /** Only areas with an SSE address are shown; the others have nothing to check. */
  const listAreas = () => [...monitor.getState().areas.values()].filter((area) => area.host);

  const isCatchingUp = (area, incident) => incident?.type === 'sync_late' && Boolean(area?.catchUp);

  const toStatus = (area) => {
    const incident = tracker.findOpen(area.id);
    if (incident) {
      const { kind, label, icon } = INCIDENTS[incident.type];
      return {
        kind,
        label: isCatchingUp(area, incident) ? CATCHING_UP.label : label,
        icon,
        type: incident.type,
        since: incident.startedAt,
      };
    }
    const isHealthy = area.probe?.result === 'ok';
    return isHealthy ? { kind: 'ok', label: 'Aktif' } : { kind: 'unknown', label: 'Memeriksa' };
  };

  const toPending = (area) => area.database?.pending?.total ?? area.lastReading?.pending?.total;

  const toAreaSummary = (area) => {
    const stats = monitor.getState().core;
    const key = toAreaKey(area.id);
    const localLastAt = area.lastReading?.recent[0]?.at ?? null;
    return {
      id: area.id,
      name: area.name,
      address: `${area.host}:${area.port}`,
      status: toStatus(area),
      responseMs: area.probe?.result === 'ok' ? area.probe.ms : null,
      lastTransactionAt: Math.max(area.coreLastEntryAt ?? 0, localLastAt ?? 0) || null,
      pending: toPending(area) ?? null,
      pendingReadAt: area.lastReading?.at ?? null,
      syncEtaMs: area.catchUp?.etaMs ?? null,
      transactionsToday: stats.database?.isOk ? (stats.stats.get(key)?.total ?? 0) : null,
      notranToday: stats.notran?.get(key) ?? 0,
    };
  };

  const findAreaByKey = (key) =>
    [...monitor.getState().areas.values()].find((area) => toAreaKey(area.id) === key);

  const toLocalRows = (area) =>
    (area.lastReading?.recent ?? []).map((row) => ({
      ...row,
      areaId: area.id,
      areaName: area.name,
      isInCore: area.coreLastEntryAt ? row.at <= area.coreLastEntryAt : null,
    }));

  const buildFeed = () => {
    const { areas, feed } = monitor.getState();
    const coreRows = feed.map((row) => {
      const area = findAreaByKey(row.areaKey);
      return {
        id: row.id,
        at: row.at,
        areaId: area?.id ?? null,
        areaName: area?.name ?? row.areaKey,
        isInCore: true,
      };
    });
    const heldRows = [...areas.values()]
      .flatMap(toLocalRows)
      .filter((row) => row.isInCore === false);
    return [...coreRows, ...heldRows].sort((a, b) => b.at - a.at).slice(0, FEED_LIMIT);
  };

  const toIncidentDto = (incident) => {
    const { cause, icon, kind, label } = INCIDENTS[incident.type];
    const area = monitor.getState().areas.get(incident.target);
    const isCore = incident.target === CORE_TARGET;
    return {
      ...incident,
      areaId: isCore ? null : incident.target,
      name: isCore ? 'Core' : (area?.name ?? incident.target),
      pending: (area && toPending(area)) ?? null,
      cause: isCatchingUp(area, incident) ? CATCHING_UP.head : cause,
      icon,
      kind,
      label,
    };
  };

  const buildCore = (areas, nowMs) => {
    const { server, database, syncService, lastActivityAt, notran, stats } =
      monitor.getState().core;
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    return {
      server,
      database: database && { isOk: database.isOk, isQueryFailed: database.isQueryFailed ?? false },
      lastActivityAt,
      sync: summarizeSync(
        areas.map((area) => ({ pending: area.database?.pending })),
        {
          nowMs,
          syncLateMs: config.syncLateMs,
          service: syncService.state,
        },
      ),
      syncPath: syncService.path,
      transactionsToday: database?.isOk ? sum([...stats.values()].map((row) => row.total)) : null,
      notranToday: notran ? sum([...notran.values()]) : 0,
    };
  };

  const getHeartbeats = (target, { hours, points }) => {
    const toMs = Date.now();
    const fromMs = toMs - hours * HOUR_MS;
    return downsample(history.findHeartbeats(target, fromMs), { fromMs, toMs, points });
  };

  /** Kept apart from the heartbeats: these are rare, so downsampling would drop most of them. */
  const getDatabaseReadings = (target, hours) =>
    history
      .findHeartbeats(target, Date.now() - hours * HOUR_MS)
      .filter((row) => row.dbMs !== null)
      .map(({ at, dbMs }) => ({ at, dbMs }));

  const getArea = (id) => {
    const area = monitor.getState().areas.get(id);
    if (!area?.host) throw new NotFoundError('Area');
    return area;
  };

  async function findTraffic(area, { hours, fromMs, nowMs }) {
    try {
      return await cacheTraffic(`${area.id}:${hours}`, () =>
        core.findTrafficPerMinute({ areaId: area.id, fromMs, nowMs }),
      );
    } catch (error) {
      logger.warn({ areaId: area.id, code: error.code }, 'Grafik kendaraan tidak terbaca');
      return { entries: null, exits: null };
    }
  }

  async function findRows(area, nowMs) {
    if (area.lastReading) return toLocalRows(area);
    const fromMs = getWibDayStart(nowMs);
    const rows = await core
      .findRecentTransactions({ areaId: area.id, fromMs, nowMs, limit: FEED_LIMIT })
      .catch(() => []); // Core status already tells the user why the list is empty.
    return rows.map(({ id, at }) => ({ id, at, isInCore: true }));
  }

  const buildAnalysis = (area) => {
    const incident = tracker.findOpen(area.id);
    if (!incident) return null;
    const { head, why, steps } = isCatchingUp(area, incident)
      ? CATCHING_UP
      : INCIDENTS[incident.type];
    const types = listAreas().map(({ id }) => tracker.findOpen(id)?.type);
    const isShared = incident.type === 'unreachable' && isMassOutage(types);
    return {
      head,
      steps,
      why: isShared ? `${why} ${MASS_OUTAGE_NOTE}` : why,
    };
  };

  function buildOverview() {
    const { checkedAt } = monitor.getState();
    const list = listAreas();
    const summaries = list.map((area) => ({
      ...toAreaSummary(area),
      spark: getHeartbeats(area.id, { hours: SPARK_HOURS, points: SPARK_POINTS }),
    }));
    const types = list.map((area) => tracker.findOpen(area.id)?.type);
    return {
      checkedAt,
      checkIntervalMs: config.checkIntervalMs,
      core: buildCore(list, Date.now()),
      areas: summaries,
      openIncidents: history.findOpenIncidents().map(toIncidentDto),
      notice: isMassOutage(types) ? MASS_OUTAGE_NOTE : null,
      feed: buildFeed(),
    };
  }

  return {
    /** Built once per change, no matter how many pages are open. */
    getOverview() {
      const { revision } = monitor.getState();
      if (latestOverview.revision !== revision)
        latestOverview = { revision, data: buildOverview() };
      return latestOverview.data;
    },

    getCoreHeartbeats: (hours) => getHeartbeats(CORE_TARGET, { hours, points: DETAIL_POINTS }),

    async getAreaDetail(id, hours) {
      const area = getArea(id);
      const nowMs = Date.now();
      const fromMs = Math.floor((nowMs - hours * HOUR_MS) / MINUTE_MS) * MINUTE_MS;
      const [traffic, transactions] = await Promise.all([
        findTraffic(area, { hours, fromMs, nowMs }),
        findRows(area, nowMs),
      ]);
      const openType = tracker.findOpen(id)?.type;
      return {
        ...toAreaSummary(area),
        database: toDatabaseStatus(area, openType),
        sync: toSyncStatus(area, openType),
        probeDetail: area.probe?.detail ?? null,
        failureCount: tracker.getFailureCount(id),
        analysis: buildAnalysis(area),
        events: history.findEvents(id, EVENT_LIMIT).reverse(),
        heartbeats: getHeartbeats(id, { hours, points: DETAIL_POINTS }),
        databaseReadings: getDatabaseReadings(id, hours),
        ...traffic,
        transactions,
      };
    },

    getIncidentsToday: () =>
      history.findIncidentsSince(getWibDayStart(Date.now())).map(toIncidentDto),
  };
}
