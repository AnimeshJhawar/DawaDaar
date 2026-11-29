import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Medicine } from '../src/domain/types';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;

const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const s = () => store.getState();

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi'); // these tests check Hindi replies; a new shop starts in English (29 Nov)
  store.startEmpty();
});

function med(name: string, nameHi: string, salt: string, mrp = 30, tablets = 100): Medicine {
  const m = store.addMedicine({ name, nameHi, salt, unit: 'strip', packSize: 10, mrp, reorderLevel: 5, defaultSupplierId: null });
  if (tablets) store.stockIn({ medicineId: m.id, qtyBase: tablets, batchNo: null, expiry: month(9), mrp, supplierId: null });
  return m;
}
const strip = (m: Medicine) => ({ medicine: m, qty: 1, unit: 'strip' as const, sure: true });

describe('two look-alike groups in one line (C1)', () => {
  it('keeps both choices the helper made', () => {
    const m10 = med('Montair 10', 'मोंटेयर 10', 'montelukast 10mg');
    const mlc = med('Montair LC', 'मोंटेयर एलसी', 'montelukast 10mg levocetirizine 5mg');
    med('Glycomet 500', 'ग्लाइकोमेट 500', 'metformin 500mg');
    const gp = med('Glycomet GP 1', 'ग्लाइकोमेट जीपी 1', 'glimepiride 1mg metformin 500mg');
    const first = conv.handle('एक मोंटेयर और एक ग्लाइकोमेट');
    expect(first.buttons.map((b) => b.label)).toContain('मोंटेयर एलसी');
    conv.press({ type: 'chose', medicine: mlc });
    conv.press({ type: 'chose', medicine: gp });
    expect(s().openBill.map((l) => l.medicineId).sort()).toEqual([gp.id, mlc.id].sort());
    expect(s().openBill.some((l) => l.medicineId === m10.id)).toBe(false);
  });
});

describe('undo of records still in use (C2)', () => {
  it('refuses to undo a new medicine that has stock or bills', () => {
    const m = med('Paracip 500', 'पैरासिप 500', 'paracetamol 500mg', 12);
    store.addToBill(m.id, 10, 'strip');
    store.finishBill('cash', null);
    const added = s().activity.find((a) => a.textEn === 'New medicine: Paracip 500')!;
    expect(store.undo(added.id)).toEqual({ ok: false, reasonKey: 'undoInUse' });
    expect(s().meds.some((x) => x.id === m.id)).toBe(true);
  });
  it('refuses to undo a new customer who has ledger entries', () => {
    const c = store.addCustomer('गणेश');
    store.addLedger(c.id, 100, null);
    const added = s().activity.find((a) => a.textEn === 'New customer: गणेश')!;
    expect(store.undo(added.id).ok).toBe(false);
    expect(s().customers.some((x) => x.id === c.id)).toBe(true);
  });
  it('still undoes a new medicine nothing points to', () => {
    const m = store.addMedicine({ name: 'Unused', nameHi: 'अनयूज़्ड', salt: 'x', unit: 'strip', packSize: 10, mrp: 5, reorderLevel: 1, defaultSupplierId: null });
    expect(store.undo(s().activity.at(-1)!.id).ok).toBe(true);
    expect(s().meds.some((x) => x.id === m.id)).toBe(false);
  });
});

describe('open bill priced at the batch that will be sold (C3)', () => {
  it('reads back the same total that is saved when the MRP changed', () => {
    const m = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
    store.stockIn({ medicineId: m.id, qtyBase: 50, batchNo: 'OLD', expiry: month(3), mrp: 30, supplierId: null });
    store.stockIn({ medicineId: m.id, qtyBase: 50, batchNo: 'NEW', expiry: month(12), mrp: 25, supplierId: null });
    expect(conv.handle('एक पत्ता डोलो').text).toContain('₹30');
    expect(conv.handle('नकद').text).toContain('₹30');
    conv.handle('हाँ');
    expect(s().bills.at(-1)!.total).toBe(30);
  });
  it('prices a line that spans two batches at each batch MRP', () => {
    const m = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
    store.stockIn({ medicineId: m.id, qtyBase: 10, batchNo: 'OLD', expiry: month(3), mrp: 30, supplierId: null });
    store.stockIn({ medicineId: m.id, qtyBase: 50, batchNo: 'NEW', expiry: month(12), mrp: 25, supplierId: null });
    store.addToBill(m.id, 20, 'strip');
    expect(store.openBillTotal()).toBe(55);
    expect(store.finishBill('cash', null)!.total).toBe(55);
  });
});

describe('stock that disappears while a bill is open (I1)', () => {
  it('does not save a bill that stock can no longer fill', () => {
    const m = med('Dolo 650', 'डोलो 650', 'paracetamol 650mg', 30, 50);
    store.addToBill(m.id, 20, 'strip');
    store.recordStockout(m.id, true);
    expect(store.finishBill('cash', null)).toBeNull();
    expect(s().bills).toHaveLength(0);
  });
  it('tells the helper and trims the bill before asking to save', () => {
    const m = med('Dolo 650', 'डोलो 650', 'paracetamol 650mg', 30, 50);
    conv.handle('दो पत्ते डोलो');
    store.recordStockout(m.id, true);
    conv.handle('नकद');
    conv.handle('हाँ');
    expect(s().bills.filter((b) => b.lines.length === 0 || b.total === 0)).toHaveLength(0);
  });
});

describe('taps and pending questions (I2)', () => {
  it('asks again when the bill changed after the total was read back', () => {
    const m = med('Dolo 650', 'डोलो 650', 'paracetamol 650mg');
    conv.handle('एक पत्ता डोलो');
    expect(conv.handle('नकद').text).toContain('₹30');
    store.setBillQty(m.id, 30);
    const again = conv.handle('हाँ');
    expect(s().bills).toHaveLength(0);
    expect(again.text).toContain('₹90');
    conv.handle('हाँ');
    expect(s().bills.at(-1)!.total).toBe(90);
  });
  it('a tap that is not an answer cancels the question and does what it shows', () => {
    const m = med('Dolo 650', 'डोलो 650', 'paracetamol 650mg');
    conv.handle('एक पत्ता डोलो');
    conv.handle('बिल रद्द करो');
    expect(conv.getPending()).not.toBeNull();
    conv.tapPress({ type: 'bill.add', items: [strip(m)] });
    expect(conv.getPending()).toBeNull();
    expect(s().openBill.find((l) => l.medicineId === m.id)!.qty).toBe(20);
  });
  it('a tapped answer still answers the question', () => {
    med('Dolo 650', 'डोलो 650', 'paracetamol 650mg');
    conv.handle('एक पत्ता डोलो');
    conv.handle('बिल रद्द करो');
    conv.tapPress({ type: 'yes' });
    expect(s().openBill).toHaveLength(0);
  });
  it('every question has a cancel button', () => {
    const m = med('Dolo 650', 'डोलो 650', 'paracetamol 650mg');
    const qty = conv.handle('डोलो मंगवाना है');
    expect(conv.getPending()?.kind).toBe('qty');
    expect(qty.buttons.some((b) => b.intent.type === 'no')).toBe(true);
    conv.cancelPending();
    const sup = conv.handle(`पचास पत्ते डोलो आए एक्सपायरी मार्च ${new Date().getFullYear() + 2}`);
    expect(sup.buttons.some((b) => b.intent.type === 'no')).toBe(true);
    conv.cancelPending();
    conv.press({ type: 'stockin', medicine: m, spokenName: null, qty: 5, unit: 'strip', supplierName: null, batchNo: null, expiry: null, mrp: null });
    const exp = conv.press({ type: 'no' });
    expect(exp.text).toContain('एक्सपायरी');
    expect(exp.buttons.some((b) => b.intent.type === 'no')).toBe(true);
  });
});

describe('supplier named by voice during stock-in (I3)', () => {
  const year = new Date().getFullYear() + 2;
  it('"नहीं" at the supplier question does not create a supplier', () => {
    med('Dolo 650', 'डोलो 650', 'paracetamol 650mg');
    conv.handle(`पचास पत्ते डोलो आए एक्सपायरी मार्च ${year}`);
    const r = conv.handle('नहीं');
    expect(s().suppliers).toHaveLength(0);
    expect(r.text).toContain('सही है?');
  });
  it('a new supplier name is confirmed before it is saved', () => {
    med('Dolo 650', 'डोलो 650', 'paracetamol 650mg');
    conv.handle(`पचास पत्ते डोलो आए एक्सपायरी मार्च ${year}`);
    const r = conv.handle('गणेश फार्मा');
    expect(r.text).toContain('नया सप्लायर');
    expect(s().suppliers).toHaveLength(0);
    conv.handle('हाँ');
    expect(s().suppliers.map((x) => x.name)).toEqual(['गणेश फार्मा']);
  });
});
