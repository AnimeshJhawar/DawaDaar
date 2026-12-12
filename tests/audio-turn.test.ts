// A spoken line's recording reaches its chat line, and is kept only while keeping is on.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListenResult } from '../src/voice/speech';
import type { SessionDeps } from '../src/voice/session';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let sess: typeof import('../src/voice/session');
let ui: typeof import('../src/ui/ui');
let audio: typeof import('../src/data/audio');
const settle = async () => { for (let i = 0; i < 3000; i++) await Promise.resolve(); };
const clip = () => new Blob(['dolo'], { type: 'audio/webm' });
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  sess = await import('../src/voice/session');
  ui = await import('../src/ui/ui');
  audio = await import('../src/data/audio');
  await store.init();
  store.setLang('en');
});

describe('the recording travels with the spoken line', () => {
  it('the session hands it to the chat line', async () => {
    const seen: unknown[] = [];
    const script: ListenResult[] = [{ text: 'two strips of dolo', error: null, audio: clip() }];
    const d: SessionDeps = {
      speak: async () => {}, stopSpeaking: () => {},
      listen: () => { const next = script.shift(); return next ? { done: Promise.resolve(next), stop: () => {} } : { done: new Promise<ListenResult>(() => {}), stop: () => {} }; },
      canListen: () => true, run: (t) => conv.handle(t), expectsMore: () => false, greeting: () => 'Hello', lang: () => 'en',
      onStatus: () => {}, onTurn: (who, text, a) => { if (who === 'me') seen.push([text, a?.type]); }, onInterim: () => {}, onNotice: () => {},
      cancel: () => conv.cancelPending(), wait: async () => {},
    };
    sess.createSession(d).open();
    await settle();
    expect(seen).toEqual([['two strips of dolo', 'audio/webm']]);
  });
  it('the chat line is marked and its recording can be played back', async () => {
    ui.addTurn({ who: 'me', text: 'two strips of dolo' }, clip());
    const line = store.getState().chats!.at(-1)!.turns.at(-1)!;
    expect(line.audio).toBe(true);
    await settle();
    expect(await (await audio.loadAudio(line.id!))!.text()).toBe('dolo');
  });
  it('with keeping turned off, nothing is kept', async () => {
    store.setKeepAudio(false);
    ui.addTurn({ who: 'me', text: 'two strips of dolo' }, clip());
    const line = store.getState().chats!.at(-1)!.turns.at(-1)!;
    expect(line.audio).toBeUndefined();
    await settle();
    expect(await audio.loadAudio(line.id!)).toBeNull();
  });
});
