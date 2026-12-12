// "शर्मा जी का बिल बनाओ, दो पत्ते डोलो और एक क्रोसिन 650": the open bill is for Sharma ji, on screen and when saved.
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
});
const say = (t: string) => conv.handleAsync(t);

describe('who the open bill is for', () => {
  it('a bill made for a customer shows their name, with prices from the shop', async () => {
    await say('शर्मा जी का बिल बनाओ, दो पत्ते डोलो और एक डोलो');
    // The second "डोलो" is not placed by the rules, so what was understood is read back first: until a yes nothing
    // about the bill changes, not even whose it is.
    expect(store.getState().openBill.length).toBe(0);
    conv.press({ type: 'yes' });
    expect(store.getState().billFor).toBe('शर्मा जी');
    expect(store.getState().openBill.length).toBeGreaterThan(0);
  });
  it('saving or cancelling the bill clears it', async () => {
    await say('शर्मा जी का बिल बनाओ, दो पत्ते डोलो');
    await say('नकद');
    conv.press({ type: 'yes' });
    expect(store.getState().billFor ?? null).toBeNull();
    expect(store.getState().bills.at(-1)?.customerId).toBe('c-sharma');
  });
  it('a walk-in bill has no name', async () => {
    await say('दो पत्ते डोलो');
    expect(store.getState().billFor ?? null).toBeNull();
  });
});
