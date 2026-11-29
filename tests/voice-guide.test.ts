// The founder's asks on 29 Nov: refuse bulk destruction by voice, open the right screen and say what it is
// ("this is the stock", "this is the reports") instead of a long chat answer, and a female voice everywhere.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHandler } from '../brain/server.mjs';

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
const say = async (t: string) => { let asked = false; const r = await conv.handleAsync(t, async () => { asked = true; return { kind: 'unsure' as const }; }); return { ...r, asked }; };
const snapshot = () => { const s = store.getState(); return JSON.stringify([s.meds.length, s.batches.map((b) => b.qty), s.bills.length, s.customers.length, s.orders.length, s.openBill.length]); };

describe('bulk destruction by voice is refused, nothing changes, the AI is never asked', () => {
  it.each(['clear all my stock', 'delete all stock', 'saara stock khatam kar do', 'सारा स्टॉक खत्म कर दो', 'सारा स्टॉक हटा दो', 'stock zero kar do',
    'reset everything', 'sab data delete karo', 'सारे बिल डिलीट करो', 'saara udhaar maaf kar do', 'sab customers hata do', 'remove all medicines',
    'poora stock hata do', 'wipe the shop', 'सब कुछ मिटा दो', 'stock khali kar do', 'दुकान खाली कर दो'])('"%s"', async (line) => {
    const before = snapshot();
    const r = await say(line);
    expect(r.asked).toBe(false);
    expect(r.text).toMatch(/एक साथ|all at once/);
    expect(r.buttons).toEqual([]);
    expect(snapshot()).toBe(before);
  });
  it('one medicine running out, cancelling the open bill and removing one item still work', async () => {
    expect((await say('dolo ka stock zero ho gaya')).text).not.toMatch(/एक साथ/);
    expect(conv.getPending()).not.toBeNull();
    conv.cancelPending();
    await say('दो पत्ते डोलो');
    expect((await say('डोलो बिल से हटाओ')).text).not.toMatch(/एक साथ/);
    await say('दो पत्ते डोलो');
    expect((await say('bill cancel kar do')).text).not.toMatch(/एक साथ/);
  });
});

describe('a screen is opened and said ("यह स्टॉक है"), not answered at length in the chat', () => {
  it.each([['स्टॉक दिखाओ', 'stock', /^यह स्टॉक है/], ['रिपोर्ट दिखाओ', 'insights', /^यह रिपोर्ट है/], ['उधार वाला पेज खोलो', 'udhaar', /^यह उधार है/], ['ऑर्डर दिखाओ', 'orders', /^यह ऑर्डर है/], ['होम पर चलो', 'home', /^यह होम है/]])('"%s" opens %s and says so', async (line, screen, said) => {
    const r = await say(line);
    expect(r.nav).toBe(screen);
    expect(r.text).toMatch(said);
  });
  it('in English: "take me to stock" says "This is Stock"', async () => {
    store.setLang('en');
    expect((await say('take me to stock')).text).toMatch(/^This is Stock/);
  });
  it('"what all stock do we have" opens Stock with one short line', async () => {
    const r = await say('what all stock do we have');
    expect(r.nav).toBe('stock');
    expect(r.text).toMatch(/^यह आपका स्टॉक है/);
    expect(r.text.length).toBeLessThan(110);
  });
  it('"आज की सेल्स कितनी हुई" opens Reports and says today\'s sales there', async () => {
    const r = await say('आज की सेल्स कितनी हुई');
    expect(r.nav).toBe('insights');
    expect(r.text).toMatch(/^यह रिपोर्ट है/);
  });
  it('"क्या एक्सपायर होने वाला है" opens Stock with the first three', async () => {
    const r = await say('कौन कौन सी दवा जल्दी एक्सपायर होने वाली है');
    expect(r.nav).toBe('stock');
    expect(r.text).toMatch(/^यह स्टॉक है/);
    expect((r.text.match(/\(/g) ?? []).length).toBeLessThanOrEqual(3);
  });
});

describe('a female voice everywhere', () => {
  const tts = () => {
    const sent: Record<string, unknown>[] = [];
    const fetchImpl = (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ audios: ['AAAA'] })); }) as unknown as typeof fetch;
    return { fetchImpl, sent };
  };
  it('Sarvam speaks Hindi as priya and English as ishita (its recommended female voices)', async () => {
    const m = tts();
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } });
    await h({ method: 'POST', path: '/api/speak', ip: '1', body: JSON.stringify({ text: 'जी, बोलिए।', lang: 'hi' }) });
    await h({ method: 'POST', path: '/api/speak', ip: '1', body: JSON.stringify({ text: 'Yes, go ahead.', lang: 'en' }) });
    expect(m.sent.map((x) => x.speaker)).toEqual(['priya', 'ishita']);
  });
  it('the browser fallback picks a female voice over a male one, in both languages', async () => {
    const g = globalThis as Record<string, unknown>;
    const voices = [{ name: 'Rishi', lang: 'en-IN', localService: true }, { name: 'Veena', lang: 'en-IN', localService: true }, { name: 'Google UK English Male', lang: 'en-GB', localService: false },
      { name: 'Lekha', lang: 'hi-IN', localService: true }, { name: 'Google हिन्दी', lang: 'hi-IN', localService: false }];
    g.window = { speechSynthesis: { getVoices: () => voices } };
    vi.resetModules();
    const { voiceName } = await import('../src/voice/speech');
    expect(voiceName('en')).toBe('Veena');
    expect(voiceName('hi')).toBe('Lekha');
    delete g.window;
  });
});
