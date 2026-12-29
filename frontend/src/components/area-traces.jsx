import { useMemo, useState } from 'react';
import {
  buildBarPath,
  buildLinePath,
  findNearest,
  findOutages,
  getRange,
  groupBars,
} from '../lib/chart.js';
import { EMPTY, formatNumber } from '../lib/format.js';
import { Badge } from './badge.jsx';
import { RangeChoices } from './controls.jsx';
import { Icon, Loading } from './icon.jsx';
import { TimeAxis, TraceChart } from './trace-chart.jsx';

const NEAREST_MS = 10 * 60_000;
// Databases are read every 10 minutes; one missed reading does not break the line.
const DATABASE_SPACING_MS = 25 * 60_000;
const TRACE_HEADS = {
  response: { id: 'response', icon: 'pulse', name: 'Respons SSE', height: 170 },
  database: { id: 'database', icon: 'database', name: 'Koneksi database', height: 110 },
  entries: { id: 'entries', icon: 'transaction', name: 'Kendaraan masuk', height: 110 },
  exits: { id: 'exits', icon: 'transaction', name: 'Kendaraan keluar', height: 110 },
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

function buildBarTrace(head, { rows, range, emptyText }) {
  if (!rows) return { ...head, badge: UNREAD, read: () => EMPTY };
  const groups = groupBars(rows, range);
  const { bars, sizeMs } = groups;
  const minutes = sizeMs / 60_000;
  const unit = minutes === 60 ? 'jam' : `${minutes} menit`;
  const total = bars.reduce((sum, bar) => sum + bar.total, 0);
  return {
    ...head,
    barPath: buildBarPath(groups, range),
    emptyText: bars.length === 0 ? emptyText : null,
    read: (at) => {
      if (at === null) return `${formatNumber(total)} dalam ${range.hours} jam`;
      const slot = Math.floor(at / sizeMs) * sizeMs;
      return `${formatNumber(bars.find((bar) => bar.at === slot)?.total ?? 0)} per ${unit}`;
    },
  };
}

function buildDatabaseTrace({ database, databaseReadings }, range) {
  const path = buildLinePath(databaseReadings, {
    key: 'dbMs',
    range,
    minTop: 60,
    minSpacingMs: DATABASE_SPACING_MS,
  });
  const waiting = database === 'ok' ? 'Menunggu pembacaan berikutnya' : 'Database tidak terbaca';
  return {
    ...TRACE_HEADS.database,
    badge: DATABASE_BADGES[database],
    path,
    emptyText: path.includes('L') ? null : waiting,
    read: (at) =>
      formatReading(
        at === null ? databaseReadings.at(-1) : findNearest(databaseReadings, at, NEAREST_MS),
        'dbMs',
        'ms',
      ),
  };
}

function buildTraces(area, range) {
  const { heartbeats, entries, exits } = area;
  return [
    {
      ...TRACE_HEADS.response,
      badge: toResponseBadge(area),
      path: buildLinePath(heartbeats, { key: 'ms', range, minTop: 60 }),
      outages: findOutages(heartbeats, { key: 'ms', range }),
      read: (at) =>
        formatReading(
          at === null ? heartbeats.at(-1) : findNearest(heartbeats, at, NEAREST_MS),
          'ms',
          'ms',
        ),
    },
    buildDatabaseTrace(area, range),
    buildBarTrace(TRACE_HEADS.entries, {
      rows: entries,
      range,
      emptyText: 'Belum ada kendaraan masuk',
    }),
    buildBarTrace(TRACE_HEADS.exits, {
      rows: exits,
      range,
      emptyText: 'Belum ada kendaraan keluar',
    }),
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
        <div key={id} className="pt-2 pb-5">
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

/** Separate traces that share one time range, so a drop in traffic can be compared with the SSE response. */
export function AreaTraces({ area, loadedAt, loadedHours, hours, onHoursChange }) {
  const [hoverAt, setHoverAt] = useState(null);
  const { range, traces } = useMemo(() => {
    const nextRange = getRange(loadedHours, loadedAt);
    return { range: nextRange, traces: buildTraces(area, nextRange) };
  }, [area, loadedAt, loadedHours]);
  return (
    <section className="min-w-0 flex-[2.4_1_560px]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="flex items-center gap-2">
          Sync ke core
          <Badge kind={SYNC_BADGES[area.sync].kind}>{SYNC_BADGES[area.sync].label}</Badge>
        </span>
        <div className="ml-auto">
          <RangeChoices value={hours} onChange={onHoursChange} />
        </div>
      </div>
      {traces.map(({ id, icon, name, height, badge, read, ...chart }) => (
        <div key={id} className="pt-2 pb-5">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-[7px] font-semibold">
              <Icon name={icon} />
              {name}
            </span>
            {badge && <Badge kind={badge.kind}>{badge.label}</Badge>}
            <span className="ml-auto tabular-nums">{read(hoverAt)}</span>
          </div>
          <TraceChart
            {...chart}
            label={`${name}, ${read(null)}`}
            range={range}
            height={height}
            hoverAt={hoverAt}
            onHover={setHoverAt}
          />
          <TimeAxis range={range} hoverAt={hoverAt} />
        </div>
      ))}
    </section>
  );
}
