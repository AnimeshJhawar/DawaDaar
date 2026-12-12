// Past conversations: one record per customer, kept with the shop's own data for looking back.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Mem = typeof import('../src/voice/memory');
type UI = typeof import('../src/ui/ui');
let store: Store;
let conv: Conv;
let mem: Mem;
let ui: UI;

const old = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => old.get(k) ?? null, setItem: (k: string, v: string) => { old.set(k, v); }, removeItem: (k: string) => { old.delete(k); } };

async function load() {
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  mem = await import('../src/voice/memory');
  await store.init();
  ui = await import('../src/ui/ui');
}
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  old.clear();
  await load();
  store.setLang('hi');
});

/** One line the way the panel runs it: the owner's line, the app's handling, the app's reply. */
async function line(text: string) {
  ui.addTurn({ who: 'me', text });
  const r = await conv.handleAsync(text);
  ui.addTurn({ who: 'app', text: r.text });
  return r;
}
/** A line whose handling is done here by hand (a tap on a screen would do the same). */
function handled(text: string, reply: string, act: () => void) {
  ui.addTurn({ who: 'me', text });
  act();
  ui.addTurn({ who: 'app', text: reply });
}
const chats = () => store.getState().chats ?? [];
const texts = (i: number) => chats()[i].turns.map((t) => t.text);

describe('one record per conversation', () => {
  it('lines about one customer are one record, in order', async () => {
    await line('डोलो 650 कितना है');
    await line('टेल्मा 40 कितना है');
    expect(chats()).toHaveLength(1);
    expect(chats()[0].turns.map((t) => t.who)).toEqual(['me', 'app', 'me', 'app']);
    expect(texts(0)[0]).toBe('डोलो 650 कितना है');
  });

  it('a saved bill ends it: the reply stays with that bill, and the next line starts another', async () => {
    const dolo = store.getState().meds.find((m) => m.id === 'dolo650')!;
    handled('दो पत्ते डोलो', 'जोड़ा।', () => { store.addToBill(dolo.id, 2 * dolo.packSize, 'strip'); });
    handled('बिल सेव करो, नकद', 'बिल सेव हुआ।', () => { store.finishBill('cash', null); });
    await line('कितनी उधारी है');
    expect(chats()).toHaveLength(2);
    expect(texts(0)).toEqual(['दो पत्ते डोलो', 'जोड़ा।', 'बिल सेव करो, नकद', 'बिल सेव हुआ।']);
    expect(texts(1)[0]).toBe('कितनी उधारी है');
  });

  it('keeps what the conversation saved', () => {
    const dolo = store.getState().meds.find((m) => m.id === 'dolo650')!;
    handled('दो पत्ते डोलो', 'जोड़ा।', () => { store.addToBill(dolo.id, 2 * dolo.packSize, 'strip'); });
    handled('बिल सेव करो, नकद', 'बिल सेव हुआ।', () => { store.finishBill('cash', null); });
    const bill = store.getState().activity.at(-1)!;
    expect(chats()[0].saved).toEqual([bill.id]);
  });

  it('ten minutes with no line starts another', async () => {
    let now = Date.now();
    mem.setClock(() => now);
    mem.resetContext();
    await line('डोलो 650 कितना है');
    now += 11 * 60 * 1000;
    await line('टेल्मा 40 कितना है');
    await line('लिमसी कितना है');
    expect(chats().map((c) => c.turns.length)).toEqual([2, 4]);
  });

  it('opening the panel again does not split a conversation', async () => {
    await line('डोलो 650 कितना है');
    ui.resetTurns();
    ui.addTurn({ who: 'app', text: 'नमस्ते, बोलिए।' });
    await line('टेल्मा 40 कितना है');
    expect(chats()).toHaveLength(1);
    expect(texts(0)).toHaveLength(5);
  });

  it('a greeting with no line after it leaves no record; with a line, it heads that record', async () => {
    ui.addTurn({ who: 'app', text: 'नमस्ते, बोलिए।' });
    expect(chats()).toHaveLength(0);
    expect(ui.getUI().turns.map((t) => t.text)).toEqual(['नमस्ते, बोलिए।']);
    await line('डोलो 650 कितना है');
    expect(chats()).toHaveLength(1);
    expect(texts(0).slice(0, 2)).toEqual(['नमस्ते, बोलिए।', 'डोलो 650 कितना है']);
  });
});

describe('the panel reads the same records', () => {
  it('marks where each conversation starts', async () => {
    await line('डोलो 650 कितना है');
    handled('बिल रद्द करो', 'बिल रद्द।', () => { store.cancelBill(); });
    await line('कितनी उधारी है');
    const t = ui.getUI().turns;
    expect(t.map((x) => typeof x.first === 'number')).toEqual([true, false, false, false, true, false]);
  });

  it('a reload brings the conversations back from the shop\'s own data', async () => {
    await line('कितनी उधारी है');
    await store.flush();
    await load();
    expect(ui.getUI().turns.map((x) => x.text)[0]).toBe('कितनी उधारी है');
    expect(chats()).toHaveLength(1);
  });

  it('lines kept by an older version become records, once', async () => {
    old.set('dawadar-chat', JSON.stringify([
      { who: 'me', text: 'पुरानी पहली', first: 1000 }, { who: 'app', text: 'जवाब' },
      { who: 'me', text: 'पुरानी दूसरी', first: 2000 },
    ]));
    await load();
    expect(chats().map((c) => c.turns.length)).toEqual([2, 1]);
    expect(chats()[0].startedAt).toBe(1000);
    expect(old.has('dawadar-chat')).toBe(false);
  });

  it('clearing the history empties the records and the panel', async () => {
    await line('कितनी उधारी है');
    ui.clearChat();
    expect(chats()).toEqual([]);
    expect(ui.getUI().turns).toEqual([]);
  });
});

describe('looking back', () => {
  it('lists the newest first, under the day each started', async () => {
    const { byDay } = await import('../src/ui/chats');
    const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
    const chat = (id: string, startedAt: number) => ({ id, startedAt, turns: [], saved: [] });
    const days = byDay([chat('a', at(7, 10)), chat('b', at(8, 9)), chat('c', at(9, 11)), chat('d', at(9, 15))], at(9, 18));
    expect(days.map((d) => [d.ago, d.chats.map((c) => c.id)])).toEqual([[0, ['d', 'c']], [1, ['b']], [2, ['a']]]);
  });
});

describe('how much is kept', () => {
  it('the newest 200 conversations, and tables only in the newest 10', () => {
    for (let i = 0; i < 205; i++) store.startChat([{ who: 'app', text: `c${i}`, card: { kind: 'udhaar', name: 'x', balance: i } }]);
    expect(chats()).toHaveLength(200);
    expect(chats()[0].turns[0].text).toBe('c5');
    expect(chats().filter((c) => c.turns[0].card).length).toBe(10);
  });

  it('a new shop starts with none', async () => {
    await line('कितनी उधारी है');
    store.resetDemo();
    expect(chats()).toEqual([]);
    expect(ui.getUI().turns).toEqual([]);
  });
});
