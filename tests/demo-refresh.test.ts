import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_VERSION, demoState, emptyState } from '../src/data/seed';

beforeEach(() => { globalThis.indexedDB = new IDBFactory(); vi.resetModules(); });

async function openWith(saved: unknown) {
  const db = await import('../src/data/db');
  await db.saveState(saved as never);
  vi.resetModules();
  const store = await import('../src/store/store');
  await store.init();
  return store.getState();
}

describe('a returning visitor gets the current demo shop', () => {
  it('an older demo shop (saved before versions existed) is replaced, keeping the language', async () => {
    const old = { ...demoState(new Date(2026, 10, 20)), lang: 'hi' as const, bills: [] };
    delete (old as { demo?: number }).demo;
    const s = await openWith(old);
    expect(s.demo).toBe(DEMO_VERSION);
    expect(s.bills.length).toBeGreaterThan(100);
    expect(s.lang).toBe('hi');
  });
  it('the current demo shop is kept as it is', async () => {
    const cur = { ...demoState(new Date()), bills: [] };
    const s = await openWith(cur);
    expect(s.bills).toHaveLength(0);
  });
  it('a shop started empty (a real shop) is never touched', async () => {
    const real = { ...emptyState(), suppliers: [{ id: 'x1', name: 'Gupta Agencies', phone: null }] };
    const s = await openWith(real);
    expect(s.suppliers.map((x) => x.name)).toEqual(['Gupta Agencies']);
    expect(s.demo).toBeUndefined();
  });
  it('starting an empty shop from the demo drops the demo mark, so it is never replaced later', async () => {
    const store = await import('../src/store/store');
    await store.init();
    store.startEmpty();
    expect(store.getState().demo).toBeUndefined();
  });
});
