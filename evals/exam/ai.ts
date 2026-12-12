// The AI step for the exam: the relay's own handler, run in this process, asked the way the app asks it.
// The key is read from the environment, or from a local .env (LLM_API_KEY). It is never printed or written to a file.
import * as fs from 'node:fs';
import process from 'node:process';
import { route, type RouteReq, type Routed } from '../../src/voice/brain';
import type { Ask } from './judge';

const GAP_MS = 3400; // under the relay's 20 lines a minute
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Env = Record<string, string | undefined>;
/** limitMs: an answer slower than this counts as no answer, as it would at the counter. */
type Opts = { limitMs?: number; gapMs?: number; env?: Env; fetchImpl?: typeof fetch };

export async function makeAsk(opts: Opts = {}): Promise<{ ask: Ask; unanswered: Set<string>; calls: () => number; times: () => number[]; late: () => number; models: () => Record<string, number> }> {
  const { limitMs = Infinity, gapMs = GAP_MS } = opts;
  if (!opts.env && !process.env.LLM_API_KEY && fs.existsSync('.env')) process.loadEnvFile('.env');
  const env = opts.env ?? process.env;
  if (!env.LLM_API_KEY) throw new Error('the real model needs LLM_API_KEY: put it in a local .env, or start through railway run');
  const { createHandler } = await import('../../brain/server.mjs');
  const logs: string[] = [];
  // The clock is the real one (the exam fakes Date), the daily cap is lifted, and speech is switched off.
  const handler = createHandler({ env: { ...env, AI_PER_DAY: '1000000', SARVAM_API_KEY: '' }, now: () => performance.timeOrigin + performance.now(), log: (m: string) => logs.push(m), ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}) });
  const inProcess = (async (_url: unknown, init?: RequestInit) => {
    const out = await handler({ method: 'POST', path: '/api/understand', ip: 'exam', body: String(init?.body ?? '') });
    return new Response(out.body, { status: out.status, headers: out.headers });
  }) as typeof fetch;
  const kept = new Map<string, { u: Routed; took: number }>();
  const unanswered = new Set<string>();
  const times: number[] = [];
  let last = -Infinity;
  let calls = 0;
  let late = 0;
  // Which model gave each answer: brain falls back to the next one when a model's daily allowance runs out.
  const models: Record<string, number> = {};
  // A late answer is "none" every time that request is made, as it would be for the owner.
  const inTime = (a: { u: Routed; took: number }): Routed => (a.took > limitMs ? { kind: 'none' } : a.u);
  const ask: Ask = async (r) => {
    // The whole request: the same line after other lines is another question to the model.
    const key = JSON.stringify(r);
    const had = kept.get(key);
    if (had) return inTime(had);
    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = last + gapMs - performance.now();
      if (wait > 0) await sleep(wait);
      last = performance.now();
      const mark = logs.length;
      calls++;
      const u = await route(r as RouteReq, { url: '/api/understand', fetchImpl: inProcess, timeoutMs: 25_000 });
      // The pacing above is the exam's; only the model's own time is counted.
      const took = performance.now() - last;
      // Only a logged model answer counts: a throttled or failed call comes back as "none" and would look like a miss.
      if (logs.slice(mark).some((l) => / ok /.test(l)) || u.kind !== 'none') {
        const a = { u, took };
        kept.set(key, a);
        times.push(took);
        const by = logs.slice(mark).map((l) => l.match(/^model (\S+) ok /)?.[1]).find(Boolean) ?? 'unknown';
        models[by] = (models[by] ?? 0) + 1;
        if (took > limitMs) late++;
        return inTime(a);
      }
      await sleep(Math.min(15_000, gapMs * 5));
    }
    unanswered.add(r.text);
    return { kind: 'none' } as Routed;
  };
  return { ask, unanswered, calls: () => calls, times: () => times, late: () => late, models: () => models };
}
