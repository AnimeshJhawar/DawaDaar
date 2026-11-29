import { strengthsOf } from '../domain/catalogue';
import { ACTION_LINES, ADD_WORDS, AMBIGUOUS_PLACE, CLEAR_PLACE, actionById, matchExample } from '../domain/actions';
import { canon, interpret, numbersSaid, type BillItem, type Intent, type Pending } from '../domain/intents';
import { nearExpiry, stockOf, stockSummary, substitutes, toBase } from '../domain/inventory';
import { firstNumber, Line, unitOf } from '../domain/line';
import { readNumber } from '../domain/numbers';
import { NEGATION, RELATIONS, W } from '../domain/vocabulary';
import { customerIn, customersIn } from '../domain/questions';
import { todayNumbers } from '../domain/today';
import { balance } from '../domain/ledger';
import { findMedicine, matchName, normalize } from '../domain/match';
import type { Medicine, SaleUnit, Screen } from '../domain/types';
import * as store from '../store/store';
import type { RouteReq, Routed, Understood } from './brain';
import { forget, recall, remember } from './memory';
import { list, monthWords } from './spoken';
import { addMedicineByVoice, addPerson, Find, newMedicineForm, offerAdd, offerAddOnly, offerAddStock, onListAs, realNotStocked, stockFromCatalogue, swap, within } from './flows/catalogue';
import { addItems, billSummary, meaningAnswer, pay, sendLastBill, setBillFor, withCustomer } from './flows/billing';
import { stockInFlow, stockout } from './flows/stock';
import { orderFlow, orderList, orderRemove } from './flows/orders';
import { brief, salesAnswer, stockAnswer, topAnswer } from './flows/records';
import { L, cancelButton, example, lang, merge, money, name, prefix, qtyLabel, reminderLink, reply, startOfDay, yesNo } from './say';
import type { Button, Card, Reply } from './say';
import { bareName, onlyName, PRONOUNS, resolveMedicine, saidInLine, SCREENS, withPronouns } from './understanding';

export type { Button, Card, Reply, Spot } from './say';
export { qtyLabel } from './say';
export { startRequests } from './flows/orders';
import { startRequests } from './flows/orders';
type Step = { parse: Pending; ask: () => Reply; on: (i: Intent) => Reply | null };

let pending: Step | null = null;
/** The bill was just opened in a customer's name, with its medicines still to come. */
let namedFirst = false;
let queue: Intent[] = [];
let fails = 0;
/** Whether a voice session is open: a bill saved then counts as made by voice. */
let voiceOpen = false;
export function setVoiceSession(open: boolean) { voiceOpen = open; }
/** Shared with the flows: whether a voice session is open, the turn counter, the miss counter, the waiting question. */
export const isVoiceSession = () => voiceOpen;
export const nextTurn = () => ++turn;
export const currentTurn = () => turn;
export function resetFails() { fails = 0; }
export function clearPending() { pending = null; }
/** Bumped by every line, tap and cancel, so a slow AI answer can tell the conversation has moved on. */
let turn = 0;

// ---------- pending questions ----------
export function ask(step: Step): Reply {
  pending = step;
  return step.ask();
}
export function confirm(question: () => string, onYes: () => Reply, onNo: () => Reply, card?: () => Card | undefined): Reply {
  return ask({
    parse: { kind: 'yesno', words: normalize(question()).split(' ') },
    ask: () => ({ text: question(), buttons: yesNo(), card: card?.() }),
    on: (i) => {
      if (i.type === 'yes') { pending = null; return onYes(); }
      if (i.type === 'no') { pending = null; return onNo(); }
      return null;
    },
  });
}
export function askText(question: () => string, then: (text: string) => Reply | null, buttons: () => Button[] = () => [], onNo?: () => Reply): Reply {
  return ask({
    parse: { kind: 'name' },
    ask: () => ({ text: question(), buttons: [...buttons(), cancelButton()] }),
    on: (i) => {
      if (i.type === 'no') { pending = null; return onNo ? onNo() : reply('ठीक है, छोड़ दिया।', 'OK, skipped.'); }
      if (i.type !== 'name') return null;
      const step = pending;
      pending = null;
      const r = then(i.name);
      // then() returns null when the answer did not fit (an unreadable expiry): keep asking the same question.
      if (r === null) { pending = step; return null; }
      return r;
    },
  });
}
export function askQty(m: Medicine, then: (qty: number, unit: SaleUnit) => Reply): Reply {
  return ask({
    parse: { kind: 'qty', medicine: m },
    ask: () => ({
      text: L(`${name(m)}, कितने चाहिए?`, `${name(m)}, how many?`),
      buttons: [...[1, 2, 5, 10].map((n) => ({ label: m.unit === 'strip' ? `${n} ${L('पत्ते', 'strips')}` : `${n}`, intent: { type: 'qty', qty: n, unit: m.unit === 'strip' ? 'strip' : 'piece' } as Intent })), cancelButton()],
    }),
    on: (i) => {
      if (i.type === 'no') { pending = null; return reply('ठीक है, छोड़ दिया।', 'OK, skipped.'); }
      if (i.type !== 'qty') return null;
      pending = null;
      return then(i.qty, i.unit);
    },
  });
}
/** A weak match is never acted on silently: ask "<name>?" first. */
export function ifSure(m: Medicine, sure: boolean, then: () => Reply): Reply {
  if (sure) return then();
  // On "yes" the guess is settled, so it is remembered.
  return confirm(() => L(`${name(m)}?`, `${name(m)}?`), () => { remember({ type: 'ask.stock', medicine: m }, store.getState().customers); return then(); }, () => reply('ठीक है, दोबारा बोलिए।', 'OK, please say it again.', { again: true }));
}

function repeat(): Reply {
  const r = pending!.ask();
  return prefix(L('समझ नहीं आया।', "Sorry, I didn't get that."), r);
}

// ---------- entry points ----------
/** The question waiting for an answer. Options shown as buttons are not one: they never hold the conversation. */
export function getPending(): Pending | null { return pending && pending.parse.kind !== 'pick' ? pending.parse : null; }
export function cancelPending() { pending = null; queue = []; wanted = null; turn++; }
/** The panel closed: the conversation's memory goes with it. */
export function endConversation() { cancelPending(); forget(); namedFirst = false; }

export function handle(text: string): Reply {
  return press(parseLine(text));
}

/** The words just heard, as said (names keep their spelling and case). */
let heard = '';
/** Set while "नई दवा" waits for the medicine's name, so the name can be looked up in the catalogue. */
let medicineNameNext = false;

/**
 * Reads a line against the pending question. Options shown as buttons are a soft question: a position ("दूसरा")
 * always picks; the option's own words pick unless the line is also a command on its own; anything else drops the
 * options and runs as a new line.
 */
function parseLine(raw: string): Intent {
  heard = raw.trim();
  const s = store.getState();
  const ctx = { meds: s.meds, customers: s.customers, suppliers: s.suppliers };
  // A name, or a yes to a question ("save it", "do it"), is taken as said: "it" there is not the last medicine.
  const text = pending?.parse.kind === 'name' || pending?.parse.kind === 'yesno' ? raw : withPronouns(raw, ctx);
  if (pending?.parse.kind === 'pick') {
    const asPick = interpret(text, { ...ctx, pending: pending.parse });
    if (asPick.type === 'pick' && asPick.ordinal) return asPick;
    const fresh = interpret(text, { ...ctx, pending: null });
    // "I want to add 50 units of that" while the medicine's options wait: not the "Add to bill" chip with one unit,
    // but that medicine with 50, asked bill or order book like any "add".
    const recalled = recall().medicine;
    const words = canon(text).split(' ');
    if (recalled && fresh.type === 'unclear' && numbersSaid(text).length && words.some((w) => ADD_WORDS.has(w)) && !words.some((w) => CLEAR_PLACE.has(w))) {
      const named = interpret(`${recalled.name} ${text}`, { ...ctx, pending: null });
      if (named.type === 'bill.add' && named.items.length === 1) { pending = null; return named; }
    }
    // One offer ("बिल में जोड़ूँ?"): a yes takes it.
    if (fresh.type === 'yes' && pending.parse.labels.length === 1) return { type: 'pick', index: 0, ordinal: false };
    if ((asPick.type === 'pick' || asPick.type === 'no') && fresh.type === 'unclear') return asPick;
    pending = null;
    return fresh;
  }
  if (!pending) return interpret(text, { ...ctx, pending: null });
  // A question is waiting. An answer answers it; a line that is clearly a new command ("go home", "two strips dolo")
  // drops the question and runs, the way a tap does. A name question accepts any words, so only a clear command
  // (not a person's balance or credit) counts there.
  const asAnswer = interpret(text, { ...ctx, pending: pending.parse });
  const fresh = interpret(text, { ...ctx, pending: null });
  const isName = pending.parse.kind === 'name';
  // "actually cash" at "whose account?": cash or UPI said there changes the payment; an account named answers it.
  const switchPay = fresh.type === 'bill.pay' && fresh.payment !== 'udhaar';
  const command = COMMANDS.has(fresh.type) && !(isName && !switchPay && (fresh.type === 'ask.udhaar' || fresh.type === 'udhaar.give' || fresh.type === 'udhaar.pay' || fresh.type === 'bill.pay'));
  // "लक्ष्मी ट्रेडर्स से आया" answers "which supplier?": a stock-in line with no medicine and no quantity is the answer.
  const justArrived = fresh.type === 'stockin' && !fresh.medicine && fresh.qty === null;
  if (command && (asAnswer.type === 'unclear' || isName) && !(isName && justArrived)) { pending = null; queue = []; return fresh; }
  return asAnswer;
}
/** Intents that are a new command in their own right, never an answer to a question. */
// 'bill.pay' too: "शर्मा जी के खाते में" or "नकद" while "ऑर्डर में डालूं?" waits settles the bill (seen on the Railway run).
const COMMANDS = new Set<Intent['type']>(['nav', 'bill.add', 'bill.remove', 'bill.total', 'bill.cancel', 'bill.pay', 'demand', 'stockout', 'stockin', 'order.add', 'order.remove', 'order.list',
  'ask.stock', 'ask.sales', 'ask.expiry', 'ask.substitute', 'ask.udhaar', 'ask.udhaarAll', 'ask.top', 'ask.stockAll', 'ask.meaning', 'chat',
  'udhaar.give', 'udhaar.pay', 'ambiguous', 'many', 'brief', 'customer.add', 'supplier.add', 'medicine.add']);

// "क्रोसिन की जगह डोलो", "क्रोसिन के बदले डोलो", "क्रोसिन नहीं, डोलो देना", "dolo instead of crocin": the medicine on the
// bill goes and the other comes. Only in that order around the marker; a question or a "not ... is fine" changes nothing.
const SWAP_BEFORE = new Set(['जगह', 'jagah', 'jagha', 'बदले', 'badle', 'बजाय', 'bajay'].map(canon));
const SWAP_NO = new Set(['नहीं', 'नही', 'nahi', 'nahin'].map(canon));
const SWAP_JOIN = new Set(['की', 'के', 'का', 'ki', 'ke', 'ka', 'of'].map(canon));
const SWAP_HEDGE = new Set(['चाहिए', 'chahiye', 'है', 'hai', 'तो', 'to', 'ठीक', 'theek', 'fine', 'क्या', 'kya', 'is', 'चलेगा', 'chalega', 'wanted', 'था', 'थी'].map(canon));
function swapOnBill(text: string): Reply | null {
  const s = store.getState();
  if (!s.openBill.length || (pending && pending.parse.kind !== 'pick') || /\?/.test(text)) return null;
  const words = canon(text).split(' ').filter(Boolean);
  let outWords: string[] = [];
  let inWords: string[] = [];
  const at = words.findIndex((w) => SWAP_BEFORE.has(w));
  const no = words.findIndex((w) => SWAP_NO.has(w));
  const instead = words.indexOf(canon('instead'));
  if (at > 0) { outWords = words.slice(0, at); inWords = words.slice(at + 1); }
  else if (instead > 0 && words[instead + 1] === canon('of')) { inWords = words.slice(0, instead); outWords = words.slice(instead + 2); }
  else if (no > 0 && !words.some((w) => SWAP_HEDGE.has(w))) { outWords = words.slice(0, no); inWords = words.slice(no + 1); }
  else return null;
  const strip = (ws: string[]) => ws.filter((w, i) => !(SWAP_JOIN.has(w) && (i === 0 || i === ws.length - 1))).join(' ');
  const ctx = { meds: s.meds, customers: s.customers, suppliers: s.suppliers, pending: null };
  const out = interpret(strip(outWords), ctx);
  const inn = interpret(strip(inWords), ctx);
  if (out.type !== 'bill.add' || out.items.length !== 1 || inn.type !== 'bill.add' || inn.items.length !== 1) return null;
  const old = out.items[0].medicine;
  const add = inn.items[0];
  if (!s.openBill.some((l) => l.medicineId === old.id) || s.openBill.some((l) => l.medicineId === add.medicine.id)) return null;
  pending = null;
  // The old one goes only once the new one is on the bill: a guessed name is asked, one out of stock is said, and the
  // old medicine stays until then.
  if (stockOf(add.medicine.id, s.batches) < toBase(add.medicine, add.qty, add.unit)) return pickable(addItems([add], 0));
  const swap = () => { store.removeFromBill(old.id); return pickable(prefix(L(`${old.nameHi} हटा दी।`, `Removed ${old.name}.`), addItems([{ ...add, sure: true }], 0))); };
  if (add.sure) return swap();
  return confirm(() => L(`${old.nameHi} की जगह ${name(add.medicine)}?`, `${name(add.medicine)} instead of ${old.name}?`), swap, () => pickable(billSummary()));
}


// "make it 3", "तीन कर दो", "नहीं, तीन पत्ते": the quantity of what is on the bill is changed, never added to.
// "show ramesh's old bill", "रमेश की पत्नी के लिए", "ये शर्मा जी का नहीं है": not naming this bill.
const NOT_NAMING = new Set(['show', 'दिखाओ', 'dikhao', 'old', 'पुराना', 'पुराने', 'purana', 'last', 'पिछला', 'what', 'कब', 'kab', 'क्या', 'kya', 'कितना', 'kitna', 'owe', 'owes', 'pay', 'will', 'खाता', 'खाते', 'account', 'फोन', 'phone', 'call', 'भेजो', 'भेज', 'bhejo', 'send', 'whatsapp', 'व्हाट्सएप'].map(canon));
function plainNaming(text: string): boolean {
  const line = new Line(text);
  return !/\?/.test(text) && line.size <= 7 && !line.has(NEGATION) && !line.has(RELATIONS) && !canon(text).split(' ').some((w) => NOT_NAMING.has(w));
}
const N_LEAVE = ['छोड़ो', 'छोडो', 'रहने दो', 'chhodo', 'rehne do', 'leave it'].map(canon);
const FOR_BILL = new Set(['बिल', 'bill', 'for', 'लिए', 'liye', 'lie', 'नाम', 'naam'].map(canon));
const SAVE_ASK = /बिल सेव कर दूं\?|Save the bill\?/;
// "और एक पत्ता पैन भी": more for the same customer.
const SAME_BILL = new Set(['और', 'aur', 'भी', 'bhi', 'also', 'more', 'plus', 'साथ', 'saath', 'too'].map(canon));
const NEW_WORDS = new Set(['नया', 'naya', 'new', 'नई', 'nayi', 'fresh', 'अगला', 'agla', 'next'].map(canon));
// "आखिरी वाला हटाओ": only these words; "पिछला बिल हटाओ", "आखिरी ऑर्डर हटाओ" are about something else.
const LAST_OK = new Set(['वाला', 'वाली', 'wala', 'wali', 'one', 'the', 'item', 'दवा', 'dawa', 'दो', 'do', 'करो', 'कर', 'karo', 'kar', 'को', 'ko', 'it', 'please', 'भैया', 'जी'].map(canon));
const LAST_WORDS = new Set(['आखिरी', 'आखरी', 'aakhri', 'akhri', 'last', 'पिछला', 'पिछली', 'pichla'].map(canon));
const SET_QTY = new Set(['kar', 'कर', 'karo', 'करो', 'make', 'change', 'बदल', 'बदलो', 'badal', 'badlo', 'set', 'instead'].map(canon));
const NOT_SET = new Set(['और', 'aur', 'more', 'extra', 'add', 'ऐड', 'plus', 'जोड़', 'जोड़ो', 'jod', 'jodo', 'another'].map(canon));
const NO_FIRST = new Set(['नहीं', 'नही', 'nahi', 'nahin', 'no', 'not'].map(canon));
// "500 का", "2 बजे", "फोन": a number that is money, a time or a call is not a quantity.
const NOT_QTY = new Set(['का', 'ka', 'रुपये', 'रुपए', 'rupaye', 'rupees', 'rs', 'बजे', 'baje', 'फोन', 'phone', 'call', 'कॉल', 'वाला', 'वाली', 'wala', 'wali'].map(canon));
// A line that changes a quantity says only that: the number, its unit, "कर दो" / "make it" and a few small words.
const QTY_OK = new Set(['it', 'to', 'बस', 'bas', 'सिर्फ', 'sirf', 'just', 'only', 'दो', 'do', 'दे', 'de', 'दीजिए', 'कीजिए', 'करना', 'है', 'hai', 'ना', 'na', 'ही', 'hi', 'की', 'के', 'ki', 'ke', 'वो', 'wo', 'उसे', 'use', 'उसको', 'please', 'भैया', 'जी', 'ji'].map(canon));
const qtyWord = (w: string) => QTY_OK.has(w) || SET_QTY.has(w) || NO_FIRST.has(w) || LESS.has(w) || !!readNumber([w], 0) || !!unitOf(w);
/** "एक कम कर दो": take that many off. */
const LESS = new Set(['कम', 'kam', 'less', 'घटा', 'घटाओ', 'ghata', 'ghatao', 'minus'].map(canon));
function changeQty(text: string, intent: Intent, allow: Step | null = null): Reply | null {
  const s = store.getState();
  if (!s.openBill.length || (pending && pending.parse.kind !== 'pick' && pending !== allow)) return null;
  const words = canon(text).split(' ').filter(Boolean);
  if (words.some((w) => NOT_SET.has(w) || NOT_QTY.has(w)) || /₹/.test(text)) return null;
  const less = words.some((w) => LESS.has(w));
  const setting = less || words.some((w) => SET_QTY.has(w)) || NO_FIRST.has(words[0]);
  if (!setting) return null;
  const onBill = (id: string) => s.openBill.find((l) => l.medicineId === id);
  let rows: { m: Medicine; qty: number; unit: SaleUnit }[] = [];
  // A medicine's own strength ("डोलो 650") is not a quantity said.
  const strengths = intent.type === 'bill.add' ? intent.items.flatMap((it) => (it.medicine.name.match(/\d+/g) ?? []).map(Number)) : [];
  const own = intent.type === 'bill.add' ? new Set(intent.items.flatMap((it) => [...canon(it.medicine.name).split(' '), ...canon(it.medicine.nameHi).split(' '), ...it.medicine.variant.flatMap((v) => canon(v).split(' '))])) : new Set<string>();
  if (intent.type === 'bill.add' && intent.items.length && intent.items.every((it) => onBill(it.medicine.id)) && numbersSaid(text).some((n) => !strengths.includes(n)) && words.every((w) => qtyWord(w) || own.has(w))) {
    rows = intent.items.map((it) => ({ m: it.medicine, qty: it.qty, unit: it.unit }));
  } else if (intent.type === 'bill.add' && intent.items.length && intent.items.every((it) => onBill(it.medicine.id)) && words.every((w) => qtyWord(w) || own.has(w))) {
    // "डोलो 650 कर दो" with Dolo already on the bill and no quantity: nothing to change, the bill is read back.
    pending = null;
    return pickable(prefix(L('यह पहले से बिल में है।', 'That is already on the bill.'), billSummary()));
  } else if (intent.type === 'unclear' || intent.type === 'qty') {
    // No medicine named: the line added last. A short line that is a quantity: with a unit ("तीन पत्ते"), or a
    // bare number with "कर दो" / "make it" ("तीन कर दो"). Never a strength of that medicine ("650").
    const n = firstNumber(new Line(text));
    const last = s.openBill.at(-1)!;
    const m = s.meds.find((x) => x.id === last.medicineId);
    if (!n || !m || words.length > 5 || !words.every(qtyWord)) return null;
    if (!n.unit && !words.some((w) => SET_QTY.has(w))) return null;
    if ((m.name.match(/\d+/g) ?? []).map(Number).includes(n.value)) return null;
    const unit = n.unit ?? (last.saleUnit === 'tablet' ? 'strip' : last.saleUnit);
    rows = [{ m, qty: n.value, unit }];
  }
  if (!rows.length || rows.some((r) => !(r.qty > 0))) return null;
  const apply = () => {
    for (const r of rows) {
      const now = onBill(r.m.id)?.qty ?? 0;
      store.setBillQty(r.m.id, less ? now - toBase(r.m, r.qty, r.unit) : toBase(r.m, r.qty, r.unit));
    }
    return pickable(billSummary());
  };
  pending = null;
  // A big number is read back first, as a new line would be ("डोलो, 50 पत्ते? सही है?").
  const big = less ? undefined : rows.find((r) => (r.unit === 'tablet' ? r.qty >= 50 : r.qty >= 20));
  if (big) return confirm(() => L(`${name(big.m)}, ${qtyLabel(big.m, toBase(big.m, big.qty, big.unit))} कर दूं?`, `${name(big.m)}, make it ${qtyLabel(big.m, toBase(big.m, big.qty, big.unit))}?`), apply, () => pickable(prefix(L('ठीक है, नहीं बदला।', 'OK, not changed.'), billSummary())));
  return apply();
}

/**
 * The same as handle(), but a line the rules cannot parse (with no question pending) is first shown to the AI.
 * The AI's reading is read back and runs through handle() only on "yes", so every rule and guardrail still applies.
 */
export async function handleAsync(text: string, ask?: (r: RouteReq) => Promise<Routed | Understood>, find?: Find): Promise<Reply> {
  const s = store.getState();
  // The answer to "दवा का नाम बोलिए" after "नई दवा": looked up like "नई दवा <name>".
  if (medicineNameNext && pending?.parse.kind === 'name') { medicineNameNext = false; pending = null; return addMedicineByVoice(text, find); }
  medicineNameNext = false;
  // "बिल सेव कर दूं?" still waiting when the next customer's medicine is said.
  const saveStep = pending && pending.parse.kind === 'yesno' && SAVE_ASK.test(pending.ask().text) ? pending : null;
  const intent = parseLine(text);
  // A new line makes any AI answer still on its way for an older line stale.
  turn++;
  // The quick edits below answer the line themselves: a question asked before ("which medicine?") is dropped.
  const quick = (r: Reply): Reply => { wanted = null; return r; };
  // A change to this bill ("डोलो 3 पत्ते कर दो", "make it 3") is an edit, not the next customer.
  const said = canon(text).split(' ');
  const editing = intent.type === 'bill.add' && intent.items.every((it) => s.openBill.some((l) => l.medicineId === it.medicine.id)) && said.some((w) => SET_QTY.has(w) || NO_FIRST.has(w) || LESS.has(w));
  if (saveStep && intent.type === 'bill.add' && !editing && !canon(text).split(' ').some((w) => SAME_BILL.has(w))) {
    const total = store.openBillTotal();
    return quick(confirm(
      () => L(`पिछला बिल (${money(total)}) अभी सेव नहीं हुआ। पहले उसे सेव करूँ? "नहीं" कहें तो यह दवा इसी बिल में जुड़ेगी।`, `The last bill (${money(total)}) is not saved yet. Save it first? Say "no" to add this medicine to the same bill.`),
      () => {
        const saved = saveStep.on({ type: 'yes' });
        // The bill changed and its save is asked again: that question stays, and the new medicine waits for it.
        if (pending) { queue = [intent, ...queue]; return saved ?? reply('', ''); }
        return saved ? merge(saved, route(intent)) : route(intent);
      },
      () => route(intent),
    ));
  }
  if (intent.type === 'medicine.add' && intent.spokenName) return addMedicineByVoice(intent.spokenName, find);
  const swapped = swapOnBill(text);
  if (swapped) return quick(swapped);
  const changed = changeQty(text, intent, saveStep);
  if (changed) return quick(changed);
  // "आखिरी वाला हटाओ", "remove the last one": the line added last comes off the bill.
  if (s.openBill.length && intent.type !== 'bill.remove' && (!pending || pending.parse.kind === 'pick')) {
    const w = canon(text).split(' ');
    if (w.some((x) => LAST_WORDS.has(x)) && new Line(text).has(W.remove) && w.every((x) => LAST_WORDS.has(x) || LAST_OK.has(x) || W.remove.includes(x))) {
      const last = s.openBill.at(-1)!;
      const m = s.meds.find((x) => x.id === last.medicineId)!;
      store.removeFromBill(m.id);
      pending = null;
      return quick(pickable(prefix(L(`${m.nameHi} हटा दी।`, `Removed ${m.name}.`), billSummary())));
    }
  }
  // "नया बिल शुरू करो" with a bill still open: the last customer's medicines are not carried into the next bill.
  if (!pending && intent.type === 'nav' && intent.screen === 'bill' && s.openBill.length && canon(text).split(' ').some((w) => NEW_WORDS.has(w))) {
    return quick(confirm(
      () => L(`पिछला बिल (${money(store.openBillTotal())}) अभी खुला है। उसे रद्द करके नया बिल शुरू करूं?`, `The last bill (${money(store.openBillTotal())}) is still open. Cancel it and start a new one?`),
      () => { store.cancelBill(); return reply('नया बिल। दवा बोलिए।', 'New bill. Say the medicines.', { nav: 'bill', again: true }); },
      () => pickable(billSummary()),
    ));
  }
  // "this is for sharma ji", "ये बिल शर्मा जी का है": the open bill is in that customer's name, and nothing is added.
  // "रद्द", "नहीं रहने दो" right after "रमेश वर्मा का बिल बनाओ": that bill is not made, and the name goes.
  if (namedFirst && !pending && !s.openBill.length) {
    const line = new Line(text);
    if (line.size <= 4 && (line.has(W.cancel) || line.has(W.no) || line.has(N_LEAVE))) {
      const who = s.billFor;
      namedFirst = false;
      store.setBillFor(null);
      return quick(reply(who ? `ठीक है, ${who} का बिल नहीं बनाया।` : 'ठीक है, बिल नहीं बनाया।', `OK, ${who ? `${who}'s ` : 'the '}bill was not made.`));
    }
  }
  // "this is not for sharma ji", "ये बिल शर्मा जी का नहीं है": nothing is added; a bill in that name loses it.
  if (s.openBill.length && (!pending || pending.parse.kind === 'pick') && new Line(text).has(NEGATION) && canon(text).split(' ').some((w) => FOR_BILL.has(w)) && !numbersSaid(text).length) {
    const raw = new Line(text);
    const who = findMedicine(raw.tokens, s.meds).status === 'none' ? customerIn(raw, s.customers) : null;
    if (who) {
      if (s.billFor === who) setBillFor(null);
      pending = null;
      return quick(pickable(prefix(L(`ठीक है, बिल ${who} के नाम पर नहीं है।`, `OK, the bill is not in ${who}'s name.`), billSummary())));
    }
  }
  // Only with "bill" or "for" words: "रमेश वर्मा का खाता खोलो" or "शर्मा जी को फोन करना है" are not about this bill.
  const forBill = (intent.type === 'nav' && intent.screen === 'bill') || ((intent.type === 'bill.add' || intent.type === 'unclear') && canon(text).split(' ').some((w) => FOR_BILL.has(w)));
  if (s.openBill.length && (!pending || pending.parse.kind === 'pick') && forBill && !numbersSaid(text).length && plainNaming(text)) {
    const raw = new Line(text);
    const who = findMedicine(raw.tokens, s.meds).status === 'none' ? customerIn(raw, s.customers) : null;
    if (who) { setBillFor(who); pending = null; return quick(pickable(prefix(L(`ठीक है, बिल ${who} के नाम पर।`, `OK, the bill is in ${who}'s name.`), billSummary()))); }
  }
  // "रमेश वर्मा के नाम बिल बनाओ" with the medicines still to come: the bill is opened in that name.
  if (!pending && intent.type === 'nav' && intent.screen === 'bill' && plainNaming(text)) {
    const who = customerIn(new Line(text), s.customers);
    if (who) { setBillFor(who); namedFirst = true; return quick(reply(`${who} का बिल। दवा बोलिए।`, `${who}'s bill. Say the medicines.`, { nav: 'bill', again: true })); }
  }
  // "रमेश वर्मा" alone while a bill with no name is open: the bill is in that customer's name.
  if (!pending && intent.type === 'unclear' && s.openBill.length && !s.billFor) {
    const c = matchName(text, s.customers);
    const who = c && s.customers.find((x) => x.id === c.id)!.name;
    if (who) { setBillFor(who); return quick(pickable(prefix(L(`ठीक है, बिल ${who} के नाम पर।`, `OK, the bill is in ${who}'s name.`), billSummary()))); }
  }
  // The answer to "किस दवा को ऑर्डर बुक में डालूँ?": a medicine named now fills the action that was asked about.
  if (wanted) {
    const id = wanted;
    wanted = null;
    // Only a name (with or without a quantity) answers it; any other command runs as itself.
    const only = intent.type === 'bill.add' && intent.items.length === 1 && !intent.unknown?.length ? intent.items[0] : null;
    if (only) {
      pending = null;
      queue = [];
      const m = only.medicine;
      const run = () => actOnItem(id, only, numbersSaid(text).length > 0);
      // A guessed name ("सेटजी") is asked first, as the rules always do.
      return pickable(only.sure ? run() : confirm(() => L(`${name(m)}?`, `${name(m)}?`), run, () => reply('ठीक है, दोबारा बोलिए।', 'OK, please say it again.', { again: true })));
    }
  }
  // "रजिस्टर में लिख लो मोंटेयर एलसी", "Add Electral Powder quantity 50": the bill, the order book or both? Asked with
  // that medicine and the quantity said, never guessed. A line that names a customer is a bill.
  if (!pending && intent.type === 'bill.add' && intent.items.length >= 1 && !intent.customerName && !intent.unknown?.length) {
    const words = canon(text).split(' ');
    const unsure = words.some((w) => AMBIGUOUS_PLACE.has(w) || ADD_WORDS.has(w)) && !words.some((w) => CLEAR_PLACE.has(w));
    // A medicine's strength ("dolo 650") is not a quantity.
    const strengths = intent.items.flatMap((it) => (it.medicine.name.match(/\d+/g) ?? []).map(Number));
    if (unsure) { turn++; return pickable(placeChoice(intent.items, numbersSaid(text).some((n) => !strengths.includes(n)))); }
  }
  // "mrp of dolo", "डोलो का रेट", "expiry date of dolo": a question about the medicine, answered.
  if (!pending && intent.type === 'bill.add' && intent.items.length === 1) {
    const w = canon(text).split(' ');
    const m = intent.items[0].medicine;
    if (w.some((x) => PRICE_WORDS.has(x))) { turn++; return pickable(priceAnswer(m)); }
    if (w.some((x) => EXPIRY_WORDS.has(x))) { turn++; return pickable(route({ type: 'ask.stock', medicine: m })); }
  }
  // Only a medicine's name ("डोलो 650", "zincovit"): what to do with it is asked, never assumed. Its strength is not
  // a quantity. A few other words the rules do not know ("dolo ka kya scene hai") go to the AI first, with that
  // medicine as what is being discussed; the menu is the fallback.
  if (!pending && intent.type === 'bill.add' && intent.items.length === 1 && bareName(text, intent.items[0].medicine)) {
    const m = intent.items[0].medicine;
    const mine = ++turn;
    if (ask && !onlyName(text, m)) {
      remember({ type: 'ask.stock', medicine: m }, s.customers);
      const u = await ask({ mode: 'route', text, lang: lang(), memory: { medicine: m.name }, actions: ACTION_LINES }).catch(() => null);
      if (turn !== mine) return { text: '', buttons: [], stale: true };
      if (u?.kind === 'action') { const r = fromAI(u, text); if (r) { fails = 0; return pickable(r); } }
    }
    return pickable(medicineMenu(m));
  }
  // A close variant of something the app does ("Order book में add करो", "तुम और क्या क्या can do"): from the
  // action list's example phrases, with the medicine just discussed filled in.
  if (intent.type === 'unclear' && !intent.notStocked && s.meds.length) {
    const id = matchExample(text);
    const r = id ? byExample(id) : null;
    if (r) { turn++; return pickable(r); }
  }
  // Stock of a medicine not on the list: found in the catalogue and added in the same conversation (day-one setup).
  if (intent.type === 'stockin' && !intent.medicine && intent.spokenName && !pending && find) {
    const mine = ++turn;
    const hit = await find(intent.spokenName, true).catch(() => null);
    if (turn !== mine) return { text: '', buttons: [], stale: true };
    const own = hit?.picked ? onListAs(hit.picked) : null;
    if (own) return press({ ...intent, medicine: own });
    if (hit) return pickable(stockFromCatalogue(hit, intent));
    return press(intent);
  }
  if (intent.type !== 'unclear' || pending || !s.meds.length) return press(intent);
  const mine = ++turn;
  // The medicine catalogue first: a real medicine the shop does not stock, or whether a strength exists at all.
  // The rules already understood a stocked brand at another strength: the catalogue only adds detail, so it gets 1.2 s.
  // A line of one to three words is taken as a name ("Meftal Spas"): looked up even without "hai kya" around it.
  const named = normalize(text).split(' ').length <= 3;
  const hit = find ? await (intent.notStocked ? within(find(text, named), 1200) : find(text, named)).catch(() => null) : null;
  if (turn !== mine) return { text: '', buttons: [], stale: true };
  if (intent.notStocked) {
    // "आती ही नहीं" only when no real product matched what was said ("montair fx" is real, just not stocked).
    if (hit && !hit.picked && normalize(intent.notStocked.medicine.name).split(' ')[0] === hit.brand) intent.notStocked.real = strengthsOf(hit.products);
    return press(intent);
  }
  // Already on the shop's list under another spelling ("Meftal Spas" for Meftal-Spas): answer about the shop's own.
  const own = hit?.picked ? onListAs(hit.picked) : null;
  if (own) return press({ type: 'ask.stock', medicine: own });
  if (hit) return pickable(realNotStocked(hit));
  if (!ask) return press(intent);
  // No medicine or customer list goes to the AI: the line, what was just discussed, and the action
  // list. The names it returns are checked here, against the shop's own lists.
  const mem = recall();
  const memory = { ...(mem.medicine ? { medicine: mem.medicine.name } : {}), ...(mem.customer ? { customer: mem.customer } : {}) };
  const u = await ask({ mode: 'route', text, lang: lang(), memory, actions: ACTION_LINES });
  // A tap, another line or closing the panel happened while the AI was thinking: its answer no longer applies.
  if (turn !== mine) return { text: '', buttons: [], stale: true };
  if (u.kind === 'not_shop') {
    fails = 0;
    return reply('यह दुकान का काम नहीं लगता। दवा, बिल, स्टॉक, ऑर्डर या उधार के बारे में बोलिए।', "That doesn't sound like shop work. Ask me about medicines, bills, stock, orders or credit.", { again: true });
  }
  if (u.kind === 'command') {
    const cmd = u.text.replace(/["“”]/g, '');
    // Showing a screen or answering a question changes nothing: run it at once. Anything that saves is read back first.
    const st = store.getState();
    const seen = interpret(cmd, { pending: null, meds: st.meds, customers: st.customers, suppliers: st.suppliers });
    if (READ_ONLY.has(seen.type)) { fails = 0; return press(seen); }
    return confirm(() => L(`समझा: "${cmd}"। सही है?`, `Understood: "${cmd}". Is that right?`), () => handle(cmd), () => reply('ठीक है, दोबारा बोलिए।', 'OK, please say it again.', { again: true }));
  }
  if (u.kind === 'action') { const r = fromAI(u, text); if (r) { fails = 0; return pickable(r); } }
  if (u.kind === 'choices') { const r = whichAction(u.actions); if (r) { fails = 0; return pickable(r); } }
  return press(intent);
}

/** The AI's action, turned into the app's own intent: names checked, numbers kept only if said, one yes per change. */
function fromAI(u: Extract<Routed, { kind: 'action' }>, text: string): Reply | null {
  const a = actionById(u.action);
  if (!a) return null;
  const d = u.details;
  const said = numbersSaid(text);
  const num = (k: string) => (typeof d[k] === 'number' && said.includes(d[k] as number) ? (d[k] as number) : null);
  if (a.needs.length === 0) return byExample(a.id);
  if (a.id === 'nav') { const screen = SCREENS[String(d.screen ?? '')]; return screen ? route({ type: 'nav', screen }) : null; }
  if (a.needs.includes('medicine')) {
    let m = recall().medicine;
    // "इसे" or "memory" as the name means what was just discussed, or nothing yet.
    const pointer = typeof d.medicine === 'string' && (d.medicine.trim().toLowerCase() === 'memory' || PRONOUNS.some(([w]) => w === canon(d.medicine as string)));
    // A name counts only if it was said in the line: the AI can never choose a medicine (for a symptom, say) that the
    // person did not name. Unsaid, it is treated as no name at all, so the app asks which medicine.
    const given = typeof d.medicine === 'string' && !pointer && saidInLine(d.medicine, text) ? d.medicine : null;
    if (given) {
      const r = resolveMedicine(given);
      if ('candidates' in r) return reply(`${r.candidates.map(name).join(' या ')}?`, `${r.candidates.map(name).join(' or ')}?`, { buttons: [...r.candidates.map((c) => ({ label: name(c), intent: intentFor(a.id, c, num('qty'))! })), cancelButton()] });
      if ('guesses' in r) {
        const head = L(`"${given}" दुकान की लिस्ट में नहीं है।`, `"${given}" is not on the shop's list.`);
        if (!r.guesses.length) return reply(`${head} ${L('दवा का नाम फिर से बोलिए।', 'Say the medicine again.')}`, '', { again: true, text: `${head} ${L('दवा का नाम फिर से बोलिए।', 'Say the medicine again.')}` });
        return reply(`${head} इनमें से कोई?`, `${head} One of these?`, { buttons: [...r.guesses.map((g) => ({ label: name(g), intent: intentFor(a.id, g, num('qty'))! })), cancelButton()] });
      }
      m = r.medicine;
    }
    if (!m) { wanted = a.id; return reply(a.which?.hi ?? 'कौन सी दवा? नाम बोलिए।', a.which?.en ?? 'Which medicine? Say its name.', { again: true }); }
    const qty = num('qty');
    const intent = intentFor(a.id, m, qty)!;
    if (!a.changes && u.sure) return route(intent);
    const label = a.id === 'bill.add' ? `${name(m)}, ${qtyLabel(m, (qty ?? 1) * (m.unit === 'strip' ? m.packSize : 1))}` : name(m);
    const q = a.ask ? L(a.ask.hi(label), a.ask.en(label)) : L(`${label}, सही है?`, `${label}, is that right?`);
    return confirm(() => q, () => route(intent), () => reply('ठीक है, नहीं किया।', 'OK, not done.'));
  }
  if (a.needs.includes('customer')) {
    const who = typeof d.customer === 'string' ? d.customer : recall().customer;
    if (!who) return reply('किस ग्राहक का? नाम बोलिए।', 'Which customer? Say the name.', { again: true });
    if (a.id === 'ask.udhaar') return route({ type: 'ask.udhaar', customerName: who });
    if (a.id === 'udhaar.remind') return route({ type: 'udhaar.remind', customerName: who });
    const amount = num('amount');
    if (amount === null) {
      if (a.id === 'udhaar.pay') return reply(`कितने रुपये दिए? जैसे "${who} ने दो सौ दिए"।`, `How much was paid? Like "${who} paid two hundred".`, { again: true });
      return reply(`कितने रुपये? जैसे "${who} का दो सौ उधार"।`, `How much? Like "${who} owes two hundred".`, { again: true });
    }
    const intent: Intent = a.id === 'udhaar.pay' ? { type: 'udhaar.pay', customerName: who, amount } : { type: 'udhaar.give', customerName: who, amount };
    // The udhaar flow reads the entry back itself: that is the one yes.
    return route(intent);
  }
  return null;
}

/** "ऑर्डर बुक या बिल?": two or three actions the AI could not choose between, as buttons. */
function whichAction(ids: string[]): Reply | null {
  const m = recall().medicine;
  const options = ids.map((id) => ({ a: actionById(id), intent: m ? intentFor(id, m, null) : null })).filter((x): x is { a: NonNullable<typeof x.a>; intent: Intent } => !!x.a && !!x.intent);
  if (options.length < 2) return null;
  const labels = options.map((o) => L(o.a.label.hi, o.a.label.en));
  return reply(`${name(m!)}: ${labels.join(' या ')}?`, `${name(m!)}: ${labels.join(' or ')}?`, { buttons: options.map((o, i) => ({ label: labels[i], intent: o.intent })) });
}

// ---------- memory, pronouns and the action list ----------
/** An action asked about with no medicine ("किस दवा को ऑर्डर बुक में डालूँ?"): the next medicine named fills it. */
let wanted: string | null = null;

/** "डोलो 650: स्टॉक बताऊँ, बिल में जोड़ूँ, ऑर्डर बुक में डालूँ या मिस नोट करूँ?", each answer a button or a spoken pick. */
function medicineMenu(m: Medicine): Reply {
  // The medicine now being talked about: "add 50 of that", "उसका स्टॉक" mean it.
  remember({ type: 'ask.stock', medicine: m }, store.getState().customers);
  return reply(`${name(m)}: स्टॉक बताऊँ, बिल में जोड़ूँ, ऑर्डर बुक में डालूँ या मिस नोट करूँ?`, `${name(m)}: tell the stock, add to the bill, add to the order book, or note as missed?`, { buttons: [
    { label: L('स्टॉक बताएं', 'Tell stock'), intent: { type: 'ask.stock', medicine: m } },
    { label: L('बिल में जोड़ें', 'Add to bill'), intent: intentFor('bill.add', m, null)! },
    { label: L('ऑर्डर बुक में', 'To order book'), intent: { type: 'order.add', medicine: m, qty: null } },
    { label: L('मिस नोट करें', 'Note as missed'), intent: { type: 'demand', medicine: m, sure: true } },
  ] });
}

/** An action from the list, for one medicine, as the app's own intent. A quantity is never invented: the order flow
 * asks for it; a bill line without one is one strip (or piece), said out loud in the question before it is added. */
function intentFor(id: string, m: Medicine, qty: number | null): Intent | null {
  switch (id) {
    case 'order.add': return { type: 'order.add', medicine: m, qty };
    case 'bill.add': return { type: 'bill.add', items: [{ medicine: m, qty: qty ?? 1, unit: m.unit === 'strip' ? 'strip' : 'piece', sure: true }] };
    case 'stockout': return { type: 'stockout', medicine: m, sure: true };
    case 'demand': return { type: 'demand', medicine: m, sure: true };
    case 'ask.stock': return { type: 'ask.stock', medicine: m };
    default: return null;
  }
}
const actOn = (id: string, m: Medicine): Reply => route(intentFor(id, m, null) ?? { type: 'ask.stock', medicine: m });
/** The answer to "which medicine?": the name said, and its quantity if one was said. */
function actOnItem(id: string, item: BillItem, qtySaid: boolean): Reply {
  if (id === 'bill.add') return route({ type: 'bill.add', items: [{ ...item, qty: qtySaid ? item.qty : 1, sure: true }] });
  if (id === 'order.add') return route({ type: 'order.add', medicine: item.medicine, qty: qtySaid && item.unit !== 'tablet' ? item.qty : null });
  return actOn(id, item.medicine);
}

/** The bill, the order book or both, for the medicines said, with the quantities that were said. */
function placeChoice(items: BillItem[], qtySaid: boolean): Reply {
  const bill: Intent = { type: 'bill.add', items: items.map((it) => ({ ...it, qty: qtySaid ? it.qty : 1, sure: true, readBack: qtySaid })), askName: true };
  const orders: Intent[] = items.map((it) => { const q = qtySaid ? orderQty(it) : null; return { type: 'order.add', medicine: it.medicine, qty: q, readBack: q !== null }; });
  const order: Intent = orders.length === 1 ? orders[0] : { type: 'many', intents: orders };
  const what = items.map((it) => (qtySaid ? `${name(it.medicine)} ${qtyLabel(it.medicine, it.qty * (it.unit === 'strip' ? it.medicine.packSize : 1))}` : name(it.medicine))).join(L(' और ', ' and '));
  return reply(`${what}: बिल में, ऑर्डर बुक में, या दोनों में?`, `${what}: add to the bill, the order book, or both?`, { buttons: [
    { label: L('बिल', 'Bill'), intent: bill },
    { label: L('ऑर्डर बुक', 'Order book'), intent: order },
    { label: L('दोनों', 'Both'), intent: { type: 'many', intents: [...orders, bill] } },
    cancelButton(),
  ] });
}

/** The order book counts strips for a strip medicine: tablets said become strips only when they make whole strips. */
function orderQty(it: BillItem): number | null {
  const m = it.medicine;
  if (m.unit !== 'strip' || it.unit === 'strip') return it.qty;
  return it.qty % m.packSize === 0 ? it.qty / m.packSize : null;
}

/** A new bill from "add ...": whose name it is in, or none. */
function askBillName(i: Extract<Intent, { type: 'bill.add' }>): Reply {
  const go = (customerName?: string) => route({ ...i, askName: false, ...(customerName ? { customerName } : {}) });
  const st = store.getState();
  const recent = [...new Set([...st.bills].reverse().map((b) => st.customers.find((c) => c.id === b.customerId)?.name).filter((n): n is string => !!n))].slice(0, 3);
  return askText(
    () => L('बिल किसके नाम पर बनाऊँ? नाम बोलिए, या "बिना नाम"।', 'Whose name is the bill in? Say the name, or "No name".'),
    (said) => go(NO_NAME.has(normalize(said)) ? undefined : billName(said)),
    () => [{ label: L('बिना नाम', 'No name'), intent: { type: 'name', name: 'no name' } }, ...recent.map((n) => ({ label: n, intent: { type: 'name', name: n } as Intent }))],
    () => reply('ठीक है, बिल में नहीं जोड़ा।', 'OK, not added to the bill.'),
  );
}
/** "Sunita Didi ke naam", "for Sunita", "शर्मा जी का बिल": the customer on the list, else the name without those words. */
function billName(said: string): string {
  const s = store.getState();
  const words = normalize(said).split(' ').filter((w) => !BILL_NAME_NOISE.has(w));
  const clean = words.join(' ') || said;
  const found = matchName(clean, s.customers);
  return found ? s.customers.find((c) => c.id === found.id)!.name : clean;
}
/** "Dolo 650 का MRP ₹33 है, एक पत्ते का।" */
function priceAnswer(m: Medicine): Reply {
  const per = m.unit === 'strip' ? L('एक पत्ते का', 'a strip') : m.unit === 'bottle' ? L('एक बोतल का', 'a bottle') : L('एक का', 'each');
  return reply(`${m.nameHi} का MRP ${money(m.mrp)} है, ${per}।`, `${m.name}: MRP ${money(m.mrp)}, ${per}.`, { nav: 'stock', spot: { kind: 'medicine', id: m.id } });
}
const PRICE_WORDS = new Set(['mrp', 'price', 'rate', 'cost', 'daam', 'dam', 'kimat', 'keemat', 'कीमत', 'दाम', 'रेट', 'प्राइस', 'एमआरपी'].map((w) => canon(w)));
const EXPIRY_WORDS = new Set(['expiry', 'expire', 'expires', 'एक्सपायरी', 'एक्सपायर'].map((w) => canon(w)));
const BILL_NAME_NOISE = new Set(['ke', 'ka', 'ki', 'naam', 'nam', 'se', 'for', 'bill', 'in', 'name', 'के', 'का', 'की', 'नाम', 'से', 'बिल', 'पर', 'par'].map(normalize));
const NO_NAME = new Set(['no name', 'without name', 'bina naam', 'बिना नाम', 'कोई नाम नहीं', 'walk in', 'walkin', 'नाम नहीं'].map(normalize));

/** A line that is one of an action's example phrases: run it, ask "shall I?" with the remembered medicine, or ask which. */
function byExample(id: string): Reply | null {
  const a = actionById(id);
  if (!a) return null;
  const simple: Record<string, Intent> = {
    'help.can': { type: 'chat', kind: 'can' }, 'order.list': { type: 'order.list' }, requests: { type: 'requests' }, 'bill.total': { type: 'bill.total' }, brief: { type: 'brief' },
    'ask.sales': { type: 'ask.sales' }, 'ask.expiry': { type: 'ask.expiry' }, 'ask.low': { type: 'ask.stockAll', kind: 'low' }, 'ask.udhaarAll': { type: 'ask.udhaarAll' },
  };
  if (simple[id]) { pending = null; queue = []; return route(simple[id]); }
  const { medicine: m, customer } = recall();
  if (a.needs.includes('medicine')) {
    pending = null;
    queue = [];
    if (!m) { wanted = id; return a.which ? reply(a.which.hi, a.which.en, { again: true }) : reply('कौन सी दवा? नाम बोलिए।', 'Which medicine? Say its name.', { again: true }); }
    if (!a.changes || !a.ask) return actOn(id, m);
    // The medicine was not said, only remembered: one "shall I?" names it (a bill adds one, said out loud).
    const label = id === 'bill.add' ? `${name(m)}, ${qtyLabel(m, m.unit === 'strip' ? m.packSize : 1)}` : name(m);
    return confirm(() => L(a.ask!.hi(label), a.ask!.en(label)), () => actOn(id, m), () => reply('ठीक है, नहीं किया।', 'OK, not done.'));
  }
  if (id === 'ask.udhaar' && customer) { pending = null; queue = []; return route({ type: 'ask.udhaar', customerName: customer }); }
  return null;
}

/** Complete, short turns: an answer, a payment, a screen, a question. Anything that may go on ("दो पत्ते डोलो...") is not. */
const QUICK = new Set<Intent['type']>(['yes', 'no', 'pick', 'chose', 'qty', 'bill.pay', 'bill.cancel', 'bill.total', 'nav', 'ask.stock', 'ask.stockAll', 'ask.sales', 'ask.expiry', 'ask.udhaar', 'ask.udhaarAll', 'brief', 'order.list', 'chat']);
/** Whether these words, as heard so far, are a complete short turn, so listening can end sooner. */
export function quickTurn(text: string): boolean {
  if (!text.trim()) return false;
  const s = store.getState();
  return QUICK.has(interpret(text, { pending: pending?.parse ?? null, meds: s.meds, customers: s.customers, suppliers: s.suppliers }).type);
}

/** Intents that only show or tell: an AI reading of one of these runs without "सही है?". */
const READ_ONLY = new Set<Intent['type']>(['requests', 'nav', 'ask.stock', 'ask.stockAll', 'ask.sales', 'ask.expiry', 'ask.substitute', 'ask.udhaar', 'ask.udhaarAll', 'brief', 'bill.total', 'chat', 'refuse']);

/** What each screen is, said when voice opens it ("यह स्टॉक है..."), so the screen answers and the voice guides. */
const GUIDE: Record<Screen, [string, string]> = {
  home: ['यह होम है। यहाँ से बोलकर बिल, स्टॉक, ऑर्डर और उधार संभालिए।', 'This is Home. From here, run bills, stock, orders and credit by voice.'],
  bill: ['यह बिल है। दवा का नाम और कितना बोलिए, बिल बनता जाएगा।', 'This is the Bill. Say a medicine and how much, and it adds up.'],
  stock: ['यह स्टॉक है। हर दवा कितनी है, कौन सी कम है, खत्म है या जल्दी एक्सपायर होगी, सब यहीं है।', 'This is Stock. How much of each medicine, and what is low, out or expiring, is all here.'],
  orders: ['यह ऑर्डर है। सप्लायर को भेजने वाली लिस्ट यहाँ बनती है।', 'This is Orders. The list for your suppliers is made here.'],
  udhaar: ['यह उधार है। किसका कितना बाकी है, यहाँ दिखता है।', 'This is Credit. Who owes how much is shown here.'],
  insights: ['यह रिपोर्ट है। सेल, छूटी बिक्री और सबसे ज़्यादा माँगी गई दवाएं यहाँ हैं।', 'This is Reports. Sales, missed sales and the most asked-for medicines are here.'],
  more: ['यह सेटिंग है। भाषा, थीम और दुकान की जानकारी यहाँ है।', 'This is Settings. Language, theme and shop details are here.'],
  customer: ['यह ग्राहक की तरफ़ का पेज है।', 'This is the customer view.'],
  help: ['यह मदद है। बोलकर किए जाने वाले हर काम के उदाहरण यहाँ हैं।', 'This is Help. Examples of everything you can say are here.'],
};
const REFUSED: Record<Extract<Intent, { type: 'refuse' }>['what'], Screen> = { stock: 'stock', bills: 'bill', udhaar: 'udhaar', customers: 'udhaar', everything: 'home' };

export function press(intent: Intent): Reply {
  turn++;
  wanted = null;
  let r: Reply;
  if (pending) {
    if (intent.type === 'unclear') return repeat();
    const step = pending;
    const answered = step.on(intent);
    if (!answered) return repeat();
    r = answered;
  } else {
    r = route(intent);
  }
  while (!pending && queue.length) r = merge(r, route(queue.shift()!));
  return pickable(r);
}

/** Options shown as buttons can be chosen by voice too ("पहला वाला", "Meftal TX वाला"). */
export function pickable(r: Reply): Reply {
  if (!pending && r.buttons.length && !r.share) pending = pickStep(r.buttons);
  return r;
}

function pickStep(buttons: Button[]): Step {
  return {
    parse: { kind: 'pick', labels: buttons.map((b) => b.label) },
    ask: () => ({ text: L('कौन सा?', 'Which one?'), buttons }),
    on: (i) => {
      if (i.type === 'no') { pending = null; return reply('ठीक है।', 'OK.'); }
      if (i.type !== 'pick' || !buttons[i.index]) return null;
      pending = null;
      return route(buttons[i.index].intent);
    },
  };
}

const ANSWERS = new Set<Intent['type']>(['yes', 'no', 'chose', 'qty', 'reply', 'name', 'pick']);
/** A tap does what it shows: if it is not an answer to the pending question, the question is dropped and the tap runs. */
export function tapPress(intent: Intent): Reply {
  if (pending && !ANSWERS.has(intent.type)) cancelPending();
  wanted = null;
  return press(intent);
}

/** "how are you", "कैसे हो", "kya haal hai": asked after DawaDaar, not just a hello. */
const HOW_ARE_YOU = /how are you|how's it going|kaise ho|kaise hain|कैसे हो|कैसे हैं|kya haal|क्या हाल|kaisa hai|कैसा है/i;

// ---------- routing ----------
/** Runs an intent. It is remembered only if it ran: no question left open about which medicine or customer it is
 * (a quantity or payment question is fine: what it is about is settled). */
function route(i: Intent): Reply {
  const r = routeOnce(i);
  if (i.type !== 'unclear' && (!pending || SETTLED.has(pending.parse.kind))) remember(i, store.getState().customers);
  return r;
}
const SETTLED = new Set<Pending['kind']>(['qty', 'kind', 'payment']);

function routeOnce(i: Intent): Reply {
  if (i.type !== 'unclear') fails = 0;
  switch (i.type) {
    case 'bill.add': {
      const st = store.getState();
      if (i.askName && !st.openBill.length && !i.customerName && !st.billFor) return askBillName(i);
      // A new bill (the last one saved or cancelled) starts with no customer unless this line names one.
      // A new bill starts with no name, unless the owner just opened it in someone's name ("रमेश वर्मा का बिल बनाओ").
      if (!store.getState().openBill.length && !namedFirst) setBillFor(i.customerName ?? null); else if (i.customerName) setBillFor(i.customerName);
      namedFirst = false;
      const r = addItems(i.items, 0);
      if (!i.unknown?.length) return r;
      const names = i.unknown.join(', ');
      // Said first, so a question in the reply ("वो दे दूं?") is still the last thing heard.
      return prefix(L(`"${names}" दुकान की लिस्ट में नहीं है।`, `"${names}" is not on the shop's list.`), r);
    }
    case 'bill.send': return sendLastBill();
    case 'bill.remove': store.removeFromBill(i.medicine.id); return prefix(L(`${name(i.medicine)} हटा दी।`, `Removed ${name(i.medicine)}.`), billSummary());
    case 'bill.total': return billSummary();
    case 'bill.cancel':
      if (!store.getState().openBill.length) { store.setBillFor(null); namedFirst = false; return reply('बिल खाली है।', 'The bill is empty.'); }
      return confirm(() => L('बिल रद्द कर दूं?', 'Cancel this bill?'), () => { store.cancelBill(); return reply('बिल रद्द कर दिया।', 'Bill cancelled.'); }, () => reply('ठीक है, बिल चालू है।', 'OK, the bill stays open.'));
    case 'bill.pay':
      // "सुनीता दीदी का उधार हटा दो", "उधार" with no bill open: about the credit, not a bill to settle.
      if (!store.getState().openBill.length && i.payment === 'udhaar') {
        const c = i.customerName ? matchName(i.customerName, store.getState().customers) : null;
        return route(c ? { type: 'ask.udhaar', customerName: store.getState().customers.find((x) => x.id === c.id)!.name } : { type: 'ask.udhaarAll' });
      }
      return pay(i.payment, i.customerName);
    case 'demand': return ifSure(i.medicine, i.sure, () => {
      store.recordDemand(i.medicine.id, i.medicine.packSize, 'counter');
      const n = store.getState().demand.filter((d) => d.medicineId === i.medicine.id && d.at >= startOfDay()).length;
      return reply(`${i.medicine.nameHi}, मिस नोट किया। आज ${n} बार।`, `${i.medicine.name}, noted as missed. ${n} today.`);
    });
    case 'stockout': return ifSure(i.medicine, i.sure, () => stockout(i.medicine));
    case 'stockin': return stockInFlow(i);
    case 'order.add': return orderFlow(i.medicine, i.qty, i.readBack, i.supplierName);
    case 'order.remove': return orderRemove(i.medicine);
    case 'order.list': return orderList();
    case 'requests': return startRequests();
    case 'ask.stock': return stockAnswer(i.medicine);
    case 'ask.sales':
      if (i.unsure) {
        const at = (period: 'today' | 'yesterday' | 'week' | 'month', hi: string, en: string) => ({ label: L(hi, en), intent: { type: 'ask.sales', period } as Intent });
        return reply('रिपोर्ट में आज, कल, पिछले 7 दिन और पिछले 30 दिन की सेल है। कौन सी बताऊँ?', 'Reports have today, yesterday, the last 7 days and the last 30 days. Which one?',
          { buttons: [at('today', 'आज', 'Today'), at('yesterday', 'कल', 'Yesterday'), at('week', 'पिछले 7 दिन', 'Last 7 days'), at('month', 'पिछले 30 दिन', 'Last 30 days')] });
      }
      return salesAnswer(i.period ?? 'today');
    case 'ask.top': return topAnswer();
    case 'ask.meaning': return meaningAnswer(i.item);
    case 'ask.stockAll': {
      const s = store.getState();
      const sum = stockSummary(s.meds, s.batches);
      if (i.kind === 'low') {
        const few = (meds: Medicine[]) => list(meds.slice(0, 6).map(name), lang());
        if (!sum.low.length && !sum.out.length) return reply('यह स्टॉक है। कोई दवा कम नहीं है।', 'This is Stock. Nothing is running low.', { nav: 'stock' });
        const hi = ['यह स्टॉक है।', sum.out.length ? `${few(sum.out)} खत्म ${sum.out.length === 1 ? 'है' : 'हैं'}।` : '', sum.low.length ? `${few(sum.low)} कम ${sum.low.length === 1 ? 'है' : 'हैं'}।` : ''].filter(Boolean).join(' ');
        const en = ['This is Stock.', sum.out.length ? `Out of stock: ${few(sum.out)}.` : '', sum.low.length ? `Running low: ${few(sum.low)}.` : ''].filter(Boolean).join(' ');
        const rows = [...sum.out.map((m) => ({ name: name(m), detail: L('खत्म', 'Out') })), ...sum.low.map((m) => ({ name: name(m), detail: L(`कम: ${qtyLabel(m, sum.each.get(m.id)!.qty)}`, `Low: ${qtyLabel(m, sum.each.get(m.id)!.qty)}`) }))];
        return reply(hi, en, { nav: 'stock', card: { kind: 'list', title: L('कम और खत्म स्टॉक', 'Low and out of stock'), rows } });
      }
      // The screen has the details; the voice says one line.
      return reply(
        `यह आपका स्टॉक है: ${sum.all} दवाएं, ${sum.low.length} कम, ${sum.out.length} खत्म, ${sum.expiring} जल्दी एक्सपायर।`,
        `This is your stock: ${sum.all} medicines, ${sum.low.length} low, ${sum.out.length} out, ${sum.expiring} expiring soon.`,
        { nav: 'stock' });
    }
    case 'ask.expiry': {
      const s = store.getState();
      // The screen shows the full list; the voice says the first three.
      const all = nearExpiry(s.batches).map((b) => ({ m: name(s.meds.find((x) => x.id === b.medicineId)!), when: monthWords(b.expiry, lang()) }));
      const soon = all.slice(0, 3);
      const card: Card = { kind: 'list', title: L('60 दिन में एक्सपायर', 'Expiring in 60 days'), rows: all.map((x) => ({ name: x.m, detail: x.when })) };
      return soon.length ? reply(`यह स्टॉक है। सबसे पहले एक्सपायर होंगी: ${list(soon.map((x) => `${x.m} ${x.when} में`), 'hi')}।`, `This is Stock. Expiring first: ${list(soon.map((x) => `${x.m} in ${x.when}`), 'en')}.`, { nav: 'stock', card })
        : reply('यह स्टॉक है। अगले 60 दिन में कुछ एक्सपायर नहीं हो रहा।', 'This is Stock. Nothing expires in the next 60 days.', { nav: 'stock' });
    }
    case 'ask.substitute': {
      const s = store.getState();
      const subs = substitutes(i.medicine, s.meds, s.batches);
      return subs.length
        ? reply(`${i.medicine.nameHi} की जगह: ${subs.map((m) => m.nameHi).join(', ')}।`, `Instead of ${i.medicine.name}: ${subs.map((m) => m.name).join(', ')}.`)
        : reply(`${i.medicine.nameHi} जैसी कोई दवा स्टॉक में नहीं है।`, `No medicine with the same salt as ${i.medicine.name} is in stock.`);
    }
    case 'ask.udhaar': {
      const s = store.getState();
      const c = matchName(i.customerName, s.customers);
      if (!c) return reply(`${i.customerName} नाम का ग्राहक नहीं मिला।`, `No customer called ${i.customerName}.`);
      const who = s.customers.find((x) => x.id === c.id)!;
      const due = balance(c.id, s.ledger);
      return reply(`${who.name} का ${money(due)} बाकी है।`, `${who.name} owes ${money(due)}.`, { nav: 'udhaar', card: { kind: 'udhaar', name: who.name, balance: due } });
    }
    case 'udhaar.remind': {
      const s = store.getState();
      const spoken = i.customerName ?? recall().customer;
      const c = spoken ? matchName(spoken, s.customers) : null;
      if (!c) {
        // "रमेश शर्मा": two customers' names mixed. Which one is asked, with both as buttons.
        const many = spoken ? customersIn(new Line(spoken), s.customers) : [];
        if (many.length > 1) return reply(`किसे याद दिलाऊँ? ${many.join(' या ')}?`, `Remind whom? ${many.join(' or ')}?`, { buttons: many.map((n) => ({ label: n, intent: { type: 'udhaar.remind', customerName: n } as Intent })) });
        return reply('किसे याद दिलाऊँ? ग्राहक का नाम बोलिए।', 'Remind whom? Say the customer\'s name.', { again: true });
      }
      const who = s.customers.find((x) => x.id === c.id)!;
      const due = balance(c.id, s.ledger);
      if (due <= 0) return reply(`${who.name} का कुछ बाकी नहीं है।`, `${who.name} owes nothing.`, { nav: 'udhaar', spot: { kind: 'customer', id: who.id } });
      return reply(`${who.name} का ${money(due)} बाकी है। व्हाट्सऐप पर याद दिलाने का संदेश तैयार है, भेज दीजिए।`, `${who.name} owes ${money(due)}. The WhatsApp reminder is ready to send.`,
        { nav: 'udhaar', spot: { kind: 'customer', id: who.id }, card: { kind: 'udhaar', name: who.name, balance: due }, share: reminderLink(who, due, s.shopName) });
    }
    case 'ask.udhaarAll': {
      // The same total Home shows; the biggest balances first, the list on screen.
      const s = store.getState();
      const due = todayNumbers(s).udhaarDue;
      const owed = s.customers.map((c) => ({ c, bal: balance(c.id, s.ledger) })).filter((x) => x.bal > 0).sort((a, b) => b.bal - a.bal);
      if (!owed.length) return reply('यह उधार है। अभी किसी का उधार बाकी नहीं है।', 'This is Credit. Nobody owes anything right now.', { nav: 'udhaar' });
      const n = owed.length;
      const card: Card = { kind: 'list', title: L('उधार बाकी', 'Credit due'), rows: owed.map((x) => ({ name: x.c.name, detail: money(x.bal) })) };
      return reply(`यह उधार है। कुल ${money(due)} बाकी है, ${n} ${n === 1 ? 'ग्राहक' : 'ग्राहकों'} का। सबसे ज़्यादा ${owed[0].c.name} का, ${money(owed[0].bal)}।`,
        `This is Credit. ${money(due)} is due from ${n} ${n === 1 ? 'customer' : 'customers'}. The most is ${owed[0].c.name}, ${money(owed[0].bal)}.`, { nav: 'udhaar', card });
    }
    case 'udhaar.give':
    case 'udhaar.pay': return withCustomer(i.customerName, (cid, who) => {
      const amt = i.amount;
      const give = i.type === 'udhaar.give';
      return confirm(
        () => {
          if (give) return L(`${who}, ${money(amt)} उधार लिख दूं?`, `Add ${money(amt)} to ${who}'s credit?`);
          // Paying more than is owed is said in the question, so a misheard amount is caught before the yes.
          const due = balance(cid, store.getState().ledger);
          if (amt > due) return L(`${who} का बाकी सिर्फ ${money(Math.max(0, due))} है, यह ${money(amt - Math.max(0, due))} ज़्यादा है। फिर भी ${money(amt)} जमा लिख दूं?`, `${who} owes only ${money(Math.max(0, due))}, this is ${money(amt - Math.max(0, due))} more. Record ${money(amt)} paid anyway?`);
          return L(`${who} से ${money(amt)} जमा लिख दूं?`, `Record ${money(amt)} paid by ${who}?`);
        },
        () => { store.addLedger(cid, give ? amt : -amt, null); const b = balance(cid, store.getState().ledger); return reply(`लिख दिया। अब ${money(b)} बाकी।`, `Done. ${who} now owes ${money(b)}.`, { nav: 'udhaar', spot: { kind: 'customer', id: cid } }); },
        () => reply('ठीक है, नहीं लिखा।', 'OK, not recorded.'),
      );
    });
    case 'nav': return reply(GUIDE[i.screen][0], GUIDE[i.screen][1], { nav: i.screen });
    case 'refuse':
      return reply('यह मैं बोलकर नहीं करता: सब एक साथ मिटाना जोखिम का काम है, एक गलत सुना शब्द पूरी दुकान खाली कर सकता है। एक-एक चीज़ बताइए, जैसे "डोलो खत्म हो गया"।',
        'I won\'t do that by voice: clearing all at once is too risky, one misheard word could empty the shop. Tell me one item at a time, like "Dolo is out of stock".', { nav: REFUSED[i.what] });
    case 'ambiguous': {
      const then = i.then;
      return ask({
        parse: { kind: 'choose', candidates: i.candidates },
        ask: () => ({ text: L(`${i.candidates.map(name).join(' या ')}?`, `${i.candidates.map(name).join(' or ')}?`), buttons: [...i.candidates.map((m) => ({ label: name(m), intent: { type: 'chose', medicine: m } as Intent })), cancelButton()] }),
        on: (a) => {
          if (a.type === 'no') { pending = null; return reply('ठीक है, छोड़ दिया।', 'OK, skipped.'); }
          if (a.type !== 'chose') return null;
          pending = null;
          return route(swap(then, i.candidates[0], a.medicine));
        },
      });
    }
    case 'many': queue = [...i.intents.slice(1), ...queue]; return route(i.intents[0]);
    case 'brief': return brief();
    case 'catalogue.add': return i.stockin ? offerAddStock(i.product, i.heard, i.stockin) : i.miss === false ? offerAddOnly(i.product, i.heard) : offerAdd(i.product, i.heard);
    case 'customer.add': return i.name ? addPerson('customer', i.name) : askText(() => L('ग्राहक का नाम बोलिए।', "What's the customer's name?"), () => addPerson('customer', heard));
    case 'supplier.add': return i.name ? addPerson('supplier', i.name) : askText(() => L('सप्लायर का नाम बोलिए।', "What's the supplier's name?"), () => addPerson('supplier', heard));
    case 'medicine.add':
      if (i.spokenName) return newMedicineForm(i.spokenName);
      medicineNameNext = true;
      return askText(() => L('कौन सी दवा? नाम बोलिए।', 'Which medicine? Say its name.'), () => newMedicineForm(heard));
    case 'chat':
      if (i.kind === 'thanks') return reply('आपका स्वागत है! और कुछ मदद चाहिए?', "You're welcome! Anything else I can help with?", { again: true });
      if (i.kind === 'can') {
        // A short line to hear, the whole list to read: each job with a line to say for it.
        const jobs: [string, string, string, string][] = [
          ['बिल', 'Bill', 'दो पत्ते डोलो, एक क्रोसिन', 'two strips dolo and one crocin'],
          ['छूटी बिक्री', 'Missed sale', 'ज़िंकोविट नहीं है', 'no zincovit'],
          ['स्टॉक', 'Stock', 'डोलो कितना बचा है', 'how much dolo is left'],
          ['माल आया', 'Stock in', 'लक्ष्मी ट्रेडर्स से पचास पत्ते डोलो आए', 'fifty strips of dolo arrived from Lakshmi Traders'],
          ['ऑर्डर बुक', 'Order book', 'डोलो बीस पत्ते मंगवाने हैं', 'order twenty strips of dolo'],
          ['उधार', 'Credit', 'शर्मा जी का दो सौ उधार', 'sharma owes two hundred'],
          ['एक्सपायरी', 'Expiry', 'क्या एक्सपायर होने वाला है', 'what is expiring'],
          ['आज का हिसाब', "Today's summary", 'आज का हिसाब', "today's summary"],
          ['नया ग्राहक या दवा', 'New customer or medicine', 'नया ग्राहक जोड़ो राहुल शर्मा', 'add new customer Rahul Sharma'],
        ];
        return reply('मैं बोलकर बिल, स्टॉक, ऑर्डर और उधार संभालता हूँ, और कुछ भी आपकी हाँ के बाद ही सेव होता है। नीचे हर काम का उदाहरण है।', 'I run bills, stock, orders and credit by voice, and save nothing without your yes. Each job is below with an example.', {
          again: true,
          card: { kind: 'list', title: L('मैं ये कर सकता हूँ', 'What I can do'), rows: jobs.map(([h, e, sh, se]) => ({ name: L(h, e), detail: `"${L(sh, se)}"` })) },
        });
      }
      if (i.kind === 'which') return reply(`कौन सी दवा? नाम बोलिए, जैसे ${example('hi')}।`, `Which medicine? Say its name, like ${example('en')}.`, { again: true });
      if (i.kind === 'who') return reply(`मैं दवादार हूँ, आपकी दुकान का सहायक। बोलकर बिल, स्टॉक, ऑर्डर और उधार संभालता हूँ। जैसे ${example('hi')}।`, `I'm DawaDaar, your shop assistant. I handle bills, stock, orders and credit by voice. Try ${example('en')}.`, { again: true });
      if (HOW_ARE_YOU.test(heard)) return reply('मैं बढ़िया हूँ, शुक्रिया! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?', "I'm doing well, thank you! How can I help you today?", { again: true });
      return reply('नमस्ते! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?', 'Hello! How can I help you today?', { again: true });
    case 'unclear': {
      if (!store.getState().meds.length) {
        return reply('दुकान में अभी कोई दवा नहीं जोड़ी गई है। पहले दवा जोड़िए, फिर बोलकर बिल बनाइए।', 'No medicines have been added to the shop yet. Add a medicine first, then bill by voice.',
          { nav: 'stock', openForm: { kind: 'medicine', prefill: {} } });
      }
      // "पैंटोसिड 50" when the shop has Pantocid 40: the brand was heard, so say what the shop has instead of "didn't understand".
      if (i.notStocked) {
        const have = i.notStocked.medicine;
        const said = i.notStocked.said;
        const strip = have.unit === 'strip';
        const give: Intent = { type: 'bill.add', items: [{ medicine: have, qty: 1, unit: strip ? 'strip' : 'piece', sure: true }] };
        // The catalogue knows the real strengths: "पैंटोसिड 50 आती ही नहीं (20, 40, 80 आती है)".
        const n = Number(said.split(' ').find((w) => /^\d+$/.test(w)));
        const real = i.notStocked.real ?? [];
        const none = real.length > 0 && Number.isFinite(n) && !real.includes(n);
        const head = none
          ? L(`"${said}" आती ही नहीं (${real.join(', ')} आती है)।`, `"${said}" does not exist (it comes in ${real.join(', ')}).`)
          : L(`"${said}" दुकान की लिस्ट में नहीं है।`, `"${said}" is not on the shop's list.`);
        return confirm(
          () => `${head} ${L(`${name(have)} है, ${strip ? 'एक पत्ता' : 'एक'} दे दूँ?`, `We have ${name(have)}. Give ${strip ? 'one strip' : 'one'}?`)}`,
          () => route(give),
          () => reply('ठीक है। दूसरी दवा बोलिए।', 'OK. Say another medicine.', { again: true }),
        );
      }
      fails++;
      if (fails >= 2) {
        fails = 0;
        // Never a row of guessed medicines here: a loose sound-alike from a line about something else ("request") is
        // not a medicine the owner meant.
        // Buttons keep the conversation open and sit inside the panel, where the owner is looking.
        return reply(`किस बारे में है? बिल, स्टॉक, ऑर्डर या उधार चुनिए, या दवा का नाम बोलिए, जैसे ${example('hi')}। दवा लिस्ट में न हो तो स्टॉक में "नई दवा" से जोड़िए।`, `Which is it about? Pick bill, stock, orders or credit, or say a medicine, like ${example('en')}. If a medicine is not on the list, add it under Stock, New medicine.`, { buttons: guided(), again: true });
      }
      // A question back, not "didn't understand".
      return reply('दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?', 'Medicines, bills, stock, orders or credit: which one?', { buttons: guided(), again: true });
    }
    // "हाँ", "yes go ahead" with nothing asked: ready for the next request.
    case 'yes': return reply('जी, बताइए, क्या करना है?', 'Yes, how can I help you?', { again: true });
    default: return reply('अभी कोई सवाल नहीं पूछा है। बोलिए क्या करना है।', "There's no question to answer right now. Tell me what to do.", { again: true });
  }
}

/** The guided question's answers: each opens its screen, which then says what it is. */
function guided(): Button[] {
  return [
    { label: L('बिल', 'Bill'), intent: { type: 'nav', screen: 'bill' } },
    { label: L('स्टॉक', 'Stock'), intent: { type: 'nav', screen: 'stock' } },
    { label: L('ऑर्डर', 'Orders'), intent: { type: 'nav', screen: 'orders' } },
    { label: L('उधार', 'Credit'), intent: { type: 'nav', screen: 'udhaar' } },
    { label: L('मदद', 'Help'), intent: { type: 'nav', screen: 'help' } },
  ];
}

