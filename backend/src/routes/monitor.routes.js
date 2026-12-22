import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import * as v from '../validators/monitor.validator.js';

export function createMonitorRouter(controller) {
  const router = Router();
  router.get('/overview', controller.getOverview);
  router.get('/core/heartbeats', validate({ query: v.RangeQuery }), controller.getCoreHeartbeats);
  router.get(
    '/areas/:id',
    validate({ params: v.AreaParams, query: v.RangeQuery }),
    controller.getArea,
  );
  router.get('/stream', controller.openStream);
  router.get('/incidents', controller.getIncidents);
  router.post('/checks', controller.createCheck);
  return router;
}
