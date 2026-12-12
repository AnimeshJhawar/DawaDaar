// A stand-in for the AI model, for measuring with no key: the relay's own handler runs in this process, and where it
// would call the model, the answer comes from a file written beforehand by someone who saw only the request. A
// request with no answer yet is written down and answered "none". It measures the pipeline around the model, not the
// model the shop will run.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { route, type RouteReq, type Routed } from '../../src/voice/brain';
import type { Ask } from './judge';

export type Needed = { key: string; system: string; user: string };

export async function makeStandIn(answersFile: string): Promise<{ ask: Ask; needed: Needed[]; calls: () => number; unanswered: () => number }> {
  const answers: Record<string, string> = fs.existsSync(answersFile) ? JSON.parse(fs.readFileSync(answersFile, 'utf8')) : {};
  const needed = new Map<string, Needed>();
  const { createHandler } = await import('../../brain/server.mjs');
  let calls = 0;
  let missing = 0;
  // Each request is ten seconds after the last on the relay's clock, so its per-minute limits never apply here. The
  // clock stands still within a request, so the relay's time limits (measured on it) do not run out.
  let clock = 0;
  const model = (async (_url: unknown, init?: RequestInit) => {
    const msgs = JSON.parse(String(init?.body)).messages as { role: string; content: string }[];
    const key = createHash('sha1').update(msgs.map((m) => m.content).join('\n')).digest('hex').slice(0, 16);
    const content = answers[key];
    if (content === undefined) { missing++; needed.set(key, { key, system: msgs[0].content, user: msgs[1].content }); }
    return new Response(JSON.stringify({ choices: [{ message: { content: content ?? '{"action":"none"}' } }] }), { status: 200 });
  }) as typeof fetch;
  const handler = createHandler({ env: { LLM_API_KEY: 'stand-in', LLM_MODEL: 'stand-in', AI_PER_DAY: '1000000' }, now: () => clock, fetchImpl: model });
  const relay = (async (_url: unknown, init?: RequestInit) => {
    clock += 10_000;
    const out = await handler({ method: 'POST', path: '/api/understand', ip: 'exam', body: String(init?.body ?? '') });
    return new Response(out.body, { status: out.status, headers: out.headers });
  }) as typeof fetch;
  const ask: Ask = async (r) => { calls++; return route(r as RouteReq, { url: '/api/understand', fetchImpl: relay, timeoutMs: 25_000 }) as Promise<Routed>; };
  return { ask, get needed() { return [...needed.values()]; }, calls: () => calls, unanswered: () => missing };
}
