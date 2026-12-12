// Talk in the room that reaches the mic ("मैं घर से आया हूं", someone chatting) acts on nothing, and noise never keeps
// the mic on: an unclear answer is asked again once, then let go.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let match: typeof import('../src/domain/match');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  match = await import('../src/domain/match');
  await store.init();
  store.setLang('hi');
});
const say = (t: string) => conv.handleAsync(t);
/** A reply that ends the turn: no question, no buttons, so the mic goes off after it. */
const ends = (r: { buttons: unknown[]; again?: boolean }) => r.buttons.length === 0 && !r.again && conv.getPending() === null;
const stockNow = () => store.getState().batches.reduce((n, b) => n + b.qty, 0);

describe('a person coming is not stock arriving', () => {
  it.each(['मैं तो पीके आया हूं', 'भाई मैं तो पीके बहुत आया हूं', 'मैं घर से आया हूं', 'भाई बहुत आया हूं', 'राहुल आया था', 'वो कल आया था', 'हम लोग शादी से आए हैं'])('"%s"', async (line) => {
    const before = stockNow();
    expect(before).toBeGreaterThan(0);
    const suppliers = store.getState().suppliers.length;
    const r = await say(line);
    expect(r.text).not.toMatch(/कितने.*आए|दवाओं की लिस्ट में नहीं मिली|सप्लायर/);
    expect(stockNow()).toBe(before);
    expect(store.getState().suppliers.length).toBe(suppliers);
  });
});

describe('real deliveries still read as deliveries', () => {
  it.each(['डोलो आया', 'डोलो के 10 पत्ते आए हैं', 'डोलो के 10 पत्ते आ गए'])('"%s"', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/डोलो|एक्सपायरी/);
    expect(r.text).not.toMatch(/किस बारे में/);
    expect(conv.getPending()).not.toBeNull();
  });
});

describe('everyday words never join into a medicine name', () => {
  it('"मैं तो" is not मेंथोल (Vicks)', () => {
    const tokens = ['मैं', 'तो', 'पीके'].map(match.normalize);
    expect(match.findMedicine(tokens, store.getState().meds).status).toBe('none');
  });
});

describe('noise never keeps the mic on', () => {
  it('a question answered with chatter twice is let go, and the mic goes off', async () => {
    const before = stockNow();
    await say('डोलो आया');
    expect(conv.getPending()).not.toBeNull();
    const once = await say('कल मैच देखा था क्या');
    expect(conv.getPending()).not.toBeNull();
    expect(once.text).toMatch(/डोलो/);
    const twice = await say('बहुत बढ़िया खेला उसने');
    expect(ends(twice)).toBe(true);
    expect(twice.text).toMatch(/माइक/);
    expect(stockNow()).toBe(before);
  });
  it('chatter with nothing asked: asked back twice at most, then the mic goes off', async () => {
    const lines = ['कल मैच देखा था क्या', 'बहुत बढ़िया खेला उसने', 'हाँ यार आखिरी ओवर में'];
    const replies = [];
    for (const l of lines) replies.push(await say(l));
    expect(ends(replies[0])).toBe(false);
    expect(ends(replies[2])).toBe(true);
    expect(replies[2].text).toMatch(/माइक/);
  });
  it('a real line after chatter is still heard normally', async () => {
    await say('कल मैच देखा था क्या');
    const r = await say('स्टॉक दिखाओ');
    expect(r.nav).toBe('stock');
  });
});
