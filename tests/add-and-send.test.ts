// "हाँ, Crocin 650 add करो और भेज दो" right after the order book: put it in the order (how many is asked) and send it to
// its supplier. Live on 13 Dec the "दो" of "भेज दो" read as "give", so it was taken for a sale.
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
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
});
const say = (t: string) => conv.handleAsync(t);
const crocin = () => store.getState().orders.find((o) => o.medicineId === 'crocin650');

describe('add to the order and send, right after the order book', () => {
  for (const [before, line] of [['ऑर्डर लिस्ट भेजो', 'हाँ, Crocin 650 add करो और भेज दो।'], ['ऑर्डर बुक दिखाओ', 'Crocin 650 add करो और भेज दो']] as const) {
    it(`asks how many, orders it, then offers to send that line: ${line}`, async () => {
      await say(before);
      const r = await say(line);
      expect(store.getState().openBill).toEqual([]);
      expect(r.text).toMatch(/कितने/);
      const r2 = await say('10 पत्ते');
      expect(crocin()?.qty).toBe(10);
      expect(r2.text).toContain('भेज');
      expect(decodeURIComponent(r2.share ?? '')).toMatch(/Crocin 650/);
      await say('हाँ');
      expect(crocin()?.status).not.toBe('open');
    });
  }
  it('a sale is still a sale', async () => {
    const r = await say('क्रोसिन एडवांस 2 पत्ते दे दो');
    expect(r.text).toMatch(/बिल में जोड़ा/);
  });
});
