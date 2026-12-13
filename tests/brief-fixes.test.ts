import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Fixes from a teammate's review of the app, checked on 13 Dec against the demo shop (Crocin 650 out of stock, Dolo 650
// in stock, both paracetamol 650).
type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
const crocinMisses = () => store.getState().demand.filter((d) => d.medicineId === 'crocin650').length;
const billOf = (id: string) => store.getState().openBill.filter((l) => l.medicineId === id).length;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});

describe('a miss said with what was given instead keeps both', () => {
  it.each(['Crocin 650 nahi hai, lekin Dolo 650 de diya.', 'Crocin 650 नहीं है, डोलो 650 दे दिया', 'Crocin 650 nahi hai, Dolo 650 de do'])('"%s": Crocin missed, Dolo on the bill', async (t) => {
    const before = crocinMisses();
    await conv.handleAsync(t);
    expect(crocinMisses()).toBe(before + 1);
    expect(billOf('dolo650')).toBe(1);
  });
  it('a correction ("डोलो नहीं, क्रोसिन एडवांस दे दो") is still only the sale, with no miss', async () => {
    const misses = store.getState().demand.length;
    await conv.handleAsync('डोलो नहीं, क्रोसिन एडवांस दे दो');
    expect(store.getState().demand.length).toBe(misses);
    expect(billOf('dolo650')).toBe(0);
  });
});

describe('the reply language changes when asked, and nothing else does', () => {
  const talk = async () => (await import('../src/voice/say')).lang();
  it.each(['Please speak in English', 'english mein baat karo', 'अंग्रेज़ी में बोलिए', 'reply in english'])('"%s" switches to English, said in English', async (t) => {
    store.setLang('hi');
    const r = await conv.handleAsync(t);
    expect(await talk()).toBe('en');
    expect(store.getState().lang).toBe('hi');
    expect(r.text).toMatch(/English/);
    expect(r.text).not.toMatch(/[ऀ-ॿ]/);
  });
  it.each(['Hindi mein baat kijiye', 'hindi me bolo', 'हिंदी में बात कीजिए', 'speak in hindi'])('"%s" switches to Hindi, said in Hindi', async (t) => {
    store.setLang('en');
    const r = await conv.handleAsync(t);
    expect(await talk()).toBe('hi');
    expect(store.getState().lang).toBe('en');
    expect(r.text).toMatch(/हिंदी/);
  });
  it('the open bill stays', async () => {
    await conv.handleAsync('Dolo 650 de do');
    await conv.handleAsync('Please speak in English');
    expect(billOf('dolo650')).toBe(1);
  });
  it('a question waiting is asked again in the new language and still takes its answer', async () => {
    const orders = store.getState().orders.length;
    await conv.handleAsync('Crocin 650 nahi hai, isko order book mein likh lo');
    const r = await conv.handleAsync('Please speak in English');
    expect(r.text).toMatch(/Crocin 650/);
    await conv.handleAsync('2 strips');
    expect(store.getState().orders.length).toBe(orders + 1);
  });
  it('a line about a medicine is not a language request', async () => {
    store.setLang('en');
    await conv.handleAsync('Dolo 650 hai kya');
    expect(store.getState().lang).toBe('en');
  });
});

describe('a missed-sale line that names no medicine asks which', () => {
  it.each(['Ye medicine stock mein nahi hai.', 'yeh dawa nahi hai', 'ये दवा स्टॉक में नहीं है'])('"%s" asks which medicine, and notes nothing yet', async (t) => {
    const misses = store.getState().demand.length;
    const crocin = crocinMisses();
    const r = await conv.handleAsync(t);
    expect(r.text).toMatch(/किस दवा|कौन सी दवा/);
    expect(store.getState().demand.length).toBe(misses);
    await conv.handleAsync('Crocin 650');
    expect(crocinMisses()).toBe(crocin + 1);
  });
});

describe('a passing mention of a medicine is answered about that medicine', () => {
  it('"kal Crocin 650 ke baare mein ek customer pooch raha tha" offers what to do with Crocin 650, and changes nothing', async () => {
    const st0 = store.getState();
    const r = await conv.handleAsync('kal Crocin 650 ke baare mein ek customer pooch raha tha');
    expect(r.text).toMatch(/क्रोसिन 650/);
    expect(r.buttons.length).toBeGreaterThan(1);
    const st = store.getState();
    expect([st.openBill.length, st.orders.length, st.demand.length]).toEqual([st0.openBill.length, st0.orders.length, st0.demand.length]);
  });
  it('an AI answer of "nothing to do" for that line gives the same choices', async () => {
    const reader = await import('../src/voice/reader');
    reader.setSecondReader(true, 2500, true);
    const ask = async () => ({ outcome: 'none' }) as never;
    const r = await conv.handleAsync('kal Crocin 650 ke baare mein ek customer pooch raha tha', ask);
    expect(r.text).toMatch(/क्रोसिन 650/);
  });
  it('an AI answer of "customer requests" with none waiting is not taken: the choices for the medicine stay', async () => {
    const reader = await import('../src/voice/reader');
    reader.setSecondReader(true, 2500, true);
    const ask = async () => ({ kind: 'action', action: 'requests', details: {}, sure: true }) as never;
    const r = await conv.handleAsync('kal Crocin 650 ke baare mein ek customer pooch raha tha', ask);
    expect(r.text).not.toMatch(/कोई नया सवाल/);
    expect(r.text).toMatch(/क्रोसिन 650/);
  });
});
