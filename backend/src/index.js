import pino from 'pino';
import { createApp } from './app.js';
import { loadConfig } from './config/index.js';
import { createContainer } from './container.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const container = createContainer({ config, logger });
const app = createApp({ ...container, logger, frontendDir: config.frontendDir });

const server = app.listen(config.port, config.host, (error) => {
  if (error) {
    logger.fatal({ code: error.code }, 'Port monitor tidak bisa dipakai');
    process.exit(1);
  }
  logger.info(`Monitor berjalan di http://${config.host}:${config.port}`);
  container.monitor.start();
});

function shutDown(exitCode) {
  container.stream.close(); // An open stream would keep the server from closing.
  server.close(async () => {
    await container.close();
    process.exit(exitCode);
  });
  server.closeIdleConnections();
}

process.on('SIGINT', () => shutDown(0));
process.on('SIGTERM', () => shutDown(0));
for (const event of ['unhandledRejection', 'uncaughtException']) {
  process.on(event, (error) => {
    logger.fatal({ err: error }, event);
    process.exit(1);
  });
}
