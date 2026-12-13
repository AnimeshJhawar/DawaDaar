// DawaDaar's brain: the AI step, speech to text and text to speech, with no dependencies. It holds every API key so the
// browser never sees one. Run: node brain/server.mjs   (env: LLM_API_KEY, SARVAM_API_KEY, BACKUP_*, PORT; all optional)
import http from 'node:http';
import { messages, routeMessages } from './prompt.mjs';

const UNSURE = { kind: 'unsure' };
const MAX_IN = 300;
const MAX_OUT = 120;
const PER_MINUTE = 20;
// The relay's address is public and visitor addresses can be forged, so all visitors together are capped too.
// Groq's free plan allows 30 requests a minute; staying under it keeps answers coming instead of errors.
const ALL_PER_MINUTE = 25;
const TIMEOUT_MS = 8000;
/** One model's share of that, when another model is left to ask. */
const TRY_MS = 3500;
const BACKUP_MS = 2500;
// A streamed clip is read to its end within this time (a reply piece is a few seconds of audio).
const STREAM_TIMEOUT_MS = 20_000;
// Speech runs two to three calls a turn (listen, maybe understand, speak), so it has its own, higher limit; the Sarvam
// credit is the real cap there.
const VOICE_PER_MINUTE = 40;
const VOICE_ALL_PER_MINUTE = 120;
const MAX_AUDIO = 2_000_000;
// The usage log: a phone posts its saved turns in batches; the relay only trims and stores them.
const LOG_PER_MINUTE = 30;
const LOG_ALL_PER_MINUTE = 300;
const LOG_MAX_TURNS = 50;
const LOG_TEXT = 1000;
const LOG_SHOP = 100;
const LOG_PHONE = /^[a-z0-9]{8,40}$/;
/** Shop backup: the most changes in one send, the longest text kept for each, and the largest body. */
const BACKUP_MAX_CHANGES = 200;
const BACKUP_TEXT = 300;
const BACKUP_BODY = 2_000_000;
const LOG_KINDS = new Set(['line', 'tap', 'voice']);
// Postgres text refuses NUL, so it is stripped before cutting; one such character would otherwise fail the whole batch.
const noNul = (v) => v.replace(/\u0000/g, '');
const short = (v, len) => (typeof v === 'string' ? noNul(v).slice(0, len) : '');
const shortOrNull = (v, len) => (typeof v === 'string' && noNul(v) ? noNul(v).slice(0, len) : null);
// A turn's time must be a real date: after 1 Jan 2020 and at most a day ahead of now (a phone clock may run a little fast).
const LOG_EARLIEST = Date.UTC(2020, 0, 1);
const LOG_AHEAD_MS = 86_400_000;
/** One turn from a phone, or null when it is not usable (no id, no time, unknown kind). */
function cleanTurn(t, nowMs) {
  if (!t || typeof t !== 'object') return null;
  if (typeof t.at !== 'number' || !Number.isFinite(t.at) || t.at < LOG_EARLIEST || t.at > nowMs + LOG_AHEAD_MS) return null;
  const id = short(t.id, 100);
  if (!id || !LOG_KINDS.has(t.kind)) return null;
  return {
    id, at: t.at, lang: t.lang === 'en' ? 'en' : 'hi', kind: t.kind,
    said: short(t.said, LOG_TEXT), reply: short(t.reply, LOG_TEXT), via: shortOrNull(t.via, 100), intent: shortOrNull(t.intent, 100),
    saved: t.saved === true, asked: t.asked === true,
  };
}
const MAX_SPEAK = 600;
const SARVAM = 'https://api.sarvam.ai';
const ARABIC_SCRIPT = /[\u0600-\u06ff]/;
// One budget for a whole turn of speech to text, under the app's 12 s and nginx's 15 s.
const STT_BUDGET_MS = 9000;
const SARVAM_STT_MS = 6000;
const AUDIO_TYPES = /^(audio\/|video\/webm$|application\/octet-stream$)/;
/** An abort signal on an ordinary timer (so tests can run it on a fake clock). */
function timeout(ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), Math.max(0, ms));
  t.unref?.();
  return c.signal;
}
// Whisper writes mixed speech the way its hint is written: English words in English letters, Hindi in Devanagari.
const MIXED_HINT = 'Dolo 650 के two strips bill में add करो। Sharma ji का 200 udhaar लिख दो। Stock कितना है?';

/** A daily ceiling of paid calls per shop (visitor): past it the free path takes over (the browser's own voice and
 *  ears, or a question back instead of the AI), so one shop's cost a day can never pass a known number. */
export const VOICE_PER_DAY = 200;
export const AI_PER_DAY = 150;
/** Usage log: rows (turns, not requests) a day, per phone id and for every phone together. */
export const LOG_ROWS_PER_PHONE_DAY = 2000;
export const LOG_ROWS_ALL_DAY = 50000;
function makeDailyCap(now, perDay) {
  let day = -1;
  const used = new Map();
  return {
    full(ip) { return this.wouldPass(ip, 0); },
    /** True when spending n more would go over the day's ceiling (n = 0: the ceiling is already reached). */
    wouldPass(ip, n) {
      const d = Math.floor(now() / 86_400_000);
      if (d !== day) { day = d; used.clear(); }
      return n === 0 ? (used.get(ip) || 0) >= perDay : (used.get(ip) || 0) + n > perDay;
    },
    spend(ip, n = 1) { this.wouldPass(ip, 0); used.set(ip, (used.get(ip) || 0) + n); while (used.size > 20_000) used.delete(used.keys().next().value); },
  };
}

/** Requests per visitor and for all visitors together, in the last minute. */
function makeLimiter(now, perVisitor, all) {
  const seen = new Map();
  let every = [];
  return (ip) => {
    const t = now();
    every = every.filter((x) => t - x < 60_000);
    if (every.length >= all) return true;
    const recent = (seen.get(ip) || []).filter((x) => t - x < 60_000);
    if (recent.length >= perVisitor) { seen.set(ip, recent); return true; }
    recent.push(t);
    every.push(t);
    seen.delete(ip);
    seen.set(ip, recent); // re-inserted, so the Map stays ordered from least to most recently seen
    while (seen.size > 5000) seen.delete(seen.keys().next().value); // forget the oldest visitors, not everyone
    return false;
  };
}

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

const DETAIL_TEXT = new Set(['medicine', 'customer', 'screen', 'payment']);
const DETAIL_NUM = new Set(['qty', 'amount']);
// Details with a closed set of values: anything else is dropped.
const DETAIL_ONE_OF = { unit: new Set(['strip', 'tablet', 'piece']), period: new Set(['today', 'yesterday', 'week', 'month']) };
function checkDetails(given, rich) {
  const details = {};
  for (const [k, v] of Object.entries(given && typeof given === 'object' ? given : {})) {
    if (DETAIL_TEXT.has(k) && typeof v === 'string' && v.trim() && v.length <= 60) details[k] = v.trim();
    if (DETAIL_NUM.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100000) details[k] = v;
    if (rich && Object.hasOwn(DETAIL_ONE_OF, k) && DETAIL_ONE_OF[k].has(v)) details[k] = v;
  }
  return details;
}
/** Checks a route answer: only actions the app listed, details that are short text or sane numbers. */
/** rich: the app sent a context, so it also knows a unit, a period and several actions (an older app does not). */
export function checkRoute(content, ids, rich = false) {
  try {
    const o = JSON.parse(content);
    if (o?.action === 'not_shop') return { kind: 'not_shop' };
    if (Array.isArray(o?.choices)) {
      const actions = [...new Set(o.choices.filter((x) => typeof x === 'string' && ids.has(x)))].slice(0, 3);
      return actions.length >= 2 ? { kind: 'choices', actions } : actions.length === 1 ? { kind: 'action', action: actions[0], details: {}, sure: false } : { kind: 'none' };
    }
    // Two or three things asked for in one line, in the order said.
    if (rich && Array.isArray(o?.actions)) {
      const list = o.actions.filter((x) => typeof x?.action === 'string' && ids.has(x.action)).slice(0, 3).map((x) => ({ action: x.action, details: checkDetails(x.details, rich) }));
      return list.length >= 2 ? { kind: 'actions', list } : list.length === 1 ? { kind: 'action', ...list[0], sure: true } : { kind: 'none' };
    }
    if (typeof o?.action !== 'string' || !ids.has(o.action)) return { kind: 'none' };
    return { kind: 'action', action: o.action, details: checkDetails(o.details, rich), sure: o.sure !== false };
  } catch { return { kind: 'none' }; }
}

export function createHandler({ fetchImpl = globalThis.fetch, env = process.env, now = Date.now, log = () => {}, saveTurns, saveBackup } = {}) {
  const key = env.LLM_API_KEY || '';
  // Groq's free plan offers gpt-oss-120b, gpt-oss-20b and qwen3.8-27b; all three reason before answering.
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
  const limited = makeLimiter(now, PER_MINUTE, ALL_PER_MINUTE);
  const voiceLimited = makeLimiter(now, VOICE_PER_MINUTE, VOICE_ALL_PER_MINUTE);
  const logLimited = makeLimiter(now, LOG_PER_MINUTE, LOG_ALL_PER_MINUTE);
  const backupLimited = makeLimiter(now, LOG_PER_MINUTE, LOG_ALL_PER_MINUTE);
  const voicePerDay = Number(env.VOICE_PER_DAY) > 0 ? Number(env.VOICE_PER_DAY) : VOICE_PER_DAY;
  const aiPerDay = Number(env.AI_PER_DAY) > 0 ? Number(env.AI_PER_DAY) : AI_PER_DAY;
  const logRowsPerPhone = Number(env.LOG_ROWS_PER_DAY) > 0 ? Number(env.LOG_ROWS_PER_DAY) : LOG_ROWS_PER_PHONE_DAY;
  const logRowsAll = Number(env.LOG_ROWS_ALL_PER_DAY) > 0 ? Number(env.LOG_ROWS_ALL_PER_DAY) : LOG_ROWS_ALL_DAY;
  const logPhoneToday = makeDailyCap(now, logRowsPerPhone);
  const logAllToday = makeDailyCap(now, logRowsAll);
  const voiceToday = makeDailyCap(now, voicePerDay);
  const aiToday = makeDailyCap(now, aiPerDay);
  const sarvamKey = env.SARVAM_API_KEY || '';
  const voices = new Map();
  // Answers to identical lines (same words, language and shop names) are kept 30 minutes: a rehearsed demo costs the
  // free quota once. Only real answers are kept, never an "unsure" from a failure.
  const answers = new Map();
  const ANSWER_MS = 30 * 60_000;

  /** Speech to text: Sarvam Saaras (codemix keeps English words in English), then Groq Whisper, else 503 (the browser listens). */
  async function transcribe(raw, query, type, ip, termsHeader) {
    if (!raw || !raw.length) return json(400, { error: 'no audio' });
    if (raw.length > MAX_AUDIO) return json(413, { error: 'audio over 2 MB' });
    if (!AUDIO_TYPES.test(String(type || 'audio/webm').split(';')[0].trim())) return json(415, { error: 'not audio' });
    if (voiceLimited(ip)) return json(429, { error: 'too many lines, wait a minute' });
    if (voiceToday.full(ip)) return json(503, { error: 'daily voice ceiling reached' });
    voiceToday.spend(ip);
    const deadline = now() + STT_BUDGET_MS;
    let listed = '';
    try { listed = decodeURIComponent(termsHeader || ''); } catch { listed = ''; }
    const terms = (listed || new URLSearchParams(query || '').get('terms') || '').split(',')
      .map((x) => x.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40)).filter(Boolean).slice(0, 50);
    // "audio/webm;codecs=opus" (what Chrome records) is refused by Sarvam; the bare type is accepted.
    type = String(type || 'audio/webm').split(';')[0].trim();
    const blob = new Blob([raw], { type });
    const file = /mp4|m4a|aac/.test(type) ? 'audio.mp4' : /wav/.test(type) ? 'audio.wav' : /ogg/.test(type) ? 'audio.ogg' : 'audio.webm';
    if (sarvamKey) {
      // A Hindi shop is heard as Hindi (codemix still keeps English words): left to guess, Saaras sometimes wrote Urdu
      // script ("نقد" for नकद). An English shop keeps auto-detect, so Hindi said there is still heard.
      const hindi = new URLSearchParams(query || '').get('lang') === 'hi';
      const sarvam = async (language) => {
        const t0 = now();
        const form = new FormData();
        form.append('file', blob, file);
        form.append('model', 'saaras:v4');
        form.append('mode', 'codemix');
        form.append('language_code', language);
        if (terms.length) form.append('keyterms', JSON.stringify(terms));
        const res = await fetchImpl(`${SARVAM}/speech-to-text`, { method: 'POST', headers: { 'api-subscription-key': sarvamKey }, body: form, signal: timeout(Math.min(SARVAM_STT_MS, deadline - now())) });
        log(`stt sarvam ${res.status} ${now() - t0}ms`);
        if (!res.ok) return null;
        const d = await res.json();
        return typeof d?.transcript === 'string' ? d.transcript.trim() : null;
      };
      try {
        let text = await sarvam(hindi ? 'hi-IN' : 'unknown');
        // An English-screen call that came back in Urdu script is asked again in Hindi (a Hindi call already was).
        if (!hindi && text && ARABIC_SCRIPT.test(text) && deadline - now() > 1500) text = await sarvam('hi-IN');
        if (text !== null) return json(200, { text, engine: 'sarvam' });
      } catch (e) { log(`stt sarvam error ${e?.name ?? 'unknown'}`); }
    }
    if (key && deadline - now() > 500) {
      const whisper = async (language) => {
        const form = new FormData();
        form.append('file', blob, file);
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'json');
        form.append('temperature', '0');
        form.append('prompt', `${MIXED_HINT} ${terms.slice(0, 30).join(', ')}`.slice(0, 600));
        if (language) form.append('language', language);
        const res = await fetchImpl(`${base}/audio/transcriptions`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal: timeout(deadline - now()) });
        log(`stt whisper ${res.status}`);
        if (!res.ok) return null;
        const d = await res.json();
        return typeof d?.text === 'string' ? d.text.trim() : null;
      };
      try {
        let text = await whisper();
        // Whisper can write Hindi in Urdu script; asked again as Hindi it writes Devanagari.
        if (text && ARABIC_SCRIPT.test(text) && deadline - now() > 1500) text = await whisper('hi');
        if (text !== null) return json(200, { text, engine: 'whisper' });
      } catch (e) { log(`stt whisper error ${e?.name ?? 'unknown'}`); }
    }
    return json(503, { error: 'no speech engine' });
  }

  const audioOut = (buf) => ({ status: 200, headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' }, body: buf });
  /** Text to speech with Sarvam Bulbul in one male voice for both languages (shubh, Bulbul's default); the same
   *  line again comes from memory. 503 means the browser speaks instead. */
  async function speak(body, ip) {
    let req;
    try { req = JSON.parse(body); } catch { return json(400, { error: 'bad json' }); }
    const text = typeof req?.text === 'string' ? req.text.trim() : '';
    if (!text || text.length > MAX_SPEAK) return json(400, { error: 'text must be 1 to 600 characters' });
    if (!sarvamKey) return json(503, { error: 'no voice' });
    const lang = req.lang === 'en' ? 'en' : 'hi';
    const cacheKey = `${lang}|${text}`;
    const kept = voices.get(cacheKey);
    if (kept) return audioOut(kept);
    if (voiceLimited(ip)) return json(429, { error: 'too many lines, wait a minute' });
    if (voiceToday.full(ip)) return json(503, { error: 'daily voice ceiling reached' });
    voiceToday.spend(ip);
    const voice = { model: 'bulbul:v3', speaker: (lang === 'hi' ? env.SARVAM_SPEAKER_HI : env.SARVAM_SPEAKER_EN) || 'shubh', pace: 1.0, output_audio_codec: 'mp3' };
    const keep = (buf) => { voices.set(cacheKey, buf); while (voices.size > 200) voices.delete(voices.keys().next().value); };
    // Streamed: the audio is passed on as Sarvam makes it, so playback starts before the clip is finished.
    if (req.stream === true) {
      try {
        const res = await fetchImpl(`${SARVAM}/text-to-speech/stream`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'api-subscription-key': sarvamKey },
          body: JSON.stringify({ text, language_code: lang === 'hi' ? 'hi-IN' : 'en-IN', ...voice }),
          signal: AbortSignal.timeout(STREAM_TIMEOUT_MS),
        });
        log(`tts sarvam stream ${res.status}`);
        if (res.ok && res.body) {
          async function* relay() {
            const parts = [];
            for await (const c of res.body) { parts.push(Buffer.from(c)); yield c; }
            const buf = Buffer.concat(parts);
            if (buf.length) keep(buf);
          }
          return { status: 200, headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' }, body: relay(), stream: true };
        }
      } catch (e) { log(`tts sarvam stream error ${e?.name ?? 'unknown'}`); }
    }
    try {
      const res = await fetchImpl(`${SARVAM}/text-to-speech`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'api-subscription-key': sarvamKey },
        body: JSON.stringify({ text, target_language_code: lang === 'hi' ? 'hi-IN' : 'en-IN', ...voice }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      log(`tts sarvam ${res.status}`);
      if (res.ok) {
        const d = await res.json();
        const b64 = d?.audios?.[0];
        if (typeof b64 === 'string' && b64) {
          const buf = Buffer.from(b64, 'base64');
          keep(buf);
          return audioOut(buf);
        }
      }
    } catch (e) { log(`tts sarvam error ${e?.name ?? 'unknown'}`); }
    return json(502, { error: 'voice failed' });
  }

  /** Usage log: checks a batch of turns from a phone and hands the good ones to the store. Never logs any text. */
  async function logTurns(body, ip) {
    if (typeof saveTurns !== 'function' || env.LOG_TURNS === 'off') return json(503, { error: 'log off' });
    if (logLimited(ip)) return json(429, { error: 'slow down' });
    let req;
    try { req = JSON.parse(body); } catch { return json(400, { error: 'bad json' }); }
    if (typeof req?.phone !== 'string' || !LOG_PHONE.test(req.phone)) return json(400, { error: 'bad phone id' });
    if (!Array.isArray(req.turns) || req.turns.length > LOG_MAX_TURNS) return json(400, { error: 'turns must be a list of up to 50' });
    const shop = short(req.shop, LOG_SHOP);
    const version = short(req.version, 40);
    const rows = req.turns.map((t) => cleanTurn(t, now())).filter(Boolean).map((t) => ({ ...t, phone: req.phone, shop, version }));
    if (rows.length === 0) return { status: 204, headers: { 'cache-control': 'no-store' }, body: '' };
    if (logPhoneToday.wouldPass(req.phone, rows.length) || logAllToday.wouldPass('all', rows.length)) return json(429, { error: 'daily log ceiling reached' });
    try {
      await saveTurns(rows);
    } catch (e) {
      log(`turns save failed ${rows.length} ${e?.code ?? e?.name ?? 'unknown'}`);
      return json(502, { error: 'save failed' });
    }
    logPhoneToday.spend(req.phone, rows.length);
    logAllToday.spend('all', rows.length);
    log(`turns saved ${rows.length}`);
    return { status: 204, headers: { 'cache-control': 'no-store' }, body: '' };
  }

  /** Shop backup: a phone's waiting changes and a copy of its shop. Kept only when a database is set. */
  async function backupShop(body, ip) {
    if (typeof saveBackup !== 'function' || env.BACKUP === 'off') return json(503, { error: 'backup off' });
    if (backupLimited(ip)) return json(429, { error: 'slow down' });
    let req;
    try { req = JSON.parse(body); } catch { return json(400, { error: 'bad json' }); }
    if (typeof req?.phone !== 'string' || !LOG_PHONE.test(req.phone)) return json(400, { error: 'bad phone id' });
    if (!Array.isArray(req.changes) || req.changes.length > BACKUP_MAX_CHANGES) return json(400, { error: `changes must be a list of up to ${BACKUP_MAX_CHANGES}` });
    if (!req.state || typeof req.state !== 'object' || Array.isArray(req.state)) return json(400, { error: 'state must be an object' });
    const changes = req.changes
      .filter((c) => c && typeof c.id === 'string' && c.id && Number.isFinite(c.at))
      .map((c) => ({ id: short(c.id, 40), at: c.at, textHi: short(c.textHi, BACKUP_TEXT), textEn: short(c.textEn, BACKUP_TEXT) }));
    try {
      await saveBackup({ phone: req.phone, shop: short(req.shop, LOG_SHOP), changes, state: req.state });
    } catch (e) {
      log(`backup save failed ${e?.code ?? e?.name ?? 'unknown'}`);
      return json(502, { error: 'save failed' });
    }
    log(`backup saved ${changes.length}`);
    return { status: 204, headers: { 'cache-control': 'no-store' }, body: '' };
  }

  return async function handle({ method, path, ip, body, raw, query = '', type = '', terms = '' }) {
    if (method === 'GET' && (path === '/health' || path === '/api/health')) {
      return json(200, { ok: true, ai: !!key, model, backup, ...(backup ? { backupModels } : {}), stt: sarvamKey ? 'sarvam' : key ? 'whisper' : null, tts: !!sarvamKey, voicePerDay, aiPerDay });
    }
    if (method === 'POST' && path === '/api/transcribe') return transcribe(raw, query, type, ip, terms);
    if (method === 'POST' && path === '/api/speak') return speak(body, ip);
    if (method === 'POST' && path === '/api/log') return logTurns(body, ip);
    if (method === 'POST' && path === '/api/backup') return backupShop(body, ip);
    if (method !== 'POST' || path !== '/api/understand') return json(404, { error: 'not found' });
    let req;
    try { req = JSON.parse(body); } catch { return json(400, { error: 'bad json' }); }
    const text = typeof req?.text === 'string' ? req.text.trim() : '';
    if (!text || text.length > MAX_IN) return json(400, { error: 'text must be 1 to 300 characters' });
    if (!key) return json(200, req.mode === 'route' ? { kind: 'none' } : UNSURE);
    const lang = req.lang === 'en' ? 'en' : 'hi';
    // Route mode: the app's action list (one short line each) and what was just discussed, never the shop's lists.
    const routing = req.mode === 'route';
    const actionLines = strings(req.actions, 30, 140);
    const ids = new Set(actionLines.map((l) => l.split(':')[0].trim()).filter(Boolean));
    const memory = { medicine: strings([req.memory?.medicine], 1, 60)[0], customer: strings([req.memory?.customer], 1, 60)[0] };
    // A newer app also sends the conversation's context: the names being talked about and the owner's last lines.
    const c = routing && req.context && typeof req.context === 'object' && !Array.isArray(req.context) ? req.context : null;
    // The lines said last are the ones that matter.
    const context = c ? { medicines: strings(c.medicines, 3, 60), customer: strings([c.customer], 1, 60)[0], said: strings(Array.isArray(c.said) ? c.said.slice(-3) : [], 3, MAX_IN) } : undefined;
    const cacheKey = routing ? JSON.stringify(['route', text.toLowerCase(), lang, actionLines, memory, ...(context ? [context] : [])]) : JSON.stringify([text.toLowerCase(), lang, strings(req.medicines, 300, 80), strings(req.customers, 100, 40)]);
    const none = routing ? { kind: 'none' } : UNSURE;
    const kept = answers.get(cacheKey);
    if (kept && now() - kept.at < ANSWER_MS) return json(200, kept.out);
    // Only a call that will reach the model counts against the minute: a repeat answered from memory costs nothing.
    if (limited(ip)) return json(429, { error: 'too many lines, wait a minute' });
    answers.delete(cacheKey);
    while (answers.size > 500) answers.delete(answers.keys().next().value);
    if (aiToday.full(ip)) return json(200, none);
    aiToday.spend(ip);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const msgs = routing ? routeMessages({ text, lang, memory, actions: actionLines, context }) : messages({ text, lang, medicines: strings(req.medicines, 300, 80), customers: strings(req.customers, 100, 40) });
      let skip = '';
      const started = now();
      for (const [n, a] of attempts.entries()) {
        if (a.provider === skip) continue;
        const m = a.model;
        // Each model gets a share of the time, so a hung one leaves time for the next (the backup above all).
        const left = TIMEOUT_MS - (now() - started);
        // A backup still to ask keeps 2.5 s for itself.
        const backupLeft = attempts.slice(n + 1).some((x) => x.provider !== a.provider);
        const share = n === attempts.length - 1 ? left : Math.min(left - (backupLeft && a.provider === attempts[0].provider ? BACKUP_MS : 0), TRY_MS);
        if (share <= 0) continue;
        const one = new AbortController();
        const stop = setTimeout(() => one.abort(), Math.max(0, share));
        const onAll = () => one.abort();
        ctl.signal.addEventListener('abort', onAll);
        let res;
        try {
          res = await fetchImpl(`${a.base}/chat/completions`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${a.key}` },
            body: JSON.stringify({ ...settings(m, a.base), temperature: 0, response_format: { type: 'json_object' }, messages: msgs }),
            signal: one.signal,
          });
        } catch (e) {
          if (ctl.signal.aborted) throw e; // out of time: give up
          log(`model ${m} ${one.signal.aborted ? 'too slow' : 'unreachable'}, trying the next`);
          continue;
        }
        // The time limits stay on while the answer's body is read: headers sent and then nothing must not hang.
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
        const data = await res.json().catch(() => null);
        const content = data?.choices?.[0]?.message?.content ?? '';
        // Prose or a refusal instead of JSON: the next model may do what was asked.
        let parsed = true;
        try { JSON.parse(content); } catch { parsed = false; }
        clearTimeout(stop);
        ctl.signal.removeEventListener('abort', onAll);
        if (!parsed) { log(`model ${m} answered in prose, trying the next`); continue; }
        const out = routing ? checkRoute(content, ids, !!context) : check(content);
        log(`model ${m} ok ${out.kind} tokens ${data?.usage?.prompt_tokens ?? '?'}+${data?.usage?.completion_tokens ?? '?'} left today ${res.headers.get('x-ratelimit-remaining-requests') ?? '?'}`);
        if (out.kind !== 'unsure' && out.kind !== 'none') answers.set(cacheKey, { at: now(), out });
        return json(200, out);
      }
      return json(200, none);
    } catch (e) {
      log(`model error ${e?.name ?? 'unknown'}`);
      return json(200, none);
    } finally {
      clearTimeout(timer);
    }
  };
}

// Started directly (not imported by tests): serve on $PORT.
if (import.meta.url === `file://${process.argv[1]}`) {
  // Turns are kept only when a database is set; the store loads then, so the relay still starts without one.
  const saveTurns = process.env.DATABASE_URL ? (await import('./turns.mjs')).createTurnStore(process.env.DATABASE_URL, (m) => console.log(m)).save : undefined;
  const saveBackup = process.env.DATABASE_URL ? (await import('./backups.mjs')).createBackupStore(process.env.DATABASE_URL, (m) => console.log(m)).save : undefined;
  const handle = createHandler({ log: (m) => console.log(m), saveTurns, saveBackup });
  const port = Number(process.env.PORT || 8080);
  http.createServer((req, res) => {
    const [path, query = ''] = (req.url || '/').split('?');
    // Audio for speech to text can be up to 2 MB; everything else is a short JSON line.
    const limit = path === '/api/transcribe' ? MAX_AUDIO + 1 : path === '/api/log' ? 512_000 : path === '/api/backup' ? BACKUP_BODY : 64_000;
    const chunks = [];
    let size = 0;
    req.setTimeout(15_000, () => req.destroy());
    let tooBig = false;
    req.on('data', (c) => {
      size += c.length;
      // Answered with 413 (not a dropped connection, which nginx would report as 502).
      if (size > limit && !tooBig) { tooBig = true; res.writeHead(413, { 'content-type': 'application/json' }); res.end('{"error":"too large"}'); req.destroy(); return; }
      if (!tooBig) chunks.push(c);
    });
    req.on('end', async () => {
      if (tooBig) return;
      const raw = Buffer.concat(chunks);
      // Decoded once, whole: a Hindi character split across two chunks stays intact.
      const body = raw.toString('utf8');
      // Behind Netlify's proxy the visitor's address is in x-nf-client-connection-ip; behind others, x-forwarded-for.
      const ip = String(req.headers['x-nf-client-connection-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const out = await handle({ method: req.method || 'GET', path, ip, body, raw, query, type: String(req.headers['content-type'] || ''), terms: String(req.headers['x-terms'] || '') });
      res.writeHead(out.status, out.headers);
      if (!out.stream) { res.end(out.body); return; }
      try { for await (const c of out.body) res.write(c); } catch { /* Sarvam stopped mid-clip: end what was sent */ }
      res.end();
    });
  }).listen(port, () => console.log(`dawadar brain on :${port}, ai ${process.env.LLM_API_KEY ? 'on' : 'off'}, voice ${process.env.SARVAM_API_KEY ? 'sarvam' : 'off'}`));
}
