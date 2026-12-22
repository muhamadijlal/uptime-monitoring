const KEEP_ALIVE_MS = 25_000;
const GATHER_MS = 500;

/**
 * Pushes "something changed" to every open browser (Server-Sent Events). Only the signal is
 * sent; the page then loads what it shows. Changes close together are sent once.
 */
export function createEventStream({ gatherMs = GATHER_MS } = {}) {
  const clients = new Set();
  let gatherTimer = null;
  let isClosed = false;
  const writeAll = (text) => clients.forEach((res) => res.write(text));
  // A proxy closes a connection that stays silent for too long.
  const keepAlive = setInterval(() => writeAll(': tetap terhubung\n\n'), KEEP_ALIVE_MS);
  keepAlive.unref();

  return {
    open(_req, res) {
      if (isClosed) return res.status(503).end();
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no', // Nginx would otherwise hold the events back.
      });
      res.write('retry: 3000\n\n');
      clients.add(res);
      res.on('close', () => clients.delete(res));
      return undefined;
    },
    notify() {
      if (isClosed) return;
      gatherTimer ??= setTimeout(() => {
        gatherTimer = null;
        writeAll('event: change\ndata: {}\n\n');
      }, gatherMs);
    },
    close() {
      isClosed = true;
      clearInterval(keepAlive);
      clearTimeout(gatherTimer);
      clients.forEach((res) => res.end());
    },
  };
}
