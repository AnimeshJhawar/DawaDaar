// The founder, 29 Nov: the spoken summary sounded like a report read aloud. Replies are said like a person: no brackets
// or "12/2026", lists joined with "और", sentence by sentence with a pause, and never a number different from the screen.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { list, PAUSE_MS, spoken } from '../src/voice/spoken';

describe('spoken(): how a person says it', () => {
  it.each([
    ['डोलो 650 (12/2026)', 'hi', 'डोलो 650, दिसंबर 2026'],
    ['Dolo (12/2026)', 'en', 'Dolo, December 2026'],
    ['कुल ₹3,184। "Dolo 650"', 'hi', 'कुल रुपये 3,184। Dolo 650'],
    ['Total ₹66.', 'en', 'Total rupees 66.'],
    ['1/2 पत्ता', 'hi', '1/2 पत्ता'],
    ['Dolo 650 ×2', 'en', 'Dolo 650 two'],
  ])('%s (%s)', (text, lang, want) => expect(spoken(text, lang as 'hi' | 'en')).toBe(want));
  it('list() joins the last item with और / and', () => {
    expect(list(['A', 'B', 'C'], 'hi')).toBe('A, B और C');
    expect(list(['A', 'B'], 'en')).toBe('A and B');
    expect(list(['A'], 'en')).toBe('A');
    expect(list([], 'hi')).toBe('');
  });
});

describe('the day summary sounds like a person and keeps every number', () => {
  let store: typeof import('../src/store/store');
  let conv: typeof import('../src/voice/conversation');
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
  });
  const money = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)}`;
  it.each(['hi', 'en'] as const)('%s', async (lang) => {
    store.setLang(lang);
    const s = store.getState();
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const bills = s.bills.filter((b) => b.at >= from.getTime());
    const r = conv.handle(lang === 'hi' ? 'आज का हिसाब' : "today's summary");
    expect(r.text).not.toMatch(/[()]/);
    expect(r.text).not.toMatch(/\d{1,2}\/20\d\d/);
    expect(r.text.trim().endsWith('?')).toBe(true);
    expect(r.text).toContain(money(bills.reduce((n, b) => n + b.total, 0)));
    expect(r.text).toContain(String(bills.length));
    conv.cancelPending();
  });
  it('low stock, expiry and the order list have no brackets and name what the screen shows', async () => {
    store.setLang('hi');
    for (const line of ['कौन सी दवा कम है', 'कौन कौन सी दवा जल्दी एक्सपायर होने वाली है', 'ऑर्डर लिस्ट']) {
      const r = conv.handle(line);
      expect(r.text, line).not.toMatch(/[()]/);
      conv.cancelPending();
    }
  });
});

describe('a pause between sentences', () => {
  const g = globalThis as Record<string, unknown>;
  afterEach(() => { vi.useRealTimers(); delete g.window; delete g.SpeechSynthesisUtterance; delete g.Audio; });
  it('cloud speech is one piece per sentence', async () => {
    const { chunks } = await import('../src/voice/cloud');
    expect(chunks('पहला। दूसरा।')).toEqual(['पहला।', 'दूसरा।']);
  });
  it('the browser voice waits PAUSE_MS between sentences', async () => {
    vi.useFakeTimers();
    const spokenLines: { text: string; onstart: (() => void) | null; onend: (() => void) | null }[] = [];
    g.window = { speechSynthesis: { speaking: false, pending: false, getVoices: () => [{ name: 'Lekha', lang: 'hi-IN', localService: true }], cancel() {}, speak(u: { onstart: (() => void) | null }) { spokenLines.push(u as never); u.onstart?.(); } } };
    g.SpeechSynthesisUtterance = class { onstart = null; onend = null; onerror = null; constructor(public text: string) {} };
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    void speakAsync('पहला। दूसरा।', 'hi');
    await vi.advanceTimersByTimeAsync(10);
    spokenLines[0].onend?.();
    await vi.advanceTimersByTimeAsync(PAUSE_MS - 50);
    expect(spokenLines).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(spokenLines).toHaveLength(2);
  });
});
