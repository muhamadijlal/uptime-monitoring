import { execFile } from 'node:child_process';
import net from 'node:net';
import { performance } from 'node:perf_hooks';

const PING_TIMEOUT_MS = 2000;
const MAX_BODY_CHARS = 4000;
const REFUSED = 'ECONNREFUSED';

const elapsedSince = (startedAt) => Math.max(1, Math.round(performance.now() - startedAt));
const getErrorCode = (error) => error.cause?.code ?? error.code ?? error.name;

/**
 * Opens a TCP connection. A refused connection still proves that the host is up.
 * @returns {Promise<{isHostUp: boolean, ms: number|null, code: string|null}>}
 */
export function probeTcp({ host, port, timeoutMs }) {
  return new Promise((resolve) => {
    const startedAt = performance.now();
    const socket = net.connect({ host, port });
    const finish = (isHostUp, code) => {
      socket.destroy();
      resolve({ isHostUp, ms: isHostUp ? elapsedSince(startedAt) : null, code });
    };
    socket.setTimeout(timeoutMs, () => finish(false, 'ETIMEDOUT'));
    socket.once('connect', () => finish(true, null));
    socket.once('error', (error) => finish(error.code === REFUSED, error.code));
  });
}

/** Sends one ICMP ping through the system command. */
export function pingHost(host) {
  const args =
    process.platform === 'win32'
      ? ['-n', '1', '-w', String(PING_TIMEOUT_MS), host]
      : ['-c', '1', '-W', String(PING_TIMEOUT_MS / 1000), host];
  return new Promise((resolve) => {
    // Windows exits with 0 for "Destination host unreachable", so the reply's TTL is the proof.
    execFile('ping', args, { timeout: PING_TIMEOUT_MS * 2 }, (error, stdout) =>
      resolve(!error && /ttl[=:]/i.test(stdout)),
    );
  });
}

function parsePingBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null; // Not JSON: the caller reports it as a faulty answer.
  }
}

/**
 * Calls `/?m=ping` and tells a dead service apart from an unreachable machine.
 * @returns {Promise<{result: 'ok'|'error'|'down'|'unreachable', ms: number|null, detail: string}>}
 */
export async function probeSse({ host, port, timeoutMs }, isHostAlive = pingHost) {
  const startedAt = performance.now();
  try {
    const response = await fetch(`http://${host}:${port}/?m=ping`, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
    });
    const body = parsePingBody((await response.text()).slice(0, MAX_BODY_CHARS));
    const ms = elapsedSince(startedAt);
    if (response.ok && Number(body?.status ?? NaN) === 0) return { result: 'ok', ms, detail: 'OK' };
    const reason = body?.msg ? String(body.msg).slice(0, 120) : `HTTP ${response.status}`;
    return { result: 'error', ms, detail: reason };
  } catch (error) {
    const code = getErrorCode(error);
    if (code === REFUSED || code === 'ECONNRESET' || code === 'UND_ERR_SOCKET') {
      return { result: 'down', ms: null, detail: 'Koneksi ditolak' };
    }
    const isAlive = await isHostAlive(host);
    return isAlive
      ? { result: 'down', ms: null, detail: 'Ping dibalas, port tidak menjawab' }
      : { result: 'unreachable', ms: null, detail: 'Ping dan port tidak menjawab' };
  }
}
