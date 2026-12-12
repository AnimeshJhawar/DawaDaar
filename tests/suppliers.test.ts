// The supplier account: bills from a supplier raise what the shop owes, payments lower it. Said by voice (asked
// before writing, like customer credit) or typed on the Suppliers screen, which also lists what each supplier sent
// and the orders placed with them.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let intents: typeof import('../src/domain/intents');
let sup: typeof import('../src/domain/suppliers');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  intents = await import('../src/domain/intents');
  sup = await import('../src/domain/suppliers');
  await store.init();
  store.setLang('hi');
});

const say = (t: string) => conv.handleAsync(t);
const owed = (id: string) => sup.supplierBalance(id, store.getState().supplierLedger ?? []);
const parse = (t: string) => {
  const s = store.getState();
  return intents.interpret(t, { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers });
};

describe('the demo shop has a supplier account', () => {
  it('Lakshmi is owed 8,400, Shree 9,750, Aastha nothing', () => {
    expect(owed('s-lakshmi')).toBe(8400);
    expect(owed('s-shree')).toBe(9750);
    expect(owed('s-aastha')).toBe(0);
  });
  it('a supplier summary has bills, paid, owed, what they sent and past orders', () => {
    const x = sup.supplierSummary(store.getState(), 's-lakshmi');
    expect(x).toMatchObject({ billed: 18400, paid: 10000, owed: 8400 });
    expect(x.sent.length).toBeGreaterThan(0);
    expect(x.sent.every((b) => b.supplierId === 's-lakshmi')).toBe(true);
    expect(x.orders.map((o) => o.id)).toContain('o-zincovit');
    // Nothing paid yet is 0, never -0 (shown as "₹-0").
    expect(Object.is(sup.supplierSummary(store.getState(), 's-shree').paid, 0)).toBe(true);
    expect(x.sent[0].receivedAt).toBeGreaterThanOrEqual(x.sent[x.sent.length - 1].receivedAt);
  });
});

describe('writing to the supplier account', () => {
  it('an entry can be undone', () => {
    const before = owed('s-shree');
    store.addSupplierEntry('s-shree', -2000);
    expect(owed('s-shree')).toBe(before - 2000);
    const a = store.getState().activity.find((x) => JSON.stringify(x.undo ?? {}).includes('supplierLedger'))!;
    expect(store.undo(a.id).ok).toBe(true);
    expect(owed('s-shree')).toBe(before);
  });
  it('a shop saved before supplier accounts existed starts one on the first entry', () => {
    store.startEmpty();
    const s = store.addSupplier('Mehta Agencies');
    expect(store.getState().supplierLedger ?? []).toEqual([]);
    store.addSupplierEntry(s.id, 1500);
    expect(sup.supplierBalance(s.id, store.getState().supplierLedger ?? [])).toBe(1500);
  });
});

describe('by voice', () => {
  for (const line of ['lakshmi ko 5000 diye', 'Lakshmi Traders ko 5000 rupaye de diye', 'paid Lakshmi 5000', 'लक्ष्मी को 5000 दे दिए']) {
    it(`"${line}" asks, then records a payment of 5,000`, async () => {
      const before = owed('s-lakshmi');
      const q = await say(line);
      expect(q.text).toMatch(/Lakshmi Traders/);
      expect(q.text).toMatch(/5,000/);
      expect(owed('s-lakshmi')).toBe(before);
      const r = await say('हाँ');
      expect(owed('s-lakshmi')).toBe(before - 5000);
      expect(r.nav).toBe('suppliers');
      expect(r.spot).toEqual({ kind: 'supplier', id: 's-lakshmi' });
    });
  }
  for (const line of ['lakshmi ka 12000 ka bill aaya', 'Lakshmi Traders ko 12000 dene hain', 'लक्ष्मी ट्रेडर्स का 12000 उधार', 'Lakshmi se 12000 ka maal aaya']) {
    it(`"${line}" asks, then records a bill of 12,000`, async () => {
      const before = owed('s-lakshmi');
      await say(line);
      await say('हाँ');
      expect(owed('s-lakshmi')).toBe(before + 12000);
    });
  }
  it('a "no" writes nothing', async () => {
    const before = owed('s-shree');
    await say('shree pharma ko 3000 diye');
    await say('नहीं');
    expect(owed('s-shree')).toBe(before);
  });
  it('an amount with neither "paid" nor "bill" asks which, with two buttons, and writes nothing', async () => {
    const before = owed('s-lakshmi');
    const r = await say('Lakshmi Traders 5000');
    expect(r.text).toMatch(/सप्लायर|supplier/i);
    expect((r.buttons ?? []).map((b) => b.intent?.type).sort()).toEqual(['supplier.bill', 'supplier.pay']);
    expect(owed('s-lakshmi')).toBe(before);
  });
  for (const line of ['lakshmi ka kitna baaki hai', 'Lakshmi Traders ka hisaab dikhao', 'how much do we owe Lakshmi']) {
    it(`"${line}" tells what is owed, with a table, on the Suppliers screen`, async () => {
      const r = await say(line);
      expect(r.text).toMatch(/8,400/);
      expect(r.nav).toBe('suppliers');
      expect(r.card?.kind).toBe('list');
    });
  }
  for (const line of ['supplier dikhao', 'suppliers', 'सप्लायर का हिसाब', 'supplier ka kitna dena hai']) {
    it(`"${line}" opens Suppliers with what is owed to each`, async () => {
      const r = await say(line);
      expect(r.nav).toBe('suppliers');
      expect(r.text).toMatch(/18,150/);
    });
  }
  it('a supplier money line adds no customer', async () => {
    const n = store.getState().customers.length;
    await say('Lakshmi Traders ko 5000 dene hain');
    await say('हाँ');
    expect(store.getState().customers.length).toBe(n);
  });
});

describe('lines that name a supplier but are not money stay what they were', () => {
  it('an order with a medicine is still an order', () => {
    expect(parse('Shree Pharma ko benadryl ki 12 bottle ka order').type).toBe('order.add');
  });
  it('a delivery with a medicine is still stock coming in', () => {
    expect(parse('Lakshmi Traders se 10 patte dolo 650 aaye').type).toBe('stockin');
  });
  it('a customer named alongside is still about the customer', () => {
    expect(parse('sharma ji ko 500 udhaar').type).toBe('udhaar.give');
  });
});

describe('review fixes: supplier money read safely', () => {
  it('"lakshmi ko 5000 nahi diye" writes nothing', () => {
    expect(parse('lakshmi ko 5000 nahi diye').type).toBe('unclear');
  });
  it('a date said with the payment is not the amount', () => {
    const i = parse('lakshmi ko 5 tarikh ko 5000 diye');
    expect(i.type).toBe('supplier.pay');
    expect(i.type === 'supplier.pay' && i.amount).toBe(5000);
  });
  it('a phone number is never an amount', () => {
    expect(parse('lakshmi ka number 9876543210 hai').type).toBe('unclear');
  });
  it('a credit line joined to a supplier payment keeps both halves', () => {
    for (const line of ['sharma ji ko 200 udhaar aur lakshmi ko 5000 diye', 'lakshmi ko 5000 diye aur sharma ji ko 200 udhaar']) {
      const i = parse(line);
      expect(i.type, line).toBe('many');
      const types = i.type === 'many' ? i.intents.map((x) => x.type).sort() : [];
      expect(types, line).toEqual(['supplier.pay', 'udhaar.give']);
    }
  });
  it('a supplier payment breaks out of a waiting question', async () => {
    await say('sharma ji ko 200 udhaar');
    const r = await say('lakshmi ko 5000 diye');
    expect(r.text).toMatch(/Lakshmi/);
    expect(r.text).toMatch(/5,000|5000/);
  });
  it('"supplier page kholo" opens Suppliers', async () => {
    expect((await say('supplier page kholo')).nav).toBe('suppliers');
  });
});
