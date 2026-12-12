import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stockOf } from '../src/domain/inventory';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;

const in9 = () => { const d = new Date(); d.setMonth(d.getMonth() + 9); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi'); // these tests check Hindi replies; a new shop starts in English
  store.startEmpty();
});

function setup(doloTablets = 100, crocinTablets = 100) {
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', saltHi: 'पेरासिटामोल', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  const crocin = store.addMedicine({ name: 'Crocin Advance', nameHi: 'क्रोसिन एडवांस', salt: 'paracetamol 500mg', saltHi: 'पेरासिटामोल', unit: 'strip', packSize: 10, mrp: 20, reorderLevel: 5, defaultSupplierId: null });
  if (doloTablets) store.stockIn({ medicineId: dolo.id, qtyBase: doloTablets, batchNo: 'D1', expiry: in9(), mrp: 30, supplierId: null });
  if (crocinTablets) store.stockIn({ medicineId: crocin.id, qtyBase: crocinTablets, batchNo: 'C1', expiry: in9(), mrp: 20, supplierId: null });
  return { dolo, crocin };
}
const s = () => store.getState();

describe('voice billing', () => {
  it('bills two items and takes the stock when paid in cash', () => {
    const { dolo, crocin } = setup();
    const added = conv.handle('दो पत्ते डोलो, एक क्रोसिन');
    expect(added.text).toContain('₹80');
    expect(conv.handle('नकद').buttons.map((b) => b.label)).toContain('हाँ');
    conv.handle('हाँ');
    expect(s().bills).toHaveLength(1);
    expect(stockOf(dolo.id, s().batches)).toBe(80);
    expect(stockOf(crocin.id, s().batches)).toBe(90);
  });

  it('offers what is left, logs the rest as missed, and asks nothing about ordering', () => {
    const { dolo } = setup(10, 0);
    const q = conv.handle('तीन पत्ते डोलो');
    expect(q.text).toMatch(/सिर्फ 1 पत्ता/);
    conv.handle('हाँ');
    expect(s().openBill).toEqual([{ medicineId: dolo.id, qty: 10, saleUnit: 'strip' }]);
    expect(s().demand.map((d) => d.qty)).toEqual([20]);
    // Ordering is decided from the order book, not at the counter ("इसको लिख लेना" writes it there).
    expect(conv.getPending()).toBeNull();
    expect(s().orders).toHaveLength(0);
  });

  it('suggests a same-salt substitute when a medicine is out of stock', () => {
    store.startEmpty();
    const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
    const crocin = store.addMedicine({ name: 'Crocin 650', nameHi: 'क्रोसिन 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 32, reorderLevel: 5, defaultSupplierId: null });
    store.stockIn({ medicineId: crocin.id, qtyBase: 50, batchNo: null, expiry: in9(), mrp: 32, supplierId: null });
    const r = conv.handle('एक डोलो');
    expect(r.text).toContain('क्रोसिन 650');
    conv.handle('हाँ');
    expect(s().openBill.map((l) => l.medicineId)).toEqual([crocin.id]);
    expect(s().demand.map((d) => d.medicineId)).toEqual([dolo.id]);
  });

  it('adds a new udhaar customer only after a yes', () => {
    setup();
    conv.handle('एक डोलो');
    const q = conv.handle('गुप्ता जी के खाते में');
    expect(q.text).toContain('गुप्ता जी');
    expect(s().customers).toHaveLength(0);
    conv.handle('हाँ');
    expect(s().customers.map((c) => c.name)).toEqual(['गुप्ता जी']);
    conv.handle('हाँ');
    expect(s().ledger.map((e) => e.amount)).toEqual([30]);
  });
});

describe('stock-in and orders', () => {
  it('asks for a missing expiry, reads back, then saves', () => {
    const { dolo } = setup(0, 0);
    store.addSupplier('Lakshmi Traders');
    const q = conv.handle('लक्ष्मी ट्रेडर्स से पचास पत्ते डोलो आए');
    expect(q.text).toMatch(/एक्सपायरी/);
    const back = conv.handle('मार्च 2027');
    expect(back.text).toContain('03/2027');
    conv.handle('हाँ');
    const b = s().batches.find((x) => x.medicineId === dolo.id)!;
    expect([b.qty, b.expiry, b.supplierId]).toEqual([500, '2027-03', s().suppliers[0].id]);
  });

  it('marks the order list sent only after it is confirmed sent', () => {
    const { dolo } = setup();
    store.addOrder(dolo.id, 10);
    conv.handle('आज की लिस्ट');
    const opened = conv.handle('हाँ');
    expect(opened.share).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(s().orders[0].status).toBe('open');
    conv.handle('हाँ');
    expect(s().orders[0].status).toBe('sent');
  });

  it('asks before changing an existing order quantity', () => {
    const { dolo } = setup();
    conv.handle('डोलो दस पत्ते मंगवाने हैं');
    expect(s().orders.map((o) => o.qty)).toEqual([10]);
    const q = conv.handle('डोलो बीस पत्ते मंगवाने हैं');
    expect(q.text).toMatch(/10.*20/);
    conv.handle('हाँ');
    expect(s().orders.map((o) => o.qty)).toEqual([20]);
    expect(s().orders[0].medicineId).toBe(dolo.id);
  });
});

describe('pending questions', () => {
  it('does not let a new command answer a yes or no question: it runs as itself and the question is dropped', () => {
    setup();
    conv.handle('एक डोलो');
    conv.handle('बिल रद्द करो');
    conv.handle('डोलो 650 नहीं है');
    // Not read as "नहीं" to "बिल रद्द कर दूं?", and not as "yes": the bill is still there.
    expect(s().openBill).toHaveLength(1);
    // The new command (a missed sale) ran, and the old question no longer waits.
    expect(s().demand.length).toBeGreaterThan(0);
    expect(conv.getPending()).toBeNull();
  });

  it('answers in the language chosen mid-question', () => {
    setup();
    conv.handle('एक डोलो');
    conv.handle('बिल रद्द करो');
    store.setLang('en');
    const r = conv.handle('yes');
    expect(r.text).toMatch(/[a-z]/i);
    expect(r.text).not.toMatch(/[ऀ-ॿ]/);
    expect(s().openBill).toHaveLength(0);
  });

  it('answers stock, sales and udhaar questions aloud', () => {
    setup();
    expect(conv.handle('डोलो कितना बचा है').text).toContain('10 पत्ते');
    conv.handle('एक डोलो'); conv.handle('नकद'); conv.handle('हाँ');
    expect(conv.handle('आज की सेल कितनी हुई').text).toContain('₹30');
    const c = store.addCustomer('शर्मा जी');
    store.addLedger(c.id, 450, null);
    expect(conv.handle('शर्मा जी का कितना बाकी है').text).toContain('₹450');
  });
});
