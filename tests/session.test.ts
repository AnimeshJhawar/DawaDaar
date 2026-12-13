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
    // As in the app (voiceSession.ts): a "बस" that answers "और कुछ?" belongs to the conversation.
    takes: (t) => conv.meansDone(t),
    greeting: () => 'नमस्ते, बोलिए।',
    lang: () => 'hi',
    onStatus: (s) => status.push(s),
    onTurn: (who, text) => turns.push(`${who}:${text}`),
    onInterim: () => {},
    onNotice: (n) => notices.push(n),
    // As in the app (voiceSession.ts): closing drops a waiting question; the context stays.
    cancel: () => conv.endConversation(),
    wait: () => Promise.resolve(),
  };
  const session = sess.createSession(deps);
  return { session, log, status, turns, notices, listens: () => log.filter((l) => l === 'listen').length };
}

describe('turn-taking voice session', () => {
  it('nine bills in a row from one tap: after each saved bill the mic listens for the next customer', async () => {
    const lines = Array.from({ length: 9 }, () => [heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ')]).flat();
    const h = harness(lines);
    h.session.open();
    await settle();
    expect(store.getState().bills).toHaveLength(9);
    expect(h.listens()).toBe(28);
    expect(h.session.status()).toBe('listening');
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
  });
  it('opens with the greeting, then listens, never while speaking', async () => {
    const h = harness([]);
    h.session.open();
    await settle();
    expect(h.log.slice(0, 2)).toEqual(['speak:नमस्ते, बोलिए।', 'listen']);
    expect(h.session.status()).toBe('listening');
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
  });

  it('bills by voice across turns (its questions are answered without a tap), then listens for the next one', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ')]);
    h.session.open();
    await settle();
    expect(store.getState().bills).toHaveLength(1);
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
    // The bill is saved, its WhatsApp button is up, and the mic is on again for the next customer.
    expect(h.turns.some((t) => t.includes('बिल सेव हुआ'))).toBe(true);
    expect(h.session.status()).toBe('listening');
    expect(h.listens()).toBe(4);
    h.session.close();
    expect(h.session.status()).toBe('closed');
  });

  it('a tap after the mic went off listens at once, with no greeting', async () => {
    const h = harness([heard('रिपोर्ट दिखाओ'), silence, heard('दो पत्ते डोलो')]);
    h.session.open();
    await settle();
    expect(h.session.status()).toBe('done');
    const spoken = h.log.filter((l) => l.startsWith('speak:')).length;
    h.session.talk();
    await settle();
    expect(store.getState().openBill).toHaveLength(1);
    // Only the reply to the second command is spoken: no greeting before listening.
    expect(h.log.filter((l) => l.startsWith('speak:नमस्ते'))).toHaveLength(1);
    expect(h.log.filter((l) => l.startsWith('speak:')).length).toBe(spoken + 1);
  });

  it('asks again after one silence and turns the mic off after two', async () => {
    const h = harness([silence, silence]);
    h.session.open();
    await settle();
    expect(h.log.some((l) => l.startsWith('speak:कुछ सुनाई नहीं दिया'))).toBe(true);
    expect(h.listens()).toBe(2);
    expect(h.session.status()).toBe('done');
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
  it('turns the mic off after MAX_TURNS turns, leaving the panel open', async () => {
    store.addToBill(store.getState().meds[0].id, 10, 'strip');
    const h = harness(Array.from({ length: sess.MAX_TURNS + 10 }, () => heard('कुल कितना हुआ')));
    h.session.open();
    await settle();
    expect(h.listens()).toBe(sess.MAX_TURNS);
    expect(h.session.status()).toBe('done');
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
  it('listen again, and silence turns the mic off quietly, keeping the question answerable by a tap', async () => {
    store.addOrder(store.getState().meds[0].id, 5);
    const h = harness([heard('ऑर्डर लिस्ट'), heard('हाँ'), silence]);
    h.session.open();
    await settle();
    expect(h.listens()).toBe(3);
    expect(h.log.some((l) => l.startsWith('speak:कुछ सुनाई नहीं दिया'))).toBe(false);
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
  it('talk() after the mic went off listens again', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ'), silence]);
    h.session.open();
    await settle();
    expect(h.session.status()).toBe('done'); // nothing said after the saved bill: the mic is off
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
  // How people actually end it: stop words together, with a "चलो", "भैया" or "ठीक है" around them.
  it.each(['रुको बस', 'रुको, बस।', 'बस रुको', 'बस बस', 'बस हो गया', 'कुछ नहीं बस', 'ठीक है बस', 'ok bas', 'bas ruko', 'चलो बस', 'बस भैया', 'अभी बस', 'बंद कर दो', 'रुक जाओ', 'stop it', 'okay stop', 'nothing thanks'])('"%s" stops', (t) => {
    expect(sess.isStop(t)).toBe(true);
  });
  it.each(['बस स्टॉप वाली दवा दो पत्ते', 'दो पत्ते डोलो', 'नहीं', 'बस दो', 'बस एक पत्ता', 'नहीं रुको', 'बाद में', 'अभी नहीं', 'रहने दो', 'दुकान बंद', 'ठीक है', 'cancel'])('"%s" does not stop', (t) => {
    expect(sess.isStop(t)).toBe(false);
  });
  it('while a question waits, a line with a yes in it ("ठीक है बस") is an answer, not a stop', () => {
    expect(sess.isStop('ठीक है बस', true)).toBe(false);
    expect(sess.isStop('ok bas', true)).toBe(false);
    expect(sess.isStop('रुको बस', true)).toBe(true);
  });
  it.each(['कुछ नहीं', 'बस', 'रुको बस', 'बस रुको'])('"%s" gets a gentle "ठीक है जी।" out loud, then the panel closes', async (t) => {
    const h = harness([heard(t)]);
    h.session.open();
    await settle();
    expect(h.log).toContain('speak:ठीक है जी।');
    expect(h.turns.at(-1)).toBe('app:ठीक है जी।');
    expect(h.log.some((l) => l.includes('किस बारे में'))).toBe(false);
    expect(h.session.status()).toBe('closed');
  });
  it('with a bill open, "बस" to "और कुछ?" moves on to how it was paid instead of closing', async () => {
    const before = store.getState().bills.length;
    const h = harness([heard('दो पत्ते डोलो'), heard('बस'), heard('नकद'), heard('हाँ')]);
    h.session.open();
    await settle();
    expect(h.log).not.toContain('speak:ठीक है जी।');
    expect(h.log.some((l) => l.includes('पैसे कैसे मिले: नकद, UPI या उधार?'))).toBe(true);
    expect(store.getState().bills).toHaveLength(before + 1);
  });
  it('with a bill open, "रुको बस" still stops', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('रुको बस')]);
    h.session.open();
    await settle();
    expect(h.log).toContain('speak:ठीक है जी।');
    expect(h.session.status()).toBe('closed');
  });
  it('"ठीक है बस" to "save the bill?" reaches the conversation instead of closing', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('ठीक है बस')]);
    h.session.open();
    await settle();
    expect(h.log).not.toContain('speak:ठीक है जी।');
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

describe('when the panel is closed', () => {
  it('what was being talked about stays, so "इसको" still means it', async () => {
    const h = harness([heard('डोलो कितना बचा है'), silence]);
    h.session.open();
    await settle();
    h.session.close();
    expect(h.session.status()).toBe('closed');
    expect(conv.handle('इसको order book में डाल दो').text).toMatch(/डोलो/);
  });
  it('a question that was waiting is dropped', async () => {
    const h = harness([heard('शर्मा जी का दो सौ उधार लिख दो'), silence, silence]);
    h.session.open();
    await settle();
    h.session.close();
    expect(h.session.status()).toBe('closed');
    expect(conv.getPending()).toBeNull();
    const ledger = store.getState().ledger.length;
    conv.handle('हाँ');
    expect(store.getState().ledger).toHaveLength(ledger);
  });
});

// The owner's call on 13 Dec: after a reply the mic comes back on by itself, and the panel never closes by itself.
describe('the mic stays on and the panel stays open', () => {
  it('after a finished command the mic listens again with no tap, and the next line is heard', async () => {
    const h = harness([heard('रिपोर्ट दिखाओ'), heard('दो पत्ते डोलो')]);
    h.session.open();
    await settle();
    expect(store.getState().openBill).toHaveLength(1);
    expect(h.log).not.toContain('LISTEN WHILE SPEAKING');
  });
  it('nothing said after a finished command: the mic goes off quietly and the panel stays open', async () => {
    const h = harness([heard('रिपोर्ट दिखाओ'), silence]);
    h.session.open();
    await settle();
    expect(h.listens()).toBe(2);
    expect(h.log.some((l) => l.startsWith('speak:कुछ सुनाई नहीं दिया'))).toBe(false);
    expect(h.session.status()).toBe('done');
  });
  it('two silences turn the mic off but never close the panel', async () => {
    const h = harness([silence, silence]);
    h.session.open();
    await settle();
    expect(h.listens()).toBe(2);
    expect(h.session.status()).toBe('done');
  });
  it('a question left waiting after two silences can still be answered by a tap', async () => {
    const h = harness([heard('शर्मा जी का दो सौ उधार लिख दो'), silence, silence]);
    h.session.open();
    await settle();
    expect(h.session.status()).toBe('done');
    expect(conv.getPending()).not.toBeNull();
  });
  it('letting go of Space with nothing said leaves the panel open', async () => {
    const h = harness([silence]);
    h.session.hold();
    await settle();
    expect(h.session.status()).toBe('done');
  });
  it('a saved bill listens for the next customer, and silence keeps its WhatsApp button up', async () => {
    const h = harness([heard('दो पत्ते डोलो'), heard('नकद'), heard('हाँ'), heard('दो पत्ते डोलो')]);
    h.session.open();
    await settle();
    expect(store.getState().bills).toHaveLength(1);
    expect(store.getState().openBill).toHaveLength(1);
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
