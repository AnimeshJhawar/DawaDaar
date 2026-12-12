// Feedback that asks almost nothing: what the owner does says "that was wrong", a 👎 can carry one tapped reason,
// and the one question ("did I understand everything right?") comes only at the end of a conversation, rarely.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Chat, Feedback } from '../src/domain/types';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let ui: typeof import('../src/ui/ui');
let reader: typeof import('../src/voice/reader');
let rule: typeof import('../src/domain/feedback');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  ui = await import('../src/ui/ui');
  reader = await import('../src/voice/reader');
  rule = await import('../src/domain/feedback');
  await store.init();
  store.setLang('en');
});
afterEach(() => { vi.restoreAllMocks(); });

/** One line through the app as the chat panel runs it: the owner's line, the reply, the reply's line. */
async function line(text: string) {
  ui.addTurn({ who: 'me', text });
  const r = await conv.handleAsync(text);
  ui.applyReply(r);
  ui.addTurn({ who: 'app', text: r.text });
  return r;
}
const fb = () => store.getState().feedback ?? [];
const lastApp = () => store.getState().chats!.at(-1)!.turns.filter((t) => t.who === 'app').at(-1)!;

describe('a quiet 👎 from what the owner did', () => {
  it('is noted once, and the owner\'s own rating replaces it', () => {
    store.startChat([{ who: 'me', text: 'x', id: 'm1' }, { who: 'app', text: 'y', id: 'a1' }]);
    store.noteMiss('a1', 'unclear');
    store.noteMiss('a1', 'unclear');
    expect(fb()).toMatchObject([{ turnId: 'a1', said: 'x', reply: 'y', good: false, auto: 'unclear' }]);
    store.rateTurn('a1', true);
    expect(fb()).toHaveLength(1);
    expect(fb()[0].good).toBe(true);
    expect(fb()[0].auto).toBeUndefined();
  });
  it('never overrides a rating the owner gave', () => {
    store.startChat([{ who: 'me', text: 'x', id: 'm1' }, { who: 'app', text: 'y', id: 'a1' }]);
    store.rateTurn('a1', true);
    store.noteMiss('a1', 'tookBack');
    expect(fb()).toMatchObject([{ good: true }]);
    expect(fb()[0].auto).toBeUndefined();
  });
  it('a line the app could not understand', async () => {
    const r = await line('qwerty zxcvb plork');
    expect(r.miss).toBe('unclear');
    expect(fb()).toMatchObject([{ said: 'qwerty zxcvb plork', reply: r.text, good: false, auto: 'unclear' }]);
  });
  it('a "no" to how the app read a line marks that question, not the "OK, not done"', () => {
    ui.addTurn({ who: 'me', text: 'do goli dolo' });
    ui.applyReply({ text: 'Understood: Dolo 650, 2 tablets. Is that right?', buttons: [] });
    ui.addTurn({ who: 'app', text: 'Understood: Dolo 650, 2 tablets. Is that right?', id: 'q1' });
    ui.addTurn({ who: 'me', text: 'no' });
    const r = reader.declined();
    expect(r.miss).toBe('declined');
    ui.applyReply(r);
    ui.addTurn({ who: 'app', text: r.text });
    expect(fb()).toMatchObject([{ turnId: 'q1', said: 'do goli dolo', good: false, auto: 'declined' }]);
  });
  it('"remove that", once it is done, marks the reply that added it', async () => {
    const added = await line('two strips of dolo');
    const addedId = lastApp().id;
    const asked = await line('uska hata do');
    expect(asked.miss).toBeUndefined();
    const r = await line('haan');
    expect(r.miss).toBe('tookBack');
    expect(fb()).toMatchObject([{ turnId: addedId, said: 'two strips of dolo', reply: added.text, auto: 'tookBack' }]);
  });
  it('"remove that" answered "no" notes nothing', async () => {
    await line('two strips of dolo');
    await line('uska hata do');
    await line('nahi');
    expect(fb()).toEqual([]);
  });
  it('an undo after other talk marks the reply that added what was undone, not the line just before', async () => {
    await line('two strips of dolo');
    const doloId = lastApp().id;
    await line('stock of pan 40');
    await line('undo karo');
    await line('haan');
    expect(fb()).toMatchObject([{ turnId: doloId, said: 'two strips of dolo', auto: 'tookBack' }]);
  });
  it('a "no" after an "I didn\'t hear" prompt still marks the question it answered', () => {
    ui.addTurn({ who: 'me', text: 'do goli dolo' });
    ui.applyReply({ text: 'Understood: Dolo 650, 2 tablets. Is that right?', buttons: [] });
    conv.cancelPending();
    ui.addTurn({ who: 'app', text: 'Understood: Dolo 650, 2 tablets. Is that right?', id: 'q1' });
    ui.addTurn({ who: 'app', text: "I didn't hear anything, please say it again." });
    ui.addTurn({ who: 'me', text: 'no' });
    const r = reader.declined();
    ui.applyReply(r);
    ui.addTurn({ who: 'app', text: r.text });
    expect(fb()).toMatchObject([{ turnId: 'q1', auto: 'declined' }]);
  });
  it('Undo on the screen within two minutes marks the reply that saved it', async () => {
    await line('two strips of dolo');
    await line('cash');
    await line('yes');
    const saver = lastApp();
    expect(saver.made?.length).toBe(1);
    ui.undoFromScreen(saver.made![0]);
    // Not "Bill saved" (the reply to "yes"): the reply where the line was read, "Save the bill, cash?".
    const read = store.getState().chats!.at(-1)!.turns.filter((t) => t.who === 'app' && t.via).at(-1)!;
    expect(fb()).toMatchObject([{ turnId: read.id, said: 'cash', via: 'rules', auto: 'undone' }]);
  });
  it('an undo after two minutes is a change of mind, not a sign the app was wrong', async () => {
    await line('two strips of dolo');
    await line('cash');
    await line('yes');
    const saver = lastApp();
    const later = Date.now() + 3 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    ui.undoFromScreen(saver.made![0]);
    expect(fb()).toEqual([]);
  });
});

describe('the reason on a 👎', () => {
  it('one tapped reason is kept with the rating and on the line', () => {
    store.startChat([{ who: 'me', text: 'x', id: 'm1' }, { who: 'app', text: 'y', id: 'a1' }]);
    store.rateTurn('a1', false);
    store.setReason('a1', 'quantity');
    expect(fb()).toMatchObject([{ good: false, reason: 'quantity' }]);
    expect(store.getState().chats!.at(-1)!.turns[1].reason).toBe('quantity');
  });
  it('the shared text says the reason and which ratings were noted from what the owner did', () => {
    store.startChat([{ who: 'me', text: 'x', id: 'm1' }, { who: 'app', text: 'y', id: 'a1' }, { who: 'me', text: 'p', id: 'm2' }, { who: 'app', text: 'q', id: 'a2' }]);
    store.rateTurn('a1', false);
    store.setReason('a1', 'medicine');
    store.noteMiss('a2', 'tookBack');
    const t = store.feedbackText('en');
    expect(t).toContain('wrong medicine');
    expect(t).toContain('noted: you took it back');
  });
});

describe('when to ask "did I understand everything right?"', () => {
  const HOUR = 3_600_000;
  const now = 10 * HOUR;
  const chat = (turns: Chat['turns']): Chat => ({ id: 'c1', startedAt: 0, saved: [], turns });
  const two = chat([{ who: 'me', text: 'a', id: 'm1' }, { who: 'app', text: 'b', id: 'a1', via: 'rules' }, { who: 'me', text: 'c', id: 'm2' }, { who: 'app', text: 'd', id: 'a2', via: 'rules' }]);
  const auto: Feedback = { id: 'f', at: 0, turnId: 'a1', said: 'a', reply: 'b', via: 'rules', good: false, auto: 'tookBack' };
  it('not for a one-line conversation', () => {
    expect(rule.shouldAsk(chat(two.turns.slice(0, 2)), [auto], undefined, now, 0)).toBe(false);
  });
  it('after a conversation with a quiet 👎 in it', () => {
    expect(rule.shouldAsk(two, [auto], undefined, now, 0.99)).toBe(true);
  });
  it('after one the AI read', () => {
    const ai = chat(two.turns.map((t) => (t.id === 'a2' ? { ...t, via: 'ai' } : t)));
    expect(rule.shouldAsk(ai, [], undefined, now, 0.99)).toBe(true);
  });
  it('otherwise about one conversation in ten', () => {
    expect(rule.shouldAsk(two, [], undefined, now, 0.05)).toBe(true);
    expect(rule.shouldAsk(two, [], undefined, now, 0.5)).toBe(false);
  });
  it('never twice within an hour', () => {
    expect(rule.shouldAsk(two, [auto], now - HOUR + 1000, now, 0)).toBe(false);
    expect(rule.shouldAsk(two, [auto], now - HOUR, now, 0)).toBe(true);
  });
  it('a line it could not read is not, on its own, a reason to ask (room talk)', () => {
    expect(rule.shouldAsk(two, [{ ...auto, auto: 'unclear' }], undefined, now, 0.99)).toBe(false);
  });
  it('not when the owner already rated a reply in it', () => {
    expect(rule.shouldAsk(two, [{ ...auto, auto: undefined }], undefined, now, 0)).toBe(false);
  });
});

describe('the question at the end of a conversation', () => {
  it('comes once the bill is saved, is answered with a tap, and not again within the hour', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    await line('two strips of dolo');
    expect(ui.getUI().ask).toBeNull();
    await line('cash');
    await line('yes');
    const chat = store.getState().chats!.at(-1)!;
    expect(ui.getUI().ask).toBe(chat.id);
    ui.answerAsk(true);
    expect(ui.getUI().ask).toBeNull();
    expect(fb()).toMatchObject([{ turnId: `chat:${chat.id}`, good: true }]);
    await line('one strip of combiflam');
    await line('cash');
    await line('yes');
    expect(ui.getUI().ask).toBeNull();
  });
  it('closing the panel before it is seen puts it away without using up the hour', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    await line('two strips of dolo');
    await line('cash');
    await line('yes');
    expect(ui.getUI().ask).not.toBeNull();
    ui.resetTurns();
    expect(ui.getUI().ask).toBeNull();
    expect(store.getState().feedbackAskedAt).toBeUndefined();
  });
  it('the next line from the owner puts it away unanswered', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    await line('two strips of dolo');
    await line('cash');
    await line('yes');
    expect(ui.getUI().ask).not.toBeNull();
    ui.addTurn({ who: 'me', text: 'stock of dolo' });
    expect(ui.getUI().ask).toBeNull();
    expect(fb()).toEqual([]);
  });
});

describe('the ratings grouped by how each line was read', () => {
  it('counts 👍 and 👎 per step, the step with most 👎 first, conversation answers apart', () => {
    const f = (via: string | null, good: boolean, turnId = 't'): Feedback => ({ id: 'x', at: 0, turnId, said: '', reply: '', via, good });
    const list = [f('rules', true), f('rules', false), f('ai', false), f('ai', false), f('catalogue', true), f(null, false, 'chat:c1'), f(null, true, 'chat:c2')];
    expect(rule.byStep(list)).toEqual({
      steps: [{ via: 'ai', good: 0, bad: 2 }, { via: 'rules', good: 1, bad: 1 }, { via: 'catalogue', good: 1, bad: 0 }],
      chats: { good: 1, bad: 1 },
    });
  });
});
