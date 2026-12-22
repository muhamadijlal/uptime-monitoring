export function createMonitorController({ dashboard, monitor, stream }) {
  const send = (res, data) => res.json({ success: true, data });
  return {
    getOverview: (_req, res) => send(res, dashboard.getOverview()),
    getCoreHeartbeats: (req, res) =>
      send(res, dashboard.getCoreHeartbeats(req.validated.query.hours)),
    getArea: async (req, res) => {
      const { params, query } = req.validated;
      send(res, await dashboard.getAreaDetail(params.id, query.hours));
    },
    getIncidents: (_req, res) => send(res, dashboard.getIncidentsToday()),
    openStream: stream.open,
    createCheck: async (_req, res) => {
      await monitor.checkNow();
      send(res, { checkedAt: monitor.getState().checkedAt });
    },
  };
}
