import { Navigate, Route, Routes } from 'react-router-dom';
import { Header } from './components/header.jsx';
import { Loading } from './components/icon.jsx';
import { Notice } from './components/notice.jsx';
import { useNow } from './hooks/use-now.js';
import { usePolling } from './hooks/use-polling.js';
import { getOverview } from './lib/api.js';
import { formatMoment } from './lib/format.js';
import { CorePage } from './pages/core-page.jsx';
import { IncidentsPage } from './pages/incidents-page.jsx';
import { SsePage } from './pages/sse-page.jsx';

const POLL_MS = 10_000;

export function App() {
  const now = useNow();
  const { data: overview, error, refresh } = usePolling(getOverview, POLL_MS);
  const pageProps = { overview, now, refresh, pollMs: POLL_MS };
  return (
    <>
      <Header />
      {error && (
        <div className="page">
          <Notice>
            Server monitor tidak bisa dihubungi.
            {overview?.checkedAt &&
              ` Yang tampil adalah data pukul ${formatMoment(overview.checkedAt, { now })}.`}
          </Notice>
        </div>
      )}
      {overview ? (
        <Routes>
          <Route path="/" element={<CorePage {...pageProps} />} />
          <Route path="/sse/:areaId?" element={<SsePage {...pageProps} />} />
          <Route path="/kejadian" element={<IncidentsPage {...pageProps} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      ) : (
        !error && (
          <main className="page py-6 text-mute">
            <Loading>Memuat data</Loading>
          </main>
        )
      )}
    </>
  );
}
