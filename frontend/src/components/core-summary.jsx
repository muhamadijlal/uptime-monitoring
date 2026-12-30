import { useCallback, useMemo, useState } from 'react';
import { usePolling } from '../hooks/use-polling.js';
import { getCoreHeartbeats } from '../lib/api.js';
import { buildLinePath, findNearest, findOutages, getRange } from '../lib/chart.js';
import { EMPTY, formatMoment, formatNumber } from '../lib/format.js';
import { SYNC_SERVICE } from '../lib/status.js';
import { RangeChoices } from './controls.jsx';
import { Icon } from './icon.jsx';
import { TimeAxis, TraceChart } from './trace-chart.jsx';

const NEAREST_MS = 10 * 60_000;
const TEXT_TONES = { ok: '', warn: 'text-warn-text', bad: 'text-bad', unknown: 'text-mute' };

const toSyncText = ({ kind, label }) => [label, TEXT_TONES[kind]];

function toHealth(check, detail) {
  if (!check) return ['Memeriksa', 'text-mute'];
  if (!check.isOk) return ['Mati', 'text-bad'];
  if (check.isQueryFailed) return ['Query gagal', 'text-bad'];
  return [detail, ''];
}

const Row = ({ icon, label, note, value: [text, tone] }) => (
  <div className="flex flex-wrap justify-between gap-x-4 border-b border-line py-2">
    <dt className="flex items-center gap-[9px] text-mute">
      <Icon name={icon} />
      {label}
    </dt>
    <dd className={`flex items-center gap-2 font-semibold tabular-nums ${tone}`}>
      {text.startsWith('Aktif') && <span aria-hidden className="size-2 rounded-full bg-signal" />}
      {text}
    </dd>
    {note && <dd className="basis-full pl-6 text-sm break-all text-mute">{note}</dd>}
  </div>
);

function CoreHeartbeat({ pollMs }) {
  const [hours, setHours] = useState(3);
  const [hoverAt, setHoverAt] = useState(null);
  const load = useCallback(
    async (signal) => ({ rows: await getCoreHeartbeats(hours, signal), at: Date.now(), hours }),
    [hours],
  );
  const { data } = usePolling(load, pollMs);
  const chart = useMemo(() => {
    if (!data) return null;
    const range = getRange(data.hours, data.at);
    return {
      range,
      path: buildLinePath(data.rows, { key: 'ms', range, minTop: 20 }),
      outages: findOutages(data.rows, { key: 'ms', range }),
    };
  }, [data]);
  const row =
    data && (hoverAt === null ? data.rows.at(-1) : findNearest(data.rows, hoverAt, NEAREST_MS));
  const value = row ? (row.ms === null ? 'Mati' : `${row.ms} ms`) : EMPTY;
  return (
    <div className="min-w-0 flex-[3_1_520px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <div>
          Heartbeat server core <b className="font-semibold tabular-nums">{value}</b>
        </div>
        <RangeChoices value={hours} onChange={setHours} />
      </div>
      {chart ? (
        <>
          <TraceChart
            label={`Heartbeat server core, terakhir ${value}`}
            {...chart}
            height={180}
            hoverAt={hoverAt}
            onHover={setHoverAt}
          />
          <TimeAxis range={chart.range} hoverAt={hoverAt} />
        </>
      ) : (
        <div className="h-[204px]" />
      )}
    </div>
  );
}

export function CoreSummary({ core, now, pollMs }) {
  return (
    <section className="mt-6 flex flex-wrap items-end gap-x-12 gap-y-5">
      <div className="flex-[1_1_280px]">
        <h2 className="mb-1.5 text-[17px] font-semibold">Core</h2>
        <dl>
          <Row
            icon="clock"
            label="Update tbl_transaksi"
            value={[formatMoment(core.lastActivityAt, { now }), '']}
          />
          <Row
            icon="sync"
            label="JMParking Sync"
            note={core.syncPath}
            value={toSyncText(SYNC_SERVICE[core.sync])}
          />
          <Row
            icon="server"
            label="Server"
            value={toHealth(core.server, `Aktif, ${core.server?.ms} ms`)}
          />
          <Row icon="database" label="Database" value={toHealth(core.database, 'Aktif')} />
          <Row
            icon="transaction"
            label="Transaksi hari ini"
            value={[formatNumber(core.transactionsToday), '']}
          />
          <Row icon="alert" label="Notran hari ini" value={[formatNumber(core.notranToday), '']} />
        </dl>
      </div>
      <CoreHeartbeat pollMs={pollMs} />
    </section>
  );
}
