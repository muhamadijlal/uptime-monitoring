import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createMonitorController } from './controllers/monitor.controller.js';
import { createErrorHandler, handleUnknownRoute } from './middlewares/error-handler.js';
import { createMonitorRouter } from './routes/monitor.routes.js';

/** Builds the HTTP app. The built frontend is served too, so one process is enough in production. */
export function createApp({ dashboard, monitor, stream, logger, frontendDir }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));
  app.use('/api', createMonitorRouter(createMonitorController({ dashboard, monitor, stream })));
  app.use('/api', handleUnknownRoute);
  if (fs.existsSync(path.join(frontendDir, 'index.html'))) {
    app.use(express.static(frontendDir));
    app.get('/{*page}', (_req, res) => res.sendFile('index.html', { root: frontendDir }));
  }
  app.use(createErrorHandler(logger));
  return app;
}
