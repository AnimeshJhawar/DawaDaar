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
});

describe('"what does that mean?" about a quantity is explained, not billed', () => {
  it('English: explains strips as tablets and the price, offers to add', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const r = await conv.handleAsync('Two strips Dolo 650, what does that mean?');
    expect(store.getState().openBill).toHaveLength(0);
    expect(r.text).toContain('30 tablets');
    expect(r.text).toContain('₹66');
    expect(r.buttons[0].intent.type).toBe('bill.add');
  });
  it('Hindi: "इसका मतलब क्या है"', async () => {
    store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
    const r = await conv.handleAsync('दो पत्ते डोलो 650 इसका मतलब क्या है');
    expect(store.getState().openBill).toHaveLength(0);
    expect(r.text).toContain('30 गोली');
  });
  it('the offered button adds exactly that', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const r = await conv.handleAsync('two strips dolo 650 matlab kya');
    const p = conv.tapPress(r.buttons[0].intent); expect(p.text).toContain('Dolo');
    expect(store.getState().openBill.map((l) => l.qty)).toEqual([30]);
  });
  it('a spoken "yes" adds it too', async () => {
    store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
    await conv.handleAsync('दो पत्ते डोलो 650 इसका मतलब क्या है');
    await conv.handleAsync('हाँ');
    expect(store.getState().openBill.map((l) => l.qty)).toEqual([30]);
  });
});
