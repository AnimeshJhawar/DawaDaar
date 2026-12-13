// The demo as it ran on the live site on 12 Dec, with the AI reading every line. The AI read "क्रोसिन 650 नहीं है"
// as "answer customer requests" when none were waiting, so the opening line became a two-way question. After the miss
// was then picked by a tap, "इसको लिख लेना" wrote the alternative (Dolo 650) instead of the medicine just missed.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteReq, Routed } from '../src/voice/brain';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let reader: typeof import('../src/voice/reader');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  reader = await import('../src/voice/reader');
  await store.init();
  store.resetDemo();
  store.setLang('hi');
  // As the live app runs it: every line also goes to the AI.
  reader.setSecondReader(true, 2500, true);
});

const ai = (u: Routed) => async (_r: RouteReq) => u;
const requests = ai({ kind: 'action', action: 'requests', details: {}, sure: true });
const none = ai({ kind: 'none' });
const crocinMisses = () => store.getState().demand.filter((d) => d.medicineId === 'crocin650').length;

describe('the live rehearsal', () => {
  it('with no customer request waiting, the AI\'s "customer requests" does not turn the miss into a question', async () => {
    const before = crocinMisses();
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', requests);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).not.toContain('ग्राहक के सवाल');
    expect(crocinMisses()).toBe(before + 1);
  });
  it('with a customer request waiting, both readings are still offered', async () => {
    store.addRequest('क्या डोलो 650 है', null);
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', requests);
    expect(r.buttons.map((b) => b.label).join(' / ')).toContain('ग्राहक के सवाल');
  });
  it('a miss picked by a tap is the one "इसको लिख लेना" writes, after the alternative went on the bill', async () => {
    store.addRequest('क्या डोलो 650 है', null);
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', requests);
    const miss = r.buttons.find((b) => b.label.includes('मिस नोट'))!;
    const alt = conv.tapPress(miss.intent);
    expect(alt.text).toContain('डोलो 650 है');
    await conv.handleAsync('हाँ', none);
    expect((await conv.handleAsync('इसको लिख लेना', none)).text).toMatch(/कितने/);
    await conv.handleAsync('10 पत्ते', none);
    const open = store.getState().orders.filter((o) => o.status === 'open');
    expect(open.find((o) => o.medicineId === 'crocin650')?.supplierId).toBe('s-aastha');
    expect(open.some((o) => o.medicineId === 'dolo650')).toBe(false);
  });
});

describe('"<medicine> नहीं है" at the counter, as the AI read it on the live site', () => {
  const stockout = (medicine: string) => ai({ kind: 'action', action: 'stockout', details: { medicine }, sure: true });
  const noted = (id: string) => store.getState().demand.filter((d) => d.medicineId === id).length;
  it.each([
    ['क्रोसिन 650 नहीं है', 'crocin650', stockout('Crocin 650')],
    ['crocin 650 nahi hai', 'crocin650', stockout('Crocin 650')],
    ['डोलो 650 नहीं है', 'dolo650', requests],
    ['telma 40 nahi hai', 'telma40', requests],
    ['टेल्मा 40 नहीं है', 'telma40', requests],
  ])('"%s" notes the miss at once and asks nothing else', async (line, id, reading) => {
    const before = noted(id);
    const r = await conv.handleAsync(line, reading);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).not.toMatch(/नोट करूँ\?|ग्राहक के सवाल/);
    expect(noted(id)).toBe(before + 1);
  });
  it('a stock-out said of a medicine still in stock is still asked about', async () => {
    const r = await conv.handleAsync('डोलो 650 नहीं है', stockout('Dolo 650'));
    expect(r.text).toContain('स्टॉक खत्म नोट करूँ');
  });
});

describe('after the review', () => {
  it('an AI answer listing "customer requests" beside the miss, with none waiting, is the miss alone', async () => {
    const both = ai({ kind: 'actions', list: [{ action: 'demand', details: { medicine: 'Crocin 650' } }, { action: 'requests', details: {} }] } as Routed);
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', both);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).not.toContain('ग्राहक के सवाल');
  });
  it('a medicine named after the miss is what "इसको लिख लेना" writes, even one that was on the bill before', async () => {
    await conv.handleAsync('डोलो 650 का एक पत्ता', none);
    await conv.handleAsync('क्रोसिन 650 नहीं है', none);
    await conv.handleAsync('नहीं', none);
    await conv.handleAsync('डोलो 650 कितना है', none);
    expect((await conv.handleAsync('इसको लिख लेना', none)).text).toMatch(/कितने/);
    await conv.handleAsync('20 पत्ते', none);
    const open = store.getState().orders.filter((o) => o.status === 'open').map((o) => o.medicineId);
    expect(open).toContain('dolo650');
    expect(open).not.toContain('crocin650');
  });
});

describe('slips at the counter, found trying to break the demo', () => {
  const crocinOpen = () => store.getState().orders.filter((o) => o.medicineId === 'crocin650' && o.status === 'open');
  const billQty = () => store.getState().openBill.reduce((n, l) => n + l.qty, 0);
  it.each(['इसको लिख दो', 'isko likh do', 'इसको लिख ले', 'isko likh le', 'इसको लिख लें', 'इसको लिख लेंगे'])('"%s" after the miss asks how many, then writes the missed medicine in the order book and leaves the bill alone', async (v) => {
    await conv.handleAsync('क्रोसिन 650 नहीं है', none);
    await conv.handleAsync('हाँ', none);
    const bill = billQty();
    const q = await conv.handleAsync(v, none);
    expect(q.text).toMatch(/कितने/);
    expect(crocinOpen()).toEqual([]);
    const r = await conv.handleAsync('10 पत्ते', none);
    expect(r.text).toContain('क्रोसिन 650, 10 पत्ते Aastha Medicos से ऑर्डर में डाले');
    expect(crocinOpen().map((o) => o.qty)).toEqual([10]);
    expect(billQty()).toBe(bill);
  });
  it('"डोलो 650 का दो पत्ता बिल में लिख दो" is still the bill', async () => {
    await conv.handleAsync('डोलो 650 का दो पत्ता बिल में लिख दो', none);
    expect(store.getState().openBill.find((l) => l.medicineId === 'dolo650')?.qty).toBe(30);
  });
  it('"शर्मा जी का दो सौ उधार लिख दो" is still credit', async () => {
    const r = await conv.handleAsync('शर्मा जी का दो सौ उधार लिख दो', none);
    expect(r.text).toMatch(/₹200 उधार/);
  });
});

describe('the miss said together with the offer to the customer', () => {
  const misses = (id: string) => store.getState().demand.filter((d) => d.medicineId === id).length;
  it.each(['क्रोसिन 650 नहीं है, डोलो दे दूँ?', 'क्रोसिन 650 नहीं है डोलो दे दूं', 'क्रोसिन 650 नहीं है, डोलो 650 ले लो', 'crocin 650 nahi hai, dolo de du?', 'क्रोसिन 650 नहीं है, डोलो चलेगा?'])('"%s" notes the Crocin miss only, and offers the alternative', async (v) => {
    const crocin = misses('crocin650');
    const r = await conv.handleAsync(v, none);
    expect(misses('crocin650')).toBe(crocin + 1);
    expect(misses('dolo650')).toBe(0);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).toContain('डोलो 650 है, वो दे दूं?');
  });
  it('"डोलो 650 नहीं है, कैलपोल दे दो" is still a change of mind: Calpol on the bill', async () => {
    await conv.handleAsync('डोलो 650 नहीं है, कैलपोल दे दो', none);
    expect(store.getState().openBill.some((l) => l.medicineId === 'calpol500')).toBe(true);
  });
  it('"डोलो 650 नहीं है, कैलपोल चलेगा दो पत्ते दे दो" is still the Calpol sale', async () => {
    await conv.handleAsync('डोलो 650 नहीं है, कैलपोल चलेगा दो पत्ते दे दो', none);
    expect(store.getState().openBill.find((l) => l.medicineId === 'calpol500')?.qty).toBe(30);
  });
  it('"डोलो 650 नहीं है, कैलपोल के दो पत्ते दे दूं" is still the Calpol sale', async () => {
    await conv.handleAsync('डोलो 650 नहीं है, कैलपोल के दो पत्ते दे दूं', none);
    expect(store.getState().openBill.find((l) => l.medicineId === 'calpol500')?.qty).toBe(30);
  });
  it('"क्रोसिन 650 नहीं है, कैलपोल दे दूँ?" never offers Dolo in place of the Calpol the owner named', async () => {
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है, कैलपोल दे दूँ?', none);
    expect(r.text).not.toContain('डोलो');
  });
});

describe('the demo as the live speech-to-text wrote it on 12 Dec', () => {
  it('"Crocin 650 नहीं है।", "हाँ।", "इसको लिख लेना।" run the demo', async () => {
    expect((await conv.handleAsync('Crocin 650 नहीं है।', none)).text).toContain('क्रोसिन 650, मिस नोट किया');
    expect((await conv.handleAsync('हाँ।', none)).text).toBe('डोलो 650 बिल में जोड़ा।');
    expect((await conv.handleAsync('इसको लिख लेना।', none)).text).toMatch(/कितने/);
    expect((await conv.handleAsync('10 पत्ते', none)).text).toContain('क्रोसिन 650, 10 पत्ते Aastha Medicos से ऑर्डर में डाले');
  });
  it('"Crocin 650 नहीं है, Dolo 650 दे दूँ?" notes the Crocin miss and offers Dolo', async () => {
    const r = await conv.handleAsync('Crocin 650 नहीं है, Dolo 650 दे दूँ?', none);
    expect(r.text).toContain('मिस नोट किया');
    expect(store.getState().demand.filter((d) => d.medicineId === 'dolo650').length).toBe(0);
  });
});

describe('the AI reading a miss as a stock question', () => {
  const stockQ = (medicine: string) => ai({ kind: 'action', action: 'ask.stock', details: { medicine }, sure: true });
  it.each(['क्रोसिन 650 नहीं है भैया', 'Crocin 650 अभी नहीं है।'])('"%s", read by the AI as "how much Crocin 650 is left" with none left, is the miss', async (v) => {
    const before = crocinMisses();
    const r = await conv.handleAsync(v, stockQ('Crocin 650'));
    expect(r.text).toContain('मिस नोट किया');
    expect(crocinMisses()).toBe(before + 1);
  });
  it('"डोलो 650 नहीं है", read so with Dolo in stock, is still asked', async () => {
    const r = await conv.handleAsync('डोलो 650 नहीं है', stockQ('Dolo 650'));
    expect(r.text).toContain('स्टॉक बताऊँ');
  });
});

describe('the miss and the offer in one breath, as the AI read it live on 12 Dec', () => {
  const line = 'Crocin 650 नहीं है, Dolo 650 दे दूँ?';
  const misses = (id: string) => store.getState().demand.filter((d) => d.medicineId === id).length;
  const doloOnBill = () => store.getState().openBill.some((l) => l.medicineId === 'dolo650');
  it.each([
    ['how much Dolo 650 is left', ai({ kind: 'action', action: 'ask.stock', details: { medicine: 'Dolo 650' }, sure: true })],
    ['a Dolo 650 sale', ai({ kind: 'action', action: 'bill.add', details: { medicine: 'Dolo 650', qty: 1, unit: 'strip' }, sure: true })],
    ['the Crocin miss and a Dolo 650 sale', ai({ kind: 'actions', list: [{ action: 'demand', details: { medicine: 'Crocin 650' } }, { action: 'bill.add', details: { medicine: 'Dolo 650', qty: 1 } }] } as Routed)],
  ])('read by the AI as %s, it notes the Crocin miss and offers Dolo, asking nothing else', async (_what, reading) => {
    const crocin = misses('crocin650');
    const r = await conv.handleAsync(line, reading);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).toContain('डोलो 650 है, वो दे दूं?');
    expect(r.text).not.toContain('करूँ?');
    expect(misses('crocin650')).toBe(crocin + 1);
    expect(doloOnBill()).toBe(false);
  });
  it('read by the AI as a sale of another medicine, it is still asked', async () => {
    const r = await conv.handleAsync(line, ai({ kind: 'action', action: 'bill.add', details: { medicine: 'Calpol 500', qty: 1 }, sure: true }));
    expect(r.text).toContain('करूँ?');
  });
  it('the offered brand being one the app would not offer (none in stock) is still asked', async () => {
    const r = await conv.handleAsync('Dolo 650 नहीं है, Crocin 650 दे दूँ?', ai({ kind: 'action', action: 'bill.add', details: { medicine: 'Crocin 650', qty: 1 }, sure: true }));
    expect(r.text).toContain('करूँ?');
  });
  it.each([
    ['a stock-out', 'stockout'],
    ['a stock question', 'ask.stock'],
  ])('the AI reading %s of the missed medicine while it is in stock is still asked', async (_what, action) => {
    const r = await conv.handleAsync('Pantocid 40 नहीं है, Pan 40 दे दूँ?', ai({ kind: 'actions', list: [{ action, details: { medicine: 'Pantocid 40' } }, { action: 'bill.add', details: { medicine: 'Pan 40', qty: 1 } }] } as Routed));
    expect(r.text).toContain('करूँ?');
  });
});

describe('"लिख दो" stays the bill when nothing was just missed', () => {
  const doloOrders = () => store.getState().orders.filter((o) => o.medicineId === 'dolo650' && o.status === 'open').length;
  it.each(['इसको भी लिख दो', 'वही लिख दो', 'उसको लिख दो'])('a Dolo sale, then "%s", adds to the bill', async (v) => {
    await conv.handleAsync('डोलो 650 के दो पत्ते दे दो', none);
    const orders = doloOrders();
    await conv.handleAsync(v, none);
    expect(doloOrders()).toBe(orders);
    expect(store.getState().openBill.find((l) => l.medicineId === 'dolo650')!.qty).toBeGreaterThan(30);
  });
  it('"डोलो 650 कितना बचा है", then "इसको लिख दो", writes no order', async () => {
    await conv.handleAsync('डोलो 650 कितना बचा है', none);
    const orders = doloOrders();
    await conv.handleAsync('इसको लिख दो', none);
    expect(doloOrders()).toBe(orders);
  });
  it('"क्रोसिन 650 है नहीं क्या", read by the AI as a stock question, is still asked', async () => {
    const r = await conv.handleAsync('क्रोसिन 650 है नहीं क्या', ai({ kind: 'action', action: 'ask.stock', details: { medicine: 'Crocin 650' }, sure: true }));
    expect(r.text).toContain('स्टॉक बताऊँ');
  });
});

