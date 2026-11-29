// The sentence being spoken is highlighted in the chat (founder, 29 Nov): the voice reports which piece it is on.
import { afterEach, describe, expect, it, vi } from 'vitest';

const g = globalThis as Record<string, unknown>;
type FakePlayer = { onended: (() => void) | null; src: string };
function fakeAudio() {
  const made: FakePlayer[] = [];
  g.Audio = class { onended = null; onerror = null; onloadedmetadata = null; src = ''; duration = NaN; constructor() { made.push(this as unknown as FakePlayer); } play() { return Promise.resolve(); } pause() {} removeAttribute() {} };
  g.fetch = async () => new Response(new Blob(['mp3'], { type: 'audio/mpeg' }));
  return made;
}
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

describe('cloudSpeak reports the piece it is speaking', () => {
  afterEach(() => { vi.useRealTimers(); delete g.Audio; });
  it('0, then 1, then null when done', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const made = fakeAudio();
    vi.resetModules();
    const c = await import('../src/voice/cloud');
    const seen: (number | null)[] = [];
    const done = c.cloudSpeak('पहला वाक्य। दूसरा वाक्य।', 'hi', (i) => seen.push(i));
    await flush();
    expect(seen).toEqual([0]);
    made.at(-1)!.onended?.();
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    await flush();
    expect(seen).toEqual([0, 1]);
    made.at(-1)!.onended?.();
    await flush();
    await done;
    expect(seen).toEqual([0, 1, null]);
  });
});

describe('the first sound comes sooner (founder, 29 Nov: voice-to-voice should feel natural)', () => {
  it('a long first sentence is spoken in two halves, split at its first comma', async () => {
    const { chunks } = await import('../src/voice/cloud');
    const long = 'मैं बोलकर दुकान चलाती हूँ: बिल बनाना और व्हाट्सएप पर भेजना, जो दवा नहीं है उसे मिस नोट करना, माल आया तो स्टॉक में चढ़ाना। बोलिए।';
    // The first sound comes from a short first piece; the rest is one piece, so the voice phrases it naturally.
    expect(chunks(long)).toEqual(['मैं बोलकर दुकान चलाती हूँ: बिल बनाना और व्हाट्सएप पर भेजना,', 'जो दवा नहीं है उसे मिस नोट करना, माल आया तो स्टॉक में चढ़ाना। बोलिए।']);
    expect(chunks('यह उधार है। कुल ₹2,345 बाकी है। सबसे ज़्यादा रमेश वर्मा का।')).toEqual(['यह उधार है।', 'कुल ₹2,345 बाकी है। सबसे ज़्यादा रमेश वर्मा का।']);
    expect(chunks('राहुल शर्मा, ₹300 उधार लिख दूं?')).toEqual(['राहुल शर्मा, ₹300 उधार लिख दूं?']);
  });
  it('a warmed line plays without asking brain again', async () => {
    delete (globalThis as Record<string, unknown>).Audio;
    let calls = 0;
    (globalThis as Record<string, unknown>).fetch = async () => { calls++; return new Response(new Blob(['mp3'], { type: 'audio/mpeg' })); };
    vi.resetModules();
    const c = await import('../src/voice/cloud');
    await c.warmSpeech(['जी, बोलिए।', 'ठीक है।'], 'hi');
    expect(calls).toBe(2);
    await c.fetchSpeech('जी, बोलिए।', 'hi');
    expect(calls).toBe(2);
  });
});
