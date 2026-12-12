// What an attacker found in the relay: one caller could use up the minute for everyone, and a hung model never let
// the backup answer.
import { describe, expect, it } from 'vitest';
import { createHandler } from '../brain/server.mjs';

const route = (text: string) => JSON.stringify({ mode: 'route', text, lang: 'hi', memory: {}, actions: ['ask.stock: say how much of one medicine is in stock'] });
const answer = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const env = { LLM_API_KEY: 'k', LLM_MODEL: 'main', LLM_BASE_URL: 'https://main.example/v1', BACKUP_API_KEY: 'b', BACKUP_BASE_URL: 'https://backup.example/v1', BACKUP_MODEL: 'backup' };
const post = (h: ReturnType<typeof createHandler>, b: string, ip: string) => h({ method: 'POST', path: '/api/understand', ip, body: b });

describe('the minute is not used up by repeats or by a relay with no key', () => {
  it('the same line asked again and again is answered from memory and does not count', async () => {
    let calls = 0;
    const h = createHandler({ env, fetchImpl: (async () => { calls++; return answer('{"action":"ask.stock","details":{"medicine":"Dolo 650"}}'); }) as unknown as typeof fetch });
    for (let i = 0; i < 40; i++) await post(h, route('dolo kitna hai bhai'), `10.0.0.${i % 2}`);
    const other = await post(h, route('pan 40 kitna bacha'), '9.9.9.9');
    expect(other.status).toBe(200);
    expect(calls).toBe(2);
  });
  it('with no key nothing counts against anybody', async () => {
    const h = createHandler({ env: {}, fetchImpl: (async () => answer('{}')) as unknown as typeof fetch });
    for (let i = 0; i < 40; i++) await post(h, route(`line ${i}`), `10.0.1.${i % 3}`);
    expect((await post(h, route('another line'), '9.9.9.9')).status).toBe(200);
  });
});

describe('the backup answers when the main model hangs or talks nonsense', () => {
  it('a main model that never answers: the backup is asked in time', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      asked.push(url);
      if (url.startsWith('https://main.example')) return new Promise((_, no) => init.signal?.addEventListener('abort', () => no(new Error('aborted'))));
      return answer('{"action":"ask.stock","details":{"medicine":"Dolo 650"}}');
    }) as unknown as typeof fetch;
    const h = createHandler({ env, fetchImpl });
    const t0 = Date.now();
    const r = JSON.parse((await post(h, route('dolo kitna hai bhai'), '1.1.1.1')).body);
    expect(r).toMatchObject({ kind: 'action', action: 'ask.stock' });
    expect(asked.some((u) => u.startsWith('https://backup.example'))).toBe(true);
    expect(Date.now() - t0).toBeLessThan(8000);
  }, 15_000);
  it('a main model that answers with prose: the backup is asked', async () => {
    const fetchImpl = (async (url: string) => (url.startsWith('https://main.example') ? answer('I cannot help with that.') : answer('{"action":"ask.stock","details":{"medicine":"Dolo 650"}}'))) as unknown as typeof fetch;
    const r = JSON.parse((await post(createHandler({ env, fetchImpl }), route('dolo kitna hai bhai'), '1.1.1.1')).body);
    expect(r).toMatchObject({ kind: 'action', action: 'ask.stock' });
  });
  it('a main model that rightly answers "none" is believed, and the backup is not asked', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => { asked.push(url); return answer('{"action":"none"}'); }) as unknown as typeof fetch;
    const r = JSON.parse((await post(createHandler({ env, fetchImpl }), route('aaj mausam kaisa hai'), '1.1.1.1')).body);
    expect(r).toEqual({ kind: 'none' });
    expect(asked).toHaveLength(1);
  });
});

describe('the backup is reached with the default list of three main models', () => {
  it('all three main models hang: the backup answers inside eight seconds', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      asked.push(url);
      if (url.startsWith('https://main.example')) return new Promise((_, no) => init.signal?.addEventListener('abort', () => no(new Error('aborted'))));
      return answer('{"action":"ask.stock","details":{"medicine":"Dolo 650"}}');
    }) as unknown as typeof fetch;
    const { LLM_MODEL: _, ...noModel } = env;
    const t0 = Date.now();
    const r = JSON.parse((await post(createHandler({ env: noModel, fetchImpl }), route('dolo kitna hai bhai'), '1.1.1.1')).body);
    expect(r).toMatchObject({ kind: 'action', action: 'ask.stock' });
    expect(Date.now() - t0).toBeLessThan(8500);
  }, 15_000);
  it('a model that sends headers and then nothing is given up on in time', async () => {
    const fetchImpl = (async (_url: string, init: RequestInit) => new Response(new ReadableStream({ start(c) { init.signal?.addEventListener('abort', () => c.error(new Error('aborted'))); } }), { status: 200 })) as unknown as typeof fetch;
    const t0 = Date.now();
    const r = JSON.parse((await post(createHandler({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'main', LLM_BASE_URL: 'https://main.example/v1' }, fetchImpl }), route('dolo kitna hai bhai'), '1.1.1.1')).body);
    expect(r).toEqual({ kind: 'none' });
    expect(Date.now() - t0).toBeLessThan(9000);
  }, 15_000);
});
