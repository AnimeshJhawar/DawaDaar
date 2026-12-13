// "Crocin 650 लिख लेना" with no count: how many is asked, never filled in. Live on 13 Dec it put 10 strips in the order
// on its own.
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
const crocin = () => store.getState().orders.find((o) => o.medicineId === 'crocin650' && o.status === 'open');
const missThenSub = async () => {
  await say('बिल बनाओ, पैन 40 एक पत्ता, एलेग्रा 120 एक पत्ता और क्रोसिन 650 एक पत्ता');
  await say('हाँ');
};

describe('writing a missed medicine down without a count', () => {
  for (const line of ['हाँ ठीक है, वो डाल दो। But Crocin 650 लिख लेना।', 'इसको लिख लेना', 'क्रोसिन 650 लिख लो']) {
    it(`asks how many, then orders that many from its usual supplier: ${line}`, async () => {
      await missThenSub();
      const r = await say(line);
      expect(crocin()).toBeUndefined();
      expect(r.text).toMatch(/कितने/);
      const done = await say('3 पत्ते');
      expect(crocin()?.qty).toBe(3);
      expect(done.text).toContain('Aastha Medicos');
    });
  }
  it('a count said is used as it is', async () => {
    await missThenSub();
    await say('क्रोसिन 650 के 5 पत्ते लिख लो');
    expect(crocin()?.qty).toBe(5);
  });
});
