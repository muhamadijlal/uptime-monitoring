const HOST_PATTERN = /^[a-z0-9][a-z0-9.-]*$/i;
const HOST_PORT_PATTERN = /^(?:https?:\/\/)?([^/:]+)(?::(\d{1,5}))?\/?$/i;

function decodeJson(encoded) {
  try {
    return JSON.parse(Buffer.from(String(encoded ?? ''), 'base64').toString('utf8')) ?? {};
  } catch {
    return {}; // An area without SSE settings is normal and shown as "Belum diatur".
  }
}

/**
 * Decodes `tbl_area.sseconn` (base64 JSON written by the core web app).
 * @returns {{host: string|null, port: number, db: object|null}} `db` holds credentials: keep it in memory only.
 */
export function parseSseConnection(encoded, { defaultPort, dbPort }) {
  const settings = decodeJson(encoded);
  const [, host, port] = HOST_PORT_PATTERN.exec(String(settings.ipsse ?? '').trim()) ?? [];
  if (!host || !HOST_PATTERN.test(host)) return { host: null, port: defaultPort, db: null };
  const hasDbAccess = Boolean(settings.dbsse && settings.usersse && settings.passsse);
  return {
    host,
    port: Number(port ?? defaultPort),
    db: hasDbAccess
      ? {
          host,
          port: dbPort,
          database: settings.dbsse,
          user: settings.usersse,
          password: settings.passsse,
        }
      : null,
  };
}
