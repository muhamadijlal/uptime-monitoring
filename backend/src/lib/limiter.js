/**
 * Runs at most `max` tasks at the same time; the rest wait for a free slot.
 * @returns {<T>(task: () => Promise<T>) => Promise<T>}
 */
export function createLimiter(max) {
  const waiting = [];
  let running = 0;

  const release = () => {
    const next = waiting.shift();
    // The slot is handed over directly, so the count only drops when nobody waits.
    if (next) next();
    else running -= 1;
  };

  return async (task) => {
    if (running < max) running += 1;
    else await new Promise((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      release();
    }
  };
}
