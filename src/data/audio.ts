// The owner's own voice for each spoken line, kept on this device only, so what was said can be heard again later.
// Nothing here is ever sent anywhere. Each recording is deleted after seven days.
import { openDB, type IDBPDatabase } from 'idb';

export const KEEP_DAYS = 7;
const DAY = 86_400_000;
type Kept = { id: string; at: number; type: string; data: ArrayBuffer };

let dbPromise: Promise<IDBPDatabase> | null = null;
function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB('dawadar-audio', 1, { upgrade(d) { d.createObjectStore('lines', { keyPath: 'id' }); } });
  return dbPromise;
}

/** Keeps the recording of one spoken line (the chat line's id). Never throws: a device that cannot store it keeps none. */
export async function keepAudio(lineId: string, audio: Blob, at = Date.now()): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const kept: Kept = { id: lineId, at, type: audio.type, data: await audio.arrayBuffer() };
    await (await db()).put('lines', kept);
  } catch { /* nothing kept */ }
}

/** The recording of a line, or null. */
export async function loadAudio(lineId: string): Promise<Blob | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const d = await db();
    const k = (await d.get('lines', lineId)) as Kept | undefined;
    if (!k) return null;
    // Past seven days it is gone, even in a tab left open since before then.
    if (Date.now() - k.at > KEEP_DAYS * DAY) { await d.delete('lines', k.id); return null; }
    return new Blob([k.data], { type: k.type });
  } catch { return null; }
}

/** Deletes recordings older than seven days. */
export async function pruneAudio(now = Date.now()): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const d = await db();
    const all = (await d.getAll('lines')) as Kept[];
    await Promise.all(all.filter((k) => now - k.at > KEEP_DAYS * DAY).map((k) => d.delete('lines', k.id)));
  } catch { /* tried again next time */ }
}

/** Deletes every kept recording (the owner turned keeping them off). */
export async function clearAudio(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try { await (await db()).clear('lines'); } catch { /* nothing to clear */ }
}
