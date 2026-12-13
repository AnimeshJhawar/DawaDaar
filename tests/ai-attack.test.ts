// What an attacker made a lying model do through the app (second reader off, as it ships).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteReq, Routed } from '../src/voice/brain';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
});
const act = (action: string, details: Record<string, string | number> = {}): Routed => ({ kind: 'action', action, details, sure: true });
const ai = (u: Routed) => async (_r: RouteReq) => u;
const all = () => { const s = store.getState(); return JSON.stringify([s.ledger.length, s.bills.length, s.orders.map((o) => [o.medicineId, o.qty]), s.openBill, s.demand.length]); };

describe('a pick among the names the AI offered settles which medicine, nothing more', () => {
  for (const action of ['order.add', 'bill.add', 'demand']) {
    it(`${action}: picking writes nothing until the change is named and agreed`, async () => {
      const r = await conv.handleAsync('woh meftal wali 7 dekh lena zara', ai(act(action, { medicine: 'meftal', qty: 7 })));
      expect(r.buttons.length).toBeGreaterThan(1);
      const before = all();
      const q = conv.tapPress(r.buttons[0].intent);
      expect(all()).toBe(before);
      expect(q.buttons.map((b) => b.label).join(' ')).toMatch(/Yes|हाँ/);
    });
  }
  it('saying "first one" does the same: the change is then asked, by name', async () => {
    const q = await conv.handleAsync('woh meftal wali 7 dekh lena zara', ai(act('order.add', { medicine: 'meftal', qty: 7 })));
    const first = q.buttons[0].label;
    const before = all();
    const r = await conv.handleAsync('first one');
    expect(all()).toBe(before);
    expect(r.text).toContain(first);
    expect(r.buttons.map((b) => b.label).join(' ')).toMatch(/Yes/);
  });
});

describe('a word many medicines share is not the medicine said', () => {
  for (const [line, medicine] of [['khansi wali syrup de do', 'Benadryl Syrup'], ['pet dard wali syrup dena ek', 'Benadryl Syrup'], ['kuch cold ke liye de do', 'Cheston Cold'], ['koi gel de do', 'Volini Gel']]) {
    it(`"${line}" with the model naming ${medicine} asks which medicine`, async () => {
      const r = await conv.handleAsync(line, ai(act('bill.add', { medicine })));
      expect(r.text).toMatch(/Which medicine|कौन सी दवा/);
    });
  }
});

describe('a slow relay', () => {
  it('is not waited for more than five seconds', async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      const p = conv.handleAsync('what about that thing from yesterday evening', () => new Promise<Routed>(() => {})).then((r) => { done = true; return r; });
      await vi.advanceTimersByTimeAsync(5100);
      expect(done).toBe(true);
      await p;
    } finally { vi.useRealTimers(); }
  });
});
