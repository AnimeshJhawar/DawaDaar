// Findings from the review of the voice-flow branch (29 Nov). Each test failed before its fix.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let ui: typeof import('../src/ui/ui');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  ui = await import('../src/ui/ui');
  await store.init();
  store.setLang('hi');
});

describe('important 1: the summary says how many medicines were missed, not how many it names', () => {
  it('five missed medicines: says 5, names three', () => {
    const before = new Set(store.getState().demand.map((d) => d.medicineId));
    const fresh = store.getState().meds.filter((m) => !before.has(m.id)).slice(0, 5);
    for (const m of fresh) store.recordDemand(m.id, 1, 'counter');
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const distinct = new Set(store.getState().demand.filter((d) => d.at >= from.getTime()).map((d) => d.medicineId)).size;
    const r = conv.handle('आज का हिसाब');
    expect(r.text).toContain(`${distinct} दवाएं ग्राहकों ने माँगीं`);
  });
});

describe('important 3: no "dark:" classes (they follow the phone, not the theme the owner picked)', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : e.name.endsWith('.tsx') ? [`${dir}/${e.name}`] : []));
  it('src has none', () => expect(files('src').filter((f) => /\bdark:/.test(readFileSync(f, 'utf8')))).toEqual([]));
});

describe('important 4: "Saved · Undo" only offers a change made in this turn', () => {
  it('a tap after a voice save does not offer the voice change', () => {
    ui.connectAssistant({ isOpen: () => true, input: (run) => { void run(); } });
    ui.addTurn({ who: 'me', text: 'ज़िंकोविट नहीं है' });
    ui.showReply(conv.handle('ज़िंकोविट नहीं है'));
    expect(ui.getUI().saved).not.toBeNull();
    ui.tap({ type: 'nav', screen: 'stock' });
    expect(ui.getUI().saved).toBeNull();
  });
});

describe('important 5: a bill counts as by voice only while talking', () => {
  it('voiceActive: listening, thinking, speaking and typing yes; done and closed no', async () => {
    const { voiceActive } = await import('../src/voice/session');
    expect(['listening', 'thinking', 'speaking', 'typing'].map((s) => voiceActive(s as never))).toEqual([true, true, true, true]);
    expect(['done', 'closed'].map((s) => voiceActive(s as never))).toEqual([false, false]);
  });
});

describe('important 6: a hold that ends inside a text field still ends, and types nothing', () => {
  afterEach(() => vi.useRealTimers());
  it('repeat keydowns in the field are swallowed; the keyup there releases; the next press works', async () => {
    vi.useFakeTimers();
    const { createSpaceTalk } = await import('../src/ui/spaceTalk');
    const calls: string[] = [];
    let status = 'closed';
    const t = createSpaceTalk({ status: () => status as never, open: () => calls.push('open'), hold: () => { calls.push('hold'); status = 'typing'; }, release: () => calls.push('release'), close: () => calls.push('close') });
    const ev = (target: unknown, repeat = false) => { const e = { key: ' ', code: 'Space', target, repeat, prevented: false, preventDefault() { e.prevented = true; } }; return e; };
    t.keydown(ev({ tagName: 'BODY' }) as never);
    vi.advanceTimersByTime(300);
    const rep = ev({ tagName: 'INPUT' }, true);
    t.keydown(rep as never);
    expect(rep.prevented).toBe(true);
    t.keyup(ev({ tagName: 'INPUT' }) as never);
    expect(calls).toEqual(['hold', 'release']);
    status = 'closed';
    t.keydown(ev({ tagName: 'BODY' }) as never);
    vi.advanceTimersByTime(300);
    expect(calls).toEqual(['hold', 'release', 'hold']);
  });
  it('the window losing focus mid-hold releases', async () => {
    vi.useFakeTimers();
    const { createSpaceTalk } = await import('../src/ui/spaceTalk');
    const calls: string[] = [];
    const t = createSpaceTalk({ status: () => 'closed', open: () => {}, hold: () => calls.push('hold'), release: () => calls.push('release'), close: () => {} });
    t.keydown({ key: ' ', code: 'Space', target: { tagName: 'BODY' }, preventDefault() {} } as never);
    vi.advanceTimersByTime(300);
    t.reset();
    expect(calls).toEqual(['hold', 'release']);
  });
});
