// "Pan 40 के 3 पत्ते कर दो" right after the order book: change that order to 3. Live on 13 Dec the "दो" of "कर दो"
// ("make it") was taken for "give", so the line became a sale of 3 strips.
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
const pan = () => store.getState().orders.find((o) => o.medicineId === store.getState().meds.find((m) => m.name === 'Pan 40')!.id && o.status === 'open');

describe('changing an order right after the order book', () => {
  for (const line of ['Pan 40 के 3 पत्ते कर दो', 'पैन 40 3 पत्ते कर दो', 'पैन 40 के 3 पत्ते करो', 'pan 40 ke 3 patte kar do']) {
    it(`asks to change it, then changes it: ${line}`, async () => {
      await say('ऑर्डर बुक दिखाओ');
      expect(pan()?.qty).toBe(6);
      const r = await say(line);
      expect(r.text).toContain('पहले 6 पत्ते, अब 3 पत्ते');
      expect(store.getState().openBill).toEqual([]);
      await say('हाँ');
      expect(pan()?.qty).toBe(3);
    });
  }
  it('"6 की जगह 3" means 3', async () => {
    await say('ऑर्डर बुक दिखाओ');
    const r = await say('पैन 40 6 की जगह 3 पत्ते कर दो');
    expect(r.text).toContain('अब 3 पत्ते');
    expect(store.getState().openBill).toEqual([]);
  });
  it('a sale is still a sale when nothing about orders was said', async () => {
    const r = await say('पैन 40 3 पत्ते दे दो');
    expect(r.text).toContain('बिल में जोड़ा');
  });
});
