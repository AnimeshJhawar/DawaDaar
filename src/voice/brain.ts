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
