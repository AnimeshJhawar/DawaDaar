// The usage log wiring: what a turn becomes, when it is queued, and the settings switch.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let lt: typeof import('../src/ui/logTurn');

const queued = async () => {
  const d = await openDB('dawadar-log', 1, { upgrade(x) { x.createObjectStore('turns', { keyPath: 'id' }); x.createObjectStore('kv'); } });
  const rows = await d.getAll('turns');
  d.close();
  return rows;
};
const lastId = () => store.getState().activity.at(-1)?.id ?? null;
const settle = () => new Promise((r) => setTimeout(r, 30));

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  lt = await import('../src/ui/logTurn');
  await store.init();
  store.setLang('en');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
});

describe('usage log wiring', () => {
  it('row for a typed line', () => {
    expect(lt.rowFor('Dolo 650 ek patta', 'line', { text: 'X', buttons: [], via: 'rules' }, true, false, 'bill.add')).toEqual({
      kind: 'line', said: 'Dolo 650 ek patta', reply: 'X', via: 'rules', intent: 'bill.add', saved: true, asked: false, lang: 'en',
    });
  });

  it('a line through the conversation is queued', async () => {
    const before = lastId();
    const r = await conv.handleAsync('Dolo 650 ek patta');
    lt.logTurn('Dolo 650 ek patta', 'line', r, before);
    await settle();
    const rows = await queued();
    expect(rows).toHaveLength(1);
    // Adding to the open bill records no activity yet, and the reply asks how they paid.
    expect(rows[0]).toMatchObject({ said: 'Dolo 650 ek patta', intent: 'bill.add', saved: false, asked: true, kind: 'line' });
  });

  it('logs the language the assistant replied in, not the screen language', async () => {
    // The screen is in English (beforeEach); a Hindi line gets a Hindi reply, so the row says 'hi'.
    const before = lastId();
    const r = await conv.handleAsync('डोलो 650 एक पत्ता');
    lt.logTurn('डोलो 650 एक पत्ता', 'line', r, before);
    await settle();
    const rows = await queued();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ said: 'डोलो 650 एक पत्ता', lang: 'hi' });
    expect(store.getState().lang).toBe('en');
  });

  it('a line that records something is saved: true', async () => {
    await conv.handleAsync('Dolo 650 ek patta');
    await conv.handleAsync('cash');
    const before = lastId();
    const r = await conv.handleAsync('yes');
    expect(lastId()).not.toBe(before);
    lt.logTurn('yes', 'voice', r, before);
    await settle();
    const rows = await queued();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ said: 'yes', kind: 'voice', saved: true });
  });

  it('a tap logs no intent and says what was tapped', async () => {
    lt.logTurn('tap: yes', 'tap', { text: 'ok', buttons: [] }, lastId());
    await settle();
    const rows = await queued();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ said: 'tap: yes', kind: 'tap', intent: null, saved: false });
  });

  it('stale reply is not queued', async () => {
    lt.logTurn('x', 'line', { text: 'y', buttons: [], stale: true }, lastId());
    await settle();
    expect(await queued()).toHaveLength(0);
  });

  it('switch off: nothing queued, and turning it off clears what waits', async () => {
    lt.logTurn('one', 'line', { text: 'a', buttons: [] }, lastId());
    await settle();
    expect(await queued()).toHaveLength(1);
    lt.setSharing(false);
    await settle();
    expect(store.getState().shareLog).toBe(false);
    expect(await queued()).toHaveLength(0);
    lt.logTurn('two', 'line', { text: 'b', buttons: [] }, lastId());
    await settle();
    expect(await queued()).toHaveLength(0);
    lt.setSharing(true);
    lt.logTurn('three', 'line', { text: 'c', buttons: [] }, lastId());
    await settle();
    expect(await queued()).toHaveLength(1);
  });

  it('logging can never throw into the reply', () => {
    expect(() => lt.logTurn('x', 'line', undefined as never, null)).not.toThrow();
  });
});
