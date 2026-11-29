import { describe, expect, it, vi } from 'vitest';
import { PAUSE_MS } from '../src/voice/spoken';
import { canListen, hasVoice, listen } from '../src/voice/speech';

describe('speech without browser support (Firefox, some Safari, tests)', () => {
  it('reports that it cannot listen', () => {
    expect(canListen()).toBe(false);
  });
  it('returns an unsupported result instead of throwing', async () => {
    const handle = listen('hi', () => {});
    await expect(handle.stop()).resolves.toEqual({ text: '', error: 'unsupported' });
  });
  it('reports no voice to speak with', () => {
    expect(hasVoice('hi')).toBe(false);
  });
});

describe('turn-taking helpers without browser support', () => {
  it('listenOnce resolves unsupported instead of throwing', async () => {
    const { listenOnce } = await import('../src/voice/speech');
    await expect(listenOnce('hi', () => {}).done).resolves.toEqual({ text: '', error: 'unsupported' });
  });
  it('speakAsync resolves at once when there is nothing to speak with', async () => {
    const { speakAsync } = await import('../src/voice/speech');
    await expect(speakAsync('नमस्ते', 'hi')).resolves.toBeUndefined();
  });
  it('beep is a no-op without Web Audio', async () => {
    const { beep } = await import('../src/voice/speech');
    expect(() => beep()).not.toThrow();
  });
});

describe('speakAsync when the browser never says it finished', () => {
  it('still resolves by its timeout', async () => {
    vi.useFakeTimers();
    const spoken: unknown[] = [];
    const g = globalThis as Record<string, unknown>;
    g.window = { speechSynthesis: { getVoices: () => [{ lang: 'hi-IN' }], cancel: () => {}, speak: (u: { onstart?: () => void }) => { spoken.push(u); u.onstart?.(); } } };
    g.SpeechSynthesisUtterance = class { onstart: (() => void) | null = null; constructor(public text: string) {} };
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    let done = false;
    void speakAsync('डोलो 650 के दो पत्ते', 'hi').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(spoken).toHaveLength(1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(15000);
    expect(done).toBe(true);
    delete g.window; delete g.SpeechSynthesisUtterance;
    vi.useRealTimers();
  });
});

describe('speakAsync waits for long speech past its estimate', () => {
  it('keeps waiting while the browser is still speaking, then resolves', async () => {
    vi.useFakeTimers();
    const synth = { speaking: true, pending: false, getVoices: () => [{ lang: 'hi-IN' }], cancel: () => {}, speak: (u: { onstart?: () => void }) => u.onstart?.() };
    const g = globalThis as Record<string, unknown>;
    g.window = { speechSynthesis: synth };
    g.SpeechSynthesisUtterance = class { constructor(public text: string) {} };
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    let done = false;
    void speakAsync('कुल रुपये एक हज़ार दो सौ पचास', 'hi').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(20000);
    expect(done).toBe(false);
    synth.speaking = false;
    await vi.advanceTimersByTimeAsync(300);
    expect(done).toBe(true);
    delete g.window; delete g.SpeechSynthesisUtterance;
    vi.useRealTimers();
  });
});

describe('speakAsync when a new reply interrupts the last one', () => {
  it('the interrupted line finishing late does not unhook the new line', async () => {
    vi.useFakeTimers();
    const spoken: { onend: (() => void) | null; onerror: (() => void) | null }[] = [];
    const g = globalThis as Record<string, unknown>;
    g.window = { speechSynthesis: { speaking: false, pending: false, getVoices: () => [{ lang: 'hi-IN' }], cancel: () => {}, speak: (u: never) => { spoken.push(u); (u as { onstart?: () => void }).onstart?.(); } } };
    g.SpeechSynthesisUtterance = class { onstart = null; onend = null; onerror = null; constructor(public text: string) {} };
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    let second = false;
    void speakAsync('जी, बोलिए।', 'hi');
    void speakAsync('आज रुपये तीन हज़ार की सेल, बारह बिल। ऑर्डर लिस्ट भेज दूँ?', 'hi').then(() => { second = true; });
    // Chrome reports the cancelled first line a moment later, after the second has started.
    spoken[0].onerror?.();
    await vi.advanceTimersByTimeAsync(10);
    // The new reply is two sentences; each must still finish on its own end.
    spoken[1].onend?.();
    // Since 29 Nov a short pause follows each sentence.
    await vi.advanceTimersByTimeAsync(PAUSE_MS + 10);
    expect(spoken).toHaveLength(3);
    spoken[2].onend?.();
    await vi.advanceTimersByTimeAsync(10);
    expect(second).toBe(true);
    delete g.window; delete g.SpeechSynthesisUtterance;
    vi.useRealTimers();
  });
});

type Utt = { text: string; onstart: (() => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
function fakeSynth(starts: boolean) {
  const spoken: Utt[] = [];
  const synth = { speaking: false, pending: false, cancelled: 0, getVoices: () => [{ lang: 'hi-IN' }, { lang: 'en-IN' }], cancel() { synth.cancelled++; }, speak(u: Utt) { spoken.push(u); synth.speaking = true; if (starts) u.onstart?.(); } };
  const g = globalThis as Record<string, unknown>;
  g.window = { speechSynthesis: synth };
  g.SpeechSynthesisUtterance = class { onstart = null; onend = null; onerror = null; constructor(public text: string) {} };
  return { synth, spoken, cleanup: () => { delete g.window; delete g.SpeechSynthesisUtterance; } };
}

describe('a long reply is spoken sentence by sentence', () => {
  it('speaks each sentence after the last one ends, and resolves after the last', async () => {
    vi.useFakeTimers();
    const { spoken, cleanup } = fakeSynth(true);
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    let done = false;
    void speakAsync('आज ₹3,184 की सेल, 11 बिल। जल्दी एक्सपायर: 5 बैच। ऑर्डर लिस्ट भेज दूँ?', 'hi').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(50);
    expect(spoken.map((u) => u.text)).toEqual(['आज रुपये 3,184 की सेल, 11 बिल।']);
    spoken[0].onend?.();
    // Since 29 Nov a short pause follows each sentence.
    await vi.advanceTimersByTimeAsync(PAUSE_MS + 50);
    expect(spoken).toHaveLength(2);
    spoken[1].onend?.();
    await vi.advanceTimersByTimeAsync(PAUSE_MS + 50);
    expect(spoken[2].text).toBe('ऑर्डर लिस्ट भेज दूँ?');
    expect(done).toBe(false);
    spoken[2].onend?.();
    await vi.advanceTimersByTimeAsync(50);
    expect(done).toBe(true);
    cleanup(); vi.useRealTimers();
  });
});

describe('when the browser voice never starts (Chrome stuck)', () => {
  it('gives up within 3 seconds, stops the stuck queue and reports it once', async () => {
    vi.useFakeTimers();
    const { synth, cleanup } = fakeSynth(false);
    vi.resetModules();
    const { speakAsync, onVoiceStuck } = await import('../src/voice/speech');
    const stuck = vi.fn();
    onVoiceStuck(stuck);
    let done = false;
    void speakAsync('जी, बोलिए।', 'hi').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(3100);
    expect(done).toBe(true);
    expect(stuck).toHaveBeenCalledTimes(1);
    expect(synth.cancelled).toBeGreaterThan(0);
    cleanup(); vi.useRealTimers();
  });
  it('a voice that starts is not reported', async () => {
    vi.useFakeTimers();
    const { spoken, cleanup } = fakeSynth(true);
    vi.resetModules();
    const { speakAsync, onVoiceStuck } = await import('../src/voice/speech');
    const stuck = vi.fn();
    onVoiceStuck(stuck);
    void speakAsync('जी, बोलिए।', 'hi');
    await vi.advanceTimersByTimeAsync(5000);
    spoken[0].onend?.();
    expect(stuck).not.toHaveBeenCalled();
    cleanup(); vi.useRealTimers();
  });
});

describe('when speaking throws (a browser that rejects the voice or the utterance)', () => {
  it('speakAsync still resolves, so the assistant never hangs on "speaking"', async () => {
    const g = globalThis as Record<string, unknown>;
    g.window = { speechSynthesis: { speaking: false, pending: false, getVoices: () => [{ lang: 'hi-IN' }], cancel: () => {}, speak: () => { throw new TypeError('bad voice'); } } };
    g.SpeechSynthesisUtterance = class { onstart = null; onend = null; onerror = null; constructor(public text: string) {} };
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    await expect(speakAsync('जी, बोलिए।', 'hi')).resolves.toBeUndefined();
    delete g.window; delete g.SpeechSynthesisUtterance;
  });
});

describe('what the voice reads (29 Nov: "Dolo 650 inches")', () => {
  it('quotation marks are not spoken: 650" is not "650 inches"', async () => {
    vi.useFakeTimers();
    const { spoken, cleanup } = fakeSynth(true);
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    void speakAsync('Say a medicine, like "two strips Dolo 650", or say "help".', 'en');
    await vi.advanceTimersByTimeAsync(50);
    expect(spoken[0].text).not.toMatch(/["“”]/);
    expect(spoken[0].text).toContain('two strips Dolo 650');
    cleanup(); vi.useRealTimers();
  });
  it('English prefers a natural Google voice over the Mac\'s older Indian-English one; Hindi keeps its own', async () => {
    const g = globalThis as Record<string, unknown>;
    const voices = [{ name: 'Rishi', lang: 'en-IN', localService: true }, { name: 'Lekha', lang: 'hi-IN', localService: true },
      { name: 'Google UK English Female', lang: 'en-GB', localService: false }, { name: 'Google हिन्दी', lang: 'hi-IN', localService: false }];
    g.window = { speechSynthesis: { getVoices: () => voices } };
    vi.resetModules();
    const { voiceName } = await import('../src/voice/speech');
    expect(voiceName('en')).toBe('Google UK English Female');
    expect(voiceName('hi')).toBe('Lekha');
    delete g.window;
  });
});

describe('a stuck browser voice is not waited on twice (29 Nov: 3 s of silence before every listen)', () => {
  it('after one stuck reply, the next resolves at once without trying the voice', async () => {
    vi.useFakeTimers();
    const { spoken, cleanup } = fakeSynth(false);
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    void speakAsync('जी, बोलिए।', 'hi');
    await vi.advanceTimersByTimeAsync(3100);
    let done = false;
    void speakAsync('बिल: डोलो 650।', 'hi').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(20);
    expect(done).toBe(true);
    expect(spoken).toHaveLength(1);
    cleanup(); vi.useRealTimers();
  });
});

type Rec = { lang: string; continuous: boolean; interimResults: boolean; stopped: boolean; onresult: ((e: unknown) => void) | null; onend: (() => void) | null; onerror: ((e: unknown) => void) | null; start(): void; stop(): void };
function fakeRecognizer() {
  const made: Rec[] = [];
  const g = globalThis as Record<string, unknown>;
  g.window = { SpeechRecognition: class { lang = ''; continuous = false; interimResults = false; stopped = false; onresult = null; onend = null; onerror = null;
    constructor() { made.push(this as unknown as Rec); } start() {} stop() { if (this.stopped) return; this.stopped = true; (this as unknown as Rec).onend?.(); } } };
  const say = (r: Rec, text: string, isFinal: boolean) => r.onresult?.({ resultIndex: 0, results: Object.assign([Object.assign({ 0: { transcript: text } }, { isFinal })], { length: 1 }) });
  return { made, say, cleanup: () => { delete g.window; } };
}

describe('listening waits for the speaker to finish (29 Nov: the mic cut off at the first pause)', () => {
  it('keeps listening through a short pause and ends about 1.4 s after the last words', async () => {
    vi.useFakeTimers();
    const { made, say, cleanup } = fakeRecognizer();
    vi.resetModules();
    const { listenOnce } = await import('../src/voice/speech');
    const h = listenOnce('hi', () => {});
    let text: string | null = null;
    void h.done.then((r) => { text = r.text; });
    const r = made[0];
    expect(r.continuous).toBe(true);
    say(r, 'दो पत्ते', false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.stopped).toBe(false);
    say(r, 'दो पत्ते डोलो', true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.stopped).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    expect(r.stopped).toBe(true);
    expect(text).toBe('दो पत्ते डोलो');
    cleanup(); vi.useRealTimers();
  });
  it('gives up after 7 s with nothing said', async () => {
    vi.useFakeTimers();
    const { made, cleanup } = fakeRecognizer();
    vi.resetModules();
    const { listenOnce } = await import('../src/voice/speech');
    const h = listenOnce('hi', () => {});
    let out: { text: string } | null = null;
    void h.done.then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(6900);
    expect(made[0].stopped).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(made[0].stopped).toBe(true);
    expect(out).toMatchObject({ text: '' });
    cleanup(); vi.useRealTimers();
  });
});
