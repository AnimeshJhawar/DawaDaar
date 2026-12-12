// Four gaps found by typing a demo on the real screen and by out-of-scope requests: saving a bill before the payment
// is said, "same quantity of X", a supplier's name taken for a new customer, and "sells most" read as the sales total.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let intents: typeof import('../src/domain/intents');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  intents = await import('../src/domain/intents');
  await store.init();
  store.setLang('hi');
});

const say = (t: string) => conv.handleAsync(t);
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const strips = (n: string) => (store.getState().openBill.find((l) => l.medicineId === med(n).id)?.qty ?? 0) / med(n).packSize;
const ordered = (n: string) => store.getState().orders.filter((o) => o.medicineId === med(n).id && o.status === 'open').reduce((t, o) => t + o.qty, 0);
const payButtons = (r: { buttons?: { intent?: { type: string } }[] }) => (r.buttons ?? []).filter((b) => b.intent?.type === 'bill.pay').length;

describe('saving a bill before the payment is said asks how they paid', () => {
  for (const [lang, line] of [['hi', 'बिल सेव कर दो'], ['hi', 'bill save karo'], ['en', 'save the bill'], ['en', 'save it'], ['hi', 'बिल पूरा करो']] as const) {
    it(`"${line}" (${lang}) asks cash, UPI or credit, and saves nothing yet`, async () => {
      store.setLang(lang);
      await say(lang === 'hi' ? 'दो पत्ते डोलो' : 'two strips of Dolo');
      const bills = store.getState().bills.length;
      const r = await say(line);
      expect(payButtons(r)).toBe(3);
      expect(r.text).toMatch(lang === 'hi' ? /नकद, UPI या उधार/ : /cash, UPI or credit/);
      expect(store.getState().bills.length).toBe(bills);
    });
  }
  it('then "नकद" and "हाँ" save it', async () => {
    await say('दो पत्ते डोलो');
    const bills = store.getState().bills.length;
    await say('बिल सेव कर दो');
    await say('नकद');
    await say('हाँ');
    expect(store.getState().bills.length).toBe(bills + 1);
  });
  it('the same while the "which one?" menu is showing', async () => {
    store.setLang('en');
    await say('two strips of Dolo');
    await say('what about the bill');
    const r = await say('बिल सेव कर दो');
    expect(payButtons(r)).toBe(3);
  });
  it('with no bill open it does not ask for a payment', async () => {
    const r = await say('बिल सेव कर दो');
    expect(payButtons(r)).toBe(0);
  });
});

describe('"same quantity of X" repeats the last quantity', () => {
  it('after an order (English)', async () => {
    store.setLang('en');
    await say('how much Montair 10 do we have');
    await say('put six strips of it in the order book');
    expect(ordered('Montair 10')).toBe(6);
    const r = await say('same quantity of Atorva 10 too');
    expect(r.text).toMatch(/6 strips of Atorva 10/);
    expect(ordered('Atorva 10')).toBe(0);
    await say('yes');
    expect(ordered('Atorva 10')).toBe(6);
  });
  it('after an order (Hindi)', async () => {
    await say('टेल्मा 40 दस पत्ते मंगवा लो');
    expect(ordered('Telma 40')).toBe(10);
    await say('उतने ही एमलोकाइंड 5 भी');
    expect(ordered('Amlokind 5')).toBe(0);
    await say('हाँ');
    expect(ordered('Amlokind 5')).toBe(10);
  });
  it('after an order, a no orders nothing', async () => {
    store.setLang('en');
    await say('how much Montair 10 do we have');
    await say('put six strips of it in the order book');
    await say('same quantity of Atorva 10 too');
    await say('no');
    expect(ordered('Atorva 10')).toBe(0);
  });
  it('after a sale, on the bill', async () => {
    store.setLang('en');
    await say('two strips of Dolo');
    await say('same quantity of Pan 40');
    expect(strips('Pan 40')).toBe(2);
  });
  it('with nothing done before, it is not a quantity of one', async () => {
    store.setLang('en');
    await say('same quantity of Atorva 10 too');
    expect(ordered('Atorva 10')).toBe(0);
    expect(strips('Atorva 10')).toBe(0);
  });
});

describe('a supplier is never offered as a new customer', () => {
  for (const line of ['Lakshmi Traders ko 5000 dene hain', 'लक्ष्मी ट्रेडर्स का 5000 उधार', 'Lakshmi Traders owes 5000']) {
    it(`"${line}" adds no customer and says it is a supplier`, async () => {
      const customers = store.getState().customers.length;
      const r = await say(line);
      await say('हाँ');
      expect(store.getState().customers.length).toBe(customers);
      expect(store.getState().ledger.filter((e) => /lakshmi/i.test(store.getState().customers.find((c) => c.id === e.customerId)?.name ?? '')).length).toBe(0);
      expect(r.text).toMatch(/सप्लायर|supplier/i);
    });
  }
});

describe('"sells most" is the best sellers', () => {
  for (const line of ['which medicine sells most this week', 'what sells the most', 'which medicine sold the most', 'kaunsi dawai sabse zyada bikti hai']) {
    it(`"${line}"`, () => {
      expect(intents.interpret(line, { meds: store.getState().meds, customers: store.getState().customers, lang: 'en' } as never).type).toBe('ask.top');
    });
  }
});
