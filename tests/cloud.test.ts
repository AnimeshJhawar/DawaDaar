// The app side of Sarvam voice: when a turn ends, what goes to brain, and the fallbacks.
import { describe, expect, it } from 'vitest';
import { canStreamSpeech, chunks, endpointer, shopTerms, transcribeAudio, fetchSpeech, fetchSpeechStream } from '../src/voice/cloud';

describe('end of speech, from loudness samples every 50 ms', () => {
  const run = (levels: number[]) => { const e = endpointer({ quietMs: 1400, noSpeechMs: 7000, maxMs: 20000 }); return levels.map((l, i) => e.push(i * 50, l)); };
  it('ends 1.4 s after the speaker stops, not at a short pause', () => {
    const quiet = Array(10).fill(0.005);
    const talk = Array(20).fill(0.2);
    const pause = Array(16).fill(0.005); // 0.8 s: a breath mid-sentence
    const out = run([...quiet, ...talk, ...pause, ...talk, ...Array(40).fill(0.005)]);
    const end = out.indexOf('end');
    expect(out.slice(0, 66)).not.toContain('end');
    expect(end).toBeGreaterThan(66 + 26);
    expect(end).toBeLessThan(66 + 32);
  });
  it('says nobody spoke after 7 s of quiet', () => {
    const out = run(Array(150).fill(0.004));
    expect(out.indexOf('none')).toBe(140);
  });
  it('adapts to a noisy shop: steady fan noise is not speech', () => {
    const out = run([...Array(150).fill(0.06)]);
    expect(out).not.toContain('end');
    expect(out).toContain('none');
  });
  it('stops at 20 s even if the room never goes quiet', () => {
    const e = endpointer({ quietMs: 1400, noSpeechMs: 7000, maxMs: 20000 });
    let last = 'wait';
    for (let t = 0; t <= 20_000; t += 50) last = e.push(t, t < 300 ? 0.005 : 0.3);
    expect(last).toBe('end');
  });
});

describe('what is sent to brain', () => {
  // Changed after the review: customer names are not sent to Sarvam.
  it('the shop\'s medicine names, at most 50, for Sarvam\'s key terms', () => {
    const meds = Array.from({ length: 60 }, (_, i) => ({ name: `Med ${i}` }));
    const t = shopTerms(meds);
    expect(t).toHaveLength(50);
    expect(t[0]).toBe('Med 0');
  });
  it('posts the recording with its type and the terms, and returns the text', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ text: 'Dolo के two strips', engine: 'sarvam' })); }) as unknown as typeof fetch;
    const text = await transcribeAudio(new Blob(['x'], { type: 'audio/webm;codecs=opus' }), 'hi', ['Dolo 650', 'Sharma ji'], f);
    expect(text).toBe('Dolo के two strips');
    expect(calls[0].url).toBe('/api/transcribe?lang=hi');
    expect(decodeURIComponent((calls[0].init.headers as Record<string, string>)['x-terms'])).toBe('Dolo 650,Sharma ji');
    expect((calls[0].init.headers as Record<string, string>)['content-type']).toBe('audio/webm;codecs=opus');
  });
  it('a brain failure gives null, so the browser\'s own words are used', async () => {
    const f = (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
    expect(await transcribeAudio(new Blob(['x']), 'hi', [], f)).toBeNull();
    const boom = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    expect(await transcribeAudio(new Blob(['x']), 'hi', [], boom)).toBeNull();
  });
});

describe('speaking through brain', () => {
  it('splits a long reply at sentence ends into pieces brain accepts (600 characters)', () => {
    const long = Array.from({ length: 30 }, (_, i) => `यह वाक्य नंबर ${i} है।`).join(' ');
    const parts = chunks(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 500)).toBe(true);
    expect(parts.join(' ')).toBe(long);
  });
  it('sends the text without quotes and ₹ read as rupees, and returns the audio', async () => {
    const calls: { body: string }[] = [];
    const f = (async (_u: string, init: RequestInit) => { calls.push({ body: String(init.body) }); return new Response(new Blob(['mp3'], { type: 'audio/mpeg' })); }) as unknown as typeof fetch;
    const blob = await fetchSpeech('कुल ₹66। "Dolo 650"', 'hi', f);
    expect(blob).not.toBeNull();
    expect(JSON.parse(calls[0].body)).toEqual({ text: 'कुल रुपये 66। Dolo 650', lang: 'hi' });
  });
  it('no voice from brain gives null, so the browser voice speaks', async () => {
    const f = (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
    expect(await fetchSpeech('जी', 'hi', f)).toBeNull();
  });
});

describe('streamed speech', () => {
  it('asks the relay to stream and hands back the live response', async () => {
    let sent: { stream?: boolean; text?: string } = {};
    const f = (async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); c.close(); } }), { status: 200 }); }) as unknown as typeof fetch;
    const r = await fetchSpeechStream('जी, बोलिए।', 'hi', f);
    expect(sent.stream).toBe(true);
    expect(r?.body).toBeTruthy();
  });
  it('no voice from the relay, or no network: null, and the caller speaks another way', async () => {
    expect(await fetchSpeechStream('जी', 'hi', (async () => new Response('', { status: 503 })) as unknown as typeof fetch)).toBeNull();
    expect(await fetchSpeechStream('जी', 'hi', (async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toBeNull();
  });
  it('streams only where the browser can play MP3 while it downloads', () => {
    expect(canStreamSpeech(undefined)).toBe(false);
    expect(canStreamSpeech({ isTypeSupported: () => false })).toBe(false);
    expect(canStreamSpeech({ isTypeSupported: (t: string) => t === 'audio/mpeg' })).toBe(true);
  });
});
