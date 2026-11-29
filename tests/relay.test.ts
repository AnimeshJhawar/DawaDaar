import { describe, expect, it } from 'vitest';
import { createHandler } from '../brain/server.mjs';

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
    for (let i = 0; i < 20; i++) expect((await post(h, body(good))).status).toBe(200);
    expect((await post(h, body(good))).status).toBe(429);
    expect((await post(h, body(good), '2.2.2.2')).status).toBe(200);
    t = 61_000;
    expect((await post(h, body(good))).status).toBe(200);
  });
  it('caps all visitors together at 25 lines a minute (under the Groq free limit of 30), so a forged address cannot drain the key (review I2)', async () => {
    const h = createHandler({ fetchImpl: modelSays('{"kind":"not_shop"}').fetchImpl, env, now: () => 0 });
    for (let i = 0; i < 25; i++) expect((await post(h, body(good), `9.9.9.${i}`)).status).toBe(200);
    expect((await post(h, body(good), '8.8.8.8')).status).toBe(429);
  });
  it('health says whether the AI is on, without the key', async () => {
    const r = await createHandler({ fetchImpl: modelSays('{}').fetchImpl, env })({ method: 'GET', path: '/health', ip: '1', body: '' });
    expect(JSON.parse(r.body)).toEqual({ ok: true, ai: true, model: 'test-model', backup: false });
  });
});

describe('relay model settings (Groq free plan, checked 29 Nov 2026: gpt-oss and qwen are reasoning models)', () => {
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

describe('relay log (code review, 29 Nov)', () => {
  it("logs the status and error code, never the provider's error text (it can echo the line)", async () => {
    const logs: string[] = [];
    const fetchImpl = (async () => new Response(JSON.stringify({ error: { code: 'json_validate_failed', failed_generation: 'शर्मा जी को दो पत्ते' } }), { status: 400 })) as unknown as typeof fetch;
    await post(createHandler({ fetchImpl, env: { LLM_API_KEY: 'k' }, log: (m: string) => logs.push(m) }), body(good));
    expect(logs.join(' ')).toContain('400');
    expect(logs.join(' ')).toContain('json_validate_failed');
    expect(logs.join(' ')).not.toContain('शर्मा');
  });
});

describe('saving the free quota (29 Nov)', () => {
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

describe('OpenRouter free models as the backup, several in order (29 Nov)', () => {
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
