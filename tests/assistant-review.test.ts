import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListenResult } from '../src/voice/speech';
import type { SessionDeps } from '../src/voice/session';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Sess = typeof import('../src/voice/session');
type UI = typeof import('../src/ui/ui');
let store: Store;
let conv: Conv;
let sess: Sess;
let ui: UI;

const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const heard = (text: string): ListenResult => ({ text, error: null });
const settle = async () => { for (let i = 0; i < 3000; i++) await Promise.resolve(); };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  sess = await import('../src/voice/session');
  ui = await import('../src/ui/ui');
  await store.init();
  store.startEmpty();
  store.setLang('hi');
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  store.stockIn({ medicineId: dolo.id, qtyBase: 500, batchNo: 'D1', expiry: month(9), mrp: 30, supplierId: null });
});

function deps(script: ListenResult[], log: string[] = []): SessionDeps {
  let speaking = false;
  return {
    speak: async (t) => { speaking = true; log.push(`speak:${t}`); await Promise.resolve(); speaking = false; },
    stopSpeaking: () => log.push('stopSpeaking'),
    listen: () => {
      log.push(speaking ? 'LISTEN WHILE SPEAKING' : 'listen');
      const next = script.shift();
      if (next) return { done: Promise.resolve(next), stop: () => log.push('stop') };
      let end: (r: ListenResult) => void = () => {};
      return { done: new Promise<ListenResult>((r) => { end = r; }), stop: () => { log.push('stop'); end({ text: '', error: 'aborted' }); } };
    },
    canListen: () => true,
    run: (t) => conv.handle(t),
    expectsMore: (r) => conv.getPending() !== null || r.buttons.length > 0 || r.again === true,
    greeting: () => 'नमस्ते',
    lang: () => 'hi',
    onStatus: () => {}, onTurn: () => {}, onInterim: () => {}, onNotice: () => {},
    cancel: () => conv.cancelPending(),
    wait: async () => {},
  };
}

describe('review: replies outside the session go through it while it is open (critical 1)', () => {
  it('applyReply hands the reply to the open assistant instead of speaking over it', () => {
    const inputs: string[] = [];
    ui.connectAssistant({ isOpen: () => true, input: (run) => { const r = run(); if (!(r instanceof Promise)) inputs.push(r.text); } });
    ui.applyReply({ text: 'ग्राहक पूछ रहे हैं: डोलो 650। है या नहीं?', buttons: [] });
    expect(inputs).toEqual(['ग्राहक पूछ रहे हैं: डोलो 650। है या नहीं?']);
    expect(ui.getUI().reply?.text).toContain('डोलो 650');
  });
});

describe('review: a new opening starts clean (important 2)', () => {
  it('resetTurns also clears the last reply and its buttons', () => {
    ui.showReply({ text: 'बिल सेव हुआ', buttons: [], share: 'https://wa.me/?text=x' });
    ui.resetTurns();
    expect(ui.getUI().reply).toBeNull();
  });
});

describe('review: the turn cap never leaves a question behind (important 3)', () => {
  // The panel no longer closes by itself (13 Dec): at the cap the mic goes off and the question stays on screen,
  // answerable by a tap. Closing the panel still drops it, so a closed panel never hides a waiting question.
  it('at the cap mid-question the mic goes off with the question on screen; closing drops it', async () => {
    store.addToBill(store.getState().meds[0].id, 10, 'strip');
    const script = [...Array.from({ length: sess.MAX_TURNS - 1 }, () => heard('कुल कितना हुआ')), heard('डोलो मंगवाना है')];
    const s = sess.createSession(deps(script));
    s.open();
    await settle();
    expect(s.status()).toBe('done');
    expect(conv.getPending()).not.toBeNull();
    s.close();
    expect(s.status()).toBe('closed');
    expect(conv.getPending()).toBeNull();
  });
});

describe('review: "cancel" is an answer, not a stop word (important 4)', () => {
  it('isStop is false for cancel', () => {
    expect(sess.isStop('cancel')).toBe(false);
    expect(sess.isStop('Cancel.')).toBe(false);
  });
});

describe('review: tapping the orb while it speaks interrupts and listens (minor 2)', () => {
  it('talk() while speaking a final reply stops the voice and listens instead of closing', async () => {
    const log: string[] = [];
    const d = deps([heard('रिपोर्ट दिखाओ')], log);
    let release: () => void = () => {};
    d.speak = (t) => { log.push(`speak:${t}`); return t === 'नमस्ते' ? Promise.resolve() : new Promise<void>((r) => { release = r; }); };
    d.stopSpeaking = () => { log.push('stopSpeaking'); release(); };
    const s = sess.createSession(d);
    s.open();
    await settle();
    expect(s.status()).toBe('speaking');
    s.talk();
    await settle();
    expect(log).toContain('stopSpeaking');
    expect(s.status()).toBe('listening');
  });
});

describe('review: recognition errors that silence cannot fix go to typing (minor 4)', () => {
  it.each(['language-not-supported', 'start-failed'])('%s switches to typing', async (error) => {
    const s = sess.createSession(deps([{ text: '', error }]));
    s.open();
    await settle();
    expect(s.status()).toBe('typing');
  });
});
