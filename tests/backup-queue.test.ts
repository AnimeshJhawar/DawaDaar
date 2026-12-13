// Shop backup on the phone: each saved change waits in a queue and goes to the relay, with a copy of the shop.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let backup: typeof import('../src/data/backup');
const res = (status: number) => ({ ok: status >= 200 && status < 300, status }) as Response;
const bodyOf = (f: { mock: { calls: unknown[][] } }, call: number) => JSON.parse((f.mock.calls[call][1] as RequestInit).body as string);
const sell = () => store.recordDemand('dolo650', 15, 'counter');

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  backup = await import('../src/data/backup');
  await store.init();
  Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
  // The tests run in Node: a stand-in window for the browser's online and offline events.
  (globalThis as { window?: EventTarget }).window = new EventTarget();
});

describe('the backup queue', () => {
  it('queues each saved change, in its own words', async () => {
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const stop = backup.watchShop(offline as unknown as typeof fetch);
    sell();
    store.recordDemand('crocin650', 15, 'counter');
    await backup.settled();
    const waiting = await backup.waitingChanges();
    expect(waiting.length).toBe(2);
    expect(waiting[0].textHi).toMatch(/डोलो/);
    expect(backup.status().waiting).toBe(2);
    stop();
  });

  it('sends the changes and a copy of the shop, then empties the queue', async () => {
    const f = vi.fn(async () => res(204));
    const stop = backup.watchShop(f as unknown as typeof fetch);
    sell();
    await backup.settled();
    await backup.flushBackup(f as unknown as typeof fetch);
    const calls = f.mock.calls as unknown[][];
    const withChange = calls.map((_, i) => bodyOf(f, i)).find((x) => x.changes.length > 0);
    expect(calls.every((c) => c[0] === '/api/backup')).toBe(true);
    const b = withChange;
    expect(b.phone).toMatch(/^[0-9a-f]{32}$/);
    expect(b.shop).toBe(store.getState().shopName);
    expect(b.changes.some((c: { textHi: string }) => /डोलो/.test(c.textHi))).toBe(true);
    expect(b.state.meds.length).toBe(store.getState().meds.length);
    expect(b.state.chats).toBeUndefined();
    expect(await backup.waitingChanges()).toEqual([]);
    expect(backup.status().waiting).toBe(0);
    stop();
  });

  it('keeps the queue when offline, and sends it when the internet is back', async () => {
    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });
    const f = vi.fn(async () => res(204));
    const stop = backup.watchShop(f as unknown as typeof fetch);
    sell();
    sell();
    await backup.settled();
    expect(f).not.toHaveBeenCalled();
    expect(backup.status()).toMatchObject({ waiting: 2, online: false });
    Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
    window.dispatchEvent(new Event('online'));
    await backup.settled();
    expect(f).toHaveBeenCalled();
    expect(backup.status()).toMatchObject({ waiting: 0, online: true });
    stop();
  });

  it('keeps the queue when the relay fails', async () => {
    const f = vi.fn(async () => res(502));
    const stop = backup.watchShop(f as unknown as typeof fetch);
    sell();
    await backup.settled();
    expect((await backup.waitingChanges()).length).toBe(1);
    stop();
  });

  it('queues nothing when backup is off, and turning it off empties the queue', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const stop = backup.watchShop(f as unknown as typeof fetch);
    sell();
    await backup.settled();
    expect((await backup.waitingChanges()).length).toBe(1);
    await backup.setBackupOn(false);
    expect(store.getState().backup).toBe(false);
    expect(await backup.waitingChanges()).toEqual([]);
    sell();
    await backup.settled();
    expect(await backup.waitingChanges()).toEqual([]);
    stop();
  });
});
