// A daily ceiling on paid calls per shop (visitor): past it, voice and AI fall back to the free path, so a shop's
// cost per day can never pass a known number.
import { describe, expect, it } from 'vitest';
import { createHandler } from '../brain/server.mjs';

const mp3 = Buffer.from('ID3x');
function sarvam() {
  let calls = 0;
  const fetchImpl = (async (url: string) => {
    calls++;
    if (url.includes('speech-to-text')) return new Response(JSON.stringify({ transcript: 'डोलो दो पत्ते' }), { status: 200 });
    if (url.includes('text-to-speech')) return new Response(JSON.stringify({ audios: [mp3.toString('base64')] }), { status: 200 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"kind":"not_shop"}' } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls: () => calls };
}
const audio = Buffer.from('fake-webm-audio');

describe('daily ceiling on paid calls', () => {
  it('speech: after VOICE_PER_DAY paid calls a shop gets 503, so the browser speaks and listens for free', async () => {
    const m = sarvam();
    let t = 0;
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'k', VOICE_PER_DAY: '3' }, now: () => t });
    const speak = (text: string) => h({ method: 'POST', path: '/api/speak', ip: '9.9.9.9', body: JSON.stringify({ text, lang: 'hi' }) });
    for (const x of ['a', 'b', 'c']) { expect((await speak(x)).status).toBe(200); t += 61_000; }
    expect((await speak('d')).status).toBe(503);
    const stt = await h({ method: 'POST', path: '/api/transcribe', ip: '9.9.9.9', body: '', raw: audio, type: 'audio/webm' });
    expect(stt.status).toBe(503);
    expect(m.calls()).toBe(3);
  });

  it('a line already said comes from memory and costs nothing, even past the ceiling', async () => {
    const m = sarvam();
    let t = 0;
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'k', VOICE_PER_DAY: '1' }, now: () => t });
    const speak = (text: string) => h({ method: 'POST', path: '/api/speak', ip: '9.9.9.9', body: JSON.stringify({ text, lang: 'hi' }) });
    expect((await speak('जी, बताइए')).status).toBe(200);
    t += 61_000;
    expect((await speak('जी, बताइए')).status).toBe(200);
    expect(m.calls()).toBe(1);
  });

  it('the ceiling is per shop, and resets the next day', async () => {
    const m = sarvam();
    let t = 0;
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'k', VOICE_PER_DAY: '1' }, now: () => t });
    const speak = (text: string, ip: string) => h({ method: 'POST', path: '/api/speak', ip, body: JSON.stringify({ text, lang: 'hi' }) });
    expect((await speak('a', '1.1.1.1')).status).toBe(200);
    expect((await speak('b', '1.1.1.1')).status).toBe(503);
    expect((await speak('c', '2.2.2.2')).status).toBe(200);
    t += 24 * 3_600_000;
    expect((await speak('d', '1.1.1.1')).status).toBe(200);
  });

  it('AI: after AI_PER_DAY a shop gets "unsure", so the app asks back instead of calling the model', async () => {
    const m = sarvam();
    let t = 0;
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k', AI_PER_DAY: '1' }, now: () => t });
    const ask = (text: string) => h({ method: 'POST', path: '/api/understand', ip: '3.3.3.3', body: JSON.stringify({ text, lang: 'hi', medicines: [], customers: [] }) });
    await ask('पहली लाइन');
    t += 61_000;
    expect(JSON.parse((await ask('दूसरी लाइन')).body as string)).toEqual({ kind: 'unsure' });
    expect(m.calls()).toBe(1);
  });

  it('defaults: 400 paid voice calls and 150 AI lines a shop a day', async () => {
    const h = createHandler({ env: {} });
    const r = await h({ method: 'GET', path: '/health', ip: '', body: '' });
    expect(JSON.parse(r.body as string)).toMatchObject({ voicePerDay: 400, aiPerDay: 150 });
  });
});
