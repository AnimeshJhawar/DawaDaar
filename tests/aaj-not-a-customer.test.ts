// "मुझे आज का हिसाब दे दो": "मुझे आज" is "me, today", not a customer. Live on 13 Dec the reply was "मुझे आज नाम का
// ग्राहक नहीं मिला".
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

describe('"me" and a day are not a customer', () => {
  for (const line of ['मुझे आज का हिसाब दे दो', 'हमें आज का हिसाब बताओ', 'mujhe aaj ka hisaab do']) {
    it(`is the day summary: ${line}`, async () => {
      const r = await say(line);
      expect(r.text).not.toContain('ग्राहक नहीं मिला');
      expect(r.text).toMatch(/आज \d+ बिल बने/);
    });
  }
  it('"मुझे कल का हिसाब" is yesterday\'s sales', async () => {
    const r = await say('मुझे कल का हिसाब दो');
    expect(r.text).toMatch(/^कल ₹/);
  });
  it('the whole line from the shop: summary, orders and what ran out', async () => {
    const r = await say('मुझे आज का हिसाब दे दो और क्या-क्या मंगवाना है और क्या-क्या stock out हो चुका है।');
    expect(r.text).not.toContain('ग्राहक नहीं मिला');
    expect(r.text).toMatch(/आज \d+ बिल बने/);
    // The summary ends by asking about the order list; the orders and the stock come once that is answered.
    const next = await say('नहीं');
    expect(next.text).toMatch(/ऑर्डर बुक|स्टॉक/);
  });
  it('a real customer is still a customer', async () => {
    const r = await say('रमेश वर्मा का हिसाब');
    expect(r.text).toContain('रमेश');
    expect(r.text).not.toMatch(/आज \d+ बिल बने/);
  });
});
