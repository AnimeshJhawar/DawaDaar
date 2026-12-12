// Missed sales in rupees, the ones won back, and what to order next, with a reason for each.
import { describe, expect, it } from 'vitest';
import { missedSummary, missedValue, orderSuggestions, suggestionReason, wonBack } from '../src/domain/missed';
import type { Batch, Bill, Demand, OrderLine } from '../src/domain/types';
import { MEDS } from './fixtures';

const NOW = new Date(2026, 11, 12, 15);
const ago = (d: number, h = 11) => new Date(2026, 11, 12 - d, h).getTime();
const miss = (medicineId: string, daysAgo: number, qty = 15, h = 11): Demand => ({ id: `d-${medicineId}-${daysAgo}-${h}-${qty}`, medicineId, at: ago(daysAgo, h), qty, source: 'counter' });
const batch = (medicineId: string, receivedDaysAgo: number, qty = 150): Batch => ({ id: `b-${medicineId}-${receivedDaysAgo}`, medicineId, batchNo: null, expiry: '2028-01', qty, mrp: 30, supplierId: null, receivedAt: ago(receivedDaysAgo, 9) });
const sale = (medicineId: string, daysAgo: number, qty = 15, amount = 30, h = 12): Bill => ({
  id: `bill-${medicineId}-${daysAgo}-${h}`, at: ago(daysAgo, h), total: amount, payment: 'cash', customerId: null,
  lines: [{ medicineId, batchId: 'x', qty, saleUnit: 'strip', amount }],
});
const order = (medicineId: string, status: OrderLine['status']): OrderLine => ({ id: `o-${medicineId}`, medicineId, qty: 5, supplierId: null, status, at: ago(1) });

describe('a missed sale has a value in rupees', () => {
  it('a strip medicine is its strips at MRP', () => {
    expect(missedValue(miss('dolo650', 0, 15), MEDS)).toBe(30);
    expect(missedValue(miss('dolo650', 0, 45), MEDS)).toBe(90);
  });
  it('loose tablets are their share of the strip, to the rupee', () => {
    expect(missedValue(miss('dolo650', 0, 7), MEDS)).toBe(14);
  });
  it('a bottle is its count at MRP', () => {
    expect(missedValue(miss('benadryl', 0, 2), MEDS)).toBe(240);
  });
  it('a record of a medicine no longer on the list is worth nothing, not an error', () => {
    expect(missedValue(miss('gone', 0), MEDS)).toBe(0);
  });
  it('a list of misses gives both the count and the rupees', () => {
    expect(missedSummary([miss('dolo650', 0), miss('benadryl', 0, 1), miss('telma40', 1, 30)], MEDS)).toEqual({ count: 3, value: 210 });
  });
});

describe('a missed sale is won back when the medicine came in and then sold', () => {
  const meds = MEDS;
  it('missed, stocked in, then sold within 14 days: won back, at what the sale brought', () => {
    const w = wonBack([miss('dolo650', 10)], { bills: [sale('dolo650', 6)], batches: [batch('dolo650', 8)], meds });
    expect(w).toMatchObject({ count: 1, value: 30 });
  });
  it('a sale before the stock came in does not count', () => {
    const w = wonBack([miss('dolo650', 10)], { bills: [sale('dolo650', 9)], batches: [batch('dolo650', 8)], meds });
    expect(w.count).toBe(0);
  });
  it('a sale with no stock-in after the miss does not count (it was sold from old stock)', () => {
    const w = wonBack([miss('dolo650', 10)], { bills: [sale('dolo650', 6)], batches: [batch('dolo650', 40)], meds });
    expect(w.count).toBe(0);
  });
  it('a sale more than 14 days after the miss does not count', () => {
    const w = wonBack([miss('dolo650', 20)], { bills: [sale('dolo650', 3)], batches: [batch('dolo650', 18)], meds });
    expect(w.count).toBe(0);
  });
  it('one sale cannot win back two misses', () => {
    const w = wonBack([miss('dolo650', 10, 15, 10), miss('dolo650', 10, 15, 11)], { bills: [sale('dolo650', 6, 15, 30)], batches: [batch('dolo650', 8)], meds });
    expect(w).toMatchObject({ count: 1, value: 30 });
  });
  it('a sale bigger than the miss counts only the part that covers the miss', () => {
    const w = wonBack([miss('dolo650', 10, 15)], { bills: [sale('dolo650', 6, 45, 90)], batches: [batch('dolo650', 8)], meds });
    expect(w).toMatchObject({ count: 1, value: 30 });
  });
  it('another medicine selling does not win it back', () => {
    const w = wonBack([miss('dolo650', 10)], { bills: [sale('telma40', 6)], batches: [batch('dolo650', 8), batch('telma40', 8)], meds });
    expect(w.count).toBe(0);
  });
  it('a sale that covers only part of the miss is not a win back', () => {
    const w = wonBack([miss('dolo650', 10, 150)], { bills: [sale('dolo650', 6, 15, 30)], batches: [batch('dolo650', 8)], meds });
    expect(w.count).toBe(0);
  });
  it('a part-covered miss leaves the sale for a later miss it does cover', () => {
    const w = wonBack([miss('dolo650', 10, 150, 10), miss('dolo650', 10, 15, 11)], { bills: [sale('dolo650', 6, 15, 30)], batches: [batch('dolo650', 8)], meds });
    expect(w).toMatchObject({ count: 1, value: 30 });
  });
  it('a sale goes to the oldest miss it covers, whichever period is shown, so it is never counted twice', () => {
    const older = miss('dolo650', 1), newer = miss('dolo650', 0, 15, 9);
    const s = { bills: [sale('dolo650', 0, 15, 30, 14)], batches: [{ ...batch('dolo650', 0), receivedAt: ago(0, 11) }], meds, demand: [older, newer] };
    expect(wonBack([older], s).count).toBe(1);
    expect(wonBack([newer], s).count).toBe(0);
  });
  it('says which misses were won back', () => {
    const d = miss('dolo650', 10);
    expect([...wonBack([d, miss('telma40', 10)], { bills: [sale('dolo650', 6)], batches: [batch('dolo650', 8)], meds }).ids]).toEqual([d.id]);
  });
});

describe('what to order next: a ranked list, each with its reason', () => {
  const base = { meds: MEDS, bills: [] as Bill[], batches: [] as Batch[], orders: [] as OrderLine[], demand: [] as Demand[] };
  it('asked today first, then this week, then runs out soon, then often missed', () => {
    // Telma sells 2 strips a day for 30 days (14 a week) and has 3 strips left.
    const bills = Array.from({ length: 30 }, (_, i) => sale('telma40', i + 1, 30, 60));
    const list = orderSuggestions({ ...base, bills, batches: [batch('telma40', 40, 45)],
      demand: [miss('montairlc', 20), miss('montairlc', 25), miss('pantocid', 3), miss('dolo650', 0)] }, NOW);
    expect(list.map((x) => [x.medicine.id, x.why])).toEqual([['dolo650', 'today'], ['pantocid', 'week'], ['telma40', 'runout'], ['montairlc', 'often']]);
  });
  it('the reasons are said plainly, with the numbers', () => {
    const bills = Array.from({ length: 30 }, (_, i) => sale('telma40', i + 1, 30, 60));
    const list = orderSuggestions({ ...base, bills, batches: [batch('telma40', 40, 45)],
      demand: [miss('dolo650', 0), miss('dolo650', 0, 15, 12), miss('pantocid', 3), miss('pantocid', 4), miss('pantocid', 5), miss('montairlc', 20), miss('montairlc', 25)] }, NOW);
    const en = list.map((x) => suggestionReason(x, false));
    expect(en).toEqual(['Asked 2 times today', 'Asked 3 times this week', 'Sells about 14 strips a week, 3 left', 'Asked 2 times in 30 days']);
    expect(suggestionReason(list[0], true)).toBe('आज 2 बार माँगी');
    expect(suggestionReason(list[2], true)).toBe('हफ्ते में करीब 14 पत्ते बिकते हैं, 3 बचे');
  });
  it('a bottle is said in pieces, and one left is singular', () => {
    const x = { medicine: MEDS.find((m) => m.id === 'benadryl')!, why: 'runout' as const, perWeek: 4, left: 1 };
    expect(suggestionReason(x, false)).toBe('Sells about 4 pieces a week, 1 left');
    expect(suggestionReason(x, true)).toBe('हफ्ते में करीब 4 पीस बिकते हैं, 1 बचा');
  });
  it('a medicine already on an open or sent order is not suggested', () => {
    const list = orderSuggestions({ ...base, demand: [miss('dolo650', 0), miss('telma40', 0), miss('pantocid', 0)], orders: [order('dolo650', 'open'), order('telma40', 'sent'), order('pantocid', 'received')] }, NOW);
    expect(list.map((x) => x.medicine.id)).toEqual(['pantocid']);
  });
  it('a medicine with plenty left is not suggested for running out', () => {
    const bills = Array.from({ length: 30 }, (_, i) => sale('telma40', i + 1, 15, 30));
    expect(orderSuggestions({ ...base, bills, batches: [batch('telma40', 40, 300)] }, NOW)).toEqual([]);
  });
  it('a single miss a month ago is not "often"', () => {
    expect(orderSuggestions({ ...base, demand: [miss('montairlc', 20)] }, NOW)).toEqual([]);
  });
  it('a medicine shows once, under its strongest reason', () => {
    const list = orderSuggestions({ ...base, demand: [miss('dolo650', 0), miss('dolo650', 3), miss('dolo650', 20)] }, NOW);
    expect(list.map((x) => [x.medicine.id, x.why])).toEqual([['dolo650', 'today']]);
  });
  it('a miss from before the medicine was last stocked in is already dealt with, so not suggested', () => {
    expect(orderSuggestions({ ...base, demand: [miss('pantocid', 3), miss('montairlc', 20), miss('montairlc', 25)], batches: [batch('pantocid', 2), batch('montairlc', 10)] }, NOW)).toEqual([]);
  });
  it('a miss at the same moment as a stock-in still counts (the stock did not cover it)', () => {
    const d = miss('pantocid', 3);
    expect(orderSuggestions({ ...base, demand: [d], batches: [{ ...batch('pantocid', 3), receivedAt: d.at }] }, NOW).map((x) => x.why)).toEqual(['week']);
  });
  it('a miss after the last stock-in still counts', () => {
    expect(orderSuggestions({ ...base, demand: [miss('pantocid', 3)], batches: [batch('pantocid', 5)] }, NOW).map((x) => x.why)).toEqual(['week']);
  });
  it('a missed record of a medicine no longer on the list is skipped', () => {
    expect(orderSuggestions({ ...base, demand: [miss('gone', 0)] }, NOW)).toEqual([]);
  });
});
