/**
 * One shared connection to `/api/stream` for the whole page. It closes while the tab is hidden:
 * a browser allows only a few open connections per server, across all tabs.
 */
export function createLive({ createSource, page }) {
  const listeners = new Set();
  let source = null;
  let isOpen = false;

  const disconnect = () => {
    source?.close();
    source = null;
    isOpen = false;
  };

  const sync = () => {
    if (listeners.size === 0 || page.hidden) return disconnect();
    if (source && source.readyState !== 2) return undefined;
    const current = createSource();
    source = current;
    current.addEventListener('open', () => {
      isOpen = true;
    });
    current.addEventListener('error', () => {
      isOpen = false; // The browser reconnects by itself; polling takes over meanwhile.
    });
    current.addEventListener('change', () => listeners.forEach((listener) => listener()));
    return undefined;
  };

  return {
    /** False also restarts a connection that the browser has given up on. */
    isConnected() {
      if (!isOpen) sync();
      return isOpen;
    },
    subscribe(listener) {
      if (listeners.size === 0) page.addEventListener('visibilitychange', sync);
      listeners.add(listener);
      sync();
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        page.removeEventListener('visibilitychange', sync);
        disconnect();
      };
    },
  };
}

export const live =
  typeof document === 'undefined'
    ? null
    : createLive({ createSource: () => new EventSource('/api/stream'), page: document });
