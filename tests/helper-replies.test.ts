// The assistant talks like a helper at the counter: short, warm, and it never answers a "thank you" or a
// "बस" with the menu.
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
  store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
});
const say = (t: string) => conv.handleAsync(t);
/** A reply that ends the turn: no question, no buttons, so the mic goes off after it. */
const ends = (r: { buttons: unknown[]; again?: boolean }) => r.buttons.length === 0 && !r.again && conv.getPending() === null;
const MENU = /किस बारे में/;
const stockCrocin = () => {
  const c = store.getState().meds.find((m) => m.name === 'Crocin 650')!;
  store.stockIn({ medicineId: c.id, qtyBase: 100, batchNo: 'C1', expiry: '2030-01', mrp: c.mrp, supplierId: null });
};

describe('adding to a bill says only what was just added', () => {
  it('the second medicine is said alone, with the new total, and no payment speech again', async () => {
    stockCrocin();
    await say('दो पत्ते डोलो');
    const r = await say('एक पत्ता क्रोसिन 650');
    expect(r.text).toMatch(/^बिल में जोड़ा: क्रोसिन[^,]*1 पत्ता। कुल ₹\d+। और कुछ\?$/);
    expect(r.text).not.toMatch(/डोलो/);
    expect(r.buttons.map((b) => b.label)).toEqual(['नकद मिला', 'UPI से मिला', 'उधार में']);
  });
  it('English too', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    stockCrocin();
    await say('two strips dolo');
    const r = await say('one strip crocin 650');
    expect(r.text).toMatch(/^Added to the bill: Crocin[^,]*1 strip\. Total ₹\d+\. Anything else\?$/);
  });
});

describe('"बस" to "और कुछ?" moves on to how it was paid', () => {
  it.each(['बस', 'बस इतना ही', 'हो गया', 'और कुछ नहीं', 'नहीं बस', 'बस भैया', "that's all", 'bas itna hi'])('"%s"', async (t) => {
    const before = store.getState().bills.length;
    await say('दो पत्ते डोलो');
    const r = await say(t);
    expect(r.text).not.toMatch(MENU);
    expect(r.text).toMatch(/कुल ₹66/);
    expect(r.text).toMatch(/पैसे कैसे मिले|How did they pay/);
    expect(r.buttons.map((b) => b.label)).toEqual(['नकद मिला', 'UPI से मिला', 'उधार में']);
    expect(store.getState().bills).toHaveLength(before);
    expect(store.getState().openBill).toHaveLength(1);
    // And the answer finishes it.
    await say('नकद');
    await say('हाँ');
    expect(store.getState().bills).toHaveLength(before + 1);
  });
  it('conversation says when such a line is a "that is all" here (the voice session then lets it through)', async () => {
    expect(conv.meansDone('बस')).toBe(false);
    await say('दो पत्ते डोलो');
    expect(conv.meansDone('बस')).toBe(true);
    expect(conv.meansDone('हो गया')).toBe(true);
    expect(conv.meansDone('रुको बस')).toBe(false);
    expect(conv.meansDone('बस दो')).toBe(false);
  });
});

describe('everyday lines get a helper\'s answer, not the menu', () => {
  it.each(['धन्यवाद', 'शुक्रिया', 'thanks'])('"%s": "जी, कोई बात नहीं।" and the turn ends', async (t) => {
    const r = await say(t);
    expect(r.text).toBe('जी, कोई बात नहीं।');
    expect(ends(r)).toBe(true);
  });
  it.each(['बढ़िया', 'बहुत बढ़िया', 'शाबाश', 'great', 'very good'])('"%s": a thank-you back', async (t) => {
    const r = await say(t);
    expect(r.text).toBe('शुक्रिया जी!');
    expect(ends(r)).toBe(true);
  });
  it.each(['अच्छा', 'हम्म', 'achha'])('"%s": a short "जी।"', async (t) => {
    const r = await say(t);
    expect(r.text).toBe('जी।');
    expect(ends(r)).toBe(true);
  });
  it.each(['एक मिनट', 'ज़रा रुको', 'रुको ज़रा', 'one minute', 'hold on'])('"%s": "जी, आराम से।"', async (t) => {
    const r = await say(t);
    expect(r.text).toBe('जी, आराम से।');
    expect(ends(r)).toBe(true);
  });
  it('a bare "नहीं" with nothing asked: "ठीक है जी।", not a lecture', async () => {
    const r = await say('नहीं');
    expect(r.text).toBe('ठीक है जी।');
    expect(ends(r)).toBe(true);
  });
  it('"गुड मॉर्निंग" is a greeting', async () => {
    const r = await say('गुड मॉर्निंग');
    expect(r.text).not.toMatch(MENU);
    expect(r.text).toMatch(/^गुड मॉर्निंग/);
  });
  it('English thanks and praise', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    expect((await say('thank you')).text).toBe('You\'re welcome.');
    expect((await say('great')).text).toBe('Thank you!');
  });
  it('the second miss is shorter, still a question back (never "समझ नहीं"), and still says how to add a new medicine', async () => {
    await say('asdf qwer');
    const r = await say('zxcv bnm');
    expect(r.text).not.toMatch(/समझ नहीं/);
    expect(r.text).toMatch(/नई दवा/);
    expect(r.text.length).toBeLessThan(125); // was about 140
    expect(r.buttons.length).toBeGreaterThan(0);
  });
  it('while a question waits, "अच्छा" goes to that question, never a bare "जी।" that drops it', async () => {
    const before = store.getState().bills.length;
    await say('दो पत्ते डोलो');
    await say('नकद');
    const r = await say('अच्छा');
    expect(r.text).not.toBe('जी।');
    expect(store.getState().bills.length === before + 1 || conv.getPending() !== null).toBe(true);
  });
});

describe('screens open the way a helper hands something over, never "यह स्टॉक है।"', () => {
  const OLD = /^(यह \S+( \S+)? है[:।]|This is )/;
  it.each([['स्टॉक दिखाओ', 'जी, ये रहा स्टॉक।'], ['बिल खोलो', 'जी, ये रहा बिल।'], ['मदद', 'जी, ये रहे उदाहरण।'], ['सेटिंग खोलो', 'जी, ये रही सेटिंग।']])('"%s"', async (line, start) => {
    const r = await say(line);
    expect(r.text.startsWith(start)).toBe(true);
  });
  it.each(['आज की सेल', 'सबसे ज़्यादा क्या बिकता है', 'कौन सी दवा कम है', 'क्या एक्सपायर होने वाला है', 'उधार बताओ', 'पूरा स्टॉक दिखाओ'])('"%s" answers straight away', async (line) => {
    const r = await say(line);
    expect(r.text).not.toMatch(OLD);
  });
  it('English answers do too', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    for (const line of ['today sales', 'what is running low', 'who owes money', 'take me to reports']) expect((await say(line)).text).not.toMatch(OLD);
  });
});
