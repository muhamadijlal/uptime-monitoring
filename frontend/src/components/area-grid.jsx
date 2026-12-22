import { buildLinePath, getRange } from '../lib/chart.js';
import { EMPTY, formatMoment, formatNumber } from '../lib/format.js';
import { FILL, describeStatus } from '../lib/status.js';
import { AreaId } from './area-id.jsx';
import { Icon } from './icon.jsx';
import { Sparkline } from './trace-chart.jsx';

const SPARK_HOURS = 3;
const formatResponse = (area) => (area.responseMs === null ? '' : `${area.responseMs} ms`);
const hasPending = (area) => area.status.kind !== 'ok' && area.pending > 0;

const Grid = ({ children }) => (
  <div className="grid grid-cols-2 border-t border-l border-line-strong sm:grid-cols-3 lg:grid-cols-6">
    {children}
  </div>
);

const StatusLine = ({ area, now }) => (
  <span className="flex items-center gap-1.5">
    <Icon name={area.status.label === 'Memeriksa' ? 'loader' : area.status.kind} />
    {describeStatus(area.status, now)}
    <span className="ml-auto tabular-nums">{formatResponse(area)}</span>
  </span>
);

/** Areas always keep the same position, so each one is found in the same place. */
export function AreaGrid({ areas, now, onOpen }) {
  const range = getRange(SPARK_HOURS, now);
  return (
    <Grid>
      {areas.map((area) => (
        <button
          key={area.id}
          type="button"
          onClick={() => onOpen(area.id)}
          className={`flex flex-col border-r border-b border-line-strong px-3.5 py-3 text-left hover:underline focus-visible:-outline-offset-2 ${FILL[area.status.kind]}`}
        >
          <span className="mb-0.5 text-[17px] leading-tight font-semibold">
            {area.name}
            <AreaId id={area.id} />
          </span>
          <StatusLine area={area} now={now} />
          <Sparkline
            path={buildLinePath(area.spark, { key: 'ms', range, minTop: 60 })}
            className="stroke-current"
          />
          <span className="tabular-nums">
            {hasPending(area)
              ? `${formatNumber(area.pending)} belum sync`
              : `Trx ${formatMoment(area.lastTransactionAt, { now })}`}
          </span>
        </button>
      ))}
    </Grid>
  );
}

export function AreaPicker({ areas, now, selectedId, onOpen }) {
  return (
    <Grid>
      {areas.map((area) => (
        <button
          key={area.id}
          type="button"
          aria-pressed={area.id === selectedId}
          onClick={() => onOpen(area.id)}
          className={`flex min-h-[84px] flex-col justify-between border-r border-b border-line-strong px-3.5 py-3 text-left hover:underline focus-visible:-outline-offset-2 ${FILL[area.status.kind]} ${area.id === selectedId ? 'outline-2 -outline-offset-2 outline-ink' : ''}`}
        >
          <span className="text-[17px] leading-tight font-semibold">
            {area.name}
            <AreaId id={area.id} />
          </span>
          <StatusLine area={area} now={now} />
        </button>
      ))}
    </Grid>
  );
}

export const toPendingText = (area) => (area.pending === null ? EMPTY : formatNumber(area.pending));
