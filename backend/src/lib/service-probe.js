import { execFile } from 'node:child_process';

const TIMEOUT_MS = 3000;
export const UNKNOWN_SERVICE = { state: 'unknown', path: null };
const RUNNING_STATES = new Set(['active', 'reloading']);

const runSystemctl = (args) =>
  new Promise((resolve, reject) => {
    execFile('systemctl', args, { timeout: TIMEOUT_MS }, (error, stdout) =>
      error ? reject(error) : resolve(stdout),
    );
  });

/**
 * Asks systemd on this machine about a service. Read-only and allowed without root.
 * @returns {Promise<{state: 'running'|'stopped'|'unknown', path: string|null}>} `path` is the unit
 * file. unknown: no systemd, or no such service here.
 */
export async function probeService(name, run = runSystemctl) {
  try {
    const output = await run(['show', '--property=LoadState,ActiveState,FragmentPath', '--', name]);
    const values = Object.fromEntries(output.split(/\r?\n/).map((line) => line.split('=', 2)));
    if (values.ActiveState === undefined || values.LoadState === 'not-found') {
      return UNKNOWN_SERVICE;
    }
    // "activating" is also what a service shows while it keeps crashing and restarting.
    const state = RUNNING_STATES.has(values.ActiveState) ? 'running' : 'stopped';
    return { state, path: values.FragmentPath || null };
  } catch {
    return UNKNOWN_SERVICE;
  }
}
