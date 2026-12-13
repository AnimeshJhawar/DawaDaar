// The second reader. With its setting on, a line the rules gave up on, or read but with a risk marker, also goes to
// the AI, with the names being talked about and the owner's own last lines. Its answer never saves by itself: every
// name and number is checked here, and every change is named in a question first. Off, or with no key or network,
// every line behaves as it does without this file.
import { ACTION_LINES, actionById } from '../domain/actions';
import { canon, numbersSaid, type Intent } from '../domain/intents';
import { stockOf, toBase } from '../domain/inventory';
import { Line, unitOf } from '../domain/line';
import { findMedicine, matchName } from '../domain/match';
import { readNumber } from '../domain/numbers';
import { customersIn } from '../domain/questions';
import type { Period } from '../domain/periods';
import type { Medicine, SaleUnit } from '../domain/types';
import { NEGATION, TAKE_BACK as TAKE_BACK_WORDS } from '../domain/vocabulary';
import * as store from '../store/store';
import type { RouteReq } from './brain';
import { intentFor, press } from './conversation';
import { morePlan, sameCustomerPlan, sameMedicinePlan, undoPlan, whatWasDone } from './followups';
import { context, recall } from './memory';
import { L, lang, money, name, orderQtyLabel, qtyLabel, reply } from './say';
import type { Reply } from './say';
import { customerFromAI, namesAnother, PRONOUNS, resolveMedicine, saidInLine, screenNamed } from './understanding';
import { t } from '../i18n/strings';

/** How long its answer is waited for at the counter. */
export const READER_MS = 2500;
let on = false;
let limit = READER_MS;
let every = false;
export const readerOn = () => on;
/** "every": each line the rules read is also shown to it, not only one with a risk marker. */
export const readsEvery = () => on && every;
export const readerLimit = () => limit;
/** Off unless switched on. The time limit can be set (the exam paces its calls, and times them itself). */
export function setSecondReader(value: boolean, ms = READER_MS, all = false): void { on = value; limit = ms; every = all; }
/** The app's switch: on, with the counter's time limit and every line shown, exactly when brain says it has an AI key.
 * Measured 11 Dec on the real model, hardest 60 unseen conversations: 63.3% handled against 58.3% for risk-marked lines
 * only and 45.0% for today's AI step; fewer wrong answers (8 against 11); nothing saved wrongly. */
export function readerFollows(engines: { ai: boolean }): void { setSecondReader(engines.ai, READER_MS, engines.ai); }

// ---------- what it is sent ----------
type Follow = { id: string; line: string; after: 'bill' | 'entry' | 'any' };
/** What can follow from the last thing done. Offered only when something was done that it fits. */
const FOLLOWS: Follow[] = [
  { id: 'undo.last', after: 'any', line: 'undo.last: take back, undo or cancel what was just done (the last line put on the bill, or the last entry saved)' },
  { id: 'what.done', after: 'any', line: 'what.done: say what was just done or just added' },
  { id: 'more.last', after: 'bill', line: 'more.last: add more of the medicine just put on the bill, "one more", "ek aur" (qty?, unit?)' },
  { id: 'same.customer', after: 'entry', line: 'same.customer: write the last credit or payment entry again, same amount, for another customer (customer)' },
  { id: 'same.medicine', after: 'entry', line: 'same.medicine: order another medicine in the same quantity as the one just put in the order book (medicine)' },
];
const offered = (): Follow[] => {
  const done = context().lastDone;
  return done ? FOLLOWS.filter((f) => f.after === 'any' || (f.after === 'bill') === (done.kind === 'bill')) : [];
};
const isFollow = (id: string) => FOLLOWS.some((f) => f.id === id);

/** The line, the names being talked about and the owner's last lines. Never the app's replies or the shop's lists. */
export function requestFor(text: string): RouteReq {
  const { focus, said } = context();
  const mem = recall();
  return {
    mode: 'route', text, lang: lang(),
    memory: { ...(mem.medicine ? { medicine: mem.medicine.name } : {}), ...(mem.customer ? { customer: mem.customer } : {}) },
    context: { medicines: focus.medicines.map((m) => m.name), ...(focus.customer ? { customer: focus.customer } : {}), said: [...said] },
    actions: [...ACTION_LINES, ...offered().map((f) => f.line)],
  };
}

// ---------- when a line the rules read is also shown to it ----------
const set = (words: string[]) => new Set(words.map((w) => canon(w)));
// Not "वापस" on a line read as a payment ("500 वापस दिए").
const TAKE_BACK = set(TAKE_BACK_WORDS);
const ALSO = set(['भी', 'bhi', 'also', 'too', 'well']);
const SAME = set(['same', 'वही', 'उसी', 'उतने', 'उतना', 'इतने', 'इतना', 'utne', 'utna', 'itne', 'itna', 'wahi', 'usi']);
const POINTS = new Set([...PRONOUNS.map(([w]) => w), ...set(['that', 'those', 'these', 'them', 'their', 'his', 'her', 'him', 'उन्हीं', 'इन्हीं', 'unhi', 'inhi'])]);
/** "this bill", "that order book": the thing pointed at is named right after. */
const THINGS = set(['bill', 'बिल', 'order', 'ऑर्डर', 'book', 'list', 'लिस्ट', 'screen', 'page', 'entry']);
const JOINS = set(['और', 'aur', 'and', 'फिर', 'phir', 'then']);
// Kinds of verb. ("order" is left out: it is more often the order book than a verb.)
const VERBS = [
  set(['बताओ', 'बता', 'batao', 'bata', 'tell', 'check', 'देख', 'dekh']),
  set(['show', 'दिखाओ', 'dikhao', 'खोलो', 'kholo', 'open']),
  set(['add', 'डाल', 'daal', 'dal', 'जोड़', 'jod', 'लगा', 'laga', 'put']),
  set(['मंगवा', 'mangwa', 'मंगा', 'manga']),
  set(['हटा', 'हटाओ', 'hata', 'hatao', 'remove']),
  set(['लिख', 'likh', 'चढ़ा', 'chadha', 'जमा', 'jama']),
];
/** The rules already read these as taking something back, or as money coming back. */
const TAKES_BACK = new Set<Intent['type']>(['bill.remove', 'order.remove', 'bill.cancel', 'udhaar.pay', 'yes', 'no']);
const WRITES = new Set<Intent['type']>(['bill.add', 'order.add', 'udhaar.give', 'udhaar.pay']);
/** "not", without English "no" ("2 strips, no bag"). */
const NOT = [...NEGATION.filter((w) => w !== 'no'), 'nhi', 'nai'];

export type Flag = 'unread' | 'take-back' | 'not-number' | 'two-verbs' | 'pointing' | 'continues' | 'long-pick' | 'every';
/** Why a line the rules read is also shown to the reader, or null. A check on the line: it reads nothing itself.
 * filled: a pointing word in the line was filled in from what is being talked about. */
export function flagOf(text: string, intent: Intent, filled: boolean): Flag | null {
  const words = canon(text).split(' ').filter(Boolean);
  const has = (s: Set<string>) => words.some((w) => s.has(w));
  const st = store.getState();
  if (intent.type === 'bill.add' && intent.unknown?.length) return 'unread';
  if (has(TAKE_BACK) && !TAKES_BACK.has(intent.type)) return 'take-back';
  // A "not" on a line with a number that is not a medicine's strength ("2 नहीं 3 पत्ते"), read as a write or as a missed sale.
  const strengths = (JSON.stringify(intent).match(/"name":"[^"]*"/g) ?? []).flatMap((n) => n.match(/\d+/g) ?? []).map(Number);
  const counted = numbersSaid(text).filter((n) => !strengths.includes(n));
  if ((WRITES.has(intent.type) || intent.type === 'demand') && words.some((w) => NOT.includes(w)) && counted.length) return 'not-number';
  if (intent.type !== 'many' && has(JOINS) && VERBS.filter((v) => has(v)).length >= 2) return 'two-verbs';
  // A pointing word nothing was filled in for. Not "this bill" or "that order book", and not on a line that itself
  // names a customer or a medicine: there the line says who or what.
  const points = words.some((w, k) => POINTS.has(w) && !THINGS.has(words[k + 1] ?? ''));
  const names = customersIn(new Line(text), st.customers).length > 0 || ('medicine' in intent && !!intent.medicine) || (intent.type === 'bill.add' && intent.items.length > 0);
  if (!filled && points && !names) return 'pointing';
  if (intent.type !== 'bill.add') return null;
  // "... भी", "same ... as well" read as a sale, when the last thing done was an order-book or a credit entry...
  const done = context().lastDone;
  const op = done?.kind === 'activity' ? st.activity.find((a) => a.id === done.id)?.undo : null;
  const entry = op?.kind === 'remove' && (op.coll === 'orders' || op.coll === 'ledger');
  if (entry && (has(ALSO) || has(SAME))) return 'continues';
  // ...or "the same" with no bill open: there is no sale for it to be the same as.
  if (!st.openBill.length && has(SAME)) return 'continues';
  return null;
}

// ---------- a reading: one thing to do, said as a question, and how it is done ----------
/** same: readings with the same key are the same reading. changes: it saves something. asks: run() asks its own yes. */
export type Reading = { same: string; ask: () => string; run: () => Reply; no?: () => Reply; changes: boolean; asks?: boolean; /** The app's own intent for it, where it is one. */ intent?: Intent };

/** Actions that need no detail, as the app's own intents. */
export const SIMPLE: Record<string, Intent> = {
  'help.can': { type: 'chat', kind: 'can' }, 'order.list': { type: 'order.list' }, requests: { type: 'requests' }, 'bill.total': { type: 'bill.total' }, brief: { type: 'brief' },
  'ask.sales': { type: 'ask.sales' }, 'ask.expiry': { type: 'ask.expiry' }, 'ask.low': { type: 'ask.stockAll', kind: 'low' }, 'ask.udhaarAll': { type: 'ask.udhaarAll' },
};
const PERIODS = new Set<string>(['today', 'yesterday', 'week', 'month']);
const customerId = (who: string) => matchName(who, store.getState().customers)?.id ?? canon(who);
/** The shop's own name for a customer on its list, whatever spelling the line or the answer used. */
const listed = (who: string) => { const c = store.getState().customers; return c.find((x) => x.id === matchName(who, c)?.id)?.name ?? who; };

/** An intent as a reading, or null for one that cannot be said in a line (those are left to the rules alone). */
export function readingOf(i: Intent): Reading | null {
  const r = describe(i);
  return r && { ...r, intent: i };
}
function describe(i: Intent): Reading | null {
  const run = () => press(i);
  const tells = (same: string, hi: string, en: string): Reading => ({ same, ask: () => L(hi, en), run, changes: false });
  switch (i.type) {
    case 'bill.add': {
      if (!i.items.length) return null;
      const what = () => i.items.map((x) => `${name(x.medicine)} ${qtyLabel(x.medicine, toBase(x.medicine, x.qty, x.unit))}`).join(', ');
      // Whose bill it is, when the line says so, is part of what is done.
      const who = i.customerName;
      // One key part for each medicine, so two medicines read as one sale or as two actions are the same reading.
      return { same: i.items.map((x) => `bill.add|${x.medicine.id}:${toBase(x.medicine, x.qty, x.unit)}|${who ? customerId(who) : ''}`).sort().join(' + '), ask: () => L(`${what()} ${who ? `${listed(who)} के ` : ''}बिल में जोड़ दूं?`, `Add ${what()} to ${who ? `${listed(who)}'s` : 'the'} bill?`), run, changes: true };
    }
    case 'bill.remove': return { same: `bill.remove|${i.medicine.id}`, ask: () => L(`${name(i.medicine)} बिल से हटा दूं?`, `Remove ${name(i.medicine)} from the bill?`), run, changes: true };
    case 'order.add': {
      const what = () => (i.qty ? `${name(i.medicine)}, ${orderQtyLabel(i.medicine, i.qty)}` : name(i.medicine));
      return { same: `order.add|${i.medicine.id}:${i.qty ?? ''}`, ask: () => L(`${what()} ऑर्डर बुक में डालूँ?`, `Add ${what()} to the order book?`), run, changes: true };
    }
    case 'demand': case 'stockout': {
      const a = actionById(i.type)!;
      return { same: `${i.type}|${i.medicine.id}`, ask: () => L(a.ask!.hi(name(i.medicine)), a.ask!.en(name(i.medicine))), run, changes: true };
    }
    case 'ask.stock': return tells(`ask.stock|${i.medicine.id}`, `${i.medicine.nameHi} का स्टॉक बताऊँ?`, `Tell you the stock of ${i.medicine.name}?`);
    case 'ask.udhaar': return tells(`ask.udhaar|${customerId(i.customerName)}`, `${listed(i.customerName)} का उधार बताऊँ?`, `Tell you what ${listed(i.customerName)} owes?`);
    case 'udhaar.remind': return i.customerName ? tells(`udhaar.remind|${customerId(i.customerName)}`, `${i.customerName} को याद दिलाऊँ?`, `Remind ${i.customerName}?`) : null;
    case 'udhaar.give': case 'udhaar.pay': {
      const owed = i.type === 'udhaar.give';
      return { same: `${i.type}|${customerId(i.customerName)}:${i.amount}`, ask: () => L(`${listed(i.customerName)} के नाम ${money(i.amount)} ${owed ? 'उधार' : 'जमा'} लिख दूं?`, `${owed ? 'Add' : 'Record'} ${money(i.amount)} ${owed ? 'credit' : 'paid'} for ${listed(i.customerName)}?`), run, changes: true, asks: true };
    }
    case 'ask.sales': return tells(`ask.sales|${i.period ?? 'today'}`, 'सेल बताऊँ?', 'Tell you the sales?');
    case 'nav': return tells(`nav|${i.screen}`, `${t(i.screen, 'hi')} स्क्रीन खोलूँ?`, `Open the ${t(i.screen, 'en')} screen?`);
    case 'bill.total': case 'order.list': case 'brief': case 'ask.expiry': case 'ask.udhaarAll': case 'requests': case 'ask.stockAll': case 'chat': {
      const kind = 'kind' in i ? i.kind : '';
      const id = Object.keys(SIMPLE).find((k) => SIMPLE[k].type === i.type && (!('kind' in SIMPLE[k]) || (SIMPLE[k] as { kind: string }).kind === kind));
      const a = id ? actionById(id) : null;
      return a ? tells(`${i.type}|${kind}`, `${a.label.hi}?`, `${a.label.en}?`) : null;
    }
    case 'many': return together(i.intents.map(readingOf));
    default: return null;
  }
}

/** The medicine an answer means: one said in the line, or one being talked about (named, or pointed at). Never another. */
function medicineFromAI(given: unknown, text: string): Medicine | null {
  const { medicines } = context().focus;
  // The medicine talked about before, unless a word of the line could be another medicine's name.
  const earlier = (m: Medicine | null | undefined) => (m && !namesAnother(text, m) ? m : null);
  if (typeof given !== 'string' || !given.trim()) return earlier(medicines[0]);
  if (given.trim().toLowerCase() === 'memory' || PRONOUNS.some(([w]) => w === canon(given))) return earlier(medicines[0]);
  const r = resolveMedicine(given);
  if (!('medicine' in r)) return null;
  if (saidInLine(given, text)) return r.medicine;
  return earlier(medicines.find((m) => m.id === r.medicine.id));
}

/** A quantity from an answer: only a number said in the line, and not the medicine's own strength ("Dolo 650") unless
 * that number was said a second time. */
export function qtySaid(given: unknown, text: string, m: Medicine): number | null {
  if (typeof given !== 'number') return null;
  const times = numbersSaid(text).filter((n) => n === given).length;
  if (!(m.name.match(/\d+/g) ?? []).map(Number).includes(given)) return times ? given : null;
  // The number is also this medicine's strength. It is a quantity when said a second time, with a unit after it
  // ("amlokind ke 5 patte"), or when the name itself was not said ("woh wali ke 10 patte").
  const words = new Line(text).tokens;
  const withUnit = words.some((w, i) => readNumber([w], 0)?.value === given && !!unitOf(words[i + 1]));
  const named = findMedicine(words, [m]).status !== 'none';
  return times > 1 || (times === 1 && (withUnit || !named)) ? given : null;
}

/** A reading that has nothing to act on right now: "customer requests" with none waiting, or a medicine already at
 * zero noted as out of stock. Read so, a line is no second reading at all; it stays the rules' (on the live site on
 * 12 Dec the AI read "क्रोसिन 650 नहीं है" as both, and the demo's opening line became a question). */
export function nothingToDo(action: string, intent?: Intent | null): boolean {
  if (action === 'requests') return store.requestsWaiting() === 0;
  const s = store.getState();
  return intent?.type === 'stockout' && stockOf(intent.medicine.id, s.batches) === 0;
}
/** The reader's one action as a reading: names checked against the line and the focus, numbers kept only if said.
 * null when it cannot be turned into exactly one thing to do. */
export function readingFromAI(action: string, d: Record<string, string | number>, text: string): Reading | null {
  const said = numbersSaid(text);
  const num = (k: string) => (typeof d[k] === 'number' && said.includes(d[k] as number) ? (d[k] as number) : null);
  const fromPlan = (p: ReturnType<typeof undoPlan>): Reading | null => (p ? { same: p.same, ask: p.ask, run: p.run, no: p.no, changes: true, asks: p.asks } : null);
  if (isFollow(action)) {
    // Only what the app itself offered for what was just done.
    if (!offered().some((f) => f.id === action)) return null;
    if (action === 'undo.last') return fromPlan(undoPlan());
    if (action === 'what.done') return { same: 'what.done', ask: () => L('अभी क्या किया, बताऊँ?', 'Tell you what was just done?'), run: whatWasDone, changes: false };
    if (action === 'more.last') {
      const unit = d.unit === 'strip' || d.unit === 'tablet' || d.unit === 'piece' ? (d.unit as SaleUnit) : null;
      const qty = num('qty') ?? 1;
      return fromPlan(morePlan(qty, unit));
    }
    if (action === 'same.customer') {
      const customers = store.getState().customers;
      const who = customerFromAI(d.customer, text, false);
      const c = who ? customers.find((x) => x.id === matchName(who, customers)?.id) : null;
      return c ? fromPlan(sameCustomerPlan(c)) : null;
    }
    const m = typeof d.medicine === 'string' && saidInLine(d.medicine, text) ? resolveMedicine(d.medicine) : null;
    return m && 'medicine' in m ? fromPlan(sameMedicinePlan(m.medicine)) : null;
  }
  const a = actionById(action);
  if (!a) return null;
  let intent: Intent | null = null;
  if (a.id === 'ask.sales' && typeof d.period === 'string' && PERIODS.has(d.period)) intent = { type: 'ask.sales', period: d.period as Period };
  else if (a.needs.length === 0) intent = SIMPLE[a.id] ?? null;
  else if (a.id === 'nav') { const screen = screenNamed(d.screen); intent = screen ? { type: 'nav', screen } : null; }
  else if (a.needs.includes('medicine')) {
    const m = medicineFromAI(d.medicine, text);
    intent = m ? intentFor(a.id, m, qtySaid(d.qty, text, m)) : null;
    const unit = d.unit === 'strip' || d.unit === 'tablet' || d.unit === 'piece' ? d.unit : null;
    if (m && intent?.type === 'bill.add' && unit && (m.unit === 'strip' ? unit !== 'piece' : unit === 'piece')) intent = { ...intent, items: [{ ...intent.items[0], unit }] };
  } else if (a.needs.includes('customer')) {
    const who = customerFromAI(d.customer, text, true);
    const amount = num('amount');
    if (who && a.id === 'ask.udhaar') intent = { type: 'ask.udhaar', customerName: who };
    if (who && a.id === 'udhaar.remind') intent = { type: 'udhaar.remind', customerName: who };
    if (who && amount !== null && (a.id === 'udhaar.give' || a.id === 'udhaar.pay')) intent = { type: a.id, customerName: who, amount };
  }
  return intent ? readingOf(intent) : null;
}

/** Two or three things asked in one line, as one reading: stated together, and done in order by the app's own way
 * of doing several things (a question one of them asks holds the next until it is answered). The same thing twice is
 * one thing. Only things that are intents can be taken together. */
function together(given: (Reading | null)[]): Reading | null {
  if (!given.length || !given.every((r): r is Reading => !!r)) return null;
  const all = given.filter((r, i) => given.findIndex((x) => x.same === r.same) === i);
  if (all.length === 1) return all[0];
  const intents = all.map((r) => r.intent);
  if (!intents.every((i): i is Intent => !!i)) return null;
  // Several sales on the same bill are one sale: one question, one reply, one total.
  const adds = intents.filter((i): i is Extract<Intent, { type: 'bill.add' }> => i.type === 'bill.add');
  if (adds.length === intents.length && new Set(adds.map((a) => a.customerName ?? '')).size === 1) {
    const one = readingOf({ ...adds[0], items: adds.flatMap((a) => a.items) });
    if (one) return one;
  }
  return {
    same: all.flatMap((r) => r.same.split(' + ')).sort().join(' + '),
    ask: () => `${all.map((r) => r.ask().replace(/[?？]\s*$/, '')).join('; ')}?`,
    run: () => press({ type: 'many', intents }),
    changes: all.some((r) => r.changes),
    intent: { type: 'many', intents },
  };
}
export function readingsFromAI(list: { action: string; details: Record<string, string | number> }[], text: string): Reading | null {
  return together(list.map((x) => readingFromAI(x.action, x.details, text)));
}
/** Two readings of the same action on the same thing, where one only adds a detail the other left out ("Crocin 650,
 * 10 strips" and "Crocin 650"; this month's sales and the sales): the fuller one. null when they really differ. */
export function fuller(a: Reading, b: Reading): Reading | null {
  const x = a.intent, y = b.intent;
  if (!x || !y || x.type !== y.type) return null;
  if (x.type === 'order.add' && y.type === 'order.add' && x.medicine.id === y.medicine.id && !x.qty !== !y.qty) return x.qty ? a : b;
  if (x.type === 'ask.sales' && y.type === 'ask.sales' && !x.period !== !y.period) return x.period ? a : b;
  return null;
}
const medicinesOf = (i: Intent): Medicine[] =>
  i.type === 'many' ? i.intents.flatMap(medicinesOf) : i.type === 'bill.add' ? i.items.map((x) => x.medicine) : 'medicine' in i && i.medicine ? [i.medicine as Medicine] : [];
/** Every medicine a reading is about is named in the line itself, not only being talked about. */
export function namedInLine(r: Reading, text: string): boolean {
  const words = new Line(text).tokens;
  return !!r.intent && medicinesOf(r.intent).every((m) => findMedicine(words, [m]).status !== 'none');
}
/** A "no" to how a line was read: that reading was wrong, noted as a quiet 👎 on the question. */
export const declined = (): Reply => ({ ...reply('ठीक है, नहीं किया।', 'OK, not done.'), miss: 'declined' });
