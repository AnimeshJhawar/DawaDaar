// The order book: one card per supplier with everything to get from them, each line with its reason. What the owner
// wrote, what ran out, what is low or about to run out, and what customers asked for more than once. A single ask with
// nothing else stays apart, visible without nagging.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bookReason, orderBook, waitingCount, type BookLine } from '../src/domain/orderBook';

let store: typeof import('../src/store/store');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  await store.init();
  store.startEmpty();
});
const EXP = '2030-12';
function shop() {
  const lakshmi = store.addSupplier('Lakshmi Traders');
  const shree = store.addSupplier('Shree Pharma');
  const add = (name: string, sup: string, reorderLevel = 5) => store.addMedicine({ name, nameHi: name, salt: `${name} salt`, unit: 'strip', packSize: 10, mrp: 30, reorderLevel, defaultSupplierId: sup });
  const stock = (id: string, strips: number) => store.stockIn({ medicineId: id, qtyBase: strips * 10, batchNo: null, expiry: EXP, mrp: 30, supplierId: null });
  // Stocked once and sold out: one strip in, one strip billed.
  const ranOut = (id: string) => { stock(id, 1); store.addToBill(id, 10, 'strip'); store.finishBill('cash', null); };
  return { lakshmi, shree, add, stock, ranOut };
}
const book = () => orderBook(store.getState());
const lineOf = (id: string): BookLine | undefined => book().cards.flatMap((c) => c.lines).find((l) => l.medicine.id === id);
const cardOf = (id: string) => book().cards.find((c) => c.lines.some((l) => l.medicine.id === id));
const kinds = (l?: BookLine) => (l?.reasons ?? []).map((r) => r.kind);

describe('the order book', () => {
  it('a written order is a line under its supplier, marked as written', () => {
    const { lakshmi, add, stock } = shop();
    const dolo = add('Dolo 650', lakshmi.id); stock(dolo.id, 50);
    store.addOrder(dolo.id, 7);
    expect(cardOf(dolo.id)?.supplierId).toBe(lakshmi.id);
    expect(lineOf(dolo.id)?.order).not.toBeNull();
    expect(lineOf(dolo.id)?.qty).toBe(7);
    expect(kinds(lineOf(dolo.id))).toContain('written');
  });
  it('an out-of-stock medicine not ordered appears under its usual supplier at its reorder level, waiting', () => {
    const { shree, add, ranOut } = shop();
    const crocin = add('Crocin 650', shree.id, 10); ranOut(crocin.id);
    expect(cardOf(crocin.id)?.supplierId).toBe(shree.id);
    expect(lineOf(crocin.id)?.order).toBeNull();
    expect(lineOf(crocin.id)?.qty).toBe(10);
    expect(kinds(lineOf(crocin.id))).toContain('out');
  });
  it('a stock-out said by voice counts as out even when stock is still recorded', () => {
    const { lakshmi, add, stock } = shop();
    const telma = add('Telma 40', lakshmi.id); stock(telma.id, 40);
    store.recordStockout(telma.id, false);
    expect(kinds(lineOf(telma.id))).toContain('out');
  });
  it('a low medicine appears with what is left', () => {
    const { lakshmi, add, stock } = shop();
    const pan = add('Pan 40', lakshmi.id, 6); stock(pan.id, 2);
    const l = lineOf(pan.id);
    expect(kinds(l)).toContain('low');
    expect(bookReason(l!.reasons.find((r) => r.kind === 'low')!, l!.medicine, true)).toContain('2');
  });
  it('a medicine asked for twice is in its card, counted, and sorts first', () => {
    const { lakshmi, add, stock } = shop();
    const low = add('Pan 40', lakshmi.id, 6); stock(low.id, 2);
    const asked = add('Shelcal 500', lakshmi.id); stock(asked.id, 0);
    store.recordDemand(asked.id, 10, 'counter'); store.recordDemand(asked.id, 10, 'counter');
    const l = lineOf(asked.id)!;
    const r = l.reasons.find((x) => x.kind === 'asked');
    expect(r && r.kind === 'asked' && r.today).toBe(2);
    expect(bookReason(r!, l.medicine, true)).toContain('आज 2 बार');
    expect(cardOf(asked.id)!.lines[0].medicine.id).toBe(asked.id);
  });
  it('a single ask with nothing else stays apart, out of the cards', () => {
    const { lakshmi, add, stock } = shop();
    const once = add('Okacet', lakshmi.id); stock(once.id, 50);
    store.recordDemand(once.id, 10, 'counter');
    expect(lineOf(once.id)).toBeUndefined();
    expect(book().once.map((l) => l.medicine.id)).toEqual([once.id]);
  });
  it('a medicine already sent to the supplier is not suggested again', () => {
    const { lakshmi, add } = shop();
    const crocin = add('Crocin 650', lakshmi.id);
    const o = store.addOrder(crocin.id, 5).line;
    store.markSent([o.id]);
    expect(lineOf(crocin.id)).toBeUndefined();
  });
  it('the waiting count is the suggested lines, not the written ones', () => {
    const { lakshmi, add, stock, ranOut } = shop();
    const a = add('Crocin 650', lakshmi.id); ranOut(a.id);
    const b = add('Dolo 650', lakshmi.id); stock(b.id, 50);
    store.addOrder(b.id, 5);
    expect(lineOf(a.id)?.order).toBeNull();
    expect(waitingCount(book())).toBe(1);
  });
  it('reasons read plainly in Hindi', () => {
    const { lakshmi, add, stock } = shop();
    const dolo = add('Dolo 650', lakshmi.id); stock(dolo.id, 50);
    store.addOrder(dolo.id, 7);
    const crocin = add('Crocin 650', lakshmi.id);
    expect(bookReason({ kind: 'written' }, dolo, true)).toBe('आपने लिखवाया');
    expect(bookReason({ kind: 'out' }, crocin, true)).toBe('खत्म');
  });
});

describe('the order book, after review', () => {
  // A shop state with sales: 11 strips sold a week (47 in 30 days) of Alpha, 3 strips left.
  function fastSeller() {
    const { lakshmi, add, stock } = shop();
    const alpha = add('Alpha', lakshmi.id, 2); stock(alpha.id, 3);
    const s = store.getState();
    const now = Date.now();
    const bills = Array.from({ length: 47 }, (_, i) => ({ id: `b${i}`, at: now - (i % 29 + 1) * 86_400_000, lines: [{ medicineId: alpha.id, qty: 10 }] }));
    return { alpha, state: { ...s, bills: [...s.bills, ...bills] as typeof s.bills } };
  }
  it('a fast seller asked for once keeps its run-out reason and its two-week quantity on the card', () => {
    const { alpha, state } = fastSeller();
    store.recordDemand(alpha.id, 10, 'counter');
    const b = orderBook({ ...state, demand: store.getState().demand });
    const l = b.cards.flatMap((c) => c.lines).find((x) => x.medicine.id === alpha.id);
    expect(l?.reasons.map((r) => r.kind)).toEqual(['asked', 'runout']);
    expect(l!.qty).toBeGreaterThan(2);
    expect(b.once).toEqual([]);
  });
  it('a medicine never stocked, asked for once, is kept apart and not counted as waiting', () => {
    const newOne = store.addMedicine({ name: 'Newmed', nameHi: 'Newmed', salt: 'x', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
    store.recordDemand(newOne.id, 10, 'counter');
    expect(book().once.map((l) => l.medicine.id)).toEqual([newOne.id]);
    expect(waitingCount(book())).toBe(0);
  });
  it('a medicine never stocked and never asked for is not in the book', () => {
    store.addMedicine({ name: 'Newmed', nameHi: 'Newmed', salt: 'x', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
    expect(book().cards).toEqual([]);
  });
  it('a medicine never stocked but with a usual supplier is one the shop carries: at zero it is out', () => {
    const { lakshmi, add } = shop();
    const crocin = add('Crocin 650', lakshmi.id, 10);
    expect(kinds(lineOf(crocin.id))).toEqual(['out']);
  });
  it('asked five times this week sorts above asked once today', () => {
    const { lakshmi, add, stock } = shop();
    const often = add('Often', lakshmi.id); stock(often.id, 1);
    const once = add('Once', lakshmi.id); stock(once.id, 1);
    for (let i = 0; i < 5; i++) store.recordDemand(often.id, 10, 'counter');
    store.recordDemand(once.id, 10, 'counter');
    const s = store.getState();
    const d = s.demand.map((x) => (x.medicineId === often.id ? { ...x, at: x.at - 2 * 86_400_000 } : x));
    const batches = s.batches.map((b) => ({ ...b, receivedAt: b.receivedAt - 10 * 86_400_000 }));
    const lines = orderBook({ ...s, demand: d, batches }).cards[0].lines.map((l) => l.medicine.id);
    expect(lines.indexOf(often.id)).toBeLessThan(lines.indexOf(once.id));
  });
});
