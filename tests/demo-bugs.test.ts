import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Found live on 13 Dec, typed in the panel on the demo shop: a yes/no question from the second reader waiting.
type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
const crocinMisses = () => store.getState().demand.filter((d) => d.medicineId === 'crocin650').length;
// The AI reads "क्रोसिन 650 एक पत्ता" as an order and every other line as the rules do.
const ai = (byLine: Record<string, object>) => async (req: { text?: string; line?: string }) => (byLine[(req.text ?? req.line ?? '').trim()] ?? { kind: 'none' }) as never;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
  const reader = await import('../src/voice/reader');
  reader.setSecondReader(true, 2500, true);
});

const twoWay = async () => {
  const ask = ai({ 'क्रोसिन 650 एक पत्ता': { kind: 'action', action: 'order.add', details: { medicine: 'Crocin 650' }, sure: true } });
  const r = await conv.handleAsync('क्रोसिन 650 एक पत्ता', ask);
  expect(r.text).toMatch(/ या /);
  return ask;
};

describe('a new command while the two-way question waits', () => {
  it('"क्रोसिन 650 नहीं है" notes the miss, not "nothing done"', async () => {
    const ask = await twoWay();
    const before = crocinMisses();
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', ask);
    expect(r.text).not.toMatch(/कुछ नहीं किया/);
    expect(crocinMisses()).toBe(before + 1);
  });
  it('a bare "नहीं" still closes it with nothing done', async () => {
    const ask = await twoWay();
    const before = store.getState().demand.length;
    const r = await conv.handleAsync('नहीं', ask);
    expect(r.text).toMatch(/कुछ नहीं किया/);
    expect(store.getState().demand.length).toBe(before);
  });
});

describe('the cancel button\'s own word cancels', () => {
  it.each(['रद्द', 'रद्द करो', 'cancel'])('"%s" closes the two-way question with nothing done', async (t) => {
    const ask = await twoWay();
    const orders = store.getState().orders.length;
    const r = await conv.handleAsync(t, ask);
    expect(r.text).toMatch(/कुछ नहीं किया/);
    expect(store.getState().openBill.length).toBe(0);
    expect(store.getState().orders.length).toBe(orders);
  });
});

describe("a supplier's order", () => {
  it('"Aastha Medicos का ऑर्डर" answers with that order, not "open the orders screen or see the order book?"', async () => {
    const ask = ai({ 'Aastha Medicos का ऑर्डर': { kind: 'action', action: 'nav', details: { screen: 'orders' }, sure: true } });
    const r = await conv.handleAsync('Aastha Medicos का ऑर्डर', ask);
    expect(r.text).not.toMatch(/ या /);
    expect(r.text).not.toMatch(/orders/);
    expect(r.text).toMatch(/आस्था|Aastha/);
  });
  it('a screen asked about by the second reader is named in the reply language, never by its key', async () => {
    const reader = await import('../src/voice/reader');
    const nav = reader.readingOf({ type: 'nav', screen: 'orders' });
    expect(nav?.ask()).toBe('ऑर्डर स्क्रीन खोलूँ?');
  });
});

describe('declining the same-salt offer after a miss', () => {
  it.each(['रद्द', 'नहीं', 'cancel'])('"%s" says the miss stays noted, never an empty reply', async (t) => {
    const r1 = await conv.handleAsync('क्रोसिन 650 नहीं है');
    expect(r1.text).toMatch(/डोलो 650 है, वो दे दूं\?/);
    const r = await conv.handleAsync(t);
    expect(r.text.trim()).not.toBe('');
    expect(r.text).toMatch(/मिस नोट/);
    expect(store.getState().openBill.length).toBe(0);
  });
});

describe('a lookup read two ways, once as opening its screen', () => {
  it('"ऑर्डर बुक दिखाओ" shows the order book whichever side read "open the orders screen"', async () => {
    for (const side of ['rules', 'ai'] as const) {
      const reading = side === 'ai' ? { kind: 'action', action: 'nav', details: { screen: 'orders' }, sure: true } : { kind: 'action', action: 'order.list', details: {}, sure: true };
      const r = await conv.handleAsync('ऑर्डर बुक दिखाओ', ai({ 'ऑर्डर बुक दिखाओ': reading }));
      expect(r.text).not.toMatch(/ या /);
      conv.endConversation();
    }
  });
});
