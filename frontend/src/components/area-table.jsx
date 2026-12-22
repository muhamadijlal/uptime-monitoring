import { EMPTY, formatMoment, formatNumber } from '../lib/format.js';
import { describeStatus } from '../lib/status.js';
import { AreaId } from './area-id.jsx';
import { toPendingText } from './area-grid.jsx';
import { Badge } from './badge.jsx';

export function AreaTable({ areas, now, onOpen }) {
  return (
    <div className="overflow-x-auto">
      <table className="data-table min-w-[900px]">
        <thead>
          <tr>
            <th scope="col">Area</th>
            <th scope="col">Status</th>
            <th scope="col">IP</th>
            <th scope="col" className="num">
              Respons
            </th>
            <th scope="col" className="num">
              Transaksi terakhir
            </th>
            <th scope="col" className="num">
              Trx hari ini
            </th>
            <th scope="col" className="num">
              Notran hari ini
            </th>
            <th scope="col" className="num">
              Belum sync
            </th>
          </tr>
        </thead>
        <tbody>
          {areas.map((area) => (
            <tr key={area.id}>
              <th scope="row">
                <button
                  type="button"
                  onClick={() => onOpen(area.id)}
                  className="control min-w-[90px] text-left font-semibold hover:underline"
                >
                  {area.name}
                  <AreaId id={area.id} />
                </button>
              </th>
              <td>
                <Badge kind={area.status.kind}>{describeStatus(area.status, now)}</Badge>
              </td>
              <td>{area.address ?? EMPTY}</td>
              <td className="num">{area.responseMs === null ? EMPTY : `${area.responseMs} ms`}</td>
              <td className="num">{formatMoment(area.lastTransactionAt, { now })}</td>
              <td className="num">{formatNumber(area.transactionsToday)}</td>
              <td className="num">{formatNumber(area.notranToday)}</td>
              <td className={`num ${area.status.kind === 'warn' ? 'text-warn-text' : ''}`}>
                {toPendingText(area)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
