// Questions the shop's own records answer, said the way counters say them; thanks; a medicine's name alone.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';

const s0 = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s0.meds, customers: s0.customers, suppliers: s0.suppliers };
const read = (t: string) => interpret(t, ctx);

describe('sales by period', () => {
  it.each([
    ['पिछले 7 दिन में कितना धंधा हुआ', 'week'], ['कल कितना धंधा हुआ', 'yesterday'], ['is mahine ki sale kitni hui', 'month'],
    ['aaj ka collection kitna hai', 'today'], ['last week kitna bika', 'week'], ['आज की बिक्री', 'today'], ['पिछले हफ्ते की सेल', 'week'],
  ])('"%s" is %s', (t, period) => expect(read(t)).toMatchObject({ type: 'ask.sales', period }));
  it('"कल सुबह आना" is not a sales question', () => expect(read('कल सुबह आना').type).not.toBe('ask.sales'));
});

describe('what sells most', () => {
  it.each(['सबसे ज्यादा मेरा क्या बिकता है', 'top selling medicine kaun si hai', 'what sells the most', 'सबसे ज़्यादा कौन सी दवा बिकी'])('"%s"', (t) => expect(read(t).type).toBe('ask.top'));
});

describe('how much is on order', () => {
  it.each(['आगे कितनी गोली मंगवाई है', 'pending order kitna hai', 'kitna maal mangwaya hai', 'what have I ordered'])('"%s"', (t) => expect(read(t).type).toBe('order.list'));
});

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

describe('replies', () => {
  it('sales for 7 days: the total, the bills, a chart, and Reports', async () => {
    const r = await say('पिछले 7 दिन में कितना धंधा हुआ');
    expect(r.text).toMatch(/पिछले 7 दिन में .*₹[\d,]+ .*बिल/);
    expect(r.nav).toBe('insights');
    expect(r.card?.kind).toBe('chart');
  });
  it('top sellers: a list card', async () => {
    const r = await say('सबसे ज्यादा मेरा क्या बिकता है');
    expect(r.text).toMatch(/सबसे ज़्यादा/);
    expect(r.card?.kind).toBe('chart');
  });
  it('thanks: welcome, and anything else?', async () => {
    expect((await say('धन्यवाद')).text).toBe('आपका स्वागत है! और कुछ मदद चाहिए?');
    store.setLang('en');
    expect((await say('thank you')).text).toBe("You're welcome! Anything else I can help with?");
  });
  it.each(['डोलो 650', 'Dolo 650', 'zincovit', 'crocin advance'])('"%s" alone asks what to do with it, saving nothing', async (t) => {
    const before = store.getState().openBill.length;
    const r = await say(t);
    expect(r.text).toMatch(/स्टॉक बताऊँ, बिल में जोड़ूँ, ऑर्डर बुक में डालूँ या मिस नोट करूँ\?$/);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['ask.stock', 'bill.add', 'order.add', 'demand']);
    expect(store.getState().openBill.length).toBe(before);
  });
  it('with a quantity it is a sale', async () => {
    expect((await say('डोलो 650 दो पत्ते')).text).toMatch(/^बिल में जोड़ा/);
  });
});
