import { describe, expect, it } from 'vitest';
import { billsIn, periodRange, salesSummary } from '../src/domain/periods';
import type { Bill } from '../src/domain/types';

const now = new Date(2026, 10, 29, 15, 0);
const at = (daysAgo: number, h = 10) => new Date(2026, 10, 29 - daysAgo, h).getTime();
const bill = (daysAgo: number, total: number): Bill => ({ id: `b${daysAgo}-${total}`, at: at(daysAgo), lines: [], total, payment: 'cash', customerId: null });
const bills = [bill(0, 100), bill(0, 50), bill(1, 200), bill(6, 70), bill(7, 999), bill(29, 10), bill(30, 5)];

describe('periods', () => {
  it('today is from midnight to now', () => expect(salesSummary(billsIn(bills, periodRange('today', now)))).toEqual({ total: 150, count: 2, average: 75 }));
  it('yesterday is the whole previous day', () => expect(salesSummary(billsIn(bills, periodRange('yesterday', now))).total).toBe(200));
  it('the last 7 days include today and the 6 before it', () => expect(salesSummary(billsIn(bills, periodRange('week', now))).total).toBe(420));
  it('the last 30 days include today and the 29 before it', () => expect(salesSummary(billsIn(bills, periodRange('month', now))).total).toBe(1429));
  it('an empty period averages zero', () => expect(salesSummary([])).toEqual({ total: 0, count: 0, average: 0 }));
});
