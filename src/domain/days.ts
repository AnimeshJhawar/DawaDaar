// One calendar day: the day a line names ("5 दिसंबर", "5 tarikh", "pichhle somvar", "3 din pehle"), and that day's report.

import { dayKey, salesByHour, topSellers } from './insights';
import { missedSummary } from './missed';
import { readNumber } from './numbers';
import { salesSummary } from './periods';
import type { AppState, Batch, Bill, Medicine } from './types';
import { canon, MONTHS, N } from './vocabulary';

// Sunday first, as Date.getDay() counts.
const WEEKDAYS: string[][] = [
  ['sunday', 'ravivar', 'raviwar', 'रविवार', 'itvaar', 'itwar', 'इतवार'], ['monday', 'somvar', 'somwar', 'सोमवार'],
  ['tuesday', 'mangalvar', 'mangalwar', 'मंगलवार'], ['wednesday', 'budhvar', 'budhwar', 'बुधवार'],
  ['thursday', 'guruvar', 'guruwar', 'गुरुवार', 'brihaspativar', 'बृहस्पतिवार'], ['friday', 'shukravar', 'shukrawar', 'शुक्रवार'],
  ['saturday', 'shanivar', 'shaniwar', 'शनिवार'],
].map(N);
export const DATE_WORD = N(['तारीख', 'तारीक', 'tarikh', 'tareekh', 'tarik', 'date']);
const DAYS_WORD = N(['दिन', 'din', 'day', 'days']);
const AGO = N(['पहले', 'pehle', 'pahle', 'ago', 'back']);
const LAST = N(['पिछले', 'पिछला', 'pichhle', 'pichle', 'pichla', 'last', 'previous']);
const PARSO = N(['परसों', 'parso', 'parson', 'parsoon']);
const KAL = N(['कल', 'kal', 'yesterday']);
const AAJ = N(['आज', 'aaj', 'aj', 'today']);

const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const back = (now: Date, days: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
/** The date, if that day exists in that month ("31 November" does not). */
const real = (y: number, m: number, d: number) => (new Date(y, m, d).getDate() === d && new Date(y, m, d).getMonth() === ((m % 12) + 12) % 12 ? new Date(y, m, d) : null);

/** A day of the month said as a number: "5", "paanch", "5th". */
function dayNumber(t: string[], i: number): { value: number; len: number } | null {
  const ord = /^(\d{1,2})(st|nd|rd|th)$/.exec(t[i] ?? '');
  const n = ord ? { value: Number(ord[1]), len: 1 } : readNumber(t, i);
  if (!n || !Number.isInteger(n.value) || n.value < 1 || n.value > 31) return null;
  // "5th" can come split as "5 th".
  return ['st', 'nd', 'rd', 'th'].includes(t[i + n.len] ?? '') ? { value: n.value, len: n.len + 1 } : n;
}
const monthOf = (w: string | undefined) => (w !== undefined && Object.hasOwn(MONTHS, w) ? MONTHS[w] - 1 : -1);

/** The past day a line names, as YYYY-MM-DD, or null. A month day still to come this year is last year's. */
export const dayIn = (text: string, now: Date = new Date()): string | null => daySaid(text, now)?.day ?? null;

/** The day a line names, and whether it was only "आज" or "कल" (which the period reports already answer). */
export function daySaid(text: string, now: Date = new Date()): { day: string; plain: boolean } | null {
  const d = dateIn(text, now);
  return d ? { day: d, plain: false } : plainDay(text, now);
}
function plainDay(text: string, now: Date): { day: string; plain: boolean } | null {
  const t = canon(text).split(' ');
  if (t.some((x) => KAL.includes(x))) return { day: back(now, 1), plain: true };
  if (t.some((x) => AAJ.includes(x))) return { day: back(now, 0), plain: true };
  return null;
}
function dateIn(text: string, now: Date): string | null {
  const t = canon(text).split(' ').filter(Boolean);
  if (!t.length) return null;
  const today = startOf(now);
  for (let i = 0; i < t.length; i++) {
    const n = dayNumber(t, i);
    if (!n) continue;
    const next = t[i + n.len];
    // "3 din pehle", "3 days ago".
    if (DAYS_WORD.includes(next) && AGO.includes(t[i + n.len + 1])) return back(now, n.value);
    // "5 december", "december 5".
    const month = monthOf(next) >= 0 ? monthOf(next) : monthOf(t[i - 1]);
    if (month >= 0) {
      const d = real(now.getFullYear(), month, n.value);
      if (!d) return null;
      return dayKey(d > today ? new Date(d.getFullYear() - 1, month, n.value) : d);
    }
    // "5 tarikh": this month's, or last month's when that day is still to come.
    if (DATE_WORD.includes(next)) {
      const d = real(now.getFullYear(), now.getMonth(), n.value);
      if (d && d <= today) return dayKey(d);
      const prev = real(now.getFullYear(), now.getMonth() - 1, n.value);
      return prev ? dayKey(prev) : null;
    }
  }
  const wd = WEEKDAYS.findIndex((w) => t.some((x) => w.includes(x)));
  if (wd >= 0) {
    let ago = (now.getDay() - wd + 7) % 7;
    if (ago === 0 && t.some((x) => LAST.includes(x))) ago = 7;
    return back(now, ago);
  }
  if (t.some((x) => PARSO.includes(x))) return back(now, 2);
  return null;
}

export interface DayReport {
  day: string;
  total: number;
  count: number;
  average: number;
  byPay: { cash: number; upi: number; udhaar: number };
  creditGiven: number;
  creditBack: number;
  missed: { count: number; value: number };
  /** Deliveries that came in that day. */
  received: number;
  receivedBatches: Batch[];
  supplierBilled: number;
  supplierPaid: number;
  top: { medicine: Medicine; qty: number; amount: number }[];
  byHour: { hour: number; total: number; count: number }[];
  /** Every bill of the day, earliest first. */
  bills: Bill[];
}

/** Everything that happened in the shop on one day. */
export function dayReport(s: Pick<AppState, 'bills' | 'ledger' | 'demand' | 'batches' | 'meds' | 'supplierLedger'>, day: string): DayReport {
  const [y, m, d] = day.split('-').map(Number);
  const from = new Date(y, m - 1, d).getTime();
  const to = new Date(y, m - 1, d + 1).getTime();
  const on = (at: number) => at >= from && at < to;
  const bills = s.bills.filter((b) => on(b.at)).sort((a, b) => a.at - b.at);
  const sum = salesSummary(bills);
  const paid = (p: Bill['payment']) => bills.filter((b) => b.payment === p).reduce((n, b) => n + b.total, 0);
  const ledger = s.ledger.filter((e) => on(e.at));
  const sup = (s.supplierLedger ?? []).filter((e) => on(e.at));
  const receivedBatches = s.batches.filter((b) => on(b.receivedAt));
  return {
    day, ...sum,
    byPay: { cash: paid('cash'), upi: paid('upi'), udhaar: paid('udhaar') },
    creditGiven: ledger.filter((e) => e.amount > 0).reduce((n, e) => n + e.amount, 0),
    creditBack: ledger.filter((e) => e.amount < 0).reduce((n, e) => n - e.amount, 0),
    missed: missedSummary(s.demand.filter((x) => on(x.at)), s.meds),
    received: receivedBatches.length,
    receivedBatches,
    supplierBilled: sup.filter((e) => e.amount > 0).reduce((n, e) => n + e.amount, 0),
    supplierPaid: sup.filter((e) => e.amount < 0).reduce((n, e) => n - e.amount, 0),
    top: topSellers(bills, s.meds, 5),
    byHour: salesByHour(bills),
    bills,
  };
}
