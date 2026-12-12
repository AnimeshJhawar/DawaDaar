// Missed sales in money, through the app: Home's numbers, the spoken summary, the demo shop's won-back sales,
// and the same-salt medicine offered at the bill, kept quietly with whether it was taken.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { missedSummary, orderSuggestions, wonBack } from '../src/domain/missed';
import { todayNumbers } from '../src/domain/today';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

describe('Home: today\'s missed sales in count and rupees', () => {
  it('the rupees are today\'s misses at MRP', () => {
    const s = store.getState();
    const today = s.demand.filter((d) => d.at >= startOfToday());
    const n = todayNumbers(s);
    expect(n.missed).toBe(today.length);
    expect(n.missedValue).toBe(missedSummary(today, s.meds).value);
    expect(n.missedValue).toBeGreaterThan(0);
  });
});

describe('the spoken summary says what the misses were worth', () => {
  it('Hindi: the count, then the rupees', () => {
    const s = store.getState();
    const today = s.demand.filter((d) => d.at >= startOfToday());
    const distinct = new Set(today.map((d) => d.medicineId)).size;
    const value = missedSummary(today, s.meds).value;
    const r = conv.handle('आज का हिसाब');
    expect(r.text).toContain(`${distinct} दवाएं ग्राहकों ने माँगीं जो हमारे पास नहीं थीं: `);
    expect(r.text).toContain(`करीब ₹${value.toLocaleString('en-IN')} की बिक्री छूटी।`);
  });
  it('English too', () => {
    store.setLang('en');
    const r = conv.handle("today's summary");
    expect(r.text).toMatch(/medicines customers asked for were not in stock: [^.]+\. About ₹[\d,]+ in sales missed\./);
  });
});

describe('the demo shop has misses that were won back, and today is as it was', () => {
  it('some misses in the last 7 days came in and sold again', () => {
    const s = demoState(new Date());
    const week = s.demand.filter((d) => d.at >= Date.now() - 7 * 86_400_000);
    const w = wonBack(week, s);
    expect(w.count).toBeGreaterThanOrEqual(3);
    expect(w.value).toBeGreaterThan(0);
  });
  it('a won-back medicine was never sold between its miss and its stock-in (it was not in stock then)', () => {
    const s = demoState(new Date());
    for (const d of s.demand.filter((x) => x.id.startsWith('d-won-'))) {
      const restock = Math.min(...s.batches.filter((b) => b.medicineId === d.medicineId && b.receivedAt > d.at).map((b) => b.receivedAt));
      expect(s.bills.filter((b) => b.at >= d.at && b.at <= restock && b.lines.some((l) => l.medicineId === d.medicineId))).toEqual([]);
    }
  });
  it('today\'s misses are still Zincovit and Crocin 650 only', () => {
    const s = demoState(new Date());
    expect([...new Set(s.demand.filter((d) => d.at >= startOfToday()).map((d) => d.medicineId))].sort()).toEqual(['crocin650', 'zincovit']);
  });
  it('what to order next starts with today\'s misses not already on order', () => {
    const s = demoState(new Date());
    const list = orderSuggestions(s);
    expect(list[0]).toMatchObject({ why: 'today' });
    expect(list.map((x) => x.medicine.id)).toContain('crocin650');
    expect(list.map((x) => x.medicine.id)).not.toContain('zincovit');
  });
});

describe('the same-salt medicine offered at the bill is kept with the missed sale', () => {
  const last = () => store.getState().demand.at(-1)!;
  it('taken', () => {
    expect(conv.handle('क्रोसिन 650 एक पत्ता').text).toMatch(/डोलो 650 है, वो दे दूं/);
    conv.handle('हाँ');
    expect(last()).toMatchObject({ medicineId: 'crocin650', sub: { medicineId: 'dolo650', taken: true } });
  });
  it('not taken', () => {
    conv.handle('क्रोसिन 650 एक पत्ता');
    conv.handle('नहीं');
    expect(last()).toMatchObject({ medicineId: 'crocin650', sub: { medicineId: 'dolo650', taken: false } });
  });
  it('part in stock, the rest given as the same-salt medicine: the bill read back names both', () => {
    store.setLang('en');
    conv.handle('pan 40 5 strips');
    conv.handle('yes');
    const r = conv.handle('yes');
    expect(r.text).toMatch(/Pan 40/);
    expect(r.text).toMatch(/Pantocid 40/);
  });
  it('the reply does not mention it', () => {
    conv.handle('क्रोसिन 650 एक पत्ता');
    expect(conv.handle('हाँ').text).not.toMatch(/बचाई|बची बिक्री|saved/);
  });
});
