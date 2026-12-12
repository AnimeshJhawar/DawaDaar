// 👍 / 👎 on a reply: kept on this device only, one rating per reply, with the line it answered and how it was read.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  await store.init();
  store.startChat([{ who: 'me', text: 'dolo do', id: 't1' }, { who: 'app', text: 'Added Dolo 650.', id: 't2', via: 'rules' }]);
});

describe('rating a reply', () => {
  it('marks the reply and keeps the line, the reply and how it was read', () => {
    store.rateTurn('t2', false);
    expect(store.getState().chats!.at(-1)!.turns[1].rated).toBe('down');
    expect(store.getState().feedback).toMatchObject([{ turnId: 't2', said: 'dolo do', reply: 'Added Dolo 650.', via: 'rules', good: false }]);
  });
  it('a second tap changes the rating, it does not add another', () => {
    store.rateTurn('t2', false);
    store.rateTurn('t2', true);
    expect(store.getState().feedback).toHaveLength(1);
    expect(store.getState().feedback![0].good).toBe(true);
    expect(store.getState().chats!.at(-1)!.turns[1].rated).toBe('up');
  });
  it('an unknown reply changes nothing', () => {
    store.rateTurn('nope', true);
    expect(store.getState().feedback ?? []).toEqual([]);
  });
  it('the shareable text lists each rating with its line', () => {
    store.rateTurn('t2', false);
    expect(store.feedbackText('en')).toMatch(/👎 "dolo do" → "Added Dolo 650\." \(rules\)/);
  });
});

describe('review: wiping the shop wipes the ratings', () => {
  it('start empty and reset demo clear them', () => {
    store.rateTurn('t2', false);
    store.startEmpty();
    expect(store.getState().feedback ?? []).toEqual([]);
  });
});
