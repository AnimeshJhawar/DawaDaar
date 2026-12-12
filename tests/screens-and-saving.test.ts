// A question left waiting while a screen does the job, Undo while a question waits, and saving that does not give up.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let ui: typeof import('../src/ui/ui');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  vi.doUnmock('../src/data/db');
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  ui = await import('../src/ui/ui');
  await store.init();
  store.setLang('hi');
});
const say = (t: string) => conv.handleAsync(t);
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const stock = (n: string) => store.getState().batches.filter((b) => b.medicineId === med(n).id).reduce((t, b) => t + b.qty, 0);

describe('a screen that does the job drops the question that was waiting for it', () => {
  it('stock saved in the form, then "ठीक है": the delivery is not added twice', async () => {
    await say('डोलो के पचास पत्ते आए');
    const q = await say('मार्च 2028');
    expect(q.text).toMatch(/सही है/);
    const before = stock('Dolo 650');
    const m = med('Dolo 650');
    store.stockIn({ medicineId: m.id, qtyBase: 50 * m.packSize, batchNo: null, expiry: '2028-03', mrp: m.mrp, supplierId: null });
    ui.screenReply({ text: 'स्टॉक में जोड़ा।', buttons: [] });
    await say('ठीक है');
    expect(stock('Dolo 650')).toBe(before + 50 * m.packSize);
  });
  it('a failed Undo, then "हाँ": the credit entry that was being asked about is not written', async () => {
    await say('शर्मा जी का 200 उधार');
    const n = store.getState().ledger.length;
    ui.undoFromScreen('no-such-entry');
    await say('हाँ');
    expect(store.getState().ledger.length).toBe(n);
  });
});

describe('Undo while a question waits', () => {
  it('undoing the new customer drops the question that was about to bill them', async () => {
    await say('दो पत्ते डोलो');
    await say('मोहन लाल के खाते में');
    await say('हाँ');
    const added = store.getState().activity.at(-1)!;
    expect(added.textEn).toMatch(/customer/i);
    const bills = store.getState().bills.length;
    ui.undoFromScreen(added.id);
    await say('हाँ');
    expect(store.getState().bills.length).toBe(bills);
    expect(store.getState().customers.some((c) => c.name === 'मोहन लाल')).toBe(false);
  });
  it('the Saved chip goes once it is used', async () => {
    ui.addTurn({ who: 'me', text: 'ज़िंकोविट नहीं है' });
    const r = await say('ज़िंकोविट नहीं है');
    ui.showReply(r);
    expect(ui.getUI().saved).not.toBeNull();
    ui.undoFromScreen(ui.getUI().saved!);
    expect(ui.getUI().saved).toBeNull();
  });
});

describe('saving', () => {
  it('a failed write is tried again, and saving stays on', async () => {
    vi.resetModules();
    let calls = 0;
    vi.doMock('../src/data/db', () => ({
      loadState: async () => ({ state: null, persistent: true }),
      saveState: async () => { calls++; if (calls === 1) throw new Error('disk busy'); },
    }));
    const s = await import('../src/store/store');
    await s.init();
    s.setLang('en');
    await new Promise((r) => setTimeout(r, 2600));
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(s.isPersistent()).toBe(true);
    vi.doUnmock('../src/data/db');
  });
  it('a steady stream of changes is still written within a second', async () => {
    vi.resetModules();
    let calls = 0;
    vi.doMock('../src/data/db', () => ({ loadState: async () => ({ state: null, persistent: true }), saveState: async () => { calls++; } }));
    const s = await import('../src/store/store');
    await s.init();
    await new Promise((r) => setTimeout(r, 400));
    const at = calls;
    for (let i = 0; i < 10; i++) { s.setLang(i % 2 ? 'en' : 'hi'); await new Promise((r) => setTimeout(r, 100)); }
    expect(calls - at).toBeGreaterThanOrEqual(2);
    vi.doUnmock('../src/data/db');
  });
});
