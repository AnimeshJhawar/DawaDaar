// Lines from the founder's own session on the live site (29 Nov) that the app got wrong.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';

const s = demoState(new Date(2026, 10, 29, 12));
const say = (text: string): Intent => interpret(text, { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers });
const medOf = (i: Intent) => ('medicine' in i && i.medicine ? i.medicine.id : null);

describe('"डालो" at the start of a line is Dolo misheard, not the verb "put"', () => {
  it('"डालो खत्म" is Dolo out of stock', () => {
    const i = say('डालो खत्म');
    expect(i.type).toBe('stockout');
    expect(medOf(i)).toBe('dolo650');
  });
  it('"डालो दो पत्ते" bills two strips of Dolo', () => {
    const i = say('डालो दो पत्ते');
    expect(i).toMatchObject({ type: 'bill.add', items: [{ qty: 2, unit: 'strip' }] });
    expect(i.type === 'bill.add' && i.items[0].medicine.id).toBe('dolo650');
  });
  it('the verb at the end of a line is still the verb', () => {
    expect(say('शर्मा जी के खाते में डालो')).toMatchObject({ type: 'bill.pay', payment: 'udhaar' });
  });
});

describe('English "I" (आई) at the start is not "arrived"', () => {
  it('"आई एम वेरी क्रेज़ी अबाउट" does not open a new medicine', () => {
    expect(say('आई एम वेरी क्रेज़ी अबाउट').type).toBe('unclear');
  });
  it('"आई लव यू" does not open a new medicine', () => {
    expect(say('आई लव यू').type).toBe('unclear');
  });
  it('"सिनारेस्ट आई" is still a stock-in', () => {
    const i = say('सिनारेस्ट आई');
    expect(i.type).toBe('stockin');
    expect(medOf(i)).toBe('sinarest');
  });
});

describe('a stocked brand said with another strength', () => {
  it('"पैंटोसिड 50" names Pantocid 40 as what the shop has', () => {
    const i = say('पैंटोसिड 50');
    expect(i.type).toBe('unclear');
    expect(i.type === 'unclear' && i.notStocked?.medicine.id).toBe('pantocid40');
    expect(i.type === 'unclear' && i.guesses[0]?.id).toBe('pantocid40');
  });
  it.each(['pantocid 50', 'Pantocid 50', 'पेंटोसिड 50'])('"%s" is Pantocid at a strength the shop lacks, never Digene (whose "antacid" sounds like it)', (line) => {
    const i = say(line);
    expect(i.type).toBe('unclear');
    expect(i.type === 'unclear' && i.notStocked?.medicine.id).toBe('pantocid40');
  });
  it('"antacid" alone still finds Digene', () => {
    const i = say('antacid ek bottle');
    expect(i.type === 'bill.add' && i.items[0].medicine.id).toBe('digene');
  });
  it('"टेल्मा 80 एक पत्ता" names Telma 40, and bills nothing', () => {
    const i = say('टेल्मा 80 एक पत्ता');
    expect(i.type).toBe('unclear');
    expect(i.type === 'unclear' && i.notStocked?.medicine.id).toBe('telma40');
  });
});

describe('the reply for another strength', () => {
  type Store = typeof import('../src/store/store');
  type Conv = typeof import('../src/voice/conversation');
  let store: Store;
  let conv: Conv;
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
    store.startEmpty();
    store.setLang('hi');
    const m = store.addMedicine({ name: 'Pantocid 40', nameHi: 'पैंटोसिड 40', salt: 'pantoprazole 40mg', unit: 'strip', packSize: 15, mrp: 180, reorderLevel: 5, defaultSupplierId: null });
    const d = new Date(); d.setMonth(d.getMonth() + 9);
    store.stockIn({ medicineId: m.id, qtyBase: 150, batchNo: 'P1', expiry: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, mrp: 180, supplierId: null });
  });
  it('says it is not on the list, names the one the shop has, and offers it', () => {
    const r = conv.handle('पैंटोसिड 50 जोडियक');
    expect(r.text).toContain('पैंटोसिड 50');
    expect(r.text).toContain('पैंटोसिड 40');
    expect(r.text).not.toContain('समझ नहीं आया');
    expect(r.buttons.length).toBeGreaterThan(0);
    expect(store.getState().openBill).toEqual([]);
  });
  it('yes bills one strip of the stocked strength', () => {
    conv.handle('पैंटोसिड 50');
    conv.handle('हाँ');
    expect(store.getState().openBill.map((l) => l.medicineId)).toHaveLength(1);
  });
  it('does not ask the AI: the rules already know what was said', async () => {
    const ask = vi.fn(async () => ({ kind: 'unsure' as const }));
    await conv.handleAsync('पैंटोसिड 50', ask);
    expect(ask).not.toHaveBeenCalled();
  });
});
