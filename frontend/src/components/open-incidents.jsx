import { formatMoment, formatNumber } from '../lib/format.js';
import { FILL } from '../lib/status.js';
import { Button } from './controls.jsx';
import { Icon } from './icon.jsx';

const describe = (incident, now) =>
  [
    `sejak ${formatMoment(incident.startedAt, { now, hasSeconds: false })}`,
    incident.pending > 0 && `${formatNumber(incident.pending)} transaksi belum sync`,
  ]
    .filter(Boolean)
    .join(', ');

export function OpenIncidents({ incidents, now, onOpen }) {
  return (
    <section className="min-w-0 flex-[1.3_1_440px]">
      <h2 className="mb-1.5 text-[17px] font-semibold">Perlu ditangani</h2>
      {incidents.length === 0 && (
        <p className="border-t border-line py-2.5 text-mute">
          Tidak ada. Semua yang terpantau normal.
        </p>
      )}
      <div className="thin-scroll max-h-[340px] pr-1.5">
        {incidents.map((incident) => (
          <div key={incident.id} className="flex items-center gap-4 border-t border-line py-2.5">
            <span
              className={`flex w-[132px] shrink-0 items-center gap-[7px] rounded-[3px] px-2.5 py-1 font-semibold ${FILL[incident.kind]}`}
            >
              <Icon name={incident.icon} />
              <span className="truncate">{incident.name}</span>
            </span>
            <div className="min-w-0 grow">
              <div className="font-medium">{incident.cause}</div>
              <div className="text-mute">{describe(incident, now)}</div>
            </div>
            {incident.areaId && (
              <Button
                trailingIcon="go"
                aria-label={`Buka SSE ${incident.name}`}
                onClick={() => onOpen(incident.areaId)}
              >
                Buka
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
