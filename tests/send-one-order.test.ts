// "सिर्फ Crocin 650 का order भेजें": send that medicine's open order to its supplier, nothing else. Live on 13 Dec it
// asked "कितने कर दूं?" as if it were a new order.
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
const crocinOrder = () => store.getState().orders.find((o) => o.medicineId === 'crocin650' && o.status === 'open');

describe("sending one medicine's order", () => {
  for (const [before, line] of [
    ['ऑर्डर बुक दिखाओ', 'नहीं, सिर्फ Crocin 650 का order भेजें।'],
    ['ऑर्डर बुक दिखाओ', 'सिर्फ क्रोसिन 650 का ऑर्डर भेजो'],
    ['ऑर्डर लिस्ट भेजो', 'नहीं, सिर्फ Crocin 650 का order भेजें।'],
    [null, 'क्रोसिन 650 का ऑर्डर भेज दो'],
  ] as const) {
    it(`sends only that line, after "${before ?? 'nothing'}": ${line}`, async () => {
      await say('क्रोसिन 650 2 पत्ते ऑर्डर में डालो');
      await say('हाँ');
      expect(crocinOrder()?.qty).toBe(2);
      if (before) await say(before);
      const r = await say(line);
      expect(r.text).not.toContain('कितने');
      expect(r.text).toContain('क्रोसिन 650');
      expect(r.text).toContain('2 पत्ते');
      expect(decodeURIComponent(r.share ?? '')).toMatch(/Crocin 650/);
      // Only Crocin's line goes, not the rest of that supplier's list.
      expect(decodeURIComponent(r.share!)).not.toMatch(/Allegra|Ecosprin/);
      const others = store.getState().orders.filter((o) => o.status === 'open' && o.medicineId !== 'crocin650').length;
      await say('हाँ');
      expect(crocinOrder()).toBeUndefined();
      expect(store.getState().orders.filter((o) => o.status === 'open').length).toBe(others);
    });
  }
  it('with no open order for it, it is still ordered as before', async () => {
    const r = await say('क्रोसिन 650 का ऑर्डर भेजो');
    expect(r.share ?? '').toBe('');
    expect(r.text).toContain('क्रोसिन 650');
  });
});
