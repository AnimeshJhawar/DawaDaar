// The order book: what to get from each supplier, one card per supplier, each line with a plain reason. It holds what
// the owner wrote ("इसको लिख लेना"), what ran out (stock at zero, or said out by voice), what is low or about to run out
// at its own selling rate, and what customers asked for more than once. A medicine asked for once, with nothing else
// against it, is kept apart: visible, never pushed. Medicines already sent to a supplier are left out.
import { lowStock } from './inventory';
import { sellingRate, suggestionReason } from './missed';
import type { AppState, Medicine, OrderLine } from './types';

const DAY = 86_400_000;

export type BookReason =
  | { kind: 'written' }
  | { kind: 'out' }
  | { kind: 'asked'; today: number; week: number }
  | { kind: 'runout'; perWeek: number; left: number }
  | { kind: 'low'; left: number };
/** A line: written in the book (order set) or waiting for a yes (order null, at the quantity suggested). */
export type BookLine = { medicine: Medicine; qty: number; order: OrderLine | null; reasons: BookReason[] };
export type BookCard = { supplierId: string | null; lines: BookLine[] };
export type Book = { cards: BookCard[]; once: BookLine[] };

type Shop = Pick<AppState, 'meds' | 'bills' | 'batches' | 'orders' | 'demand' | 'stockouts'>;

export function orderBook(s: Shop, now: Date = new Date()): Book {
  const t = now.getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sent = new Set(s.orders.filter((o) => o.status === 'sent').map((o) => o.medicineId));
  const open = new Map(s.orders.filter((o) => o.status === 'open').map((o) => [o.medicineId, o]));
  const low = new Set(lowStock(s.meds, s.batches, now).map((m) => m.id));
  const cards = new Map<string | null, BookLine[]>();
  const once: BookLine[] = [];
  for (const m of s.meds) {
    const order = open.get(m.id) ?? null;
    if (!order && sent.has(m.id)) continue;
    // What happened before the medicine was last stocked in has been dealt with.
    const lastIn = s.batches.filter((b) => b.medicineId === m.id && b.receivedAt <= t).reduce((x, b) => Math.max(x, b.receivedAt), -Infinity);
    const asked = s.demand.filter((d) => d.medicineId === m.id && d.at <= t && d.at >= lastIn);
    const askedToday = asked.filter((d) => d.at >= today).length, askedWeek = asked.filter((d) => d.at >= t - 7 * DAY).length;
    const { perWeek, left } = sellingRate(m, s, now);
    const runout = perWeek >= 1 && left < perWeek;
    const saidOut = (s.stockouts ?? []).some((x) => x.medicineId === m.id && x.at >= lastIn);
    // Out means the shop carries it: stocked or sold before, or set up with a usual supplier. A medicine only added
    // from the catalogue when a customer asked (no supplier, never stocked) is not out, just asked for.
    const carried = !!m.defaultSupplierId || lastIn > -Infinity || s.bills.some((b) => b.lines.some((l) => l.medicineId === m.id));
    const reasons: BookReason[] = [];
    if (order) reasons.push({ kind: 'written' });
    if (askedWeek) reasons.push({ kind: 'asked', today: askedToday, week: askedWeek });
    if ((left === 0 && carried) || saidOut) reasons.push({ kind: 'out' });
    else if (runout) reasons.push({ kind: 'runout', perWeek, left });
    else if (low.has(m.id) && carried) reasons.push({ kind: 'low', left });
    if (!reasons.length) continue;
    const qty = order ? order.qty : Math.max(1, m.reorderLevel, runout ? perWeek * 2 - left : 0);
    const line: BookLine = { medicine: m, qty, order, reasons };
    // Asked once and nothing else against it: kept apart.
    if (!order && reasons.length === 1 && askedWeek === 1) { once.push(line); continue; }
    const sup = order ? order.supplierId : m.defaultSupplierId;
    cards.set(sup, [...(cards.get(sup) ?? []), line]);
  }
  const score = (l: BookLine) => {
    const a = l.reasons.find((r) => r.kind === 'asked');
    // Repeated asks first: the week's count (today's included), then today's.
    const asked = a && a.kind === 'asked' ? a.week * 1000 + a.today * 100 : 0;
    const has = (k: BookReason['kind']) => l.reasons.some((r) => r.kind === k);
    return asked + (has('out') ? 50 : 0) + (has('runout') || has('low') ? 10 : 0) + (has('written') ? 1 : 0);
  };
  const list = [...cards.entries()].map(([supplierId, lines]) => ({ supplierId, lines: lines.sort((a, b) => score(b) - score(a)) }));
  // Suppliers with something written first, then the most to get; lines with no supplier last.
  list.sort((a, b) => Number(b.supplierId !== null) - Number(a.supplierId !== null)
    || b.lines.filter((l) => l.order).length - a.lines.filter((l) => l.order).length || b.lines.length - a.lines.length);
  return { cards: list, once };
}

/** The lines waiting for a decision: suggested, not yet written. The order book's badge. */
export const waitingCount = (b: Book): number => b.cards.reduce((n, c) => n + c.lines.filter((l) => !l.order).length, 0);

/** The reason in a few words. */
export function bookReason(r: BookReason, m: Medicine, hi: boolean): string {
  switch (r.kind) {
    case 'written': return hi ? 'आपने लिखवाया' : 'You wrote it down';
    case 'out': return hi ? 'खत्म' : 'Out of stock';
    case 'low': return hi ? `${r.left} ${r.left === 1 ? 'बचा' : 'बचे'}` : `${r.left} left`;
    case 'runout': return suggestionReason({ medicine: m, why: 'runout', perWeek: r.perWeek, left: r.left }, hi);
    case 'asked':
      if (r.today) return hi ? (r.today === 1 ? 'आज पूछी' : `आज ${r.today} बार पूछी`) : r.today === 1 ? 'Asked today' : `Asked ${r.today} times today`;
      return hi ? (r.week === 1 ? 'इस हफ्ते पूछी' : `इस हफ्ते ${r.week} बार`) : r.week === 1 ? 'Asked this week' : `Asked ${r.week} times this week`;
  }
}
