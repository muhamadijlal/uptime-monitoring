import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { after, test } from 'node:test';
import { parseConfig } from '../src/config/index.js';
import { probeSse } from '../src/lib/network-probe.js';
import { probeService } from '../src/lib/service-probe.js';
import { parseSseConnection } from '../src/lib/sse-connection.js';
import { fromWibDateTime, getWibDayStart, toWibDateTime } from '../src/lib/wib-time.js';
import { downsample } from '../src/services/dashboard.service.js';

const servers = [];
after(() => servers.forEach((server) => server.close()));
const listen = async (server) => {
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
};
const serve = (status, body) =>
  listen(http.createServer((_req, res) => res.writeHead(status).end(body)));
const probe = (port, isAlive = false) =>
  probeSse({ host: '127.0.0.1', port, timeoutMs: 500 }, async () => isAlive);

test('probeSse classifies every kind of answer', async () => {
  assert.equal((await probe(await serve(200, '{"status":0,"msg":"OK"}'))).result, 'ok');
  assert.equal((await probe(await serve(200, '{"status":9,"msg":"DB"}'))).result, 'error');
  assert.equal((await probe(await serve(200, '<b>Fatal error</b>'))).result, 'error');
  assert.equal((await probe(await serve(500, '{"status":0}'))).result, 'error');
  const closed = net.createServer();
  const closedPort = await listen(closed);
  await new Promise((resolve) => closed.close(resolve));
  assert.equal((await probe(closedPort)).result, 'down');
  const silentPort = await listen(net.createServer(() => {}));
  assert.equal((await probe(silentPort, true)).result, 'down');
  assert.equal((await probe(silentPort, false)).result, 'unreachable');
});

test('WIB conversion does not depend on the machine timezone', () => {
  const moment = Date.UTC(2026, 11, 22, 18, 30);
  assert.equal(toWibDateTime(moment), '2026-12-23 01:30:00');
  assert.equal(fromWibDateTime('2026-12-23 01:30:00'), moment);
  assert.equal(toWibDateTime(getWibDayStart(moment)), '2026-12-23 00:00:00');
  assert.equal(fromWibDateTime('0000-00-00 00:00:00'), null);
});

test('parseSseConnection reads the core format and rejects unsafe hosts', () => {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64');
  const defaults = { defaultPort: 80, dbPort: 3306 };
  const full = { ipsse: '10.0.0.5', dbsse: 'db', usersse: 'u', passsse: 'p' };
  assert.equal(parseSseConnection(encode(full), defaults).db.host, '10.0.0.5');
  assert.equal(parseSseConnection(encode({ ipsse: '10.0.0.5:8080' }), defaults).port, 8080);
  assert.equal(parseSseConnection(encode({ ipsse: '-c 9' }), defaults).host, null);
  assert.equal(parseSseConnection(null, defaults).host, null);
});

test('downsample keeps a short outage visible', () => {
  const rows = [10, null, 12, 11].map((ms, index) => ({ at: index, ms }));
  assert.deepEqual(
    downsample(rows, { fromMs: 0, toMs: 4, points: 2 }).map((row) => row.ms),
    [null, 12],
  );
});

test('config errors name the variable but never its value', () => {
  const env = { CORE_DB_HOST: 'x', CORE_DB_NAME: 'x', CORE_DB_USER: 'x', PORT: 'rahasia' };
  assert.throws(
    () => parseConfig(env),
    (error) => /PORT/.test(error.message) && !/rahasia/.test(error.message),
  );
});

test('probeService reads the state and unit file that systemd reports', async () => {
  const path = '/etc/systemd/system/x.service';
  const probe = (load, active, file = path) =>
    probeService(
      'x.service',
      async () => `LoadState=${load}\nActiveState=${active}\nFragmentPath=${file}\n`,
    );
  assert.deepEqual(await probe('loaded', 'active'), { state: 'running', path });
  assert.deepEqual(await probe('loaded', 'inactive'), { state: 'stopped', path });
  assert.deepEqual(await probe('loaded', 'failed'), { state: 'stopped', path });
  const unknown = { state: 'unknown', path: null };
  assert.deepEqual(await probe('not-found', 'inactive', ''), unknown);
  const failing = () => Promise.reject(new Error('ENOENT'));
  assert.deepEqual(await probeService('x.service', failing), unknown);
});
