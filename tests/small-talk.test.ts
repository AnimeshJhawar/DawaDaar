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
  it('answers "how are you" like a person and offers help, and keeps listening', () => {
    const r = conv.handle('Hey how are you');
    expect(r.text).toBe("I'm doing well, thank you! How can I help you today?");
    expect(r.again).toBe(true);
  });
  it('answers "who are you" and keeps listening', () => {
    const r = conv.handle('who are you');
    expect(r.text).toContain('DawaDaar');
    expect(r.again).toBe(true);
  });
  // One tap, one command: a thank-you ends the turn, as it would at the counter.
  it('"thank you" gets a welcome and ends the turn (no question back, so the mic goes off)', () => {
    const r = conv.handle('thank you');
    expect(r.text).toBe("You're welcome.");
    expect(r.again).toBeFalsy();
    expect(r.buttons).toEqual([]);
  });
  it('greets in Hindi in Hindi mode', () => {
    store.setLang('hi');
    expect(conv.handle('नमस्ते').text).toBe('नमस्ते! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?');
  });
});

describe('a line it cannot understand', () => {
  it('first miss: does not blame the voice, asks which it is about with buttons, keeps listening', () => {
    const r = conv.handle('how');
    expect(r.text).not.toMatch(/catch|understand/i);
    expect(r.text).toMatch(/which one/i);
    expect(r.buttons.map((b) => b.intent)).toContainEqual({ type: 'nav', screen: 'help' });
    expect(r.again).toBe(true);
  });
  it('second miss: gives an example and the same screens as buttons in the panel, so the conversation stays open', () => {
    conv.handle('how');
    const r = conv.handle('how');
    expect(r.text).not.toMatch(/list below/i);
    expect(r.text).toMatch(/New medicine/);
    expect(r.buttons.map((b) => b.intent)).toEqual(['bill', 'stock', 'orders', 'udhaar', 'help'].map((screen) => ({ type: 'nav', screen })));
  });
  it('a chat line in between does not count as a miss', () => {
    conv.handle('how');
    conv.handle('hello');
    expect(conv.handle('how').text).not.toMatch(/New medicine/);
  });
});
