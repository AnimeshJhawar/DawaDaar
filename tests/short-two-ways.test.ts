// Several medicines read by the AI as separate sales are one sale with one reply, and two readings that differ in
// one medicine's count ask about that medicine only. Live on 13 Dec the pick came back as three "Added ... Total ...
// Anything else?" replies, and the question read both readings out in full.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let reader: typeof import('../src/voice/reader');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  reader = await import('../src/voice/reader');
  await store.init();
  store.setLang('en');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
});
const LINE = 'Pan 40 2, Allegra 120 2 strips, Dolo 650 1 strip';
const three = (panUnit: string) => [
  { action: 'bill.add', details: { medicine: 'Pan 40', qty: 2, unit: panUnit } },
  { action: 'bill.add', details: { medicine: 'Allegra 120', qty: 2, unit: 'strip' } },
  { action: 'bill.add', details: { medicine: 'Dolo 650', qty: 1, unit: 'strip' } },
];

describe("the AI's several sales in one line", () => {
  it('are one sale: one question, one reply, one total', () => {
    const r = reader.readingsFromAI(three('strip'), LINE)!;
    expect(r.intent?.type).toBe('bill.add');
    expect((r.ask().match(/to the bill/g) ?? []).length).toBe(1);
    const done = r.run();
    expect(store.getState().openBill.length).toBe(3);
    expect((done.text.match(/Added to the bill/g) ?? []).length).toBe(1);
    expect((done.text.match(/Anything else\?/g) ?? []).length).toBe(1);
  });
});

describe('two readings that differ in one count', () => {
  it('ask about that medicine only', () => {
    const a = reader.readingsFromAI(three('strip'), LINE)!;
    const b = reader.readingsFromAI(three('tablet'), LINE)!;
    const labels = conv.twoWayLabels(a, b);
    expect(labels).toEqual(['Pan 40 2 strips', 'Pan 40 2 tablets']);
  });
  it('readings that differ in more than counts keep their full words', () => {
    const a = reader.readingsFromAI(three('strip'), LINE)!;
    const b = reader.readingsFromAI([{ action: 'requests', details: {} }], LINE)!;
    const labels = conv.twoWayLabels(a, b);
    expect(labels[0]).toMatch(/Allegra/);
  });
});
