// Fetches the medicine catalogue's files (public/catalogue) only when a line needs them, and keeps them.
// Any failure (offline, a page instead of JSON) is "no hit": the app goes on as if there were no catalogue.
import { catalogueKey, findInCatalogue, lookupName, type CatalogueHit, type Shard } from '../domain/catalogue';
import { medicineTalk } from '../domain/intents';
import { normalize } from '../domain/match';

const shards = new Map<string, Shard>();
let makers: string[] | null = null;
const TIMEOUT_MS = 4000;

/** Keys with no file: not asked for again. Offline or a page instead of a listed file is retried next time. */
const missing = new Set<string>();
/** The catalogue's file list (keys.json): only listed files are asked for. */
let index: Set<string> | null = null;

async function json<T>(url: string, fetchImpl: typeof fetch): Promise<{ data: T } | 'missing' | 'failed'> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: ctl.signal });
    if (res.status === 404) return 'missing';
    // A page instead of JSON (a captive portal, or a host's catch-all page) is not proof the file is missing.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return 'failed';
    return { data: (await res.json()) as T };
  } catch {
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

async function load(keys: (string | null)[], fetchImpl: typeof fetch) {
  if (!index) { const r = await json<string[]>('/catalogue/keys.json', fetchImpl); if (typeof r === 'object') index = new Set(r.data); }
  for (const k of keys) if (k && index && !index.has(k)) missing.add(k);
  const need = [...new Set(keys.filter((k): k is string => !!k && !shards.has(k) && !missing.has(k)))];
  await Promise.all(need.map(async (k) => {
    const r = await json<Shard>(`/catalogue/${k}.json`, fetchImpl);
    if (r === 'missing') missing.add(k);
    else if (r !== 'failed') shards.set(k, r.data);
  }));
}
const get = (k: string) => shards.get(k);

async function loadMakers(fetchImpl: typeof fetch): Promise<string[]> {
  if (!makers) { const r = await json<string[]>('/catalogue/makers.json', fetchImpl); if (typeof r === 'object') makers = r.data; }
  return makers ?? [];
}

/** The real medicine a spoken line names, if it is medicine talk. names: the shop's customers and suppliers. */
export async function findReal(text: string, names: string[], fetchImpl: typeof fetch = fetch, named = false): Promise<CatalogueHit | null> {
  if (!named && !medicineTalk(text)) return null;
  const tokens = normalize(text).split(' ');
  // Files for each word and each two-word pair ("meftal spas" is Meftal-Spas); plain numbers have no file.
  const words = tokens.filter((t) => !/^\d+$/.test(t));
  await load([...words.map(catalogueKey), ...words.slice(1).map((t, i) => catalogueKey(words[i] + t))], fetchImpl);
  return findInCatalogue(tokens, get, [], new Set(names.flatMap((n) => normalize(n).split(' '))), named);
}

/** Checks a typed medicine name; null when the catalogue could not be reached. */
export async function checkName(name: string, fetchImpl: typeof fetch = fetch): Promise<ReturnType<typeof lookupName> | null> {
  const first = normalize(name).split(' ')[0] ?? '';
  const key = catalogueKey(first);
  if (!key) return { found: [], close: [] };
  await load([key], fetchImpl);
  if (missing.has(key)) return { found: [], close: [] };
  if (!shards.has(key)) return null;
  return lookupName(name, get, await loadMakers(fetchImpl));
}
