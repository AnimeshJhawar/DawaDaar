import type { Bill } from './types';

/** The periods sales are asked about and filtered by. */
export type Period = 'today' | 'yesterday' | 'week' | 'month';
export type Range = { from: number; to: number };

const dayStart = (d: Date, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();

/** From the start of the first day to now (or to the end of yesterday). "week" is today and the 6 days before it. */
export function periodRange(p: Period, now: Date = new Date()): Range {
  if (p === 'yesterday') return { from: dayStart(now, 1), to: dayStart(now) - 1 };
  const back = p === 'today' ? 0 : p === 'week' ? 6 : 29;
  return { from: dayStart(now, back), to: now.getTime() };
}

export const billsIn = (bills: Bill[], r: Range) => bills.filter((b) => b.at >= r.from && b.at <= r.to);

export function salesSummary(bills: Bill[]): { total: number; count: number; average: number } {
  const total = bills.reduce((n, b) => n + b.total, 0);
  return { total, count: bills.length, average: bills.length ? Math.round(total / bills.length) : 0 };
}
