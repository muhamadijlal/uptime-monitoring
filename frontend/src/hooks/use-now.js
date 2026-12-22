import { useEffect, useState } from 'react';

/** Current time, refreshed on an interval, for clocks and "since" durations. */
export function useNow(intervalMs = 10_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
