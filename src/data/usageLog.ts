// The usage log queue on this phone: each turn waits here until the relay has it, then it is deleted.
// Nothing in here ever throws into the app: a device that cannot store or send simply logs nothing.
import { openDB, type IDBPDatabase } from 'idb';

export const QUEUE_MAX = 2000;
export const BATCH = 50;
export const TEXT_MAX = 1000;

export type TurnIn = {
  id: string; at: number; lang: 'hi' | 'en'; kind: 'line' | 'tap' | 'voice';
  said: string; reply: string; via: string | null; intent: string | null; saved: boolean; asked: boolean;
};

let dbPromise: Promise<IDBPDatabase> | null = null;
function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB('dawadar-log', 1, {
    upgrade(d) { d.createObjectStore('turns', { keyPath: 'id' }); d.createObjectStore('kv'); },
  });
  return dbPromise;
}

const hex = (bytes: number): string => {
  const a = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(a);
  else for (let i = 0; i < bytes; i++) a[i] = Math.floor(Math.random() * 256);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
};

// Ids sort by time: base36 clock, then a counter so two turns in one millisecond keep their order, then a random tail.
let lastMs = 0;
let seq = 0;
function newId(now: number): string {
  if (now > lastMs) { lastMs = now; seq = 0; } else seq++;
  return lastMs.toString(36).padStart(9, '0') + seq.toString(36).padStart(4, '0') + hex(3);
}

let memoryPhone: string | null = null;
/** This phone's anonymous id: 32 lowercase hex chars, made once and kept. */
export async function phoneId(): Promise<string> {
  if (memoryPhone) return memoryPhone;
  try {
    if (typeof indexedDB !== 'undefined') {
      const d = await db();
      const kept = (await d.get('kv', 'phone')) as string | undefined;
      if (kept && /^[0-9a-f]{32}$/.test(kept)) return (memoryPhone = kept);
      const fresh = hex(16);
      await d.put('kv', fresh, 'phone');
      return (memoryPhone = fresh);
    }
  } catch { /* falls through to an id kept for this session only */ }
  return (memoryPhone ??= hex(16));
}

/** Adds one turn. Does nothing when logging is off. Keeps at most QUEUE_MAX, dropping the oldest. */
export async function queueTurn(t: Omit<TurnIn, 'id' | 'at'>, on: boolean): Promise<void> {
  if (!on || typeof indexedDB === 'undefined') return;
  try {
    const d = await db();
    const now = Date.now();
    const turn: TurnIn = { ...t, said: String(t.said ?? '').slice(0, TEXT_MAX), reply: String(t.reply ?? '').slice(0, TEXT_MAX), id: newId(now), at: now };
    const tx = d.transaction('turns', 'readwrite');
    await tx.store.put(turn);
    const extra = (await tx.store.count()) - QUEUE_MAX;
    if (extra > 0) {
      let cur = await tx.store.openCursor();
      for (let i = 0; i < extra && cur; i++) { await cur.delete(); cur = await cur.continue(); }
    }
    await tx.done;
  } catch { /* this turn is not logged */ }
}

let inFlight: Promise<void> | null = null;

/** Sends the oldest turns, BATCH at a time, until none remain or a send fails. Only one runs at once. */
export function flushTurns(shop: string, version: string, fetchImpl: typeof fetch = globalThis.fetch): Promise<void> {
  inFlight ??= send(shop, version, fetchImpl).catch(() => {}).finally(() => { inFlight = null; });
  return inFlight;
}

async function send(shop: string, version: string, fetchImpl: typeof fetch): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const phone = await phoneId();
  for (;;) {
    const d = await db();
    const batch = (await d.getAll('turns', undefined, BATCH)) as TurnIn[];
    if (batch.length === 0) return;
    const r = await fetchImpl('/api/log', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone, shop, version, turns: batch }),
    });
    // 2xx: saved. 400: this batch can never be accepted, so it must not block the queue.
    if (!(r.ok || r.status === 400)) return;
    const tx = d.transaction('turns', 'readwrite');
    await Promise.all(batch.map((b) => tx.store.delete(b.id)));
    await tx.done;
    if (batch.length < BATCH) return;
  }
}

/** Empties the queue (logging was turned off). */
export async function clearTurns(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try { await (await db()).clear('turns'); } catch { /* nothing to clear */ }
}
