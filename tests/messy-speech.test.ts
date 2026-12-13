// How the counter really talks: misheard English, Hindi and English mixed in one line, wrong pronunciations, and
// everyday talk that is not shop work. Each line runs end to end on a fresh demo shop with the medicine catalogue,
// without the AI (the AI only adds understanding; these must hold without it). Listed in docs/test-cases.md.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import type { Shard } from '../src/domain/catalogue';
import { MESSY } from './corpus/messy-speech';

const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };

it.each(MESSY)('"%s"', async (line, want) => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  const store = await import('../src/store/store');
  const conv = await import('../src/voice/conversation');
  const cat = await import('../src/domain/catalogue');
  const { normalize } = await import('../src/domain/match');
  await store.init();
  store.setLang(/[ऀ-ॿ]/.test(line) || /\b(batao)\b/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) || /\b(batao)\b/.test(line) ? 'hi' : 'en');
  const s = store.getState();
  const people = new Set([...s.customers, ...s.suppliers].flatMap((p) => normalize(p.name).split(' ')));
  const find = async (t: string, named?: boolean) => cat.findInCatalogue(normalize(t).split(' '), get, [], people, named);
  const r = await conv.handleAsync(line, undefined, find);
  expect(r.text).toMatch(want);
});
