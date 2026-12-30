import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pagination } from '../components/area-toolbar.jsx';
import { Icon, Loading } from '../components/icon.jsx';
import { usePolling } from '../hooks/use-polling.js';
import { paginate } from '../lib/area-filter.js';
import { getIncidents } from '../lib/api.js';
import { formatClock, formatDuration, formatMoment, getDayStart } from '../lib/format.js';

const PAGE_SIZES = [10, 25, 50, 100];
const HOUR_MS = 3_600_000;
const LAST_TICK_LIMIT = 0.92;
const LABEL_ROOM_PERCENT = 18;
const BAR_TONES = { bad: 'bg-bad', warn: 'bg-warn' };

function toHeadline(incidents) {
  const open = incidents.filter((incident) => incident.endedAt === null).length;
  if (incidents.length === 0) return 'Belum ada kejadian hari ini';
  return `${incidents.length} kejadian hari ini, ${open ? `${open} belum selesai` : 'semua selesai'}`;
}

function toState(incident) {
  return incident.endedAt === null ? ['Belum', 'text-bad font-semibold'] : ['Selesai', 'text-mute'];
}

function DayBar({ incident, dayStart, now }) {
  const toPercent = (at) => ((Math.max(at, dayStart) - dayStart) / (now - dayStart)) * 100;
  const left = Math.min(toPercent(incident.startedAt), 99.7);
  const width = toPercent(incident.endedAt ?? now) - left;
  // The time stands before the bar, or after it when there is no room on the left.
  const label =
    left > LABEL_ROOM_PERCENT
      ? { right: `${100 - left}%` }
      : { left: `${left + Math.max(width, 0.3)}%` };
  const isLabelInside = left <= LABEL_ROOM_PERCENT && left + width > 100 - LABEL_ROOM_PERCENT;
  return (
    <div className="relative h-[34px]">
      <div
        className={`absolute top-[11px] h-3 min-w-[3px] ${BAR_TONES[incident.kind]}`}
        style={{ left: `${left}%`, width: `${width}%` }}
      />
      <span
        className="absolute top-[7px] bg-bg px-1.5"
        style={isLabelInside ? { left: `${left}%` } : label}
      >
        {formatMoment(incident.startedAt, { now, hasSeconds: false })}
      </span>
    </div>
  );
}

function DayAxis({ dayStart, now }) {
  const elapsed = now - dayStart;
  // Early in the day three-hour steps would leave the axis empty.
  const stepMs = (elapsed > 6 * HOUR_MS ? 3 : 1) * HOUR_MS;
  const ticks = Array.from({ length: Math.ceil(elapsed / stepMs) }, (_, index) => index * stepMs);
  const visible = ticks.filter((offset) => offset === 0 || offset / elapsed < LAST_TICK_LIMIT);
  return (
    <div className="relative h-7">
      {visible.map((offset) => (
        <span
          key={offset}
          className={`absolute top-[5px] ${offset === 0 ? '' : '-translate-x-1/2'}`}
          style={{ left: `${(offset / elapsed) * 100}%` }}
        >
          {formatClock(dayStart + offset)}
        </span>
      ))}
      <span className="absolute top-[5px] right-0">kini</span>
    </div>
  );
}

export function IncidentsPage({ now, pollMs }) {
  const navigate = useNavigate();
  const { data, error } = usePolling(getIncidents, pollMs);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const changePageSize = (size) => {
    setPageSize(size);
    setPage(1);
  };
  if (!data)
    return (
      <main className="page py-6 text-mute">
        {error ? error.message : <Loading>Memuat kejadian</Loading>}
      </main>
    );
  const dayStart = getDayStart(now);
  const view = paginate(data, page, pageSize);
  return (
    <main className="page pt-[22px] pb-7">
      <h1 className="mb-[18px] text-2xl leading-tight font-semibold">{toHeadline(data)}</h1>
      {data.length === 0 ? (
        <p className="border-t border-line py-3 text-mute">
          Kejadian muncul di sini setelah pengecekan gagal beberapa kali berturut-turut.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table min-w-[960px]">
            <thead>
              <tr>
                <th scope="col" className="w-[12%]">
                  Area
                </th>
                <th scope="col" className="w-[27%]">
                  Dugaan kendala
                </th>
                <th scope="col" className="w-[43%]">
                  <DayAxis dayStart={dayStart} now={now} />
                </th>
                <th scope="col" className="num w-[9%]">
                  Lama
                </th>
                <th scope="col" className="num w-[9%]">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {view.items.map((incident) => {
                const [state, tone] = toState(incident);
                return (
                  <tr key={incident.id}>
                    <th scope="row">
                      {incident.areaId ? (
                        <button
                          type="button"
                          className="control min-w-[70px] text-left font-medium hover:underline"
                          onClick={() => navigate(`/sse/${encodeURIComponent(incident.areaId)}`)}
                        >
                          {incident.name}
                        </button>
                      ) : (
                        incident.name
                      )}
                    </th>
                    <td>
                      <span className="flex items-center gap-[9px] whitespace-normal">
                        <Icon name={incident.icon} />
                        {incident.cause}
                      </span>
                    </td>
                    <td>
                      <DayBar incident={incident} dayStart={dayStart} now={now} />
                    </td>
                    <td className="num">
                      {formatDuration((incident.endedAt ?? now) - incident.startedAt)}
                    </td>
                    <td className={`num ${tone}`}>{state}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        noun="kejadian"
        view={view}
        pageSizes={PAGE_SIZES}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={changePageSize}
      />
    </main>
  );
}
