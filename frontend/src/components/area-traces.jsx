import { useMemo, useState } from 'react';
import {
  buildBarPath,
  buildLinePath,
  findNearest,
  findOutages,
  getRange,
  groupEntries,
} from '../lib/chart.js';
import { EMPTY, formatNumber } from '../lib/format.js';
import { Badge } from './badge.jsx';
import { RangeChoices } from './controls.jsx';
import { Icon, Loading } from './icon.jsx';
import { TimeAxis, TraceChart } from './trace-chart.jsx';

const NEAREST_MS = 10 * 60_000;
const TRACE_HEADS = {
  response: { id: 'response', icon: 'pulse', name: 'Respons SSE', height: 170 },
  database: { id: 'database', icon: 'database', name: 'Database', height: 64 },
  sync: { id: 'sync', icon: 'sync', name: 'Belum sync ke core', height: 64 },
  entries: { id: 'entries', icon: 'transaction', name: 'Transaksi', height: 64 },
};
const UNREAD = { kind: 'unknown', label: 'Tidak terbaca' };
const RESPONSE_OK = { kind: 'ok', label: 'Aktif' };
const DATABASE_BADGES = {
  ok: { kind: 'ok', label: 'Aktif' },
  down: { kind: 'bad', label: 'Mati' },
  unknown: UNREAD,
};
const SYNC_BADGES = {
  ok: { kind: 'ok', label: 'Aktif' },
  late: { kind: 'warn', label: 'Mati' },
  catching_up: { kind: 'warn', label: 'Sedang sync' },
  unknown: UNREAD,
};

const formatReading = (row, key, unit) =>
  row?.[key] === null || row?.[key] === undefined ? EMPTY : `${formatNumber(row[key])} ${unit}`;

function toResponseBadge({ status, responseMs }) {
  if (status.kind === 'bad') return status.type === 'db_down' ? RESPONSE_OK : status;
  return responseMs === null ? { kind: 'unknown', label: status.label } : RESPONSE_OK;
}

function buildTraces(area, range) {
  const { heartbeats, entries } = area;
  const line = (key, minTop) => buildLinePath(heartbeats, { key, range, minTop });
  const { bars, sizeMs } = groupEntries(entries ?? [], range);
  const minutes = sizeMs / 60_000;
  const reading = (key, unit) => (at) =>
    formatReading(
      at === null ? heartbeats.at(-1) : findNearest(heartbeats, at, NEAREST_MS),
      key,
      unit,
    );
  const readEntries = (at) => {
    if (!entries) return EMPTY;
    const slot = Math.floor((at ?? range.toMs) / sizeMs) * sizeMs;
    return `${bars.find((bar) => bar.at === slot)?.total ?? 0} per ${minutes === 1 ? 'menit' : `${minutes} menit`}`;
  };
  return [
    {
      ...TRACE_HEADS.response,
      badge: toResponseBadge(area),
      path: line('ms', 60),
      outages: findOutages(heartbeats, { key: 'ms', range }),
      read: reading('ms', 'ms'),
    },
    {
      ...TRACE_HEADS.database,
      badge: DATABASE_BADGES[area.database],
      path: line('dbMs', 60),
      read: reading('dbMs', 'ms'),
    },
    {
      ...TRACE_HEADS.sync,
      badge: SYNC_BADGES[area.sync],
      path: line('pending', 10),
      read: reading('pending', 'trx'),
    },
    {
      ...TRACE_HEADS.entries,
      badge: entries ? null : UNREAD,
      path: buildBarPath(bars, range),
      read: readEntries,
    },
  ];
}

/** Same titles as the loaded traces, so only the charts wait for the data. */
export function AreaTracesLoading({ hours, onHoursChange }) {
  return (
    <section className="min-w-0 flex-[2.4_1_560px]">
      <div className="flex justify-end">
        <RangeChoices value={hours} onChange={onHoursChange} />
      </div>
      {Object.values(TRACE_HEADS).map(({ id, icon, name, height }) => (
        <div key={id} className="pt-2">
          <span className="flex items-center gap-[7px] font-semibold">
            <Icon name={icon} />
            {name}
          </span>
          <div className="flex items-center border-b border-line text-mute" style={{ height }}>
            <Loading>Memuat data area</Loading>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Four traces on one time axis: when they are read together, the first one to break is the cause. */
export function AreaTraces({ area, loadedAt, loadedHours, hours, onHoursChange }) {
  const [hoverAt, setHoverAt] = useState(null);
  const { range, traces } = useMemo(() => {
    const nextRange = getRange(loadedHours, loadedAt);
    return { range: nextRange, traces: buildTraces(area, nextRange) };
  }, [area, loadedAt, loadedHours]);
  return (
    <section className="min-w-0 flex-[2.4_1_560px]">
      <div className="flex justify-end">
        <RangeChoices value={hours} onChange={onHoursChange} />
      </div>
      {traces.map(({ id, icon, name, height, badge, path, outages, read }) => (
        <div key={id} className="pt-2">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-[7px] font-semibold">
              <Icon name={icon} />
              {name}
            </span>
            {badge && <Badge kind={badge.kind}>{badge.label}</Badge>}
            <span className="ml-auto tabular-nums">{read(hoverAt)}</span>
          </div>
          <TraceChart
            label={`${name}, terakhir ${read(null)}`}
            path={path}
            outages={outages}
            range={range}
            height={height}
            hoverAt={hoverAt}
            onHover={setHoverAt}
          />
        </div>
      ))}
      <TimeAxis range={range} hoverAt={hoverAt} />
    </section>
  );
}
