import mysql from 'mysql2';

const QUERY_TIMEOUT_MS = 10_000;

// READ ONLY makes the server refuse any write from this app. The time limit has a different
// name on MariaDB and MySQL; the one that is unknown to the server fails and is ignored.
const SESSION_STATEMENTS = [
  'SET SESSION TRANSACTION READ ONLY',
  `SET SESSION max_statement_time = ${QUERY_TIMEOUT_MS / 1000}`,
  `SET SESSION max_execution_time = ${QUERY_TIMEOUT_MS}`,
];

/** Creates a lazy pool whose every connection is read-only and time-limited. */
export function createReadOnlyPool({ connectionLimit = 4, connectTimeoutMs = 5000, ...access }) {
  const pool = mysql.createPool({
    ...access,
    connectionLimit,
    connectTimeout: connectTimeoutMs,
    dateStrings: true,
    waitForConnections: true,
  });
  pool.on('connection', (connection) => {
    for (const statement of SESSION_STATEMENTS) connection.query(statement, () => {});
  });
  const promisePool = pool.promise();
  return {
    query: async (sql, values = []) => {
      const [rows] = await promisePool.query({ sql, values, timeout: QUERY_TIMEOUT_MS + 2000 });
      return rows;
    },
    close: () => promisePool.end(),
  };
}
