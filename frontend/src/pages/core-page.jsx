import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AreaGrid } from '../components/area-grid.jsx';
import { AreaTable } from '../components/area-table.jsx';
import { AreaToolbar, Pagination } from '../components/area-toolbar.jsx';
import { Button, Choices } from '../components/controls.jsx';
import { CoreSummary } from '../components/core-summary.jsx';
import { Notice } from '../components/notice.jsx';
import { OpenIncidents } from '../components/open-incidents.jsx';
import { TransactionTable } from '../components/transaction-table.jsx';
import { createCheck } from '../lib/api.js';
import { useAreaList } from '../hooks/use-area-list.js';
import { formatMoment } from '../lib/format.js';

const VIEWS = [
  { value: 'grid', label: 'Kotak', icon: 'grid' },
  { value: 'list', label: 'Daftar', icon: 'list' },
];

function toHeadline(areas) {
  const count = (kind) => areas.filter((area) => area.status.kind === kind).length;
  const waiting = count('unknown');
  // An area with late sync still serves vehicles, so it counts as active.
  const parts = [`${count('ok') + count('warn')} area aktif`, `${count('bad')} mati`];
  return (waiting ? [...parts, `${waiting} belum terbaca`] : parts).join(', ');
}

function toSubline({ core, areas }) {
  if (!core.server) return 'Pengecekan pertama sedang berjalan.';
  if (!core.server.isOk) return 'Server core tidak bisa dijangkau dari server monitor.';
  if (!core.database.isOk) return 'Database core tidak bisa dibaca.';
  const late = areas.filter((area) => area.status.type === 'sync_late');
  if (late.length === 0) return core.sync === 'stopped' ? 'JMParking Sync mati.' : 'Core normal.';
  const names = late
    .map((area) => `${area.name} (${area.pending ?? 'belum diketahui'})`)
    .join(', ');
  return `Core normal. Sync berhenti dan transaksi menunggu di ${names}.`;
}

function RecheckButton({ onDone }) {
  const [state, setState] = useState('idle');
  const handleClick = async () => {
    setState('checking');
    try {
      await createCheck();
      await onDone();
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  const label = { idle: 'Cek ulang', checking: 'Mengecek', failed: 'Gagal, coba lagi' }[state];
  return (
    <Button
      icon={state === 'checking' ? 'loader' : 'sync'}
      className="min-w-[116px]"
      disabled={state === 'checking'}
      onClick={handleClick}
    >
      {label}
    </Button>
  );
}

export function CorePage({ overview, now, refresh, pollMs }) {
  const [view, setView] = useState('grid');
  const navigate = useNavigate();
  const openArea = (id) => navigate(`/sse/${encodeURIComponent(id)}`);
  const Areas = view === 'grid' ? AreaGrid : AreaTable;
  const { filtered, pageView, toolbar, pagination } = useAreaList(overview.areas);
  return (
    <main className="page pt-[22px] pb-7">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h1 className="text-[26px] leading-tight font-semibold">{toHeadline(overview.areas)}</h1>
          <p className="mt-1 text-mute">
            {toSubline(overview)} Dicek {formatMoment(overview.checkedAt, { now })}.
          </p>
        </div>
        <div className="flex items-center gap-[22px]">
          <Choices label="Tampilan area" options={VIEWS} value={view} onChange={setView} />
          <RecheckButton onDone={refresh} />
        </div>
      </div>
      {overview.notice && <Notice>{overview.notice}</Notice>}
      {overview.areas.length > 0 && <AreaToolbar {...toolbar} />}
      <section aria-label="Area" className="mt-5">
        {overview.areas.length === 0 && (
          <p className="border-y border-line py-6 text-mute">
            Belum ada area yang terbaca dari database core.
          </p>
        )}
        {overview.areas.length > 0 && filtered.length === 0 && (
          <p className="border-y border-line py-6 text-mute">Tidak ada area yang cocok.</p>
        )}
        {filtered.length > 0 && <Areas areas={pageView.items} now={now} onOpen={openArea} />}
        <Pagination view={pageView} {...pagination} />
      </section>
      <CoreSummary core={overview.core} now={now} pollMs={pollMs} />
      <div className="mt-[30px] flex flex-wrap gap-x-12 gap-y-7">
        <OpenIncidents incidents={overview.openIncidents} now={now} onOpen={openArea} />
        <section className="min-w-0 flex-[1_1_380px]">
          <h2 className="mb-0.5 text-[17px] font-semibold">Transaksi terakhir</h2>
          <div className="thin-scroll max-h-[340px] pr-1.5">
            <TransactionTable rows={overview.feed} now={now} hasArea />
          </div>
        </section>
      </div>
    </main>
  );
}
