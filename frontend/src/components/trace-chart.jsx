import { VIEW_HEIGHT, VIEW_WIDTH, buildTicks } from '../lib/chart.js';
import { formatClock, formatDuration } from '../lib/format.js';

const MIN_LABEL_WIDTH = 9;
const EDGE_PERCENT = 4;

const Path = ({ d, className, width = 1 }) =>
  d && (
    <path
      d={d}
      fill="none"
      className={className}
      strokeWidth={width}
      vectorEffect="non-scaling-stroke"
    />
  );

const Outage = ({ left, width, durationMs }) => (
  <div
    className="pointer-events-none absolute inset-y-0 flex min-w-0.5 items-center justify-center before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-bad"
    style={{ left: `${left}%`, width: `${width}%` }}
  >
    {width > MIN_LABEL_WIDTH && (
      <span className="relative bg-bg px-1.5 text-bad">mati {formatDuration(durationMs)}</span>
    )}
  </div>
);

/** Small trace without axes, for the area boxes. */
export const Sparkline = ({ path, className }) => (
  <svg
    aria-hidden
    viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
    preserveAspectRatio="none"
    className="my-1.5 block h-[34px] w-full"
  >
    <Path d={path} className={className} width={1.25} />
  </svg>
);

/** One trace on a shared time range, as a line (`path`) or bars (`barPath`). `hoverAt` is owned by the parent so charts move together. */
export function TraceChart({
  label,
  path,
  barPath,
  emptyText,
  outages = [],
  range,
  height,
  hoverAt,
  onHover,
}) {
  const { fromMs, toMs } = range;
  const grid = buildTicks(range)
    .map(({ left }) => `M${(left * 10).toFixed(1)} 0V${VIEW_HEIGHT}`)
    .join('');
  const handleMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    onHover(fromMs + ratio * (toMs - fromMs));
  };
  return (
    <div
      className="relative"
      style={{ height }}
      onPointerMove={handleMove}
      onPointerLeave={() => onHover(null)}
    >
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        preserveAspectRatio="none"
        className="block size-full"
      >
        <Path d={grid} className="stroke-line" />
        <Path d={path} className="stroke-signal" width={1.5} />
        {barPath && <path d={barPath} className="fill-signal" />}
      </svg>
      {emptyText && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="bg-bg px-1.5 text-mute">{emptyText}</span>
        </div>
      )}
      {outages.map((outage) => (
        <Outage key={outage.left} {...outage} />
      ))}
      {hoverAt !== null && (
        <div
          className="pointer-events-none absolute inset-y-0 border-l border-ink"
          style={{ left: `${((hoverAt - fromMs) / (toMs - fromMs)) * 100}%` }}
        />
      )}
    </div>
  );
}

export function TimeAxis({ range, hoverAt }) {
  const { fromMs, toMs } = range;
  const ticks = buildTicks(range).filter(
    ({ left }) => left > EDGE_PERCENT && left < 100 - EDGE_PERCENT,
  );
  const hoverLeft = hoverAt === null ? 0 : ((hoverAt - fromMs) / (toMs - fromMs)) * 100;
  return (
    <div aria-hidden className="relative h-6 border-t border-line-strong text-mute tabular-nums">
      {ticks.map(({ at, left }) => (
        <span key={at} className="absolute top-[3px] -translate-x-1/2" style={{ left: `${left}%` }}>
          {formatClock(at)}
        </span>
      ))}
      {hoverAt !== null && (
        <span
          className="absolute top-[3px] -translate-x-1/2 bg-ink px-1.5 text-bg"
          style={{ left: `${Math.min(98, Math.max(2, hoverLeft))}%` }}
        >
          {formatClock(hoverAt)}
        </span>
      )}
    </div>
  );
}
