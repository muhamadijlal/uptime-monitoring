import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLive } from '../src/lib/live.js';

class FakeSource extends EventTarget {
  readyState = 0;
  close() {
    this.readyState = 2;
  }
}

function build() {
  const sources = [];
  const page = Object.assign(new EventTarget(), { hidden: false });
  const createSource = () => sources[sources.push(new FakeSource()) - 1];
  return { sources, page, live: createLive({ createSource, page }) };
}

test('all listeners share one connection, closed with the last one', () => {
  const { live, sources } = build();
  let calls = 0;
  const stops = [live.subscribe(() => (calls += 1)), live.subscribe(() => (calls += 1))];
  sources[0].dispatchEvent(new Event('open'));
  sources[0].dispatchEvent(new Event('change'));
  assert.equal(sources.length, 1);
  assert.equal(calls, 2);
  assert.equal(live.isConnected(), true);
  stops.forEach((stop) => stop());
  assert.equal(sources[0].readyState, 2);
});

test('a hidden tab disconnects and a visible one connects again', () => {
  const { live, sources, page } = build();
  live.subscribe(() => {});
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(sources[0].readyState, 2);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(sources.length, 2);
});

test('a connection the browser gave up on is started again', () => {
  const { live, sources } = build();
  live.subscribe(() => {});
  sources[0].readyState = 2;
  sources[0].dispatchEvent(new Event('error'));
  assert.equal(live.isConnected(), false);
  assert.equal(sources.length, 2);
});
