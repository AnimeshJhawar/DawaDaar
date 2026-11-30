// A voice action names the record it touched, so the screen it opens can highlight it ("just now").
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let ui: typeof import('../src/ui/ui');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  ui = await import('../src/ui/ui');
  await store.init();
  store.setLang('hi');
});
const say = (t: string) => conv.handleAsync(t);

describe('replies name what they touched', () => {
  it('a bill line', async () => {
    expect((await say('दो पत्ते डोलो')).spot).toEqual({ kind: 'bill', id: 'dolo650' });
  });
  it('an order', async () => {
    expect((await say('एलेग्रा 120 दस पत्ते मंगवाने हैं')).spot).toEqual({ kind: 'order', id: 'allegra120' });
  });
  it('a credit entry, after the yes', async () => {
    await say('शर्मा जी का दो सौ उधार');
    expect(conv.press({ type: 'yes' }).spot).toEqual({ kind: 'customer', id: 'c-sharma' });
  });
  it('a stock answer', async () => {
    expect((await say('डोलो कितना बचा है')).spot).toEqual({ kind: 'medicine', id: 'dolo650' });
  });
});

describe('the screen highlights it for a few seconds', () => {
  it('showReply sets the spot; it clears itself', () => {
    vi.useFakeTimers();
    ui.showReply({ text: 'x', buttons: [], nav: 'bill', spot: { kind: 'bill', id: 'dolo650' } });
    expect(ui.getUI().spot).toMatchObject({ kind: 'bill', id: 'dolo650' });
    vi.advanceTimersByTime(5000);
    expect(ui.getUI().spot).toBeNull();
    vi.useRealTimers();
  });
});

describe('a screen opened by voice glows, so there is something to follow', () => {
  it('a reply that only opens a screen spots that screen', () => {
    ui.showReply({ text: 'यह स्टॉक है।', buttons: [], nav: 'stock' });
    expect(ui.getUI().spot).toMatchObject({ kind: 'screen', id: 'stock' });
  });
  it('a reply that names its own row keeps that row', () => {
    ui.showReply({ text: 'x', buttons: [], nav: 'stock', spot: { kind: 'medicine', id: 'dolo650' } });
    expect(ui.getUI().spot).toMatchObject({ kind: 'medicine', id: 'dolo650' });
  });
});

describe('a sales question sets the Reports period', () => {
  it('showReply keeps the period the voice asked about', () => {
    ui.showReply({ text: 'x', buttons: [], nav: 'insights', period: 'month' });
    expect(ui.getUI().reportPeriod).toBe('month');
  });
});
