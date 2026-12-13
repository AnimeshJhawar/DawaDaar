// Lines from the blind red-team round 4 that were misread.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';

const s0 = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s0.meds, customers: s0.customers, suppliers: s0.suppliers };
const read = (t: string) => interpret(t, ctx);
const flat = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flat) : [i]);

describe('questions that must not write anything', () => {
  it('"zincovit aayi kya" asks whether it came, it does not note a missed sale', () => {
    expect(read('zincovit aayi kya')).toMatchObject({ type: 'ask.stock', medicine: { id: 'zincovit' } });
  });
  it('"डोलो नहीं, कैलपोल दे दो" sells Calpol and notes nothing for it', () => {
    const all = flat(read('डोलो नहीं, कैलपोल दे दो'));
    expect(all.some((i) => i.type === 'bill.add' && i.items[0].medicine.id === 'calpol500')).toBe(true);
    expect(all.some((i) => i.type === 'demand' && i.medicine.id === 'calpol500')).toBe(false);
  });
  it('"dolo mat dena, crocin advance de do" sells Crocin Advance only', () => {
    const all = flat(read('dolo mat dena, crocin advance de do'));
    expect(all.map((i) => i.type)).toEqual(['bill.add']);
    expect(all[0]).toMatchObject({ items: [{ medicine: { id: 'crocinadv' } }] });
  });
});

describe('a customer named anywhere in a bill line', () => {
  it.each([['रमेश वर्मा का बिल, तीन पत्ते ग्लाइकोमेट 500', 'रमेश वर्मा'], ['बिल बनाओ शर्मा जी का, एक पत्ता पैन 40', 'शर्मा जी']])('"%s"', (t, who) => {
    expect(read(t)).toMatchObject({ type: 'bill.add', customerName: who });
  });
});

describe('the shop\'s records, said other ways', () => {
  it.each([['आज कितने पैसे आए', 'today'], ['इस महीने का टोटल कितना हुआ', 'month'], ["today's earning kitni hai", 'today'], ['how was business in the last 7 days', 'week'], ['कल गल्ले में कितना आया', 'yesterday']])('"%s" is sales for %s', (t, period) => {
    expect(read(t)).toMatchObject({ type: 'ask.sales', period });
  });
  it.each(['sabse zyada kya bik raha hai', 'कौन सी दवाई सबसे ज्यादा जाती है', 'best seller kya hai', 'sabse jyada chalne wali dawai', 'top 5 items batao', "what's my fastest moving item"])('"%s" is the best sellers', (t) => {
    expect(read(t).type).toBe('ask.top');
  });
  it.each(['क्या क्या ऑर्डर पर है', 'ऑर्डर में क्या क्या है', 'सप्लायर से क्या आना बाकी है', 'abhi tak kya order kiya hai', 'how many orders are pending'])('"%s" is the order book', (t) => {
    expect(read(t).type).toBe('order.list');
  });
});

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
});

describe('a name alone, misheard or with its strength in words, gets the menu', () => {
  it.each([['डोलो छह सौ पचास', 'dolo650'], ['zincovid', 'zincovit'], ['telma forty', 'telma40'], ['ग्लाइकोमेट पांच सौ', 'glycomet500']])('"%s"', async (t, med) => {
    const before = store.getState().openBill.length;
    const r = await conv.handleAsync(t);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['ask.stock', 'bill.add', 'order.add', 'demand']);
    expect((r.buttons[0].intent as { medicine: { id: string } }).medicine.id).toBe(med);
    expect(store.getState().openBill.length).toBe(before);
  });
  it.each(['डोलो दे दो', 'dolo ek patta', 'डोलो 650 दो पत्ते'])('"%s" is still a sale', async (t) => {
    expect((await conv.handleAsync(t)).text).toMatch(/बिल में जोड़ा|डोलो 650\?/);
  });
});

describe('numbers said', () => {
  it('a number in words counts once ("छह सौ पचास" is 650, not 650, 100 and 50)', async () => {
    const { numbersSaid } = await import('../src/domain/intents');
    expect(numbersSaid('डोलो छह सौ पचास')).toEqual([650]);
    expect(numbersSaid('शर्मा जी का दो सौ उधार')).toEqual([200]);
  });
});

describe('a payment the AI found without an amount', () => {
  it('asks how much was paid, with a payment example, not a credit one', async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    const store = await import('../src/store/store');
    const conv = await import('../src/voice/conversation');
    await store.init();
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const ask = async () => ({ kind: 'action', action: 'udhaar.pay', details: { customer: 'शर्मा जी' }, sure: true }) as never;
    const r = await conv.handleAsync('शर्मा जी का बकाया क्लियर हो गया पूरा', ask);
    expect(r.text).toContain('paid');
    expect(r.text).not.toContain('owes');
  });
});
