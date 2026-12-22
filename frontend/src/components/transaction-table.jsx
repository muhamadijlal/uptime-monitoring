import { EMPTY, formatMoment } from '../lib/format.js';

const IN_CORE_TEXT = { true: 'Sudah', false: 'Belum', null: EMPTY };

export function TransactionTable({ rows, now, hasArea = false }) {
  if (rows.length === 0) return <p className="py-2 text-mute">Belum ada transaksi hari ini.</p>;
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th scope="col">Jam</th>
          <th scope="col">ID transaksi</th>
          {hasArea && <th scope="col">Area</th>}
          <th scope="col">Di core</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.areaId}-${row.id}-${row.isInCore}`}>
            <td>{formatMoment(row.at, { now })}</td>
            <th scope="row">{row.id}</th>
            {hasArea && <td>{row.areaName}</td>}
            <td className={row.isInCore === false ? 'text-warn-text' : 'text-mute'}>
              {IN_CORE_TEXT[row.isInCore]}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
