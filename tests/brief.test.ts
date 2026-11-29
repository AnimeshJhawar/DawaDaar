import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { interpret } from '../src/domain/intents';
import { MEDS } from './fixtures';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.startEmpty();
  store.setLang('en');
});

function busyDay() {
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  const crocin = store.addMedicine({ name: 'Crocin Advance', nameHi: 'क्रोसिन एडवांस', salt: 'paracetamol 500mg', unit: 'strip', packSize: 10, mrp: 20, reorderLevel: 5, defaultSupplierId: null });
  store.stockIn({ medicineId: dolo.id, qtyBase: 100, batchNo: 'D1', expiry: month(1), mrp: 30, supplierId: null });
  store.addToBill(dolo.id, 20, 'strip');
  store.finishBill('cash', null);
  store.recordDemand(crocin.id, 10, 'counter');
  const sharma = store.addCustomer('Sharma ji');
  store.addLedger(sharma.id, 450, null);
}

describe('a person\'s account is not the day summary (review I3)', () => {
  const ctx = { pending: null, meds: MEDS, customers: [{ id: 'c1', name: 'शर्मा जी' }], suppliers: [] };
  it.each([['शर्मा जी का हिसाब बताओ', 'शर्मा जी'], ['sharma ka hisab sunao', 'sharma']])('"%s" asks for that person', (line, who) => {
    expect(interpret(line, ctx)).toEqual({ type: 'ask.udhaar', customerName: who });
  });
  it.each(['sharma summary', 'डोलो का हिसाब बताओ'])('"%s" is not the day summary', (line) => {
    expect(interpret(line, ctx).type).not.toBe('brief');
  });
  it.each(['आज का हिसाब', 'भाई आज का पूरा हिसाब बताओ', 'हिसाब सुनाओ'])('"%s" is still the day summary', (line) => {
    expect(interpret(line, ctx)).toEqual({ type: 'brief' });
  });
});

describe('spoken day summary', () => {
  it.each(['आज का हिसाब', 'हिसाब सुनाओ', 'दिन कैसा रहा', "today's summary", 'how was today'])('"%s" asks for the summary', (line) => {
    expect(interpret(line, { pending: null, meds: MEDS, customers: [], suppliers: [] })).toEqual({ type: 'brief' });
  });

  it('reads sales, missed medicines, expiry and udhaar, then offers the order list', () => {
    busyDay();
    const r = conv.handle("today's summary");
    expect(r.text).toContain('₹60');
    expect(r.text).toContain('Crocin');
    expect(r.text).toMatch(/expir/i);
    expect(r.text).toContain('₹450');
    // Reworded 29 Nov (conversational summary).
    expect(r.text).toMatch(/send the order list to the supplier\?$/);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['yes', 'no']);
  });

  it('"yes" goes on to the order list', () => {
    busyDay();
    conv.handle("today's summary");
    const r = conv.handle('yes');
    expect(r.share ?? r.text).toMatch(/wa\.me|no open orders/i);
  });

  it('a quiet day says so and asks nothing', () => {
    store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
    const r = conv.handle("today's summary");
    expect(r.text).toContain('No sales yet today.');
    expect(r.buttons).toEqual([]);
    expect(conv.getPending()).toBeNull();
  });
});

describe('the demo shop has a day to talk about', () => {
  it('has bills today even when opened early in the morning', async () => {
    const { demoState } = await import('../src/data/seed');
    const early = new Date(2026, 10, 29, 4, 30);
    const s = demoState(early);
    const start = new Date(2026, 10, 29).getTime();
    const today = s.bills.filter((b) => b.at >= start);
    expect(today.length).toBeGreaterThan(0);
    expect(today.every((b) => b.at <= early.getTime())).toBe(true);
  });
});
