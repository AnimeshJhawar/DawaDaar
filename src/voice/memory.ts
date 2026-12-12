// The conversation's context: the medicines and customer being talked about, what was last done, and the last lines
// said. It outlives the panel closing and ends with the customer: the bill saved or cancelled, "नया बिल" or "अगला
// ग्राहक", or ten minutes with no line. What was last done is read from the store, not from the conversation.
import type { Intent } from '../domain/intents';
import { matchName } from '../domain/match';
import type { Customer, Medicine, SaleUnit } from '../domain/types';
import * as store from '../store/store';

export type Focus = { medicines: Medicine[]; customer: string | null };
export type BillLine = { medicineId: string; qty: number; unit: SaleUnit };
/** A saved change (the store's own activity entry, which carries its undo), or what one line put on the open bill. */
export type Done = { kind: 'activity'; id: string } | { kind: 'bill'; lines: BillLine[] };
export type Context = { id: string; startedAt: number; lastAt: number; focus: Focus; lastDone: Done | null; said: string[] };

export const IDLE_MS = 10 * 60 * 1000;
const KEEP_MEDICINES = 3;
const KEEP_SAID = 3;

let clock = () => Date.now();
/** The clock the ten minutes are counted on (tests and the exam hold the date still). */
export function setClock(now: () => number): void { clock = now; }

const fresh = (): Context => ({ id: crypto.randomUUID(), startedAt: clock(), lastAt: clock(), focus: { medicines: [], customer: null }, lastDone: null, said: [] });
let ctx = fresh();
const enders = new Set<() => void>();
let ends = 0;
/** Lines and taps so far, and the one in which the last thing was done: a later one about another medicine moves on. */
let turn = 0;
let doneIn = 0;
let movedOn = false;
/** The panel has closed, or a bill was saved, since a medicine was last named: "it" may be stale, so it is filled in
 * only for a question (see withPronouns in understanding.ts). */
let cold = false;
/** The customer of the bill just saved: can still be asked about ("अब उनका कितना हो गया?"), never written to. */
let served: string | null = null;

export const context = (): Context => ctx;
/** Called when a context ends, so what the conversation holds for that customer goes with it. */
export function onContextEnd(fn: () => void): void { enders.add(fn); }
export function resetContext(): void { ctx = fresh(); movedOn = false; cold = false; served = null; ends++; enders.forEach((f) => f()); }
/** How many contexts have ended: a line during which this grows was the last of its conversation. */
export const contextEnds = (): number => ends;
/** Nobody has spoken for ten minutes: the next line starts a new context. */
export const idleNow = (): boolean => clock() - ctx.lastAt > IDLE_MS;
export const lastServed = (): string | null => served;
/** What was last done, while it is still what is being talked about ("one more", "the same for ..."). */
export const stillOnIt = (): Done | null => (movedOn ? null : ctx.lastDone);
export function panelClosed(): void { cold = true; }
/** The owner named a medicine again. */
export function namedAgain(): void { cold = false; }
export const pointingIsCold = (): boolean => cold;

/** Remembers what an intent that ran was about; customers by their name on the shop's list. True when it was about a
 * medicine. pointed: the line only pointed ("उनका"), so the customer of a bill already saved is not brought back. */
export function remember(i: Intent, customers: Customer[], pointed = false): boolean {
  if (i.type === 'many') return i.intents.map((x) => remember(x, customers, pointed)).some(Boolean);
  let medicine = false;
  if (i.type === 'bill.add' && i.items.length) { focusOn(i.items[i.items.length - 1].medicine); medicine = true; }
  if ('medicine' in i && i.medicine && typeof i.medicine === 'object' && 'id' in i.medicine) { focusOn(i.medicine as Medicine); medicine = true; }
  if ('customerName' in i && typeof i.customerName === 'string' && i.customerName) {
    const c = matchName(i.customerName, customers);
    const who = c ? customers.find((x) => x.id === c.id)?.name : null;
    if (who && !(pointed && who === served)) { ctx.focus.customer = who; served = null; }
  }
  return medicine;
}
function focusOn(m: Medicine): void {
  const done = ctx.lastDone;
  // Talk about another medicine moves on from what was done; coming back to the one just billed returns to it.
  const same = done?.kind === 'bill' && done.lines.some((l) => l.medicineId === m.id);
  if (done && turn > doneIn) movedOn = !same;
  ctx.focus.medicines = [m, ...ctx.focus.medicines.filter((x) => x.id !== m.id)].slice(0, KEEP_MEDICINES);
}
export function recall(): { medicine: Medicine | null; customer: string | null } {
  return { medicine: ctx.focus.medicines[0] ?? null, customer: ctx.focus.customer };
}

/** The start of a line or a tap: a context nobody spoke in for ten minutes has ended. True when it just did. */
export function touch(): boolean {
  const idle = idleNow();
  if (idle) resetContext();
  ctx.lastAt = clock();
  turn++;
  return idle;
}
/** The end of a line: the owner's own words, the last few. */
export function heardLine(text: string): void {
  if (text.trim()) ctx.said = [...ctx.said, text.trim()].slice(-KEEP_SAID);
}

// ---------- what the store did ----------
type Seen = { breaks: number; count: number; bill: Map<string, number>; billFor: string | null };
const look = (): Seen => {
  const s = store.getState();
  return { breaks: store.breakCount(), count: s.activity.length, bill: new Map(s.openBill.map((l) => [l.medicineId, l.qty])), billFor: s.billFor ?? null };
};
let seen = look();
/** Several lines put on the bill by one spoken line arrive as several store changes in a row. */
let burst = false;
const did = (d: Done | null) => { ctx.lastDone = d; doneIn = turn; movedOn = false; };

store.subscribe(() => {
  const s = store.getState();
  const was = seen;
  seen = look();
  // The open bill was cancelled, or this is another shop (first load, the demo built again, a shop started empty).
  if (seen.breaks !== was.breaks) { resetContext(); return; }
  ctx.focus.medicines = ctx.focus.medicines.filter((m) => s.meds.some((x) => x.id === m.id));
  // Whose bill it is, however it was named, and a customer just added: that is who is being talked about.
  if (seen.billFor && seen.billFor !== was.billFor) { ctx.focus.customer = seen.billFor; served = null; }
  const added = seen.count > was.count ? s.activity.at(-1)! : null;
  const op = added?.undo;
  if (op?.kind === 'bill') {
    // The customer is finished: nothing said next is written to their account. What was sold and who bought it can
    // still be asked about, until the next bill starts.
    const { medicines, customer } = ctx.focus;
    resetContext();
    ctx.focus.medicines = medicines;
    served = customer;
    cold = true;
    did({ kind: 'activity', id: added!.id });
    return;
  }
  if (!was.bill.size && seen.bill.size) served = null;
  if (op?.kind === 'remove' && op.coll === 'customers') ctx.focus.customer = s.customers.find((c) => c.id === op.id)?.name ?? ctx.focus.customer;
  // Not something the owner did: a customer's own request coming in, and the missed-sale note the bill makes beside
  // a line it just added when stock is short (that line is what was done).
  const beside = burst && ctx.lastDone?.kind === 'bill';
  const byItself = op?.kind === 'remove' && (op.coll === 'requests' || (beside && op.coll === 'demand' && s.demand.find((d) => d.id === op.id)?.source === 'bill'));
  if (added && !byItself) did({ kind: 'activity', id: added.id });
  if (!added) {
    const grown = [...seen.bill].find(([id, qty]) => qty > (was.bill.get(id) ?? 0));
    const m = grown && s.meds.find((x) => x.id === grown[0]);
    const done = ctx.lastDone;
    if (grown && m) {
      const more = grown[1] - (was.bill.get(m.id) ?? 0);
      const strips = m.unit === 'strip' && more % m.packSize === 0;
      const line: BillLine = { medicineId: m.id, qty: strips ? more / m.packSize : more, unit: m.unit !== 'strip' ? 'piece' : strips ? 'strip' : 'tablet' };
      did({ kind: 'bill', lines: burst && done?.kind === 'bill' ? [...done.lines, line] : [line] });
      // What was just put on the bill, however it got there, is what "it" means now.
      focusOn(m);
      cold = false;
      burst = true;
      queueMicrotask(() => { burst = false; });
    } else if (done?.kind === 'bill' && done.lines.some((l) => (seen.bill.get(l.medicineId) ?? 0) < (was.bill.get(l.medicineId) ?? 0))) {
      did(null);
    }
  }
  const done = ctx.lastDone;
  if (done?.kind === 'activity') { const a = s.activity.find((x) => x.id === done.id); if (!a || a.undone) did(null); }
});
