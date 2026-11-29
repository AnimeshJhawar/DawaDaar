// Findings from the fresh review of the voice v2 branch (29 Nov). Each test failed before its fix.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';
import { findInCatalogue, type Shard } from '../src/domain/catalogue';
import { normalize } from '../src/domain/match';

const s = demoState(new Date());
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const read = (t: string) => interpret(t, ctx);
const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
const brand = (l: string) => findInCatalogue(normalize(l).split(' '), get, [], new Set(), true)?.brand;

describe('critical 1: "लो स्टॉक" is replaced only as whole words, never inside "डोलो स्टॉक"', () => {
  it('"डोलो स्टॉक में डालो" puts Dolo in stock', () => expect(read('डोलो स्टॉक में डालो')).toMatchObject({ type: 'stockin', medicine: { id: 'dolo650' } }));
  it('"डोलो स्टॉक कितना है" asks Dolo\'s stock', () => expect(read('डोलो स्टॉक कितना है')).toMatchObject({ type: 'ask.stock', medicine: { id: 'dolo650' } }));
  it('"कौन सी दवा लो स्टॉक में है" is still low stock', () => expect(read('कौन सी दवा लो स्टॉक में है')).toEqual({ type: 'ask.stockAll', kind: 'low' }));
});

describe('important 3: real names are still found', () => {
  it.each([['meftal dena', 'meftal'], ['calpol dena', 'calpol'], ['meftal spas dena', 'meftalspas'], ['augmentin duo', 'augmentin'], ['pantocid dsr', 'pantocid'],
    ['crocin advance', 'crocin'], ['crocin', 'crocin'], ['क्रोसिन', 'crocin'], ['crocin de do', 'crocin']])('"%s" finds %s', (line, b) => expect(brand(line)).toBe(b));
  it('everyday phrases still find nothing', () => {
    const short = (JSON.parse(readFileSync('tests/corpus/everyday-short.json', 'utf8')) as { phrases: string[] }).phrases;
    expect(short.filter((l) => brand(l))).toEqual([]);
  });
});

describe('important 4: meanings that must not change', () => {
  it('"डोलो का सेवन कैसे करें" (how to take Dolo) bills nothing', () => {
    const i = read('डोलो का सेवन कैसे करें');
    expect(i.type === 'bill.add' && i.items.some((x) => x.qty === 7)).toBe(false);
  });
  it.each(['दुकान का total कितना हुआ', 'दवाई का total बताओ'])('"%s" is the bill total', (l) => expect(read(l).type).toBe('bill.total'));
  it.each(['दाम कम है क्या', 'पैसे कम हैं क्या', 'बिल में कुछ कम है क्या', 'सारी दवाई return कर दी'])('"%s" is not a stock question', (l) => expect(read(l).type).not.toBe('ask.stockAll'));
});

const g = globalThis as Record<string, unknown>;
type FakePlayer = { onended: (() => void) | null; onerror: (() => void) | null; onloadedmetadata: (() => void) | null; src: string; duration: number; play(): Promise<void>; pause(): void; removeAttribute(n: string): void };
function fakeAudio() {
  const made: FakePlayer[] = [];
  g.Audio = class { onended = null; onerror = null; onloadedmetadata = null; src = ''; duration = NaN; constructor() { made.push(this as unknown as FakePlayer); } play() { return Promise.resolve(); } pause() {} removeAttribute() {} };
  g.fetch = async () => new Response(new Blob(['mp3'], { type: 'audio/mpeg' }));
  return made;
}

// Only the timers the player uses are faked: reading a fetch response needs Node's own scheduling to keep running.
const clock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
/** Lets real event-loop turns run (a fetch body is read on them). */
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
describe('critical 2: stopping the Sarvam voice ends the reply at once', () => {
  afterEach(() => { vi.useRealTimers(); delete g.Audio; });
  it('stopCloudSpeaking resolves a reply that is playing', async () => {
    clock();
    const made = fakeAudio();
    vi.resetModules();
    const c = await import('../src/voice/cloud');
    let done = false;
    void c.cloudSpeak('जी, बोलिए।', 'hi').then(() => { done = true; });
    await flush();
    expect(made[0]?.src).toBeTruthy();
    expect(done).toBe(false);
    c.stopCloudSpeaking();
    await flush();
    expect(done).toBe(true);
  });
  it('an interrupted reply cannot unhook the next one', async () => {
    clock();
    const made = fakeAudio();
    vi.resetModules();
    const c = await import('../src/voice/cloud');
    void c.cloudSpeak('पहला जवाब।', 'hi');
    await flush();
    c.stopCloudSpeaking();
    let second = false;
    void c.cloudSpeak('दूसरा जवाब।', 'hi').then(() => { second = true; });
    await flush();
    // The first reply's 45 s ceiling must not clear the second reply's handlers.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(second).toBe(false);
    made[0].onended?.();
    await flush();
    expect(second).toBe(true);
  });
});

describe('important 5: speech right after the beep is still heard', () => {
  it('talking from the first sample ends 1.4 s after it stops', async () => {
    const { endpointer } = await import('../src/voice/cloud');
    const e = endpointer({ quietMs: 1400, noSpeechMs: 7000, maxMs: 20000 });
    const out: string[] = [];
    for (let t = 0; t <= 5000; t += 50) out.push(e.push(t, t < 2000 ? 0.2 : 0.004));
    expect(out.indexOf('end') * 50).toBeGreaterThanOrEqual(3350);
    expect(out.indexOf('end') * 50).toBeLessThan(3600);
    expect(out).not.toContain('none');
  });
});

describe('important 6 and 7: closing, cancelling and network errors', () => {
  afterEach(() => { Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: undefined }); });
  it('a cancel before the mic opens uploads nothing and releases the mic', async () => {
    let open: (s: unknown) => void = () => {};
    const stopped: string[] = [];
    Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true, mediaDevices: { getUserMedia: () => new Promise((r) => { open = r; }) } } });
    let fetched = 0;
    g.fetch = async () => { fetched++; return new Response('{}'); };
    vi.resetModules();
    const c = await import('../src/voice/cloud');
    const h = c.cloudListen('hi', () => {}, []);
    h.cancel();
    open({ getTracks: () => [{ stop: () => stopped.push('track') }] });
    expect(await h.done).toEqual({ text: '', error: 'aborted' });
    expect(stopped).toEqual(['track']);
    expect(fetched).toBe(0);
  });
  it('what a turn reports, from what was heard', async () => {
    const { turnResult } = await import('../src/voice/cloud');
    expect(turnResult(true, { text: '', error: null }, 'Dolo के two strips', true)).toEqual({ text: 'Dolo के two strips', error: null });
    expect(turnResult(true, { text: 'डोलो दो पत्ते', error: null }, null, true)).toEqual({ text: 'डोलो दो पत्ते', error: null });
    expect(turnResult(true, { text: '', error: 'network' }, null, true)).toEqual({ text: '', error: 'network' });
    expect(turnResult(true, { text: '', error: null }, null, false)).toEqual({ text: '', error: 'network' });
    expect(turnResult(false, { text: '', error: null }, null, true)).toEqual({ text: '', error: 'no-speech' });
  });
  it('the session cancels the mic on close, so nothing said after ✕ is sent', async () => {
    vi.resetModules();
    const sess = await import('../src/voice/session');
    const log: string[] = [];
    const s2 = sess.createSession({
      speak: async () => {}, stopSpeaking: () => {}, canListen: () => true, run: async () => ({ text: '', buttons: [] }), expectsMore: () => false,
      listen: () => ({ done: new Promise(() => {}), stop: () => log.push('stop'), cancel: () => log.push('cancel') }),
      greeting: () => 'नमस्ते', lang: () => 'hi', onStatus: () => {}, onTurn: () => {}, onInterim: () => {}, onNotice: () => {}, cancel: () => {}, wait: async () => {},
    });
    s2.open();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    s2.close();
    expect(log).toEqual(['cancel']);
  });
});

describe('important 9 and minors: privacy and limits', () => {
  it('only medicine names go to Sarvam, in a header (never customer names, never the URL)', async () => {
    const c = await import('../src/voice/cloud');
    expect(c.shopTerms(Array.from({ length: 60 }, (_, i) => ({ name: `Med ${i}` })))).toHaveLength(50);
    const calls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ text: 'x' })); }) as unknown as typeof fetch;
    await c.transcribeAudio(new Blob(['x'], { type: 'audio/webm' }), 'hi', ['Dolo 650', 'Pan 40'], f);
    expect(calls[0].url).toBe('/api/transcribe?lang=hi');
    expect(decodeURIComponent((calls[0].init.headers as Record<string, string>)['x-terms'])).toBe('Dolo 650,Pan 40');
  });
  it('nginx keeps /api/ requests out of its access log', () => {
    expect(readFileSync('nginx.conf.template', 'utf8')).toMatch(/location \/api\/ \{[^}]*access_log off;/);
  });
  it('a sentence over 500 characters is split, never cut', async () => {
    const { chunks } = await import('../src/voice/cloud');
    const long = Array.from({ length: 120 }, (_, i) => `शब्द${i}`).join(' ') + '।';
    const parts = chunks(long);
    expect(parts.every((p) => p.length <= 500)).toBe(true);
    expect(parts.join(' ')).toBe(long);
  });
});
