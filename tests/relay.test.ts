import { describe, expect, it, vi } from 'vitest';
import { createHandler, type Bytes } from '../brain/server.mjs';

const body = (o: unknown) => JSON.stringify(o);
const good = { text: 'वो डोलो वाली दो', lang: 'hi', medicines: ['Dolo 650 | डोलो 650'], customers: [] };
const modelSays = (content: string) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }); }) as unknown as typeof fetch;
  return { fetchImpl, calls };
};
const env = { LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model', LLM_BASE_URL: 'https://llm.example/v1' };
const post = (h: ReturnType<typeof createHandler>, b: string, ip = '1.1.1.1') => h({ method: 'POST', path: '/api/understand', ip, body: b });

describe('relay', () => {
  it('without a key it says unsure and calls nothing', async () => {
    const m = modelSays('{"kind":"command","text":"x"}');
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: {} }), body(good));
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ kind: 'unsure' });
    expect(m.calls).toHaveLength(0);
  });
  it('passes a good command through, sending the key only to the model API', async () => {
    const m = modelSays('{"kind":"command","text":"दो पत्ते डोलो 650"}');
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'command', text: 'दो पत्ते डोलो 650' });
    expect(m.calls[0].url).toBe('https://llm.example/v1/chat/completions');
    expect(String((m.calls[0].init.headers as Record<string, string>).authorization)).toBe('Bearer test-key');
    expect(r.body).not.toContain('test-key');
  });
  it('a too-long or broken model answer is unsure', async () => {
    const long = modelSays(JSON.stringify({ kind: 'command', text: 'x'.repeat(121) }));
    expect(JSON.parse((await post(createHandler({ fetchImpl: long.fetchImpl, env }), body(good))).body)).toEqual({ kind: 'unsure' });
    const junk = modelSays('not json');
    expect(JSON.parse((await post(createHandler({ fetchImpl: junk.fetchImpl, env }), body(good))).body)).toEqual({ kind: 'unsure' });
  });
  it('a failing model API is unsure', async () => {
    const boom = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
    expect(JSON.parse((await post(createHandler({ fetchImpl: boom, env }), body(good))).body)).toEqual({ kind: 'unsure' });
  });
  it('rejects input over 300 characters', async () => {
    const r = await post(createHandler({ fetchImpl: modelSays('{}').fetchImpl, env }), body({ ...good, text: 'क'.repeat(301) }));
    expect(r.status).toBe(400);
  });
  it('limits each visitor to 20 lines a minute', async () => {
    let t = 0;
    const h = createHandler({ fetchImpl: modelSays('{"kind":"not_shop"}').fetchImpl, env, now: () => t });
    // Different lines: a repeat is answered from memory and costs nothing (relay-attack.test.ts).
    const line = (i: number) => body({ ...good, text: `वो डोलो वाली ${i}` });
    for (let i = 0; i < 20; i++) expect((await post(h, line(i))).status).toBe(200);
    expect((await post(h, line(20))).status).toBe(429);
    expect((await post(h, line(21), '2.2.2.2')).status).toBe(200);
    t = 61_000;
    expect((await post(h, line(22))).status).toBe(200);
  });
  it('caps all visitors together at 25 lines a minute (under the Groq free limit of 30), so a forged address cannot drain the key', async () => {
    const h = createHandler({ fetchImpl: modelSays('{"kind":"not_shop"}').fetchImpl, env, now: () => 0 });
    for (let i = 0; i < 25; i++) expect((await post(h, body({ ...good, text: `वो डोलो वाली ${i}` }), `9.9.9.${i}`)).status).toBe(200);
    expect((await post(h, body({ ...good, text: 'वो डोलो वाली 99' }), '8.8.8.8')).status).toBe(429);
  });
  it('health says whether the AI is on, without the key', async () => {
    const r = await createHandler({ fetchImpl: modelSays('{}').fetchImpl, env })({ method: 'GET', path: '/health', ip: '1', body: '' });
    expect(JSON.parse(r.body)).toEqual({ ok: true, ai: true, model: 'test-model', backup: false, stt: 'whisper', tts: false, voicePerDay: 200, aiPerDay: 150 });
  });
});

describe('relay model settings', () => {
  const sent = (m: ReturnType<typeof modelSays>) => JSON.parse(String(m.calls[0].init.body));
  it('defaults to openai/gpt-oss-120b with low reasoning and room for its thinking', async () => {
    const m = modelSays('{"kind":"not_shop"}');
    await post(createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k' } }), body(good));
    const b = sent(m);
    expect(b.model).toBe('openai/gpt-oss-120b');
    expect(b.reasoning_effort).toBe('low');
    expect(b.max_tokens).toBeGreaterThanOrEqual(400);
  });
  it('turns reasoning off for qwen', async () => {
    const m = modelSays('{"kind":"not_shop"}');
    await post(createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k', LLM_MODEL: 'qwen/qwen3.8-27b' } }), body(good));
    expect(sent(m).reasoning_effort).toBe('none');
  });
  it('sends no reasoning setting to other models (Ollama, Llama)', async () => {
    const m = modelSays('{"kind":"not_shop"}');
    await post(createHandler({ fetchImpl: m.fetchImpl, env }), body(good));
    expect(sent(m).reasoning_effort).toBeUndefined();
  });
  it('/health names the model in use', async () => {
    const r = await createHandler({ env: { LLM_API_KEY: 'k' } })({ method: 'GET', path: '/health', ip: '', body: '' });
    expect(JSON.parse(r.body)).toMatchObject({ ai: true, model: 'openai/gpt-oss-120b' });
  });
});

describe('relay when Groq throttles a model (free plan: 8K tokens a minute, counted per model)', () => {
  const seq = (...answers: [number, string][]) => {
    const calls: string[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)).model);
      const [status, content] = answers[Math.min(calls.length - 1, answers.length - 1)];
      return new Response(status === 200 ? JSON.stringify({ choices: [{ message: { content } }] }) : '{"error":{"message":"rate limit"}}', { status });
    }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  it('tries the next free model on a 429 and returns its answer', async () => {
    const m = seq([429, ''], [200, '{"kind":"not_shop"}']);
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k' } }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'not_shop' });
    expect(m.calls).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
  });
  it('gives up as unsure when every model is throttled', async () => {
    const m = seq([429, '']);
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k' } }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'unsure' });
    expect(m.calls).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']);
  });
  it('a server error also tries the next model; a bad request (400) does not; a chosen non-Groq model has no fallbacks', async () => {
    const m = seq([500, ''], [200, '{"kind":"not_shop"}']);
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k' } }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'not_shop' });
    expect(m.calls).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
    const bad = seq([400, '']);
    await post(createHandler({ fetchImpl: bad.fetchImpl, env: { LLM_API_KEY: 'k' } }), body(good));
    expect(bad.calls).toHaveLength(1);
    const o = seq([429, '']);
    await post(createHandler({ fetchImpl: o.fetchImpl, env }), body(good));
    expect(o.calls).toEqual(['test-model']);
  });
});

describe('relay log', () => {
  it("logs the status and error code, never the provider's error text (it can echo the line)", async () => {
    const logs: string[] = [];
    const fetchImpl = (async () => new Response(JSON.stringify({ error: { code: 'json_validate_failed', failed_generation: 'शर्मा जी को दो पत्ते' } }), { status: 400 })) as unknown as typeof fetch;
    await post(createHandler({ fetchImpl, env: { LLM_API_KEY: 'k' }, log: (m: string) => logs.push(m) }), body(good));
    expect(logs.join(' ')).toContain('400');
    expect(logs.join(' ')).toContain('json_validate_failed');
    expect(logs.join(' ')).not.toContain('शर्मा');
  });
});

describe('saving the free quota', () => {
  const counting = (content: string) => {
    let calls = 0;
    const fetchImpl = (async () => { calls++; return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { 'x-ratelimit-remaining-requests': '987' } }); }) as unknown as typeof fetch;
    return { fetchImpl, calls: () => calls };
  };
  it('the same line twice within 30 minutes asks the model once', async () => {
    let t = 0;
    const m = counting('{"kind":"not_shop"}');
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k' }, now: () => t });
    await post(h, body(good));
    t += 10 * 60_000;
    const r = await post(h, body(good), '2.2.2.2');
    expect(JSON.parse(r.body)).toEqual({ kind: 'not_shop' });
    expect(m.calls()).toBe(1);
    t += 25 * 60_000;
    await post(h, body(good), '3.3.3.3');
    expect(m.calls()).toBe(2);
  });
  it('an "unsure" from a failure is not remembered', async () => {
    let calls = 0;
    const fetchImpl = (async () => { calls++; return new Response('x', { status: 500 }); }) as unknown as typeof fetch;
    const h = createHandler({ fetchImpl, env: { LLM_API_KEY: 'k' } });
    await post(h, body(good));
    const first = calls; // each failing request tries all three Groq models
    await post(h, body(good), '2.2.2.2');
    expect(first).toBe(3);
    expect(calls).toBe(6);
  });
  it('logs how many requests Groq says are left today', async () => {
    const logs: string[] = [];
    const m = counting('{"kind":"not_shop"}');
    await post(createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'k' }, log: (x: string) => logs.push(x) }), body(good));
    expect(logs.join(' ')).toContain('left today 987');
  });
});

describe('backup provider (Gemini free tier) when every Groq model fails', () => {
  const backupEnv = { LLM_API_KEY: 'k', BACKUP_API_KEY: 'g', BACKUP_BASE_URL: 'https://backup.example/v1', BACKUP_MODEL: 'backup-model' };
  const route = (answers: Record<string, [number, string]>) => {
    const calls: { url: string; model: string; auth: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const model = JSON.parse(String(init.body)).model as string;
      calls.push({ url, model, auth: String((init.headers as Record<string, string>).authorization) });
      const [status, content] = answers[model] ?? [429, ''];
      return new Response(status === 200 ? JSON.stringify({ choices: [{ message: { content } }] }) : '{}', { status });
    }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  it('answers from the backup with its own URL and key after all three Groq models are throttled', async () => {
    const m = route({ 'backup-model': [200, '{"kind":"not_shop"}'] });
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: backupEnv }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'not_shop' });
    const last = m.calls[m.calls.length - 1];
    expect(m.calls).toHaveLength(4);
    expect(last).toMatchObject({ url: 'https://backup.example/v1/chat/completions', model: 'backup-model', auth: 'Bearer g' });
  });
  it('never sends the Groq key to the backup, or the backup key to Groq', async () => {
    const m = route({ 'backup-model': [200, '{"kind":"not_shop"}'] });
    await post(createHandler({ fetchImpl: m.fetchImpl, env: backupEnv }), body(good));
    for (const c of m.calls) expect(c.auth).toBe(c.url.startsWith('https://backup.example') ? 'Bearer g' : 'Bearer k');
  });
  it('health says a backup is set', async () => {
    const r = await createHandler({ env: backupEnv })({ method: 'GET', path: '/health', ip: '', body: '' });
    expect(JSON.parse(r.body)).toMatchObject({ backup: true });
  });
});

describe('OpenRouter free models as the backup, several in order', () => {
  const orEnv = { LLM_API_KEY: 'k', BACKUP_API_KEY: 'or', BACKUP_BASE_URL: 'https://openrouter.ai/api/v1', BACKUP_MODEL: 'a/one:free, b/two:free' };
  const route = (answers: Record<string, [number, string]>) => {
    const calls: { url: string; model: string; auth: string; body: Record<string, unknown> }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      calls.push({ url, model: b.model, auth: String((init.headers as Record<string, string>).authorization), body: b });
      const [status, content] = answers[b.model] ?? [429, ''];
      return new Response(status === 200 ? JSON.stringify({ choices: [{ message: { content } }] }) : '{}', { status });
    }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  it('BACKUP_MODEL can list several models; each is tried in order with the backup URL and key', async () => {
    const m = route({ 'b/two:free': [200, '{"kind":"not_shop"}'] });
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: orEnv }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'not_shop' });
    expect(m.calls.map((c) => c.model).slice(3)).toEqual(['a/one:free', 'b/two:free']);
    for (const c of m.calls.slice(3)) expect(c).toMatchObject({ url: 'https://openrouter.ai/api/v1/chat/completions', auth: 'Bearer or' });
  });
  it('a model that is gone (404) moves on to the next one', async () => {
    const m = route({ 'a/one:free': [404, ''], 'b/two:free': [200, '{"kind":"not_shop"}'] });
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: orEnv }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'not_shop' });
  });
  it("a bad request (400) skips that provider's other models but still asks the next provider", async () => {
    const m = route({ 'openai/gpt-oss-120b': [400, ''], 'a/one:free': [200, '{"kind":"not_shop"}'] });
    const r = await post(createHandler({ fetchImpl: m.fetchImpl, env: orEnv }), body(good));
    expect(JSON.parse(r.body)).toEqual({ kind: 'not_shop' });
    expect(m.calls.map((c) => c.model)).toEqual(['openai/gpt-oss-120b', 'a/one:free']);
  });
  it('OpenRouter models get room to think (free Nemotron and Gemma can reason before the JSON)', async () => {
    const m = route({ 'a/one:free': [200, '{"kind":"not_shop"}'] });
    await post(createHandler({ fetchImpl: m.fetchImpl, env: orEnv }), body(good));
    expect(m.calls[3].body.max_tokens).toBeGreaterThanOrEqual(400);
  });
  it('health lists the backup models in order', async () => {
    const r = await createHandler({ env: orEnv })({ method: 'GET', path: '/health', ip: '', body: '' });
    expect(JSON.parse(r.body)).toMatchObject({ backup: true, backupModels: ['a/one:free', 'b/two:free'] });
  });
});

describe('speech to text: Sarvam first, Groq Whisper when it fails', () => {
  const audio = Buffer.from('fake-webm-audio');
  // Medicine names come in the x-terms header.
  const hear = (h: ReturnType<typeof createHandler>, query = 'lang=hi', raw: Uint8Array = audio, ip = '1.1.1.1', terms = encodeURIComponent('Dolo 650,Crocin')) =>
    h({ method: 'POST', path: '/api/transcribe', ip, body: '', raw, query, type: 'audio/webm', terms });
  type Call = { url: string; init: RequestInit };
  const replying = (answers: ((url: string) => Response | undefined)) => {
    const calls: Call[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return answers(url) ?? new Response('{}', { status: 500 }); }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  const sarvamOk = (t: string) => (url: string) => (url.includes('sarvam') ? new Response(JSON.stringify({ transcript: t, language_code: 'hi-IN' }), { status: 200 }) : undefined);
  it('sends the audio to Sarvam saaras:v4 in codemix mode with the medicine names, key in the header', async () => {
    const m = replying(sarvamOk('Dolo के two strips bill में add करो'));
    const r = await hear(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }));
    expect(JSON.parse(String(r.body))).toEqual({ text: 'Dolo के two strips bill में add करो', engine: 'sarvam' });
    expect(m.calls[0].url).toBe('https://api.sarvam.ai/speech-to-text');
    expect((m.calls[0].init.headers as Record<string, string>)['api-subscription-key']).toBe('sv');
    const form = m.calls[0].init.body as FormData;
    expect(form.get('model')).toBe('saaras:v4');
    expect(form.get('mode')).toBe('codemix');
    expect(JSON.parse(String(form.get('keyterms')))).toEqual(['Dolo 650', 'Crocin']);
    expect(form.get('file')).toBeInstanceOf(Blob);
    expect(String(r.body)).not.toContain('sv');
  });
  it("sends Chrome's recording as plain audio/webm (Sarvam rejects 'audio/webm;codecs=opus', found in the live run)", async () => {
    const m = replying(sarvamOk('x'));
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } });
    await h({ method: 'POST', path: '/api/transcribe', ip: '1', body: '', raw: audio, query: '', type: 'audio/webm;codecs=opus' });
    const file = (m.calls[0].init.body as FormData).get('file') as Blob;
    expect(file.type).toBe('audio/webm');
  });
  it('falls back to Groq Whisper with a mixed-language hint when Sarvam fails', async () => {
    const m = replying((url) => (url.includes('groq') ? new Response(JSON.stringify({ text: 'Medical Store में क्या क्या stock है' }), { status: 200 }) : undefined));
    const r = await hear(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv', LLM_API_KEY: 'gq' } }));
    expect(JSON.parse(String(r.body))).toEqual({ text: 'Medical Store में क्या क्या stock है', engine: 'whisper' });
    const w = m.calls.find((c) => c.url.includes('groq'))!;
    expect(w.url).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    expect((w.init.headers as Record<string, string>).authorization).toBe('Bearer gq');
    const form = w.init.body as FormData;
    expect(form.get('model')).toBe('whisper-large-v3-turbo');
    expect(String(form.get('prompt'))).toMatch(/Dolo 650/);
  });
  it('Whisper answering in Urdu script is asked again as Hindi', async () => {
    let n = 0;
    const m = replying((url) => (url.includes('groq') ? new Response(JSON.stringify({ text: n++ === 0 ? 'Customer نے Zincovit' : 'Customer ने Zincovit माँगा' }), { status: 200 }) : undefined));
    const r = await hear(createHandler({ fetchImpl: m.fetchImpl, env: { LLM_API_KEY: 'gq' } }));
    expect(JSON.parse(String(r.body)).text).toBe('Customer ने Zincovit माँगा');
    expect((m.calls[1].init.body as FormData).get('language')).toBe('hi');
  });
  it('a Hindi shop keeps auto-detect too, so English said there stays English (forcing hi-IN wrote it in Devanagari)', async () => {
    const m = replying(sarvamOk('how much did I sell today'));
    const r = await hear(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }));
    expect(m.calls.filter((c) => c.url.includes('sarvam'))).toHaveLength(1);
    expect((m.calls[0].init.body as FormData).get('language_code')).toBe('unknown');
    expect(JSON.parse(String(r.body)).text).toBe('how much did I sell today');
  });
  it('a Hindi shop whose auto-detect answer comes back in Urdu script ("نقد" for नकद, seen live) is asked again as Hindi', async () => {
    let n = 0;
    const m = replying((url) => (url.includes('sarvam') ? new Response(JSON.stringify({ transcript: n++ === 0 ? 'نقد' : 'नकद' }), { status: 200 }) : undefined));
    const r = await hear(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }));
    expect((m.calls[1].init.body as FormData).get('language_code')).toBe('hi-IN');
    expect(JSON.parse(String(r.body)).text).toBe('नकद');
  });
  it('an English shop whose auto-detect answer comes back in Urdu script is asked again as Hindi', async () => {
    let n = 0;
    const m = replying((url) => (url.includes('sarvam') ? new Response(JSON.stringify({ transcript: n++ === 0 ? 'نقد' : 'नकद' }), { status: 200 }) : undefined));
    const r = await hear(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }), 'lang=en');
    expect((m.calls[1].init.body as FormData).get('language_code')).toBe('hi-IN');
    expect(JSON.parse(String(r.body)).text).toBe('नकद');
  });
  it('an English shop keeps auto-detect, so Hindi said there is still heard', async () => {
    const m = replying(sarvamOk('two strips dolo'));
    await hear(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }), 'lang=en');
    expect((m.calls[0].init.body as FormData).get('language_code')).toBe('unknown');
  });
  it('no speech engine: 503, so the app uses the browser instead', async () => {
    const r = await hear(createHandler({ fetchImpl: replying(() => undefined).fetchImpl, env: {} }));
    expect(r.status).toBe(503);
  });
  it('rejects empty audio and audio over 2 MB', async () => {
    const h = createHandler({ fetchImpl: replying(sarvamOk('x')).fetchImpl, env: { SARVAM_API_KEY: 'sv' } });
    expect((await hear(h, '', Buffer.alloc(0))).status).toBe(400);
    expect((await hear(h, '', Buffer.alloc(2_000_001))).status).toBe(413);
  });
  it('logs the engine and status, never what was said', async () => {
    const logs: string[] = [];
    await hear(createHandler({ fetchImpl: replying(sarvamOk('शर्मा जी का उधार')).fetchImpl, env: { SARVAM_API_KEY: 'sv' }, log: (x: string) => logs.push(x) }));
    expect(logs.join(' ')).toMatch(/sarvam/);
    expect(logs.join(' ')).not.toMatch(/शर्मा/);
  });
  it('a busy counter is not throttled by the AI limit: 30 lines in a minute are heard', async () => {
    const h = createHandler({ fetchImpl: replying(sarvamOk('x')).fetchImpl, env: { SARVAM_API_KEY: 'sv' }, now: () => 0 });
    for (let i = 0; i < 30; i++) expect((await hear(h)).status).toBe(200);
  });
  it('health says which speech engines are on', async () => {
    const r = await createHandler({ env: { SARVAM_API_KEY: 'sv', LLM_API_KEY: 'gq' } })({ method: 'GET', path: '/api/health', ip: '', body: '' });
    expect(JSON.parse(String(r.body))).toMatchObject({ stt: 'sarvam', tts: true });
  });
});

describe('text to speech: Sarvam Bulbul', () => {
  const speakReq = (h: ReturnType<typeof createHandler>, text = 'बिल: Dolo 650, 2 पत्ते। कुल 66 रुपये।', lang = 'hi') =>
    h({ method: 'POST', path: '/api/speak', ip: '1.1.1.1', body: JSON.stringify({ text, lang }) });
  const mp3 = Buffer.from('ID3fake-mp3');
  const tts = () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ audios: [mp3.toString('base64')] }), { status: 200 }); }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  it('asks Bulbul v3 for an MP3 in the screen language and returns the audio', async () => {
    const m = tts();
    const r = await speakReq(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }));
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('audio/mpeg');
    expect((r.body as unknown as Bytes).equals(mp3)).toBe(true);
    expect(m.calls[0].url).toBe('https://api.sarvam.ai/text-to-speech');
    const sent = JSON.parse(String(m.calls[0].init.body));
    expect(sent).toMatchObject({ model: 'bulbul:v3', target_language_code: 'hi-IN', output_audio_codec: 'mp3' });
    expect((m.calls[0].init.headers as Record<string, string>)['api-subscription-key']).toBe('sv');
  });
  it('the same line again comes from memory (the greeting costs credit once)', async () => {
    const m = tts();
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } });
    await speakReq(h, 'जी, बोलिए।');
    await speakReq(h, 'जी, बोलिए।');
    expect(m.calls).toHaveLength(1);
  });
  it('rejects empty text and text over 600 characters; no key is 503', async () => {
    const h = createHandler({ fetchImpl: tts().fetchImpl, env: { SARVAM_API_KEY: 'sv' } });
    expect((await speakReq(h, '')).status).toBe(400);
    expect((await speakReq(h, 'क'.repeat(601))).status).toBe(400);
    expect((await speakReq(createHandler({ fetchImpl: tts().fetchImpl, env: {} }))).status).toBe(503);
  });
});

describe('text to speech, streamed: playback starts before the clip is finished', () => {
  const streamReq = (h: ReturnType<typeof createHandler>, text = 'जी, बोलिए।') =>
    h({ method: 'POST', path: '/api/speak', ip: '1.1.1.1', body: JSON.stringify({ text, lang: 'hi', stream: true }) });
  const piece = (s: string) => new TextEncoder().encode(s);
  const streaming = (status = 200) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith('/stream')) {
        if (status !== 200) return new Response('{"error":{}}', { status });
        return new Response(new ReadableStream({ start(c) { c.enqueue(piece('ID3a')); c.enqueue(piece('-b')); c.close(); } }), { status: 200 });
      }
      return new Response(JSON.stringify({ audios: [Buffer.from('ID3whole').toString('base64')] }), { status: 200 });
    }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  const read = async (body: unknown) => { const out: number[] = []; for await (const c of body as AsyncIterable<Uint8Array>) out.push(...c); return Buffer.from(out).toString(); };
  it('asks the Sarvam stream endpoint and passes the audio through as it comes', async () => {
    const m = streaming();
    const r = await streamReq(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }));
    expect(r.status).toBe(200);
    expect(r.stream).toBe(true);
    expect(r.headers['content-type']).toBe('audio/mpeg');
    expect(await read(r.body)).toBe('ID3a-b');
    expect(m.calls[0].url).toBe('https://api.sarvam.ai/text-to-speech/stream');
    expect(JSON.parse(String(m.calls[0].init.body))).toMatchObject({ model: 'bulbul:v3', language_code: 'hi-IN', output_audio_codec: 'mp3', pace: 1 });
  });
  it('the finished clip is kept, so the same line again costs nothing', async () => {
    const m = streaming();
    const h = createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } });
    await read((await streamReq(h)).body);
    const again = await streamReq(h);
    expect(m.calls).toHaveLength(1);
    expect(Buffer.from(again.body as unknown as Uint8Array).toString()).toBe('ID3a-b');
  });
  it('if the stream fails, the whole clip is fetched instead', async () => {
    const m = streaming(500);
    const r = await streamReq(createHandler({ fetchImpl: m.fetchImpl, env: { SARVAM_API_KEY: 'sv' } }));
    expect(r.status).toBe(200);
    expect(Buffer.from(r.body as unknown as Uint8Array).toString()).toBe('ID3whole');
    expect(m.calls.map((c) => c.url)).toEqual(['https://api.sarvam.ai/text-to-speech/stream', 'https://api.sarvam.ai/text-to-speech']);
  });
});

describe('brain speech after the review', () => {
  const audio = Buffer.from('fake-webm-audio');
  const req = (type = 'audio/webm') => ({ method: 'POST', path: '/api/transcribe', ip: '1', body: '', raw: audio, query: 'lang=hi', type, terms: '' });
  it('a body that is not audio is refused, not sent to Sarvam', async () => {
    let called = 0;
    const f = (async () => { called++; return new Response('{}'); }) as unknown as typeof fetch;
    const r = await createHandler({ fetchImpl: f, env: { SARVAM_API_KEY: 'sv' } })(req('text/html'));
    expect(r.status).toBe(415);
    expect(called).toBe(0);
  });
  it('Sarvam hanging leaves Whisper time to answer, all inside 9 s', async () => {
    vi.useFakeTimers();
    const hang = (signal?: AbortSignal | null) => new Promise<Response>((_, rej) => signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    const f = (async (url: string, init: RequestInit) => (url.includes('sarvam') ? hang(init.signal) : new Response(JSON.stringify({ text: 'Dolo दो पत्ते' })))) as unknown as typeof fetch;
    let out: { status: number; body: string } | null = null;
    void createHandler({ fetchImpl: f, env: { SARVAM_API_KEY: 'sv', LLM_API_KEY: 'gq' }, now: () => Date.now() })(req()).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(6500);
    expect(out).not.toBeNull();
    expect(JSON.parse(out!.body)).toEqual({ text: 'Dolo दो पत्ते', engine: 'whisper' });
    vi.useRealTimers();
  });
  it('both hanging: an answer by 9 s, never after the app has given up', async () => {
    vi.useFakeTimers();
    const hang = (signal?: AbortSignal | null) => new Promise<Response>((_, rej) => signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    const f = (async (_u: string, init: RequestInit) => hang(init.signal)) as unknown as typeof fetch;
    let out: { status: number } | null = null;
    void createHandler({ fetchImpl: f, env: { SARVAM_API_KEY: 'sv', LLM_API_KEY: 'gq' }, now: () => Date.now() })(req()).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(9100);
    expect(out).toMatchObject({ status: 503 });
    vi.useRealTimers();
  });
});
