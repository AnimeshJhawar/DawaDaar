import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expiryProblem } from '../src/domain/inventory';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;

const month = (n: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const MONTHS_HI = ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const spoken = (n: number) => { const [y, m] = month(n).split('-'); return `${MONTHS_HI[Number(m) - 1]} ${y}`; };
const s = () => store.getState();

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.startEmpty();
  store.setLang('hi');
  const sup = store.addSupplier('लक्ष्मी ट्रेडर्स');
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: sup.id });
  store.stockIn({ medicineId: dolo.id, qtyBase: 1000, batchNo: 'D1', expiry: month(9), mrp: 30, supplierId: sup.id });
});

describe('expiryProblem', () => {
  it('calls this month or earlier expired, under 3 months soon, else fine', () => {
    expect(expiryProblem(month(-1))).toBe('expired');
    expect(expiryProblem(month(0))).toBe('expired');
    expect(expiryProblem(month(2))).toBe('soon');
    expect(expiryProblem(month(6))).toBeNull();
  });
});

describe('a large quantity is confirmed before it is billed (पांच vs पचास)', () => {
  it('asks before adding 50 strips, and adds only on yes', () => {
    const r = conv.handle('पचास पत्ते डोलो');
    expect(r.text).toContain('50 पत्ते');
    expect(r.text).toContain('सही है?');
    expect(s().openBill).toHaveLength(0);
    conv.handle('हाँ');
    expect(s().openBill[0].qty).toBe(500);
  });
  it('a no drops the line', () => {
    conv.handle('पचास पत्ते डोलो');
    conv.handle('नहीं');
    expect(s().openBill).toHaveLength(0);
  });
  it('a normal quantity is added straight away', () => {
    conv.handle('पांच पत्ते डोलो');
    expect(s().openBill[0].qty).toBe(50);
  });
});

describe('a large order is confirmed', () => {
  it('asks before ordering 100 strips', () => {
    const r = conv.handle('डोलो सौ पत्ते मंगवाने हैं');
    expect(r.text).toContain('सही है?');
    expect(s().orders).toHaveLength(0);
    conv.handle('हाँ');
    expect(s().orders[0].qty).toBe(100);
  });
});

describe('stock-in checks', () => {
  it('refuses stock that has already expired', () => {
    const r = conv.handle(`दस पत्ते डोलो आए एक्सपायरी ${spoken(-2)}`);
    expect(r.text).toContain('एक्सपायर');
    expect(conv.getPending()).toBeNull();
    expect(s().batches).toHaveLength(1);
  });
  it('warns in the read-back when expiry is under 3 months away', () => {
    const r = conv.handle(`दस पत्ते डोलो आए एक्सपायरी ${spoken(2)}`);
    expect(r.text).toContain('3 महीने से कम');
    expect(r.text).toContain('सही है?');
  });
  it('calls out a big MRP change against the old price', () => {
    const r = conv.handle(`दस पत्ते डोलो आए एक्सपायरी ${spoken(12)} MRP 60`);
    expect(r.text).toContain('पहले MRP ₹30');
  });
  it('the stock-in form refuses an expired month', () => {
    expect(() => store.stockIn({ medicineId: s().meds[0].id, qtyBase: 10, batchNo: null, expiry: month(-1), mrp: 30, supplierId: null })).toThrow();
  });
});

describe('backing out of a question', () => {
  it('"रद्द" answers a yes/no question as no', () => {
    conv.handle('दो पत्ते डोलो');
    conv.handle('नकद');
    expect(conv.getPending()?.kind).toBe('yesno');
    conv.handle('रद्द');
    expect(conv.getPending()).toBeNull();
    expect(s().bills).toHaveLength(0);
    expect(s().openBill).toHaveLength(1);
  });
  it('"हाँ रद्द करो" to "cancel the bill?" is a yes', () => {
    conv.handle('दो पत्ते डोलो');
    conv.handle('बिल रद्द करो');
    conv.handle('हाँ रद्द करो');
    expect(s().openBill).toHaveLength(0);
  });
});

describe('order list with nothing open', () => {
  it('says there is no open order and points to the suggestions, without a send question', () => {
    store.recordDemand(s().meds[0].id, 10, 'counter');
    const r = conv.handle('ऑर्डर लिस्ट');
    expect(r.text.startsWith('।')).toBe(false);
    expect(r.text).toContain('कोई खुला ऑर्डर नहीं');
    expect(r.text).toContain('डोलो 650');
    expect(conv.getPending()).toBeNull();
  });
});

describe('an empty shop explains itself', () => {
  it('says no medicines are added yet and opens the add-medicine form, instead of blaming the voice', () => {
    store.startEmpty();
    const r = conv.handle('दो पत्ते डोलो');
    expect(r.text).toContain('कोई दवा नहीं');
    expect(r.openForm?.kind).toBe('medicine');
  });
  it('after two misses in a stocked shop, it says the medicine may not be on the list', () => {
    conv.handle('ब्लाब्ला');
    const r = conv.handle('ब्लाब्ला');
    expect(r.text).toContain('लिस्ट में');
  });
});
