import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stockOf } from '../src/domain/inventory';

type Store = typeof import('../src/store/store');
let store: Store;

async function fresh(): Promise<Store> {
  vi.resetModules();
  return import('../src/store/store');
}
const in3 = () => { const d = new Date(); d.setMonth(d.getMonth() + 3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const in9 = () => { const d = new Date(); d.setMonth(d.getMonth() + 9); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** An empty shop with one strip medicine (pack 10, MRP 30) and two batches. */
async function shop() {
  store.startEmpty();
  const med = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  const late = store.stockIn({ medicineId: med.id, qtyBase: 50, batchNo: 'L1', expiry: in9(), mrp: 30, supplierId: null });
  const early = store.stockIn({ medicineId: med.id, qtyBase: 20, batchNo: 'E1', expiry: in3(), mrp: 30, supplierId: null });
  return { med, late, early };
}
const last = () => store.getState().activity.at(-1)!;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  store = await fresh();
});

describe('starting up', () => {
  it('seeds the demo shop when the device has nothing saved', async () => {
    const r = await store.init();
    expect(r.persistent).toBe(true);
    const s = store.getState();
    expect(s.shopName).toBe('Balaji Medical Store');
    expect(s.meds.length).toBeGreaterThanOrEqual(40);
    expect(s.bills.length).toBeGreaterThan(20);
    expect(s.customers.length).toBe(4);
  });
  it('keeps changes across a reload', async () => {
    await store.init();
    store.setLang('en');
    const d = store.recordDemand(store.getState().meds[0].id, 15, 'counter');
    await store.flush();
    store = await fresh();
    await store.init();
    expect(store.getState().lang).toBe('en');
    expect(store.getState().demand.some((x) => x.id === d.id)).toBe(true);
  });
  it('a demo shop saved on an earlier day is rebuilt for today, so the day has bills to show', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 10, 29, 21, 0));
      await store.init();
      store.setLang('hi');
      const d = store.recordDemand(store.getState().meds[0].id, 15, 'counter');
      await store.flush();
      vi.setSystemTime(new Date(2026, 10, 30, 10, 0));
      store = await fresh();
      await store.init();
      const s = store.getState();
      const start = new Date(2026, 10, 30).getTime();
      expect(s.bills.filter((b) => b.at >= start).length).toBeGreaterThan(3);
      expect(s.demand.some((x) => x.id === d.id)).toBe(false);
      expect(s.lang).toBe('hi');
    } finally { vi.useRealTimers(); }
  });
  it('an own shop saved on an earlier day is kept as it is', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 10, 29, 21, 0));
      await store.init();
      const { med } = await shop();
      await store.flush();
      vi.setSystemTime(new Date(2026, 10, 30, 10, 0));
      store = await fresh();
      await store.init();
      expect(store.getState().meds.map((m) => m.id)).toEqual([med.id]);
    } finally { vi.useRealTimers(); }
  });
  it('still works for the session when the device cannot save', async () => {
    // @ts-expect-error simulating private browsing without IndexedDB
    delete globalThis.indexedDB;
    store = await fresh();
    const r = await store.init();
    expect(r.persistent).toBe(false);
    const { med } = await shop();
    expect(store.addToBill(med.id, 10, 'strip').added).toBe(10);
  });
});

describe('billing', () => {
  it('saves a bill taking the earliest expiry first', async () => {
    await store.init();
    const { med, early, late } = await shop();
    store.addToBill(med.id, 25, 'tablet');
    const bill = store.finishBill('cash', null)!;
    expect(bill.total).toBe(75);
    expect(bill.lines.map((l) => [l.batchId, l.qty])).toEqual([[early.id, 20], [late.id, 5]]);
    expect(stockOf(med.id, store.getState().batches)).toBe(45);
    expect(store.getState().openBill).toEqual([]);
  });
  it('adds only what is in stock and reports the rest', async () => {
    await store.init();
    const { med } = await shop();
    expect(store.addToBill(med.id, 100, 'tablet')).toEqual({ added: 70, short: 30 });
    expect(store.addToBill(med.id, 5, 'tablet')).toEqual({ added: 0, short: 5 });
  });
  it('writes udhaar to the customer ledger', async () => {
    await store.init();
    const { med } = await shop();
    const c = store.addCustomer('शर्मा जी');
    store.addToBill(med.id, 10, 'strip');
    const bill = store.finishBill('udhaar', c.id)!;
    expect(store.getState().ledger.filter((e) => e.customerId === c.id).map((e) => [e.amount, e.billId])).toEqual([[30, bill.id]]);
  });
  it('undoes a bill and puts the stock back', async () => {
    await store.init();
    const { med } = await shop();
    store.addToBill(med.id, 25, 'tablet');
    store.finishBill('cash', null);
    expect(store.undo(last().id)).toEqual({ ok: true });
    expect(stockOf(med.id, store.getState().batches)).toBe(70);
    expect(store.getState().bills.length).toBe(0);
  });
});

describe('stock and orders', () => {
  it('closes the open order line when the stock arrives', async () => {
    await store.init();
    const { med } = await shop();
    store.addOrder(med.id, 10);
    store.stockIn({ medicineId: med.id, qtyBase: 100, batchNo: null, expiry: in9(), mrp: 32, supplierId: null });
    expect(store.getState().orders.map((o) => o.status)).toEqual(['received']);
    expect(store.getState().meds[0].mrp).toBe(32);
  });
  it('does not overwrite an open order line without a separate change', async () => {
    await store.init();
    const { med } = await shop();
    const first = store.addOrder(med.id, 10);
    expect(first.replaced).toBeNull();
    const again = store.addOrder(med.id, 20);
    expect(again.replaced?.qty).toBe(10);
    expect(store.getState().orders.map((o) => o.qty)).toEqual([10]);
    store.setOrderQty(again.replaced!.id, 20);
    expect(store.getState().orders.map((o) => o.qty)).toEqual([20]);
    store.undo(last().id);
    expect(store.getState().orders.map((o) => o.qty)).toEqual([10]);
  });
  it('refuses to undo a delivery that has already been sold from', async () => {
    await store.init();
    store.startEmpty();
    const med = store.addMedicine({ name: 'Telma 40', nameHi: 'टेल्मा 40', salt: 'telmisartan 40mg', unit: 'strip', packSize: 10, mrp: 100, reorderLevel: 2, defaultSupplierId: null });
    store.stockIn({ medicineId: med.id, qtyBase: 30, batchNo: 'T1', expiry: in9(), mrp: 100, supplierId: null });
    const delivery = last();
    store.addToBill(med.id, 20, 'tablet');
    store.finishBill('cash', null);
    expect(store.undo(delivery.id)).toEqual({ ok: false, reasonKey: 'undoStockUsed' });
    expect(stockOf(med.id, store.getState().batches)).toBe(10);
  });
  it('undoes a stock-out that zeroed the stock', async () => {
    await store.init();
    const { med } = await shop();
    store.recordStockout(med.id, true);
    expect(stockOf(med.id, store.getState().batches)).toBe(0);
    store.undo(last().id);
    expect(stockOf(med.id, store.getState().batches)).toBe(70);
    expect(store.getState().stockouts.length).toBe(0);
  });
  it('undoes a missed sale, an order and a ledger entry', async () => {
    await store.init();
    const { med } = await shop();
    store.recordDemand(med.id, 10, 'counter');
    store.undo(last().id);
    store.addOrder(med.id, 5);
    store.undo(last().id);
    const c = store.addCustomer('गुप्ता जी');
    store.addLedger(c.id, 200, null);
    store.undo(last().id);
    const s = store.getState();
    expect([s.demand.length, s.orders.length, s.ledger.length]).toEqual([0, 0, 0]);
  });
});

describe('customer refill requests', () => {
  it('splits a request by medicine and records a missed sale for each no', async () => {
    await store.init();
    const { med } = await shop();
    const req = store.addRequest('मुझे डोलो 650 चाहिए', null);
    expect(req.items.map((i) => i.medicineId)).toEqual([med.id]);
    store.answerRequest(req.id, 0, false);
    expect(store.getState().demand.map((d) => d.source)).toEqual(['customer']);
    store.undo(last().id);
    const s = store.getState();
    expect(s.requests[0].items[0].status).toBe('pending');
    expect(s.demand.length).toBe(0);
  });
});

describe('removing an order line', () => {
  it('removes it and undo brings it back', async () => {
    await store.init();
    const { med } = await shop();
    const { line } = store.addOrder(med.id, 10);
    store.removeOrder(line.id);
    expect(store.getState().orders).toHaveLength(0);
    store.undo(last().id);
    expect(store.getState().orders.map((o) => [o.id, o.qty, o.status])).toEqual([[line.id, 10, 'open']]);
  });
});
