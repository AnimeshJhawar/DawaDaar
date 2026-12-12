// The numbers on Home, from the shop's own records.
import { balance } from './ledger';
import { missedSummary } from './missed';
import type { AppState } from './types';

const dayStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

export function todayNumbers(s: AppState, now: Date = new Date()) {
  const today = dayStart(now);
  const yesterday = today - 86_400_000;
  const bills = s.bills.filter((b) => b.at >= today);
  const before = s.bills.filter((b) => b.at >= yesterday && b.at < today);
  const sales = bills.reduce((n, b) => n + b.total, 0);
  const prev = before.reduce((n, b) => n + b.total, 0);
  const owed = s.customers.map((c) => balance(c.id, s.ledger)).filter((x) => x > 0);
  const missed = missedSummary(s.demand.filter((d) => d.at >= today), s.meds);
  return {
    sales,
    bills: bills.length,
    byVoice: bills.filter((b) => b.byVoice).length,
    // Percent change from yesterday; none when yesterday had no sales to compare with.
    vsYesterday: prev > 0 ? Math.round(((sales - prev) / prev) * 100) : null,
    udhaarDue: owed.reduce((n, x) => n + x, 0),
    udhaarCustomers: owed.length,
    missed: missed.count,
    // What today's misses were worth at MRP.
    missedValue: missed.value,
  };
}
