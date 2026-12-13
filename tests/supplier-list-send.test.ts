// "WhatsApp पे इसकी supplier के साथ list भेज": sending the list to a supplier is the order book, not the supplier's
// account. Live on 13 Dec the word "list" read as "show the account", and the reply was what is owed to suppliers.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  store.setLang('hi');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
});
const say = (text: string) => conv.handleAsync(text);

describe('sending the list to a supplier', () => {
  for (const line of ['ठीक है, WhatsApp पे इसकी supplier के साथ list भेज।', 'supplier को list भेज दो', 'send the list to the supplier']) {
    it(`is the order book: ${line}`, async () => {
      const r = await say(line);
      expect(r.text).not.toMatch(/देने हैं|you owe/i);
      expect(r.text).toMatch(/ऑर्डर बुक|order book/i);
    });
  }
  it('after a medicine was talked about too', async () => {
    await say('क्रोसिन 650 नहीं है');
    await say('नहीं');
    const r = await say('ठीक है, WhatsApp पे इसकी supplier के साथ list भेज।');
    expect(r.text).not.toContain('देने हैं');
    expect(r.text).toContain('ऑर्डर');
  });
  it('a named supplier gets their own order list, not their account', async () => {
    const r = await say('Lakshmi Traders को list भेज दो');
    expect(r.text).not.toMatch(/हिसाब|देने हैं|बाकी/);
    expect(r.text).toContain('Lakshmi');
  });
  it('the account is still the account', async () => {
    expect((await say('सप्लायर का हिसाब दिखाओ')).text).toContain('देने हैं');
    expect((await say('Lakshmi Traders का कितना बाकी है')).text).toMatch(/8,400/);
  });
  it('money sent to a supplier is still a payment', async () => {
    const r = await say('Lakshmi Traders को 2000 भेजे');
    expect(r.text).not.toContain('ऑर्डर बुक');
    expect(r.text).toMatch(/2,000/);
  });
});
