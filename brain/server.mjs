// Dawadar's AI relay: one endpoint, no dependencies. It holds the model API key so the browser never sees it.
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

export function createHandler({ fetchImpl = globalThis.fetch, env = process.env, now = Date.now } = {}) {
  const key = env.LLM_API_KEY || '';
  // Groq's free plan (checked 30 Nov 2026) offers gpt-oss-120b, gpt-oss-20b and qwen3.8-27b; all three reason before answering.
  const model = env.LLM_MODEL || 'openai/gpt-oss-120b';
  const reasoning = model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : model.startsWith('qwen/') ? { reasoning_effort: 'none' } : {};
  // Thinking tokens count against the limit, so a reasoning model needs room or its answer is cut off.
  const maxTokens = 'reasoning_effort' in reasoning ? 600 : 80;
  const base = (env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  const seen = new Map();
  let all = [];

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
    if (method === 'GET' && (path === '/health' || path === '/api/health')) return json(200, { ok: true, ai: !!key, model });
    if (method !== 'POST' || path !== '/api/understand') return json(404, { error: 'not found' });
    let req;
    try { req = JSON.parse(body); } catch { return json(400, { error: 'bad json' }); }
    const text = typeof req?.text === 'string' ? req.text.trim() : '';
    if (!text || text.length > MAX_IN) return json(400, { error: 'text must be 1 to 300 characters' });
    if (limited(ip)) return json(429, { error: 'too many lines, wait a minute' });
    if (!key) return json(200, UNSURE);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model, temperature: 0, max_tokens: maxTokens, ...reasoning, response_format: { type: 'json_object' },
          messages: messages({ text, lang: req.lang === 'en' ? 'en' : 'hi', medicines: strings(req.medicines, 300, 80), customers: strings(req.customers, 100, 40) }),
        }),
        signal: ctl.signal,
      });
      if (!res.ok) return json(200, UNSURE);
      const data = await res.json();
      return json(200, check(data?.choices?.[0]?.message?.content ?? ''));
    } catch {
      return json(200, UNSURE);
    } finally {
      clearTimeout(timer);
    }
  };
}

// Started directly (not imported by tests): serve on $PORT.
if (import.meta.url === `file://${process.argv[1]}`) {
  const handle = createHandler();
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
