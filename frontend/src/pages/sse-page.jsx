import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AreaAside, AreaAsideLoading } from '../components/area-aside.jsx';
import { AreaId } from '../components/area-id.jsx';
import { AreaPicker } from '../components/area-grid.jsx';
import { AreaToolbar, Pagination } from '../components/area-toolbar.jsx';
import { AreaTraces, AreaTracesLoading } from '../components/area-traces.jsx';
import { Loading } from '../components/icon.jsx';
import { useAreaList } from '../hooks/use-area-list.js';
import { usePolling } from '../hooks/use-polling.js';
import { getArea } from '../lib/api.js';
import { formatDuration, formatMoment, formatNumber } from '../lib/format.js';
import { OUTLINED } from '../lib/status.js';

const KIND_ORDER = ['bad', 'warn', 'ok', 'unknown'];

/** Without a choice in the address, the area that needs attention most is opened. */
const findDefaultId = (areas) =>
  [...areas].sort(
    (a, b) => KIND_ORDER.indexOf(a.status.kind) - KIND_ORDER.indexOf(b.status.kind),
  )[0]?.id;

function describeArea(area) {
  if (area.analysis) return { head: area.analysis.head, why: area.analysis.why };
  if (!area.address) {
    return {
      head: 'IP SSE belum diatur',
      why: 'Isi IP SSE untuk area ini di menu Parking Area pada web core.',
    };
  }
  if (area.failureCount > 0) {
    return {
      head: 'Memeriksa gangguan',
      why: `Gagal ${area.failureCount} kali berturut-turut: ${area.probeDetail}. Status diputuskan setelah beberapa kali gagal.`,
    };
  }
  if (area.status.kind === 'unknown') return { head: 'Menunggu pengecekan pertama', why: '' };
  if (area.database === 'unknown') {
    return {
      head: 'SSE aktif',
      why: 'm=ping menjawab normal. Database area tidak terbaca dari server monitor, jadi status sync belum bisa dipastikan.',
    };
  }
  return { head: 'Semua normal', why: 'SSE, database, dan sync ke core berjalan.' };
}

/** Answers the question operations asks most: has the data arrived in core yet? */
function describeSync({ pending, pendingReadAt, syncEtaMs }, now) {
  if (pending === null) return 'Status sync belum diketahui.';
  const readAt = `(dibaca ${formatMoment(pendingReadAt, { now, hasSeconds: false })})`;
  if (pending === 0) return `Semua transaksi sudah masuk core ${readAt}.`;
  const eta = syncEtaMs === null ? '' : `, perkiraan selesai ${formatDuration(syncEtaMs)} lagi`;
  return `${formatNumber(pending)} transaksi belum masuk core${eta} ${readAt}.`;
}

/** The page keeps its titles while the area loads; only the content waits. */
function AreaDetailLoading({ summary, error, hours, onHoursChange }) {
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        {summary && (
          <span
            className={`rounded-[5px] px-3 text-xl leading-[38px] font-semibold ${OUTLINED[summary.status.kind]}`}
          >
            {summary.name}
            <AreaId id={summary.id} />
          </span>
        )}
        <h1 className="min-w-0 flex-[1_1_420px] text-[26px] leading-tight font-semibold text-mute">
          {error ? error.message : <Loading>Memuat data area</Loading>}
        </h1>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-12 gap-y-7 pb-7">
        <AreaTracesLoading hours={hours} onHoursChange={onHoursChange} />
        <AreaAsideLoading />
      </div>
    </>
  );
}

function AreaDetail({ id, now, pollMs, summary }) {
  const [hours, setHours] = useState(3);
  const load = useCallback(
    async (signal) => ({ area: await getArea(id, hours, signal), at: Date.now(), hours }),
    [id, hours],
  );
  const { data, error } = usePolling(load, pollMs);
  if (!data) {
    return (
      <AreaDetailLoading summary={summary} error={error} hours={hours} onHoursChange={setHours} />
    );
  }
  const { area } = data;
  const { head, why } = describeArea(area);
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <span
          className={`rounded-[5px] px-3 text-xl leading-[38px] font-semibold ${OUTLINED[area.status.kind]}`}
        >
          {area.name}
          <AreaId id={area.id} />
        </span>
        <div className="min-w-0 flex-[1_1_420px]">
          <h1 className="text-[26px] leading-tight font-semibold">{head}</h1>
          <p className="mt-1 max-w-[90ch]">
            {area.address && <span className="text-mute">{area.address}. </span>}
            {why}
          </p>
        </div>
      </div>
      <p className="mt-3 text-mute tabular-nums">
        Transaksi terakhir {formatMoment(area.lastTransactionAt, { now })},{' '}
        {formatNumber(area.transactionsToday)} transaksi dan {formatNumber(area.notranToday)} notran
        hari ini di core. {describeSync(area, now)}
      </p>
      <div className="mt-4 flex flex-wrap gap-x-12 gap-y-7 pb-7">
        <AreaTraces
          area={area}
          loadedAt={data.at}
          loadedHours={data.hours}
          hours={hours}
          onHoursChange={setHours}
        />
        <AreaAside area={area} now={now} />
      </div>
    </>
  );
}

export function SsePage({ overview, now, pollMs }) {
  const params = useParams();
  const navigate = useNavigate();
  const { filtered, pageView, toolbar, pagination } = useAreaList(overview.areas);
  const id = params.areaId ?? findDefaultId(overview.areas);
  if (!id)
    return (
      <main className="page py-6 text-mute">Belum ada area yang terbaca dari database core.</main>
    );
  return (
    <main className="page pt-5">
      <AreaToolbar {...toolbar} />
      <section aria-label="Pilih area" className="mt-4">
        {filtered.length === 0 ? (
          <p className="border-y border-line py-6 text-mute">Tidak ada area yang cocok.</p>
        ) : (
          <AreaPicker
            areas={pageView.items}
            now={now}
            selectedId={id}
            onOpen={(next) => navigate(`/sse/${encodeURIComponent(next)}`)}
          />
        )}
        <Pagination view={pageView} {...pagination} />
      </section>
      <AreaDetail
        key={id}
        id={id}
        now={now}
        pollMs={pollMs}
        summary={overview.areas.find((area) => area.id === id)}
      />
    </main>
  );
}
