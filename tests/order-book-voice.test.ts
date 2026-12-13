// The order book by voice, in the shop's own words: "इसको लिख लेना" writes it in the order book, never on the bill.
// At the counter the only question left is the same-salt alternative; ordering is decided later, from the book.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});
const say = (t: string) => conv.handleAsync(t);
const med = (id: string) => store.getState().meds.find((m) => m.id === id)!;
const openOrder = (id: string) => store.getState().orders.find((o) => o.medicineId === id && o.status === 'open');
const billed = (id: string) => store.getState().openBill.some((l) => l.medicineId === id);

describe('"लिख लो" writes in the order book', () => {
  it('"डोलो 650 लिख लेना" asks how many, then puts Dolo 650 in the order book with its usual supplier, not on the bill', async () => {
    const q = await say('डोलो 650 लिख लेना');
    expect(q.text).toMatch(/कितने/);
    expect(openOrder('dolo650')).toBeUndefined();
    const r = await say('20 पत्ते');
    expect(billed('dolo650')).toBe(false);
    const o = openOrder('dolo650');
    expect(o?.qty).toBe(med('dolo650').reorderLevel);
    expect(o?.supplierId).toBe(med('dolo650').defaultSupplierId);
    expect(r.text).toContain('ऑर्डर');
    expect(r.buttons.length).toBe(0);
  });
  it('"shelcal likh lena yaar" asks how many, then writes Shelcal 500 in the order book', async () => {
    const q = await say('shelcal likh lena yaar');
    expect(q.text).toMatch(/कितने/);
    expect(openOrder('shelcal500')).toBeUndefined();
    const r = await say('6 पत्ते');
    expect(billed('shelcal500')).toBe(false);
    expect(openOrder('shelcal500')?.qty).toBe(6);
    expect(r.buttons.length).toBe(0);
  });
  it('"dolo kitna hai" then "isko likh lo" asks how many, then writes Dolo in the order book', async () => {
    await say('dolo 650 kitna hai');
    const q = await say('isko likh lo');
    expect(q.text).toMatch(/कितने/);
    await say('20 पत्ते');
    expect(billed('dolo650')).toBe(false);
    expect(openOrder('dolo650')).toBeTruthy();
  });
  it('after a miss and the alternative taken, "इसको लिख लेना" is the medicine that was missed', async () => {
    await say('क्रोसिन 650 नहीं है');
    await say('हाँ');
    expect(billed('dolo650')).toBe(true);
    const q = await say('इसको लिख लेना');
    expect(q.text).toMatch(/कितने/);
    await say('10 पत्ते');
    expect(openOrder('crocin650')).toBeTruthy();
    expect(openOrder('dolo650')).toBeUndefined();
  });
  it('a medicine already in the order book is said to be there, and nothing changes', async () => {
    const before = openOrder('allegra120')!.qty;
    await say('allegra 120 nahi tha');
    const r = await say('इसको लिख लेना');
    expect(r.text).toContain('पहले से');
    expect(openOrder('allegra120')!.qty).toBe(before);
    expect(billed('allegra120')).toBe(false);
  });
  it('a quantity said is the quantity written', async () => {
    await say('डोलो 650 के 5 पत्ते लिख लो');
    expect(openOrder('dolo650')?.qty).toBe(5);
    expect(billed('dolo650')).toBe(false);
  });
  it('"X मंगवाना है" asks how many, then orders that many', async () => {
    const q = await say('टेल्मा 40 मंगवाना है');
    expect(q.text).toMatch(/कितने/);
    expect(openOrder('telma40')).toBeUndefined();
    const r = await say('6 पत्ते');
    expect(openOrder('telma40')?.qty).toBe(6);
    expect(r.buttons.length).toBe(0);
  });
  it('"बिल में लिख लो" is still the bill, and credit "लिख लो" is still credit', async () => {
    await say('डोलो 650 बिल में लिख लो');
    expect(openOrder('dolo650')).toBeUndefined();
    const orders = store.getState().orders.length;
    await say('शर्मा जी का 250 उधार लिख लो');
    expect(store.getState().orders.length).toBe(orders);
  });
});

describe('at the counter, no order question', () => {
  it('a miss offers the alternative, and after a yes or a no nothing asks about ordering', async () => {
    const first = await say('क्रोसिन 650 नहीं है');
    expect(first.text).toContain('डोलो 650');
    const after = await say('नहीं');
    expect(after.text).not.toContain('ऑर्डर में डालूं');
    expect(openOrder('crocin650')).toBeUndefined();
  });
  it('a bill shortfall gives what is there, and nothing asks about ordering', async () => {
    // Montair LC is low and not in the order book (Pan 40 is already ordered, so it would never be asked).
    expect(openOrder('montairlc')).toBeUndefined();
    let r = await say('मोंटेयर एलसी के 30 पत्ते दे दो');
    const texts = [r.text];
    for (let i = 0; i < 4 && r.buttons.length; i++) { r = await say('हाँ'); texts.push(r.text); }
    expect(texts.join(' | ')).toContain('सिर्फ');
    expect(texts.join(' | ')).not.toContain('ऑर्डर में डालूं');
  });
});

describe('the medicine just talked about, and today\'s misses', () => {
  it('"wahi wali nahi hai" right after Allegra is Allegra, not a guess', async () => {
    await say('allegra 120 kitni bachi hai');
    const r = await say('wahi wali nahi hai');
    expect(r.text).toContain('एलेग्रा');
    expect(r.text).not.toContain('वोलिनी');
  });
  it('"aaj kya miss hua" reads today\'s missed medicines', async () => {
    const r = await say('aaj kya kya miss hua');
    expect(r.text).toContain('क्रोसिन 650');
  });
});

describe('review: lines around a bill, a payment and a miss', () => {
  it('"टेल्मा 40 लिख लो" right after a paid bill asks how many, writes the order book and keeps the save question', async () => {
    await say('डोलो 650 दो पत्ते');
    await say('नकद');
    const before = store.getState().openBill.map((l) => l.medicineId);
    const q = await say('टेल्मा 40 लिख लो');
    expect(q.text).toMatch(/कितने/);
    const r = await say('6 पत्ते');
    expect(openOrder('telma40')?.qty).toBe(6);
    expect(store.getState().openBill.map((l) => l.medicineId)).toEqual(before);
    expect(r.text).toMatch(/सेव/);
  });
  it('two medicines in one line: each is asked how many, then written', async () => {
    const q1 = await say('डोलो 650 और टेल्मा 40 लिख लो');
    expect(q1.text).toMatch(/कितने/);
    const q2 = await say('20 पत्ते');
    expect(q2.text).toMatch(/कितने/);
    await say('6 पत्ते');
    expect(openOrder('dolo650')?.qty).toBe(20);
    expect(openOrder('telma40')?.qty).toBe(6);
  });
  it('"उसका 40 जमा लिख लो" after a medicine question is not an order', async () => {
    await say('dolo 650 kitna hai');
    await say('उसका 40 जमा लिख लो');
    expect(openOrder('dolo650')).toBeUndefined();
  });
  it('"इसको" is the medicine just named, not an earlier miss', async () => {
    await say('क्रोसिन 650 नहीं है');
    await say('नहीं');
    await say('टेल्मा 40 एक पत्ता');
    const q = await say('इसको लिख लेना');
    expect(q.text).toMatch(/कितने/);
    await say('6 पत्ते');
    expect(openOrder('telma40')).toBeTruthy();
    expect(openOrder('crocin650')).toBeUndefined();
  });
  it('"इसको लिख लेना" right after a miss is the missed medicine', async () => {
    await say('dolo 650 kitna hai');
    await say('क्रोसिन 650 नहीं है');
    await say('नहीं');
    const q = await say('इसको लिख लेना');
    expect(q.text).toMatch(/कितने/);
    await say('10 पत्ते');
    expect(openOrder('crocin650')).toBeTruthy();
    expect(openOrder('dolo650')).toBeUndefined();
  });
  it('"नहीं, इसको लिख लेना" to the alternative declines it and writes the missed medicine', async () => {
    await say('क्रोसिन 650 नहीं है');
    const q = await say('नहीं, इसको लिख लेना');
    expect(q.text).toMatch(/कितने/);
    await say('10 पत्ते');
    expect(openOrder('crocin650')).toBeTruthy();
    expect(billed('dolo650')).toBe(false);
  });
  it('the misses question is only about today, and only about medicines', async () => {
    expect((await say('kal kya miss hua')).text).not.toMatch(/^आज \d+ दवाएं नहीं मिलीं|^आज एक दवा नहीं मिली/);
    expect((await say('kya payment nahi mila')).text).not.toMatch(/दवा(एं)? नहीं मिल/);
  });
});

describe('one supplier\'s order', () => {
  let profile: typeof import('../src/data/profile');
  beforeEach(async () => { profile = await import('../src/data/profile'); profile.setOwner('Animesh'); });
  it('"लक्ष्मी ट्रेडर्स का ऑर्डर" opens Lakshmi Traders\' card, reads only its lines and offers to send it', async () => {
    const r = await say('लक्ष्मी ट्रेडर्स का ऑर्डर');
    expect(r.nav).toBe('orders');
    expect(r.spot).toEqual({ kind: 'supplier', id: 's-lakshmi' });
    expect(r.text).toContain('Lakshmi Traders');
    expect(r.text).toContain('जिंकोविट');
    expect(r.text).not.toContain('पैन 40');
    expect(r.buttons.length).toBeGreaterThan(0);
    const sent = await say('हाँ');
    expect(sent.share).toBeTruthy();
  });
  it('Staff hears the list and is told sending is the owner\'s', async () => {
    profile.setRole('staff');
    const r = await say('lakshmi traders ka order');
    expect(r.text).toContain('जिंकोविट');
    expect(r.text).toContain('मालिक');
    expect(r.buttons.length).toBe(0);
  });
});

describe('supplier order lines that mean something else', () => {
  it.each(['lakshmi ka order cancel karo', 'lakshmi wala order hata do', 'lakshmi ka order aaya', 'aastha ka order aa gaya', 'lakshmi ka order kab aayega'])('"%s" is not a request to read and send the card', async (line) => {
    const I = await import('../src/domain/intents');
    const s = store.getState();
    const i = I.interpret(line, { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers });
    expect(i.type === 'order.list' && 'supplierName' in i && i.supplierName).toBeFalsy();
  });
});
