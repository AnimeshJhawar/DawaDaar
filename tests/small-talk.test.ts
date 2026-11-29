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
  store.startEmpty();
  store.setLang('en');
  store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
});

describe('small talk gets a friendly answer and the conversation stays open', () => {
  it('answers "how are you" with what it can do, and keeps listening', () => {
    const r = conv.handle('Hey how are you');
    expect(r.text).not.toMatch(/didn't catch|didn't get/i);
    expect(r.text).toContain('Dolo');
    expect(r.again).toBe(true);
  });
  it('answers "who are you" and keeps listening', () => {
    const r = conv.handle('who are you');
    expect(r.text).toContain('DawaDaar');
    expect(r.again).toBe(true);
  });
  it('"thank you" is a polite goodbye that lets the panel close', () => {
    const r = conv.handle('thank you');
    expect(r.text).toMatch(/welcome/i);
    expect(r.again).toBeFalsy();
    expect(r.buttons).toEqual([]);
  });
  it('greets in Hindi in Hindi mode', () => {
    store.setLang('hi');
    expect(conv.handle('नमस्ते').text).toContain('डोलो');
  });
});

describe('a line it cannot understand', () => {
  it('first miss: does not blame the voice, gives an example, keeps listening', () => {
    const r = conv.handle('how');
    expect(r.text).not.toMatch(/catch/i);
    expect(r.text).toMatch(/help/i);
    expect(r.again).toBe(true);
  });
  it('second miss: offers Help and the medicine list as buttons in the panel, so the conversation stays open', () => {
    conv.handle('how');
    const r = conv.handle('how');
    expect(r.text).not.toMatch(/list below/i);
    expect(r.buttons.map((b) => b.intent)).toEqual([{ type: 'nav', screen: 'help' }, { type: 'nav', screen: 'bill' }]);
  });
  it('a chat line in between does not count as a miss', () => {
    conv.handle('how');
    conv.handle('hello');
    expect(conv.handle('how').buttons).toEqual([]);
  });
});
