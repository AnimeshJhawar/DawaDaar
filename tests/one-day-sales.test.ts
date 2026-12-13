// "आज की सेल कितनी हुई": one day's sales, with what sold most that day. Live on 13 Dec the card was the last 7 days.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
});
const say = (text: string) => conv.handleAsync(text);
type ChartCard = { kind: string; title: string; bars?: { label: string; value: number }[] };

describe("one day's sales", () => {
  for (const [line, day] of [['आज की सेल कितनी हुई', 'आज'], ['कल की सेल बताओ', 'कल']] as const) {
    it(`shows only that day and what sold most: ${line}`, async () => {
      const r = await say(line);
      const card = (r as { card?: ChartCard }).card!;
      expect(card.title).toContain(day);
      expect(card.title).not.toContain('7 दिन');
      expect(card.bars!.length).toBeGreaterThan(0);
      expect(card.bars!.length).toBeLessThanOrEqual(5);
      expect(r.text).toContain('सबसे ज़्यादा बिकी');
      expect(r.text).toContain(card.bars![0].label);
    });
  }
  it('a week is still the week chart', async () => {
    const r = await say('पिछले हफ्ते की सेल');
    expect((r as { card?: ChartCard }).card!.title).toContain('7 दिन');
  });
});
