import { formatMoment } from '../lib/format.js';
import { Badge } from './badge.jsx';
import { Loading } from './icon.jsx';
import { TransactionTable } from './transaction-table.jsx';

const Title = ({ children }) => (
  <h2 className="mt-5 mb-2 text-[17px] font-semibold first:mt-1.5">{children}</h2>
);

export function AreaAsideLoading() {
  return (
    <section className="min-w-0 flex-[1_1_300px]">
      <Title>Urutan kejadian</Title>
      <p className="text-mute">
        <Loading>Memuat data area</Loading>
      </p>
      <Title>Transaksi terakhir</Title>
      <p className="text-mute">
        <Loading>Memuat data area</Loading>
      </p>
    </section>
  );
}

export function AreaAside({ area, now }) {
  return (
    <section className="min-w-0 flex-[1_1_300px]">
      <Title>Urutan kejadian</Title>
      {area.events.length === 0 && <p className="text-mute">Belum ada kejadian yang tercatat.</p>}
      {area.events.map((event) => (
        <div key={`${event.at}-${event.category}-${event.text}`} className="flex gap-4 py-[3px]">
          <span className="min-w-[38px] shrink-0 text-mute tabular-nums">
            {formatMoment(event.at, { now, hasSeconds: false })}
          </span>
          <span>
            {event.category && (
              <>
                <Badge kind="unknown">{event.category}</Badge>{' '}
              </>
            )}
            {event.text}
          </span>
        </div>
      ))}
      {area.analysis && (
        <>
          <Title>Langkah penanganan</Title>
          <ol className="list-decimal pl-[18px]">
            {area.analysis.steps.map((step) => (
              <li key={step} className="py-0.5">
                {step}
              </li>
            ))}
          </ol>
        </>
      )}
      <Title>Transaksi terakhir</Title>
      <TransactionTable rows={area.transactions} now={now} />
    </section>
  );
}
