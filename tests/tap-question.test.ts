// A tap whose answer is a question (Reports, "Order" on a missed medicine: "how many?") must show that question.
// With the chat closed it used to be only spoken, so the button looked dead.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListenResult } from '../src/voice/speech';
import type { SessionDeps } from '../src/voice/session';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Sess = typeof import('../src/voice/session');
type UI = typeof import('../src/ui/ui');
let store: Store; let conv: Conv; let sess: Sess; let ui: UI;
const settle = async () => { for (let i = 0; i < 300; i++) await Promise.resolve(); };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  sess = await import('../src/voice/session');
  ui = await import('../src/ui/ui');
  await store.init();
  store.setLang('en');
});

function deps(log: string[]): SessionDeps {
  return {
    speak: async (t) => { log.push(`speak:${t}`); },
    stopSpeaking: () => {},
    listen: () => { log.push('listen'); return { done: new Promise<ListenResult>(() => {}), stop: () => {} }; },
    canListen: () => true,
    run: (t) => conv.handle(t),
    expectsMore: (r) => conv.getPending() !== null || r.buttons.length > 0,
    greeting: () => 'GREETING',
    lang: () => 'en',
    onStatus: () => {}, onTurn: (who, text) => log.push(`turn:${who}:${text}`), onInterim: () => {}, onNotice: () => {},
    cancel: () => conv.cancelPending(),
    wait: async () => {},
  };
}

describe('a tap that asks a question opens the chat', () => {
  it('the session can start from a reply, with no greeting, and then listens for the answer', async () => {
    const log: string[] = [];
    const s = sess.createSession(deps(log));
    s.start(() => ({ text: 'Zincovit, how many?', buttons: [{ label: '1', intent: { type: 'qty', qty: 1, unit: 'strip' } }] }));
    await settle();
    expect(log).not.toContain('speak:GREETING');
    expect(log).toContain('speak:Zincovit, how many?');
    expect(log).toContain('turn:app:Zincovit, how many?');
    expect(log.at(-1)).toBe('listen');
  });

  it('Order on a missed medicine, chat closed: the question goes to the chat with its choices', () => {
    const started: string[] = [];
    ui.connectAssistant({ isOpen: () => false, input: () => {}, start: (run) => { const r = run(); if (!(r instanceof Promise)) started.push(r.text); } });
    const m = store.getState().meds.find((x) => x.name === 'Crocin 650')!;
    ui.tap({ type: 'order.add', medicine: m, qty: null });
    expect(started).toEqual(['Crocin 650, how many?']);
    expect(ui.getUI().reply?.buttons.length).toBeGreaterThan(1);
  });

  it('a tap that asks nothing, chat closed, does not open it', () => {
    const started: string[] = [];
    ui.connectAssistant({ isOpen: () => false, input: () => {}, start: () => { started.push('opened'); } });
    const m = store.getState().meds.find((x) => x.name === 'Crocin 650')!;
    ui.tap({ type: 'order.add', medicine: m, qty: 5 });
    expect(started).toEqual([]);
    expect(store.getState().orders.some((o) => o.medicineId === m.id && o.status === 'open')).toBe(true);
  });
});
