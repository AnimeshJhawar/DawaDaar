import { describe, expect, it, vi } from 'vitest';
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
    g.window = { speechSynthesis: { getVoices: () => [{ lang: 'hi-IN' }], cancel: () => {}, speak: (u: unknown) => spoken.push(u) } };
    g.SpeechSynthesisUtterance = class { constructor(public text: string) {} };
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
    const synth = { speaking: true, pending: false, getVoices: () => [{ lang: 'hi-IN' }], cancel: () => {}, speak: () => {} };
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
    g.window = { speechSynthesis: { speaking: false, pending: false, getVoices: () => [{ lang: 'hi-IN' }], cancel: () => {}, speak: (u: never) => spoken.push(u) } };
    g.SpeechSynthesisUtterance = class { onend = null; onerror = null; constructor(public text: string) {} };
    vi.resetModules();
    const { speakAsync } = await import('../src/voice/speech');
    let second = false;
    void speakAsync('जी, बोलिए।', 'hi');
    void speakAsync('आज रुपये तीन हज़ार की सेल, बारह बिल। ऑर्डर लिस्ट भेज दूँ?', 'hi').then(() => { second = true; });
    // Chrome reports the cancelled first line a moment later, after the second has started.
    spoken[0].onerror?.();
    await vi.advanceTimersByTimeAsync(10);
    spoken[1].onend?.();
    await vi.advanceTimersByTimeAsync(10);
    expect(second).toBe(true);
    delete g.window; delete g.SpeechSynthesisUtterance;
    vi.useRealTimers();
  });
});
