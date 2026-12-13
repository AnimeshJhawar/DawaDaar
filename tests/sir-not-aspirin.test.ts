// "Sir, in case we need to make a bill, Pan 40 1 पत्ता, Allegra 1 पत्ता": "sir in" joined is "sirin", which read as
// aspirin, and the app asked "इकोस्प्रिन 75 या डिस्प्रिन?". A form of address is never part of a medicine's name.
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

describe('"sir" is not part of a medicine name', () => {
  it('the line from the shop reads back Pan 40 and Allegra, nothing about aspirin', async () => {
    const r = await conv.handleAsync('Sir, in case we need to make a bill, Pan 40 1 पत्ता, Allegra 1 पत्ता, bill में add करूँ?');
    expect(r.text).not.toMatch(/इकोस्प्रिन|डिस्प्रिन/);
    expect(r.text).toContain('पैन 40');
    expect(r.text).toContain('एलेग्रा 120');
  });
  it('aspirin said outright is still aspirin', async () => {
    const r = await conv.handleAsync('aspirin hai kya');
    expect(r.text).toMatch(/इकोस्प्रिन|डिस्प्रिन/);
  });
});
