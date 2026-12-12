// Reports follow a date filter: sales by hour for a single day, the previous period for the change on the sales
// figure, and a demo shop with a month of bills to filter.
import { describe, expect, it } from 'vitest';
import { demoState } from '../src/data/seed';
import { changePct, previousRange, salesByDay, salesByHour, topSellers } from '../src/domain/insights';
import { billsIn, periodRange, salesSummary } from '../src/domain/periods';
import type { Bill } from '../src/domain/types';

const now = new Date(2026, 10, 29, 15, 30);
const bill = (id: string, at: Date, total: number, medicineId = 'dolo650'): Bill => ({
  id, at: at.getTime(), total, payment: 'cash', customerId: null,
  lines: [{ medicineId, batchId: `b-${medicineId}-0`, qty: 15, saleUnit: 'strip', amount: total }],
});

describe('salesByHour', () => {
  it('puts each bill in the hour it was made, with 24 rows', () => {
    const rows = salesByHour([bill('a', new Date(2026, 10, 29, 9, 5), 100), bill('b', new Date(2026, 10, 29, 9, 55), 50.5), bill('c', new Date(2026, 10, 29, 14), 20)]);
    expect(rows).toHaveLength(24);
    expect(rows[9]).toEqual({ hour: 9, total: 150.5, count: 2 });
    expect(rows[14]).toEqual({ hour: 14, total: 20, count: 1 });
    expect(rows.filter((r) => r.count).length).toBe(2);
  });
  it('is all zeros with no bills', () => expect(salesByHour([]).every((r) => r.total === 0 && r.count === 0)).toBe(true));
});

describe('previousRange', () => {
  it('today so far is compared with yesterday up to the same time', () => {
    expect(previousRange('today', now)).toEqual({ from: new Date(2026, 10, 28).getTime(), to: new Date(2026, 10, 28, 15, 30).getTime() });
  });
  it('yesterday is compared with the whole day before', () => {
    expect(previousRange('yesterday', now)).toEqual({ from: new Date(2026, 10, 27).getTime(), to: new Date(2026, 10, 28).getTime() - 1 });
  });
  it('7 days are compared with the 7 before them, with no gap or overlap', () => {
    const r = previousRange('week', now);
    expect(r.from).toBe(new Date(2026, 10, 16).getTime());
    expect(r.to).toBe(new Date(2026, 10, 22, 15, 30).getTime());
    expect(r.to).toBeLessThan(periodRange('week', now).from + 86_400_000);
  });
  it('30 days are compared with the 30 before them', () => {
    expect(previousRange('month', now).from).toBe(new Date(2026, 9, 1).getTime());
  });
});

describe('changePct', () => {
  it('rounds the change to a whole percent', () => {
    expect(changePct(150, 100)).toBe(50);
    expect(changePct(80, 120)).toBe(-33);
    expect(changePct(100, 100)).toBe(0);
  });
  it('is null when the previous period sold nothing', () => expect(changePct(100, 0)).toBeNull());
});

describe('top sellers within a period', () => {
  it('counts only the bills in the range it is given', () => {
    const s = demoState(now);
    const bills = [bill('old', new Date(2026, 10, 10), 999, 'telma40'), bill('new', new Date(2026, 10, 29, 10), 33)];
    expect(topSellers(billsIn(bills, periodRange('today', now)), s.meds).map((x) => x.medicine.id)).toEqual(['dolo650']);
    expect(topSellers(billsIn(bills, periodRange('month', now)), s.meds)[0].medicine.id).toBe('telma40');
  });
});

describe('the demo shop has a month of bills', () => {
  const s = demoState(now);
  const day = (back: number) => billsIn(s.bills, { from: new Date(2026, 10, 29 - back).getTime(), to: new Date(2026, 10, 30 - back).getTime() - 1 });
  it('every one of the last 30 days has 7 to 13 bills, and nothing is older', () => {
    for (let back = 0; back < 30; back++) expect(day(back).length, `day -${back}`).toBeGreaterThanOrEqual(7);
    for (let back = 0; back < 30; back++) expect(day(back).length, `day -${back}`).toBeLessThanOrEqual(13);
    expect(billsIn(s.bills, periodRange('month', now))).toHaveLength(s.bills.length);
  });
  it('older Sundays are lighter than the average day', () => {
    const counts = Array.from({ length: 23 }, (_, i) => ({ back: i + 7, n: day(i + 7).length }));
    const sundays = counts.filter((c) => new Date(2026, 10, 29 - c.back).getDay() === 0);
    expect(sundays.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...sundays.map((c) => c.n))).toBeLessThanOrEqual(9);
  });
  it('the 30-day chart has a bar for every day, and the month outsells the week', () => {
    expect(salesByDay(s.bills, now, 30).every((d) => d.count > 0)).toBe(true);
    expect(salesSummary(billsIn(s.bills, periodRange('month', now))).total).toBeGreaterThan(salesSummary(billsIn(s.bills, periodRange('week', now))).total * 3);
  });
  it('credit is in the ledger only for credit bills', () => {
    const credit = new Set(s.bills.filter((b) => b.payment === 'udhaar').map((b) => b.id));
    for (const l of s.ledger) if (l.billId) expect(credit.has(l.billId)).toBe(true);
  });
  it('customers and suppliers have 10-digit mobile numbers, all the team\'s own, so the demo never messages a stranger', () => {
    const phones = [...s.customers, ...s.suppliers].map((x) => x.phone ?? '');
    for (const p of phones) expect(p).toMatch(/^[789]\d{9}$/);
    expect(new Set(phones)).toEqual(new Set(['9755605857', '9315673710']));
  });
});
