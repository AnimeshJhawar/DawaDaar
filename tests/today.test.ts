// Home's numbers row: today's sales vs yesterday, bills and how many by voice, udhaar due, missed sales.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { todayNumbers } from '../src/domain/today';

let store: typeof import('../src/store/store');
beforeEach(async () => { globalThis.indexedDB = new IDBFactory(); vi.resetModules(); store = await import('../src/store/store'); await store.init(); });

describe('todayNumbers', () => {
  it('the demo shop: sales and bills match today\'s bills; yesterday is compared; udhaar from the ledger', () => {
    const s = store.getState();
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const today = s.bills.filter((b) => b.at >= from.getTime());
    const n = todayNumbers(s);
    expect(n.sales).toBe(today.reduce((a, b) => a + b.total, 0));
    expect(n.bills).toBe(today.length);
    expect(n.byVoice).toBe(today.filter((b) => b.byVoice).length);
    expect(n.vsYesterday).not.toBeNull();
    expect(n.udhaarDue).toBeGreaterThan(0);
    expect(n.udhaarCustomers).toBeGreaterThan(0);
    expect(n.missed).toBe(s.demand.filter((d) => d.at >= from.getTime()).length);
  });
  it('an empty shop: all zero and no comparison', () => {
    store.startEmpty();
    expect(todayNumbers(store.getState())).toEqual({ sales: 0, bills: 0, byVoice: 0, vsYesterday: null, udhaarDue: 0, udhaarCustomers: 0, missed: 0, missedValue: 0 });
  });
});
