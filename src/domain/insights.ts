import { periodRange, type Period, type Range } from './periods';
import type { Bill, Demand, Medicine } from './types';

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function salesByDay(bills: Bill[], today: Date = new Date(), days = 7): { date: string; total: number; count: number }[] {
  const rows = Array.from({ length: days }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - i));
    return { date: dayKey(d), total: 0, count: 0 };
  });
  const index = new Map(rows.map((r, i) => [r.date, i]));
  for (const b of bills) {
    const i = index.get(dayKey(new Date(b.at)));
    if (i === undefined) continue;
    rows[i].total = Math.round((rows[i].total + b.total) * 100) / 100;
    rows[i].count += 1;
  }
  return rows;
}

export function topSellers(bills: Bill[], meds: Medicine[], n = 5): { medicine: Medicine; qty: number; amount: number }[] {
  const acc = new Map<string, { qty: number; amount: number }>();
  for (const b of bills) for (const l of b.lines) {
    const a = acc.get(l.medicineId) ?? { qty: 0, amount: 0 };
    a.qty += l.qty;
    a.amount = Math.round((a.amount + l.amount) * 100) / 100;
    acc.set(l.medicineId, a);
  }
  return [...acc.entries()]
    .map(([id, v]) => ({ medicine: meds.find((m) => m.id === id)!, ...v }))
    .filter((x) => x.medicine)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n);
}

export function mostMissed(demand: Demand[], meds: Medicine[], n = 5): { medicine: Medicine; count: number }[] {
  const acc = new Map<string, number>();
  for (const d of demand) acc.set(d.medicineId, (acc.get(d.medicineId) ?? 0) + 1);
  return [...acc.entries()]
    .map(([id, count]) => ({ medicine: meds.find((m) => m.id === id)!, count }))
    .filter((x) => x.medicine)
    .sort((a, b) => b.count - a.count)
    .slice(0, n);
}

/** Sales per hour of the day (0 to 23) for bills already filtered to a day. */
export function salesByHour(bills: Bill[]): { hour: number; total: number; count: number }[] {
  const rows = Array.from({ length: 24 }, (_, hour) => ({ hour, total: 0, count: 0 }));
  for (const b of bills) {
    const row = rows[new Date(b.at).getHours()];
    row.total = Math.round((row.total + b.total) * 100) / 100;
    row.count += 1;
  }
  return rows;
}

const PERIOD_DAYS: Record<Period, number> = { today: 1, yesterday: 1, week: 7, month: 30 };

/** The same stretch of time one period earlier: today so far against yesterday up to the same hour, a week against the week before. */
export const previousRange = (p: Period, now: Date = new Date()): Range =>
  periodRange(p, new Date(now.getFullYear(), now.getMonth(), now.getDate() - PERIOD_DAYS[p], now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds()));

/** Whole-number percent change, or null when there is nothing to compare with. */
export const changePct = (current: number, previous: number): number | null =>
  previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
