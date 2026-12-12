// Missed sales in money: what each one was worth, which were won back once the medicine came in and sold,
// and what to order next, with a plain reason for each.
import { stockOf } from './inventory';
import type { AppState, Batch, Bill, Demand, Medicine } from './types';

const DAY = 86_400_000;

/** A missed sale at today's MRP: its strips for a strip medicine, else its pieces, to the rupee. */
export function missedValue(d: Demand, meds: Medicine[]): number {
  const m = meds.find((x) => x.id === d.medicineId);
  if (!m) return 0;
  return Math.round(m.unit === 'strip' ? (d.qty / m.packSize) * m.mrp : d.qty * m.mrp);
}

export function missedSummary(demand: Demand[], meds: Medicine[]): { count: number; value: number } {
  return { count: demand.length, value: demand.reduce((n, d) => n + missedValue(d, meds), 0) };
}

/**
 * Misses won back: within `days` of the miss the same medicine was stocked in, and then sold after that stock-in in
 * at least the quantity that was missed. Sales are shared out to all the shop's misses (s.demand, else `demand`)
 * oldest first, so one sale never wins back two misses, whichever period a screen shows. A miss the sales only
 * partly cover is not won back and takes nothing. Counted and valued for `demand` only: the misses on screen.
 */
export function wonBack(demand: Demand[], s: { bills: Bill[]; batches: Batch[]; meds: Medicine[]; demand?: Demand[] }, days = 14): { count: number; value: number; ids: Set<string> } {
  const used = new Map<string, number>();
  const bills = [...s.bills].sort((a, b) => a.at - b.at);
  const won = new Map<string, number>();
  for (const d of [...(s.demand ?? demand)].sort((a, b) => a.at - b.at)) {
    const end = d.at + days * DAY;
    const restock = s.batches.filter((b) => b.medicineId === d.medicineId && b.receivedAt > d.at && b.receivedAt <= end).reduce((t, b) => Math.min(t, b.receivedAt), Infinity);
    if (restock === Infinity || d.qty <= 0) continue;
    let need = d.qty;
    let got = 0;
    const takes: [string, number][] = [];
    for (const b of bills) {
      if (need <= 0 || b.at > end) break;
      if (b.at <= restock) continue;
      b.lines.forEach((l, i) => {
        if (need <= 0 || l.medicineId !== d.medicineId || l.qty <= 0) return;
        const key = `${b.id}:${i}`;
        const take = Math.min(l.qty - (used.get(key) ?? 0), need);
        if (take <= 0) return;
        takes.push([key, take]);
        got += (l.amount * take) / l.qty;
        need -= take;
      });
    }
    if (need > 0) continue;
    for (const [key, take] of takes) used.set(key, (used.get(key) ?? 0) + take);
    won.set(d.id, got);
  }
  const ids = new Set(demand.filter((d) => won.has(d.id)).map((d) => d.id));
  return { count: ids.size, value: Math.round([...ids].reduce((n, id) => n + won.get(id)!, 0)), ids };
}

export type Suggestion =
  | { medicine: Medicine; why: 'today' | 'week' | 'often'; count: number }
  | { medicine: Medicine; why: 'runout'; perWeek: number; left: number };

const RANK = { today: 0, week: 1, runout: 2, often: 3 } as const;

/** Strips (pieces for a non-strip medicine) sold a week over the last 30 days, and whole strips left now. */
export function sellingRate(m: Medicine, s: Pick<AppState, 'bills' | 'batches'>, now: Date = new Date()): { perWeek: number; left: number } {
  const t = now.getTime();
  const sold = s.bills.filter((b) => b.at >= t - 30 * DAY && b.at <= t).reduce((n, b) => n + b.lines.filter((l) => l.medicineId === m.id).reduce((k, l) => k + l.qty, 0), 0);
  const per = m.unit === 'strip' ? m.packSize : 1;
  return { perWeek: Math.round((sold / per / 30) * 7), left: Math.floor(stockOf(m.id, s.batches, now) / per) };
}

/**
 * What to order next, strongest reason first: asked for today, asked this week, runs out within a week at its own
 * selling rate over the last 30 days, asked twice or more in 30 days. Medicines with an open or sent order are
 * left out, and so are misses from before the medicine's last stock-in; each medicine shows once, under its
 * strongest reason.
 */
export function orderSuggestions(s: Pick<AppState, 'meds' | 'bills' | 'batches' | 'orders' | 'demand'>, now: Date = new Date()): Suggestion[] {
  const t = now.getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ordered = new Set(s.orders.filter((o) => o.status !== 'received').map((o) => o.medicineId));
  const out: Suggestion[] = [];
  for (const m of s.meds) {
    if (ordered.has(m.id)) continue;
    // A miss from before the medicine was last stocked in has been dealt with already. A stock-in at the very same
    // moment did not cover it (as for won back, which needs the stock-in after the miss).
    const lastIn = s.batches.filter((b) => b.medicineId === m.id && b.receivedAt <= t).reduce((x, b) => Math.max(x, b.receivedAt), -Infinity);
    const asked = s.demand.filter((d) => d.medicineId === m.id && d.at <= t && d.at >= lastIn);
    const since = (from: number) => asked.filter((d) => d.at >= from).length;
    const onToday = since(today), inWeek = since(t - 7 * DAY), inMonth = since(t - 30 * DAY);
    if (onToday) { out.push({ medicine: m, why: 'today', count: onToday }); continue; }
    if (inWeek) { out.push({ medicine: m, why: 'week', count: inWeek }); continue; }
    const { perWeek, left } = sellingRate(m, s, now);
    if (perWeek >= 1 && left < perWeek) { out.push({ medicine: m, why: 'runout', perWeek, left }); continue; }
    if (inMonth >= 2) out.push({ medicine: m, why: 'often', count: inMonth });
  }
  const weight = (x: Suggestion) => (x.why === 'runout' ? x.left / x.perWeek : -x.count);
  return out.sort((a, b) => RANK[a.why] - RANK[b.why] || weight(a) - weight(b));
}

/** The reason in a few words, as the Orders screen shows it. */
export function suggestionReason(x: Suggestion, hi: boolean): string {
  if (x.why === 'runout') {
    const strip = x.medicine.unit === 'strip';
    const p = x.perWeek;
    const sells = hi
      ? `हफ्ते में करीब ${p} ${strip ? (p === 1 ? 'पत्ता बिकता है' : 'पत्ते बिकते हैं') : (p === 1 ? 'पीस बिकता है' : 'पीस बिकते हैं')}`
      : `Sells about ${p} ${strip ? (p === 1 ? 'strip' : 'strips') : (p === 1 ? 'piece' : 'pieces')} a week`;
    const left = x.left === 0 ? (hi ? 'खत्म है' : 'none left') : hi ? `${x.left} ${x.left === 1 ? 'बचा' : 'बचे'}` : `${x.left} left`;
    return `${sells}, ${left}`;
  }
  const n = x.count;
  const when = { today: ['आज', 'today'], week: ['इस हफ्ते', 'this week'], often: ['30 दिन में', 'in 30 days'] }[x.why];
  if (n === 1) return hi ? `${when[0]} माँगी` : `Asked ${when[1]}`;
  return hi ? `${when[0]} ${n} बार माँगी` : `Asked ${n} times ${when[1]}`;
}
