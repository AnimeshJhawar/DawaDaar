// Lag after speaking: the recording goes to Sarvam as soon as it ends, and the screen is told so at once.
import { afterEach, describe, expect, it, vi } from 'vitest';

const g = globalThis as Record<string, unknown>;

/** A phone whose browser recognizer never finishes after stop(), as some browsers take seconds to. */
function phone(fetched: string[]) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {
    onLine: true, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }) } } });
  class Recorder {
    static isTypeSupported = () => true;
    state = 'inactive'; mimeType = 'audio/webm';
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['x']) }); this.onstop?.(); }
  }
  g.MediaRecorder = Recorder;
  g.AudioContext = class { createAnalyser() { return { fftSize: 0, getFloatTimeDomainData: (b: Float32Array) => b.fill(0.2) }; }
    createMediaStreamSource() { return { connect: () => {} }; } close() { return Promise.resolve(); } };
  g.window = { webkitSpeechRecognition: class { start() {} stop() { /* never ends */ } onresult = null; onerror = null; onend = null; } };
  g.fetch = async (url: string) => { fetched.push(String(url)); return new Response(JSON.stringify({ text: 'Crocin 650 nahi hai' }), { status: 200 }); };
}

afterEach(() => {
  for (const k of ['MediaRecorder', 'AudioContext', 'window', 'fetch']) delete g[k];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: undefined });
});

describe('the recording is sent the moment it ends', () => {
  it('does not wait for the browser recognizer to finish before using Sarvam\'s words', async () => {
    const fetched: string[] = [];
    phone(fetched);
    vi.resetModules();
    const c = await import('../src/voice/cloud');
    const h = c.cloudListen('hi', () => {}, []);
    await new Promise((r) => setTimeout(r, 120));
    h.stop();
    const out = await Promise.race([h.done, new Promise((r) => setTimeout(() => r('still waiting'), 1500))]);
    expect(out).toMatchObject({ text: 'Crocin 650 nahi hai', error: null });
    expect(fetched.some((u) => u.startsWith('/api/transcribe'))).toBe(true);
  });
  it('tells the screen once, before the upload, that the words are on their way', async () => {
    const fetched: string[] = [];
    phone(fetched);
    vi.resetModules();
    const c = await import('../src/voice/cloud');
    const order: string[] = [];
    const real = g.fetch as (u: string) => Promise<Response>;
    g.fetch = (u: string) => { order.push('upload'); return real(u); };
    const h = c.cloudListen('hi', () => {}, [], () => false, () => order.push('heard'));
    await new Promise((r) => setTimeout(r, 120));
    h.stop();
    await Promise.race([h.done, new Promise((r) => setTimeout(r, 1500))]);
    expect(order).toEqual(['heard', 'upload']);
  });
});
