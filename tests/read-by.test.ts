// "How I read this": each reply to a line says which step read it, so the owner (and a mentor) can see whether the
// rules on the phone, the app's example phrases, the medicine catalogue or the AI did it.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteReq, Routed, Understood } from '../src/voice/brain';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('en');
});
const answer = (u: Understood | Routed) => async (_r: RouteReq) => u;

describe('which step read the line', () => {
  it('a line the rules read says so', async () => {
    expect((await conv.handleAsync('two strips of dolo')).via).toBe('rules');
  });
  it('a line the rules missed and the AI read says so', async () => {
    const r = await conv.handleAsync('भैया वो बुखार वाली की दो पत्ती दे दो', answer({ kind: 'command', text: 'दो पत्ते डोलो 650' }));
    expect(r.via).toBe('ai');
  });
  it('the answer to a question the app asked carries none', async () => {
    await conv.handleAsync('two strips of dolo');
    await conv.handleAsync('cash');
    expect((await conv.handleAsync('yes')).via).toBeUndefined();
  });
  it('each reading has a line in Hindi and English', async () => {
    const { VIA_TEXT } = await import('../src/voice/say');
    for (const k of ['rules', 'agreed', 'example', 'catalogue', 'ai', 'reader'] as const) {
      expect(VIA_TEXT[k].hi.length).toBeGreaterThan(0);
      expect(VIA_TEXT[k].en.length).toBeGreaterThan(0);
    }
  });
});

describe('review fixes', () => {
  it('the second line of a bill, after a reply with buttons, still says how it was read', async () => {
    await conv.handleAsync('two strips of dolo');
    expect((await conv.handleAsync('one strip of combiflam')).via).toBe('rules');
  });
  it('a line the AI was asked about but did not change never says "no AI"', async () => {
    let asked = 0;
    const r = await conv.handleAsync('भैया वो वाली दे दो', async () => { asked++; return { kind: 'none' } as Routed; });
    expect(asked).toBe(1);
    expect(r.via).toBe('asked');
  });
  it('"not shop work" says the AI judged it, not that names were checked', async () => {
    const r = await conv.handleAsync('aaj match kaun jeetega', answer({ kind: 'not_shop' } as Routed));
    expect(r.via).toBe('notShop');
  });
});
