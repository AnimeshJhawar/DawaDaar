import { openDB, type IDBPDatabase } from 'idb';
import type { AppState } from '../domain/types';

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB('dawadar', 1, { upgrade(d) { d.createObjectStore('kv'); } });
  return dbPromise;
}

/** Loads the saved shop. persistent is false when the device cannot store data (for example private browsing). */
export async function loadState(): Promise<{ state: AppState | null; persistent: boolean }> {
  if (typeof indexedDB === 'undefined') return { state: null, persistent: false };
  try {
    const state = (await (await db()).get('kv', 'state')) as AppState | undefined;
    return { state: state ?? null, persistent: true };
  } catch {
    dbPromise = null;
    return { state: null, persistent: false };
  }
}

export async function saveState(state: AppState): Promise<void> {
  await (await db()).put('kv', state, 'state');
}
