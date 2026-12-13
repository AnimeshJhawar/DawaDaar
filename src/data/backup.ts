// Shop backup: each saved change waits in a queue on this phone (its own IndexedDB, so it survives the app closing or
// the phone dying) and goes to the relay when the phone is online, with a copy of the whole shop. Without the internet
// the app works as before and the queue grows; when the internet is back it empties. Nothing here throws into the app.
import { openDB, type IDBPDatabase } from 'idb';
import type { Activity } from '../domain/types';
import { getState, setBackup, subscribe } from '../store/store';
import { phoneId } from './usageLog';

/** seq: the order it was queued in, as two changes can share a millisecond. */
export type Change = { id: string; at: number; textHi: string; textEn: string; seq: number };
export type BackupStatus = { waiting: number; online: boolean; sending: boolean; lastSent: number | null };

/** The most changes sent at once (the relay takes up to this many). */
export const BATCH = 200;
/** While changes wait, another try this often. */
const RETRY_MS = 30_000;

let dbPromise: Promise<IDBPDatabase> | null = null;
function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB('dawadar-backup', 1, { upgrade(d) { d.createObjectStore('changes', { keyPath: 'id' }); } });
  return dbPromise;
}

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const on = () => getState().backup !== false;

let state: BackupStatus = { waiting: 0, online: isOnline(), sending: false, lastSent: null };
const listeners = new Set<() => void>();
function set(next: Partial<BackupStatus>) { state = { ...state, ...next }; listeners.forEach((l) => l()); }
export const status = (): BackupStatus => state;
export function onStatus(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

/** Every queue write and send, one after another; `settled()` waits for all of them. */
let work: Promise<unknown> = Promise.resolve();
const then = (job: () => Promise<unknown>) => (work = work.then(job).catch(() => {}));
export const settled = async () => { for (let w = work; ; w = work) { await w; if (w === work) return; } };

async function count(): Promise<number> {
  try { return typeof indexedDB === 'undefined' ? 0 : await (await db()).count('changes'); } catch { return 0; }
}
/** What waits to be sent, oldest first. */
export async function waitingChanges(): Promise<Change[]> {
  try { return typeof indexedDB === 'undefined' ? [] : ((await (await db()).getAll('changes')) as Change[]).sort((a, b) => a.seq - b.seq); } catch { return []; }
}

let seq = 0;
async function queue(acts: Activity[]) {
  if (!acts.length || !on() || typeof indexedDB === 'undefined') return;
  const tx = (await db()).transaction('changes', 'readwrite');
  await Promise.all(acts.map((a) => tx.store.put({ id: a.id, at: a.at, textHi: a.textHi, textEn: a.textEn, seq: Date.now() * 1000 + (seq++ % 1000) } satisfies Change)));
  await tx.done;
  set({ waiting: await count() });
}

/** The shop as sent: everything but past conversations, which can be large and are not shop records. */
function shopCopy() {
  const { chats: _chats, ...rest } = getState() as ReturnType<typeof getState> & { chats?: unknown };
  return rest;
}

/** The browser's fetch, looked up at send time. */
const liveFetch: typeof fetch = (...a) => globalThis.fetch(...a);

let copyChanged = true;
async function send(fetchImpl: typeof fetch) {
  if (!on() || !isOnline() || typeof indexedDB === 'undefined') return;
  const phone = await phoneId();
  set({ sending: true });
  try {
    for (;;) {
      const batch = (await waitingChanges()).slice(0, BATCH);
      if (!batch.length && !copyChanged) return;
      copyChanged = false;
      const r = await fetchImpl('/api/backup', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone, shop: getState().shopName, changes: batch, state: shopCopy() }),
      });
      // 2xx: kept. 400: this batch can never be accepted, so it must not block the queue. Anything else: it waits.
      if (!(r.ok || r.status === 400)) { copyChanged = true; return; }
      const tx = (await db()).transaction('changes', 'readwrite');
      await Promise.all(batch.map((c) => tx.store.delete(c.id)));
      await tx.done;
      set({ waiting: await count(), lastSent: Date.now() });
      if (batch.length < BATCH) return;
    }
  } catch {
    copyChanged = true;
  } finally {
    set({ sending: false });
  }
}

/** Sends what waits, when backup is on and the phone is online. */
export function flushBackup(fetchImpl: typeof fetch = liveFetch): Promise<void> {
  then(() => send(fetchImpl));
  return settled();
}

/** Starts backing up: each new activity entry is queued and a send is tried. Returns a function that stops it. */
export function watchShop(fetchImpl: typeof fetch = liveFetch): () => void {
  let last = getState().activity.at(-1)?.id ?? null;
  let lastShop = getState();
  const unsub = subscribe(() => {
    const s = getState();
    if (s === lastShop) return;
    lastShop = s;
    copyChanged = true;
    const at = last ? s.activity.findIndex((a) => a.id === last) : -1;
    const fresh = s.activity.slice(at + 1);
    if (!fresh.length) return;
    last = fresh[fresh.length - 1].id;
    then(() => queue(fresh));
    then(() => send(fetchImpl));
  });
  const online = () => { set({ online: isOnline() }); then(() => send(fetchImpl)); };
  const offline = () => set({ online: false });
  if (typeof window !== 'undefined') { window.addEventListener('online', online); window.addEventListener('offline', offline); }
  const timer = setInterval(() => { if (state.waiting || copyChanged) then(() => send(fetchImpl)); }, RETRY_MS);
  then(async () => set({ waiting: await count(), online: isOnline() }));
  then(() => send(fetchImpl));
  return () => {
    unsub();
    clearInterval(timer);
    if (typeof window !== 'undefined') { window.removeEventListener('online', online); window.removeEventListener('offline', offline); }
  };
}

/** The settings switch. Off also drops what was waiting. */
export async function setBackupOn(enabled: boolean): Promise<void> {
  setBackup(enabled);
  if (enabled) { copyChanged = true; return; }
  then(async () => { if (typeof indexedDB !== 'undefined') await (await db()).clear('changes'); set({ waiting: 0 }); });
  await settled();
}
