/**
 * Remembers results for `ttlMs`. Callers that ask at the same moment share one load, and a
 * failed load is not remembered.
 */
export function createTimedCache(ttlMs) {
  const entries = new Map();
  return (key, load) => {
    const now = Date.now();
    for (const [oldKey, entry] of entries) if (entry.expiresAt <= now) entries.delete(oldKey);
    const cached = entries.get(key);
    if (cached) return cached.value;
    const entry = { value: load(), expiresAt: now + ttlMs };
    entries.set(key, entry);
    entry.value.catch(() => {
      if (entries.get(key) === entry) entries.delete(key);
    });
    return entry.value;
  };
}
