// Chat history (founder, 29 Nov): opening the assistant again keeps the earlier conversation above a divider, and a
// reload keeps it too. And the sentence being spoken is known to the chat, to highlight it.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };

let ui: typeof import('../src/ui/ui');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  const store = await import('../src/store/store');
  await store.init();
  ui = await import('../src/ui/ui');
});

describe('chat history', () => {
  it('a new opening keeps the earlier turns and marks where the new conversation starts', () => {
    ui.clearChat();
    ui.resetTurns();
    ui.addTurn({ who: 'me', text: 'डोलो कितना बचा है' });
    ui.addTurn({ who: 'app', text: 'डोलो 650: 74 पत्ते।' });
    ui.resetTurns();
    ui.addTurn({ who: 'me', text: 'कितनी उधारी है' });
    const t = ui.getUI().turns;
    expect(t.map((x) => x.text)).toEqual(['डोलो कितना बचा है', 'डोलो 650: 74 पत्ते।', 'कितनी उधारी है']);
    expect(typeof t[0].first).toBe('number');
    expect(t[1].first).toBeUndefined();
    expect(typeof t[2].first).toBe('number');
  });
  it('a reload brings the conversation back', async () => {
    ui.clearChat();
    ui.resetTurns();
    ui.addTurn({ who: 'me', text: 'कितनी उधारी है' });
    vi.resetModules();
    const again = await import('../src/ui/ui');
    expect(again.getUI().turns.map((x) => x.text)).toEqual(['कितनी उधारी है']);
  });
  it('clearChat empties it', () => {
    ui.addTurn({ who: 'me', text: 'x' });
    ui.clearChat();
    expect(ui.getUI().turns).toEqual([]);
  });
});

describe('the sentence being spoken', () => {
  it('setSpokenPart records it for the chat', () => {
    ui.setSpokenPart(1);
    expect(ui.getUI().spokenPart).toBe(1);
    ui.setSpokenPart(null);
    expect(ui.getUI().spokenPart).toBeNull();
  });
});
