import type { Lang } from '../domain/types';

/** What the AI made of a line the rules could not parse. It never acts: a command still needs the owner's "yes". */
export type Understood = { kind: 'command'; text: string } | { kind: 'not_shop' } | { kind: 'unsure' };
export type UnderstandReq = { text: string; lang: Lang; medicines: string[]; customers: string[] };

const UNSURE: Understood = { kind: 'unsure' };

/** Asks the relay. Any failure (offline, slow, no key, odd answer) is "unsure", so the app falls back to the rules' reply. */
export async function understand(req: UnderstandReq, opts: { url?: string; timeoutMs?: number; fetchImpl?: typeof fetch } = {}): Promise<Understood> {
  const { url = '/api/understand', timeoutMs = 9000, fetchImpl = globalThis.fetch } = opts;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return UNSURE;
  if (!fetchImpl) return UNSURE;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Understood>((resolve) => { timer = setTimeout(() => { ctl?.abort(); resolve(UNSURE); }, timeoutMs); });
  const call = (async (): Promise<Understood> => {
    try {
      const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal: ctl?.signal });
      if (!res.ok) return UNSURE;
      const body: unknown = await res.json();
      return check(body);
    } catch { return UNSURE; }
  })();
  try { return await Promise.race([call, timeout]); } finally { clearTimeout(timer); }
}

function check(body: unknown): Understood {
  if (!body || typeof body !== 'object') return UNSURE;
  const b = body as Record<string, unknown>;
  if (b.kind === 'not_shop') return { kind: 'not_shop' };
  if (b.kind === 'command' && typeof b.text === 'string' && b.text.trim() && b.text.length <= 120) return { kind: 'command', text: b.text.trim() };
  return UNSURE;
}

// ---------- route mode (understanding v2) ----------
/** The AI's pick of one of the app's actions, with details as said. It never acts: the app checks every name itself. */
export type Routed =
  | { kind: 'action'; action: string; details: Record<string, string | number>; sure: boolean }
  | { kind: 'choices'; actions: string[] }
  | { kind: 'none' }
  | { kind: 'not_shop' };
/** No medicine or customer list: the line, what was just discussed, and the action list (one line each). */
export type RouteReq = { mode: 'route'; text: string; lang: Lang; memory: { medicine?: string; customer?: string }; actions: string[] };

const NONE: Routed = { kind: 'none' };

/** Asks the brain to route a line. Any failure (offline, slow, no key, odd answer) is "none": the app asks a question back. */
export async function route(req: RouteReq, opts: { url?: string; timeoutMs?: number; fetchImpl?: typeof fetch } = {}): Promise<Routed> {
  const { url = '/api/understand', timeoutMs = 9000, fetchImpl = globalThis.fetch } = opts;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return NONE;
  if (!fetchImpl) return NONE;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Routed>((resolve) => { timer = setTimeout(() => { ctl?.abort(); resolve(NONE); }, timeoutMs); });
  const call = (async (): Promise<Routed> => {
    try {
      const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal: ctl?.signal });
      if (!res.ok) return NONE;
      return checkRouted(await res.json(), new Set(req.actions.map((l) => l.split(':')[0].trim())));
    } catch { return NONE; }
  })();
  try { return await Promise.race([call, timeout]); } finally { clearTimeout(timer); }
}

/** The brain already checks; the app checks again, so a bad or old brain can never name an action the app did not list. */
export function checkRouted(body: unknown, ids: Set<string>): Routed {
  if (!body || typeof body !== 'object') return NONE;
  const b = body as Record<string, unknown>;
  if (b.kind === 'not_shop') return { kind: 'not_shop' };
  if (b.kind === 'choices' && Array.isArray(b.actions)) {
    const actions = b.actions.filter((x): x is string => typeof x === 'string' && ids.has(x));
    return actions.length >= 2 ? { kind: 'choices', actions: actions.slice(0, 3) } : NONE;
  }
  if (b.kind === 'action' && typeof b.action === 'string' && ids.has(b.action)) {
    const details: Record<string, string | number> = {};
    const d = b.details && typeof b.details === 'object' ? (b.details as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(d)) if ((typeof v === 'string' && v.length <= 60) || (typeof v === 'number' && Number.isFinite(v))) details[k] = v;
    return { kind: 'action', action: b.action, details, sure: b.sure !== false };
  }
  return NONE;
}
