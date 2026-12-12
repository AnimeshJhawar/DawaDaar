// The screen stays on while the app is open at the counter (Screen Wake Lock), unless the owner turns it off.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { holdScreen } from '../src/ui/wakeLock';

function fakeEnv(visible = true) {
  const listeners = new Set<() => void>();
  const locks: { released: boolean }[] = [];
  const doc = {
    visibilityState: visible ? 'visible' : 'hidden',
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  };
  const wakeLock = { request: vi.fn(async () => { const l = { released: false, release: async () => { l.released = true; } }; locks.push(l); return l; }) };
  const show = (v: boolean) => { doc.visibilityState = v ? 'visible' : 'hidden'; listeners.forEach((f) => f()); };
  return { doc, wakeLock, locks, listeners, show };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('holding the screen on', () => {
  it('asks for a screen lock when the app is open and visible', async () => {
    const e = fakeEnv();
    holdScreen({ wakeLock: e.wakeLock, doc: e.doc });
    await tick();
    expect(e.wakeLock.request).toHaveBeenCalledWith('screen');
  });
  it('asks again when the app comes back to the front (the browser drops it when hidden)', async () => {
    const e = fakeEnv();
    holdScreen({ wakeLock: e.wakeLock, doc: e.doc });
    await tick();
    e.show(false); e.show(true);
    await tick();
    expect(e.wakeLock.request).toHaveBeenCalledTimes(2);
  });
  it('stopping releases the lock and stops listening', async () => {
    const e = fakeEnv();
    const stop = holdScreen({ wakeLock: e.wakeLock, doc: e.doc });
    await tick();
    stop();
    await tick();
    expect(e.locks[0].released).toBe(true);
    expect(e.listeners.size).toBe(0);
  });
  it('a browser without the API, or one that refuses, breaks nothing', async () => {
    const e = fakeEnv();
    expect(() => holdScreen({ wakeLock: undefined, doc: e.doc })()).not.toThrow();
    const refusing = { request: vi.fn(async () => { throw new Error('NotAllowedError'); }) };
    const stop = holdScreen({ wakeLock: refusing, doc: e.doc });
    await tick();
    expect(() => stop()).not.toThrow();
  });
});

describe('the setting', () => {
  let store: typeof import('../src/store/store');
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    await store.init();
  });
  it('is on by default and can be turned off', () => {
    expect(store.getState().keepAwake !== false).toBe(true);
    store.setKeepAwake(false);
    expect(store.getState().keepAwake).toBe(false);
  });
});
