const REQUEST_TIMEOUT_MS = 30_000;
const CHECK_TIMEOUT_MS = 120_000; // With many dead areas a full check takes a while.

/**
 * Calls the monitor API and unwraps `data`.
 * @throws {Error} with a message that can be shown to the user.
 */
async function request(
  path,
  { method = 'GET', body, signal, timeoutMs = REQUEST_TIMEOUT_MS } = {},
) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const response = await fetch(`/api${path}`, {
    method,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: body && { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null); // A proxy error page is not JSON.
  if (!payload?.success) {
    throw new Error(payload?.error?.message ?? 'Server monitor tidak bisa dihubungi');
  }
  return payload.data;
}

export const getOverview = (signal) => request('/overview', { signal });
export const getCoreHeartbeats = (hours, signal) =>
  request(`/core/heartbeats?hours=${hours}`, { signal });
export const getArea = (id, hours, signal) =>
  request(`/areas/${encodeURIComponent(id)}?hours=${hours}`, { signal });
export const getIncidents = (signal) => request('/incidents', { signal });
export const createCheck = () =>
  request('/checks', { method: 'POST', timeoutMs: CHECK_TIMEOUT_MS });
