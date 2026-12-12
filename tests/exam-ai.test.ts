// The exam's real-model step: the relay's own handler in this process, with a model stubbed here.
import { describe, expect, it } from 'vitest';
import { ACTION_LINES } from '../src/domain/actions';
import type { RouteReq } from '../src/voice/brain';
import { makeAsk } from '../evals/exam/ai';

const model = (ms: number, seen: string[] = []) => (async (_url: unknown, init?: RequestInit) => {
  seen.push(String(init?.body));
  await new Promise((r) => setTimeout(r, ms));
  return new Response(JSON.stringify({ choices: [{ message: { content: '{"action":"ask.stock","details":{"medicine":"Dolo"}}' } }] }), { status: 200 });
}) as typeof fetch;
const env = { LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model' };
const req = (text: string, said: string[] = []): RouteReq => ({ mode: 'route', text, lang: 'en', memory: {}, actions: ACTION_LINES, ...(said.length ? { context: { medicines: [], said } } : {}) });

describe('the exam asks the real model', () => {
  it('returns an answer that came inside the limit, and keeps its time', async () => {
    const ai = await makeAsk({ env, gapMs: 0, limitMs: 2000, fetchImpl: model(5) });
    expect(await ai.ask(req('how much dolo is left'))).toMatchObject({ kind: 'action', action: 'ask.stock' });
    expect(ai.times()).toHaveLength(1);
    expect(ai.late()).toBe(0);
  });

  it('counts an answer slower than the limit as no answer', async () => {
    const ai = await makeAsk({ env, gapMs: 0, limitMs: 20, fetchImpl: model(120) });
    expect(await ai.ask(req('how much dolo is left'))).toEqual({ kind: 'none' });
    expect(ai.late()).toBe(1);
    expect(ai.times()[0]).toBeGreaterThanOrEqual(100);
    expect(ai.unanswered.size).toBe(0);
  });

  it('asks again when the same line comes with other lines before it', async () => {
    const seen: string[] = [];
    const ai = await makeAsk({ env, gapMs: 0, fetchImpl: model(1, seen) });
    await ai.ask(req('the same for him'));
    await ai.ask(req('the same for him', ['give Ramesh 200 on credit']));
    await ai.ask(req('the same for him', ['give Ramesh 200 on credit']));
    expect(seen).toHaveLength(2);
    expect(ai.calls()).toBe(2);
  });

  it('says so when there is no key', async () => {
    await expect(makeAsk({ env: {} })).rejects.toThrow(/LLM_API_KEY/);
  });
});
