import { useCallback, useEffect, useRef, useState } from 'react';
import { live } from '../lib/live.js';

const MAX_SILENCE_MS = 60_000;

/**
 * Loads now and whenever the server reports a change. The interval is the backup for when the
 * live connection is lost. Pauses while the tab is hidden. On failure the last data stays, so
 * the screen never goes blank. Pass a memoized `load`; a new one starts over.
 * @param {(signal: AbortSignal) => Promise<any>} load
 */
export function usePolling(load, intervalMs) {
  const [result, setResult] = useState({ data: null, error: null, source: null });
  const refreshRef = useRef(async () => {});

  useEffect(() => {
    const controller = new AbortController();
    let lastRunAt = 0;
    const run = async () => {
      lastRunAt = Date.now();
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) setResult({ data, error: null, source: load });
      } catch (error) {
        if (controller.signal.aborted) return;
        setResult((previous) => ({ ...previous, error }));
      }
    };
    const runWhenVisible = () => {
      if (!document.hidden) run();
    };
    const runAsBackup = () => {
      if (!live.isConnected() || Date.now() - lastRunAt > MAX_SILENCE_MS) runWhenVisible();
    };
    refreshRef.current = run;
    run();
    const unsubscribe = live.subscribe(runWhenVisible);
    const timer = setInterval(runAsBackup, intervalMs);
    document.addEventListener('visibilitychange', runWhenVisible);
    return () => {
      controller.abort();
      unsubscribe();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', runWhenVisible);
    };
  }, [load, intervalMs]);

  const refresh = useCallback(() => refreshRef.current(), []);
  return { data: result.data, error: result.error, isStale: result.source !== load, refresh };
}
