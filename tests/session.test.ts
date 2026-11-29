import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListenResult } from '../src/voice/speech';
import type { SessionDeps, SessionStatus } from '../src/voice/session';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Sess = typeof import('../src/voice/session');
let store: Store;
let conv: Conv;
let sess: Sess;

const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const heard = (text: string): ListenResult => ({ text, error: null });
const silence: ListenResult = { text: '', error: 'no-speech' };
const settle = async () => { for (let i = 0; i < 3000; i++) await Promise.resolve(); };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  sess = await import('../src/voice/session');
  await store.init();
  store.startEmpty();
  store.setLang('hi');
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  store.stockIn({ medicineId: dolo.id, qtyBase: 200, batchNo: 'D1', expiry: month(9), mrp: 30, supplierId: null });
});

/** Fake speech: records the order of calls; a listen with no scripted result waits until stopped. */
function harness(script: ListenResult[], canListen = true) {
  const log: string[] = [];
  const status: SessionStatus[] = [];
  const turns: string[] = [];
  const notices: (string | null)[] = [];
  let speaking = false;
  const deps: SessionDeps = {
    speak: async (text) => { speaking = true; log.push(`speak:${text}`); await Promise.resolve(); await Promise.resolve(); speaking = false; },
    stopSpeaking: () => { log.push('stopSpeaking'); },
    listen: () => {
      if (speaking) log.push('LISTEN WHILE SPEAKING');
      log.push('listen');
      const next = script.shift();
      if (next) return { done: Promise.resolve(next), stop: () => log.push('stop') };
      let end: (r: ListenResult) => void = () => {};
      const done = new Promise<ListenResult>((r) => { end = r; });
      return { done, stop: () => { log.push('stop'); end({ text: '', error: 'aborted' }); } };
    },
    canListen: () => canListen,
    run: (text) => conv.handle(text),
    expectsMore: (r) => conv.getPending() !== null || r.buttons.length > 0 || r.again === true,
    greeting: () => 'नमस्ते, बोलिए।',
    lang: () => 'hi',
    onStatus: (s) => status.push(s),
    onTurn: (who, text) => turns.push(`${who}:${text}`),
    onInterim: () => {},
    onNotice: (n) => notices.push(n),
    // As in the app (voiceSession.ts): closing ends the conversation, memory included.
    cancel: () => conv.endConversation(),
    wait: async () => {},
  };
  const session = sess.createSession(deps);
  return { session, log, status, turns, notices, listens: () => log.filter((l) => l === 'listen').length };
}

describe('turn-taking voice session', () => {
  it('a long counter session (the demo is about 25 turns) keeps listening: nine bills in a row, no tap', async () => {
    const lines = Array.from({ length: 9 }, () => [heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ')]).flat();
    const h = harness(lines);
    h.session.open();
    await settle();
    expect(store.getState().bills).toHaveLength(9);
    expect(h.session.status()).toBe('listening');
  });
  it('opens with the greeting, then listens, never while speaking', async () => {
    const h = harness([]);
    h.session.open();
    await settle();
    expect(h.log.slice(0, 2)).toEqual(['speak:नमस्ते, बोलिए।', 'listen']);
    expect(h.session.status()).toBe('listening');
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
  });

  it('bills by voice across turns and keeps listening once the bill is saved', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ')]);
    h.session.open();
    await settle();
    expect(store.getState().bills).toHaveLength(1);
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
    // The WhatsApp button is offered, but the next customer comes next: it listens again.
    expect(h.turns.some((t) => t.includes('बिल सेव हुआ'))).toBe(true);
    expect(h.session.status()).toBe('listening');
    expect(h.listens()).toBe(4);
    h.session.close();
    expect(h.session.status()).toBe('closed');
  });

  // A conversation stays open after every reply, so the next command needs no tap.
  it('listens again after a reply that needs nothing more, and closes quietly if nothing is said', async () => {
    const h = harness([heard('रिपोर्ट दिखाओ'), silence]);
    h.session.open();
    await settle();
    expect(h.listens()).toBe(2);
    expect(h.log.some((l) => l.startsWith('speak:कुछ सुनाई नहीं दिया'))).toBe(false);
    expect(h.session.status()).toBe('closed');
  });
  it('a second command after a finished one runs without a tap', async () => {
    const h = harness([heard('रिपोर्ट दिखाओ'), heard('दो पत्ते डोलो')]);
    h.session.open();
    await settle();
    expect(store.getState().openBill).toHaveLength(1);
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
  });

  it('asks again after one silence and closes after two', async () => {
    const h = harness([silence, silence]);
    h.session.open();
    await settle();
    expect(h.log.some((l) => l.startsWith('speak:कुछ सुनाई नहीं दिया'))).toBe(true);
    expect(h.listens()).toBe(2);
    expect(h.session.status()).toBe('closed');
  });

  it('"रुको" closes and drops the half-asked question', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('रुको')]);
    h.session.open();
    await settle();
    expect(h.session.status()).toBe('closed');
    expect(conv.getPending()).toBeNull();
    expect(store.getState().bills).toHaveLength(0);
  });

  it('close() while listening stops the mic and the voice and drops the question', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद')]);
    h.session.open();
    await settle();
    expect(conv.getPending()).not.toBeNull();
    h.session.close();
    await settle();
    expect(h.log).toContain('stop');
    expect(h.log).toContain('stopSpeaking');
    expect(conv.getPending()).toBeNull();
    expect(h.session.status()).toBe('closed');
  });

  it('a tap while listening becomes the turn and the cut-off listen is ignored', async () => {
    const h = harness([]);
    h.session.open();
    await settle();
    const dolo = store.getState().meds[0];
    await h.session.input(() => conv.tapPress({ type: 'bill.add', items: [{ medicine: dolo, qty: 1, unit: 'strip', sure: true }] }));
    await settle();
    expect(h.log).toContain('stop');
    expect(h.log.some((l) => l.startsWith('speak:कुछ सुनाई नहीं दिया'))).toBe(false);
    expect(store.getState().openBill).toHaveLength(1);
    expect(h.session.status()).toBe('listening');
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
  });

  it('switches to typing when the mic is denied, without listening again', async () => {
    const h = harness([{ text: '', error: 'not-allowed' }]);
    h.session.open();
    await settle();
    expect(h.notices).toContain('micDenied');
    expect(h.session.status()).toBe('typing');
    expect(h.listens()).toBe(1);
  });

  it('opens straight into typing without speech recognition, and typed lines stay in typing', async () => {
    const h = harness([], false);
    h.session.open();
    await settle();
    expect(h.session.status()).toBe('typing');
    expect(h.notices).toContain('noMic');
    await h.session.input(() => conv.handle('दो पत्ते डोलो'));
    await settle();
    expect(store.getState().openBill).toHaveLength(1);
    expect(h.session.status()).toBe('typing');
    expect(h.listens()).toBe(0);
  });

  // A whole counter visit by voice takes more turns now that the mic stays open.
  it('closes after MAX_TURNS turns', async () => {
    store.addToBill(store.getState().meds[0].id, 10, 'strip');
    const h = harness(Array.from({ length: sess.MAX_TURNS + 10 }, () => heard('कुल कितना हुआ')));
    h.session.open();
    await settle();
    expect(h.listens()).toBe(sess.MAX_TURNS);
    expect(h.session.status()).toBe('closed');
  });

  it('records both sides of the conversation', async () => {
    const h = harness([heard('रिपोर्ट दिखाओ')]);
    h.session.open();
    await settle();
    expect(h.turns[0]).toBe('app:नमस्ते, बोलिए।');
    expect(h.turns[1]).toBe('me:रिपोर्ट दिखाओ');
    expect(h.turns[2].startsWith('app:')).toBe(true);
  });
});

describe('replies that carry a WhatsApp link', () => {
  it('wait for the tap instead of listening, keeping the question answerable', async () => {
    store.addOrder(store.getState().meds[0].id, 5);
    const h = harness([heard('ऑर्डर लिस्ट'), heard('हाँ')]);
    h.session.open();
    await settle();
    expect(h.listens()).toBe(2);
    expect(h.session.status()).toBe('done');
    expect(conv.getPending()).not.toBeNull();
    await h.session.input(() => conv.tapPress({ type: 'yes' }));
    await settle();
    expect(store.getState().orders[0].status).toBe('sent');
  });
});

describe('talking again from the panel', () => {
  it('silence after a saved bill keeps the panel up with its WhatsApp button, never closes it', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ'), heard('')]);
    h.session.open();
    await settle();
    expect(h.session.status()).toBe('done');
  });
  it('talk() after a turn that waits for a tap listens again', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ')]);
    h.session.open();
    await settle();
    h.session.talk(); // the open listen after the saved bill: nothing said, so the mic goes off
    await settle();
    expect(h.session.status()).toBe('done');
    h.session.talk();
    await settle();
    expect(h.session.status()).toBe('listening');
    expect(h.listens()).toBe(5);
  });
  it('talk() while listening ends the listen so what was said is used', async () => {
    const h = harness([]);
    h.session.open();
    await settle();
    h.session.talk();
    expect(h.log).toContain('stop');
  });
  it('a tap while listening with nothing said turns the mic off: no "didn\'t hear", no new listen', async () => {
    const h = harness([]);
    h.session.open();
    await settle();
    const before = h.listens();
    h.session.talk();
    await settle();
    expect(h.session.status()).toBe('done');
    expect(h.listens()).toBe(before);
    expect(h.turns.join(' ')).not.toMatch(/सुनाई नहीं दिया/);
    h.session.talk();
    await settle();
    expect(h.session.status()).toBe('listening');
  });
});

describe('stop phrases', () => {
  it.each(['रुको', 'बस', 'बंद करो', 'stop', "that's all", 'bas karo'])('"%s" stops', (t) => {
    expect(sess.isStop(t)).toBe(true);
  });
  it.each(['बस स्टॉप वाली दवा दो पत्ते', 'दो पत्ते डोलो', 'नहीं'])('"%s" does not stop', (t) => {
    expect(sess.isStop(t)).toBe(false);
  });
  it.each(['कुछ नहीं', 'बस'])('"%s" gets "ठीक है।" out loud, then the panel closes', async (t) => {
    const h = harness([heard(t)]);
    h.session.open();
    await settle();
    expect(h.log).toContain('speak:ठीक है।');
    expect(h.turns.at(-1)).toBe('app:ठीक है।');
    expect(h.session.status()).toBe('closed');
  });
});

describe('push-to-talk and hands-free', () => {
  it('open({ greet: false }) listens at once, without the greeting', async () => {
    const h = harness([]);
    h.session.open({ greet: false });
    await settle();
    expect(h.log[0]).toBe('listen');
    expect(h.log.some((l) => l.startsWith('speak:'))).toBe(false);
  });
  it('hold() while closed opens without the greeting and listens', async () => {
    const h = harness([]);
    h.session.hold();
    await settle();
    expect(h.log[0]).toBe('listen');
  });
  it('hold() while the app speaks stops the speech and listens', async () => {
    const h = harness([]);
    h.session.open();
    h.session.hold();
    await settle();
    expect(h.log).toContain('stopSpeaking');
    expect(h.log[h.log.length - 1]).toBe('listen');
  });
  it('release() while listening ends the turn so what was said is used', async () => {
    const h = harness([]);
    h.session.open({ greet: false });
    await settle();
    h.session.release();
    expect(h.log).toContain('stop');
  });
});

describe('letting go of Space without saying anything', () => {
  it('ends quietly: no "कुछ सुनाई नहीं दिया", no second listen', async () => {
    const h = harness([silence]);
    h.session.hold();
    await settle();
    expect(h.log.some((l) => l.startsWith('speak:कुछ सुनाई नहीं दिया'))).toBe(false);
    expect(h.listens()).toBe(1);
    expect(['done', 'closed']).toContain(h.session.status());
  });
});

describe('the conversation ends when the panel closes by itself', () => {
  it('a finished turn that auto-closes also ends the conversation (memory and questions)', async () => {
    const h = harness([heard('डोलो कितना बचा है'), silence]);
    h.session.open();
    await settle();
    expect(h.session.status()).toBe('closed');
    // The memory of Dolo is gone, so "इसको" points at nothing now.
    expect(conv.handle('इसको order book में डाल दो').text).toMatch(/किस दवा|किस बारे/);
  });
});

describe('talking over DawaDaar', () => {
  it('a voice while it speaks stops the speech and it listens', async () => {
    let onVoice: () => void = () => {};
    let endSpeech: () => void = () => {};
    const log: string[] = [];
    const deps: SessionDeps = {
      speak: (text) => { log.push(`speak:${text}`); return new Promise<void>((r) => { endSpeech = r; }); },
      stopSpeaking: () => { log.push('stopSpeaking'); endSpeech(); },
      listen: () => { log.push('listen'); return { done: new Promise<ListenResult>(() => {}), stop: () => {} }; },
      canListen: () => true,
      run: (text) => conv.handle(text),
      expectsMore: () => false,
      greeting: () => 'नमस्ते Animesh! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?',
      lang: () => 'hi',
      onStatus: () => {}, onTurn: () => {}, onInterim: () => {}, onNotice: () => {},
      cancel: () => {},
      wait: async () => {},
      watchVoice: (cb) => { onVoice = cb; log.push('watch'); return () => log.push('unwatch'); },
    };
    const s = sess.createSession(deps);
    s.open();
    await settle();
    expect(log).toEqual(['watch', 'speak:नमस्ते Animesh! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?']);
    onVoice();
    await settle();
    expect(log.slice(2)).toEqual(['stopSpeaking', 'unwatch', 'listen']);
    expect(s.status()).toBe('listening');
  });
});
