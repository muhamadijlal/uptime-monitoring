import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENV_FILE = path.join(ROOT_DIR, '.env');

const EnvSchema = z.object({
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  CORE_DB_HOST: z.string().min(1),
  CORE_DB_PORT: z.coerce.number().int().positive().default(3306),
  CORE_DB_NAME: z.string().min(1),
  CORE_DB_USER: z.string().min(1),
  CORE_DB_PASSWORD: z.string().default(''),
  SSE_DEFAULT_PORT: z.coerce.number().int().positive().default(80),
  SSE_TIMEOUT_MS: z.coerce.number().int().min(500).default(5000),
  SSE_DB_CHECK: z.enum(['true', 'false']).default('true'),
  SSE_DB_PORT: z.coerce.number().int().positive().default(3306),
  HEARTBEAT_INTERVAL_SECONDS: z.coerce.number().int().min(5).default(30),
  CHECK_INTERVAL_SECONDS: z.coerce.number().int().min(5).default(600),
  CORE_STATS_INTERVAL_SECONDS: z.coerce.number().int().min(5).default(60),
  FOLLOW_UP_INTERVAL_SECONDS: z.coerce.number().int().min(5).default(60),
  PROBE_CONCURRENCY: z.coerce.number().int().min(1).default(30),
  DB_CONCURRENCY: z.coerce.number().int().min(1).default(10),
  FAILURE_THRESHOLD: z.coerce.number().int().min(1).default(3),
  SYNC_LATE_MINUTES: z.coerce.number().min(1).default(10),
  SYNC_SERVICE_NAME: z
    .string()
    .regex(/^([a-z0-9][\w@.-]*)?$/i)
    .default(''),
  HISTORY_DAYS: z.coerce.number().int().min(1).default(7),
  HISTORY_FILE: z.string().default('./data/monitor.sqlite'),
});

/**
 * Validates raw environment values and maps them to the app config.
 * @throws {Error} listing every invalid variable name (never its value).
 */
export function parseConfig(env) {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Isi .env belum benar: ${names}. Lihat .env.example.`);
  }
  const values = parsed.data;
  return {
    host: values.HOST,
    port: values.PORT,
    logLevel: values.LOG_LEVEL,
    coreDb: {
      host: values.CORE_DB_HOST,
      port: values.CORE_DB_PORT,
      database: values.CORE_DB_NAME,
      user: values.CORE_DB_USER,
      password: values.CORE_DB_PASSWORD,
    },
    sse: {
      defaultPort: values.SSE_DEFAULT_PORT,
      timeoutMs: values.SSE_TIMEOUT_MS,
      isDbCheckEnabled: values.SSE_DB_CHECK === 'true',
      dbPort: values.SSE_DB_PORT,
    },
    heartbeatIntervalMs: values.HEARTBEAT_INTERVAL_SECONDS * 1000,
    // A full check also reads the databases, so it can never be more frequent than a heartbeat.
    checkIntervalMs:
      Math.max(values.CHECK_INTERVAL_SECONDS, values.HEARTBEAT_INTERVAL_SECONDS) * 1000,
    coreStatsIntervalMs: values.CORE_STATS_INTERVAL_SECONDS * 1000,
    followUpIntervalMs: values.FOLLOW_UP_INTERVAL_SECONDS * 1000,
    probeConcurrency: values.PROBE_CONCURRENCY,
    dbConcurrency: values.DB_CONCURRENCY,
    failureThreshold: values.FAILURE_THRESHOLD,
    syncLateMs: values.SYNC_LATE_MINUTES * 60_000,
    syncServiceName: values.SYNC_SERVICE_NAME,
    historyDays: values.HISTORY_DAYS,
    historyFile: path.resolve(ROOT_DIR, values.HISTORY_FILE),
    frontendDir: path.resolve(ROOT_DIR, '../frontend/dist'),
  };
}

/** Reads `.env` (when present) and returns the validated config. */
export function loadConfig() {
  if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  return parseConfig(process.env);
}
