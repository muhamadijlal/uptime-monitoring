import { createEventStream } from './lib/event-stream.js';
import { probeSse, probeTcp } from './lib/network-probe.js';
import { createReadOnlyPool } from './lib/read-only-mysql.js';
import { probeService } from './lib/service-probe.js';
import { createCoreRepository } from './repositories/core.repository.js';
import { createHistoryRepository } from './repositories/history.repository.js';
import { readSseDatabase, readSseEntriesPerMinute } from './repositories/sse.repository.js';
import { createDashboard } from './services/dashboard.service.js';
import { createIncidentTracker } from './services/incident-tracker.js';
import { createMonitor } from './services/monitor.service.js';

const realProbes = {
  probeService,
  probeSse,
  probeTcp,
  readSseDatabase,
  readSseEntriesPerMinute,
};

/** Wires every layer together. Tests pass their own `core`, `history` and `probes`. */
export function createContainer({ config, logger, probes = realProbes, ...overrides }) {
  const coreDb = overrides.core ? null : createReadOnlyPool(config.coreDb);
  const core = overrides.core ?? createCoreRepository(coreDb);
  const history = overrides.history ?? createHistoryRepository(config.historyFile);
  const tracker = createIncidentTracker({ history, failureThreshold: config.failureThreshold });
  const stream = createEventStream();
  const shared = { config, core, history, tracker, probes, logger };
  const monitor = createMonitor({ ...shared, onChange: stream.notify });
  const dashboard = createDashboard({ ...shared, monitor });
  return {
    monitor,
    dashboard,
    stream,
    async close() {
      stream.close();
      monitor.stop();
      await coreDb?.close();
      history.close();
    },
  };
}
