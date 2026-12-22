import { INCIDENTS, isDbProblem } from './diagnosis.service.js';

const toSentencePart = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * Turns single readings into incidents: a problem is confirmed only after several failures in
 * a row, so one lost packet never raises an alarm. One good reading ends it.
 */
export function createIncidentTracker({ history, failureThreshold }) {
  const openByTarget = new Map(history.findOpenIncidents().map((row) => [row.target, row]));
  const streaks = new Map();

  function recover(target, atMs, text = 'Kembali normal') {
    const incident = openByTarget.get(target);
    if (incident) {
      history.closeIncident(incident.id, atMs);
      history.addEvent(target, atMs, text);
      openByTarget.delete(target);
    }
    streaks.delete(target);
  }

  function confirm({ target, type, startedAt, atMs }) {
    const id = history.openIncident({ target, type, startedAt });
    openByTarget.set(target, history.findIncident(id));
    history.addEvent(target, atMs, `Dipastikan: ${toSentencePart(INCIDENTS[type].cause)}`);
  }

  function changeType(incident, type, atMs) {
    history.changeIncidentType(incident.id, type);
    history.addEvent(incident.target, atMs, `Berubah: ${toSentencePart(INCIDENTS[type].cause)}`);
    openByTarget.set(incident.target, { ...incident, type });
  }

  return {
    findOpen: (target) => openByTarget.get(target) ?? null,

    getFailureCount: (target) => streaks.get(target)?.count ?? 0,

    /** The confirmed problem, or the one that is still being counted. */
    getSuspectedType: (target) =>
      openByTarget.get(target)?.type ?? streaks.get(target)?.type ?? null,

    /** Applies one reading. `type` is null when healthy; `detail` explains the first failure. */
    record({ target, type, detail, atMs }) {
      if (type === null) return recover(target, atMs);
      // An SSE that answers again has ended its outage. Its backlog is a new question that needs
      // its own confirmation: right after a restart the sync is usually still catching up.
      const openType = openByTarget.get(target)?.type;
      if (openType && !isDbProblem(openType) && isDbProblem(type)) {
        recover(target, atMs, 'SSE menjawab lagi');
      }
      const incident = openByTarget.get(target);
      if (incident) return incident.type === type ? undefined : changeType(incident, type, atMs);
      const streak = streaks.get(target) ?? { count: 0, startedAt: atMs };
      if (streak.count === 0) history.addEvent(target, atMs, `Gagal pertama: ${detail}`);
      streak.count += 1;
      streak.type = type;
      streaks.set(target, streak);
      if (streak.count < failureThreshold) return undefined;
      return confirm({ target, type, startedAt: streak.startedAt, atMs });
    },

    /** Ends incidents of areas that are no longer active in core. */
    closeMissing(targets, atMs) {
      for (const target of [...openByTarget.keys()]) {
        if (!targets.has(target)) recover(target, atMs);
      }
    },
  };
}
