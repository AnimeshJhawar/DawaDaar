// DawaDaar's AI relay: one endpoint, no dependencies. It holds the model API key so the browser never sees it.
// Run: node brain/server.mjs   (env: LLM_API_KEY, LLM_MODEL, LLM_BASE_URL, PORT)
import http from 'node:http';
import { messages } from './prompt.mjs';

const UNSURE = { kind: 'unsure' };
const MAX_IN = 300;
const MAX_OUT = 120;
const PER_MINUTE = 20;
// The relay's address is public and visitor addresses can be forged, so all visitors together are capped too.
// Groq's free plan allows 30 requests a minute; staying under it keeps answers coming instead of errors.
const ALL_PER_MINUTE = 25;
const TIMEOUT_MS = 8000;

const json = (status, obj) => ({ status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify(obj) });
const strings = (v, max, len) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, max).map((x) => x.slice(0, len)) : []);

/** Checks the model's answer: only the three known shapes get through. */
function check(content) {
  try {
    const o = JSON.parse(content);
    if (o?.kind === 'not_shop') return { kind: 'not_shop' };
    if (o?.kind === 'command' && typeof o.text === 'string' && o.text.trim() && o.text.trim().length <= MAX_OUT) return { kind: 'command', text: o.text.trim() };
  } catch { /* fall through */ }
  return UNSURE;
}

export function createHandler({ fetchImpl = globalThis.fetch, env = process.env, now = Date.now, log = () => {} } = {}) {
  const key = env.LLM_API_KEY || '';
  // Groq's free plan (checked on its rate-limits page, 29 Nov 2026) offers gpt-oss-120b, gpt-oss-20b and qwen3.8-27b; all three reason before answering.
  const base = (env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  const model = env.LLM_MODEL || 'openai/gpt-oss-120b';
  // Groq limits each model separately, so when the default is throttled (429) the next free model answers instead.
  const models = env.LLM_MODEL ? [model] : [model, 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
  // A second provider (any OpenAI-compatible API, e.g. Google Gemini's free tier) answers when every model above fails.
  const backupKey = env.BACKUP_API_KEY || '';
  // BACKUP_MODEL may list several models, comma separated (e.g. OpenRouter free models), tried in that order.
  const backupBase = (env.BACKUP_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, '');
  const backupModels = backupKey ? String(env.BACKUP_MODEL || 'gemini-2.5-flash-lite').split(',').map((s) => s.trim()).filter(Boolean) : [];
  const backup = backupModels.length > 0;
  const attempts = [
    ...models.map((m) => ({ provider: 'main', base, key, model: m })),
    ...backupModels.map((m) => ({ provider: 'backup', base: backupBase, key: backupKey, model: m })),
  ];
  const settings = (m, url) => {
    const reasoning = m.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : m.startsWith('qwen/') ? { reasoning_effort: 'none' }
      : m.startsWith('gemini-2.5') ? { reasoning_effort: 'none' } : m.startsWith('gemini') ? { reasoning_effort: 'minimal' } : {};
    // Thinking tokens count against the limit, so a reasoning model needs room or its answer is cut off.
    // OpenRouter's free Nemotron and Gemma can think before the JSON, so they get the same room.
    const room = 'reasoning_effort' in reasoning || url.includes('openrouter.ai');
    return { model: m, max_tokens: room ? 600 : 200, ...reasoning };
  };
  const seen = new Map();
  let all = [];
  // Answers to identical lines (same words, language and shop names) are kept 30 minutes: a rehearsed demo costs the
  // free quota once. Only real answers are kept, never an "unsure" from a failure.
  const answers = new Map();
  const ANSWER_MS = 30 * 60_000;

  function limited(ip) {
    const t = now();
    all = all.filter((x) => t - x < 60_000);
    if (all.length >= ALL_PER_MINUTE) return true;
    const recent = (seen.get(ip) || []).filter((x) => t - x < 60_000);
    if (recent.length >= PER_MINUTE) { seen.set(ip, recent); return true; }
    recent.push(t);
    all.push(t);
    seen.delete(ip);
    seen.set(ip, recent); // re-inserted, so the Map stays ordered from least to most recently seen
    while (seen.size > 5000) seen.delete(seen.keys().next().value); // forget the oldest visitors, not everyone
    return false;
  }

  return async function handle({ method, path, ip, body }) {
    if (method === 'GET' && (path === '/health' || path === '/api/health')) return json(200, { ok: true, ai: !!key, model, backup, ...(backup ? { backupModels } : {}) });
    if (method !== 'POST' || path !== '/api/understand') return json(404, { error: 'not found' });
    let req;
    try { req = JSON.parse(body); } catch { return json(400, { error: 'bad json' }); }
    const text = typeof req?.text === 'string' ? req.text.trim() : '';
    if (!text || text.length > MAX_IN) return json(400, { error: 'text must be 1 to 300 characters' });
    if (limited(ip)) return json(429, { error: 'too many lines, wait a minute' });
    if (!key) return json(200, UNSURE);
    const lang = req.lang === 'en' ? 'en' : 'hi';
    const cacheKey = JSON.stringify([text.toLowerCase(), lang, strings(req.medicines, 300, 80), strings(req.customers, 100, 40)]);
    const kept = answers.get(cacheKey);
    if (kept && now() - kept.at < ANSWER_MS) return json(200, kept.out);
    answers.delete(cacheKey);
    while (answers.size > 500) answers.delete(answers.keys().next().value);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const msgs = messages({ text, lang, medicines: strings(req.medicines, 300, 80), customers: strings(req.customers, 100, 40) });
      let skip = '';
      for (const a of attempts) {
        if (a.provider === skip) continue;
        const m = a.model;
        let res;
        try {
          res = await fetchImpl(`${a.base}/chat/completions`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${a.key}` },
            body: JSON.stringify({ ...settings(m, a.base), temperature: 0, response_format: { type: 'json_object' }, messages: msgs }),
            signal: ctl.signal,
          });
        } catch (e) {
          if (ctl.signal.aborted) throw e; // out of time: give up
          log(`model ${m} unreachable, trying the next`);
          continue;
        }
        // Throttled (429) or the provider's own failure (5xx): the next model or provider may answer.
        // A model that is gone (404, e.g. dropped from a free list) is skipped too.
        if (res.status === 429 || res.status === 404 || res.status >= 500) { log(`model ${m} ${res.status}, trying the next`); continue; }
        if (!res.ok) {
          // Only the status and the provider's error code: its message can echo the line or customer names.
          const err = await res.json().catch(() => null);
          log(`model ${m} ${res.status} ${String(err?.error?.code ?? err?.error?.type ?? '').replace(/[^a-z_0-9]/gi, '').slice(0, 40)}`);
          // A bad request is wrong for this provider's API, so its other models are not asked; another provider may still answer.
          skip = a.provider;
          continue;
        }
        const data = await res.json();
        const out = check(data?.choices?.[0]?.message?.content ?? '');
        log(`model ${m} ok ${out.kind} tokens ${data?.usage?.prompt_tokens ?? '?'}+${data?.usage?.completion_tokens ?? '?'} left today ${res.headers.get('x-ratelimit-remaining-requests') ?? '?'}`);
        if (out.kind !== 'unsure') answers.set(cacheKey, { at: now(), out });
        return json(200, out);
      }
      return json(200, UNSURE);
    } catch (e) {
      log(`model error ${e?.name ?? 'unknown'}`);
      return json(200, UNSURE);
    } finally {
      clearTimeout(timer);
    }
  };
}

// Started directly (not imported by tests): serve on $PORT.
if (import.meta.url === `file://${process.argv[1]}`) {
  const handle = createHandler({ log: (m) => console.log(m) });
  const port = Number(process.env.PORT || 8080);
  http.createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8'); // keeps a Hindi character whole even when it is split across two chunks
    req.setTimeout(10_000, () => req.destroy());
    req.on('data', (c) => { body += c; if (Buffer.byteLength(body) > 64_000) req.destroy(); });
    req.on('end', async () => {
      // Behind Netlify's proxy the visitor's address is in x-nf-client-connection-ip; behind others, x-forwarded-for.
      const ip = String(req.headers['x-nf-client-connection-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const out = await handle({ method: req.method || 'GET', path: (req.url || '/').split('?')[0], ip, body });
      res.writeHead(out.status, out.headers);
      res.end(out.body);
    });
  }).listen(port, () => console.log(`dawadar brain on :${port}, ai ${process.env.LLM_API_KEY ? 'on' : 'off'}`));
}
