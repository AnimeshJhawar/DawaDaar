import { strengthsOf } from '../domain/catalogue';
import { ACTION_LINES, ADD_WORDS, AMBIGUOUS_PLACE, CLEAR_PLACE, actionById, matchExample } from '../domain/actions';
import { canon, interpret, LACK, SYMPTOM, numbersSaid, offeredWithMiss, rangeAt, relayed, type BillItem, type Intent, type Pending } from '../domain/intents';
import { nearExpiry, stockOf, stockSummary, substitutes, toBase } from '../domain/inventory';
import { composition, isCombination } from '../domain/salts';
import { firstNumber, Line, unitOf } from '../domain/line';
import { readNumber } from '../domain/numbers';
import { ASKED, MONTH, N, NEGATION, OPTION_WORDS, RELATIONS, W, WEEK, YESTERDAY } from '../domain/vocabulary';
import { customerIn, customersIn } from '../domain/questions';
import { todayNumbers } from '../domain/today';
import { balance } from '../domain/ledger';
import { findMedicine, matchName, normalize, wordScore } from '../domain/match';
import type { Medicine, SaleUnit, Screen } from '../domain/types';
import * as store from '../store/store';
import type { RouteReq, Routed, Understood } from './brain';
import { context, heardLine, namedAgain, onContextEnd, panelClosed, pointingIsCold, recall, remember, resetContext, touch } from './memory';
import { list, monthWords } from './spoken';
import { addMedicineByVoice, addPerson, Find, newMedicineForm, offerAdd, offerAddOnly, offerAddStock, onListAs, realNotStocked, stockFromCatalogue, swap, within } from './flows/catalogue';
import { addItems, afterShort, substituteOffered, billSummary, meaningAnswer, pay, sendLastBill, setBillFor, withCustomer } from './flows/billing';
import { stockInFlow, stockout } from './flows/stock';
import { orderFlow, orderList, orderRemove } from './flows/orders';
import { brief, dayAnswer, missedAnswer, salesAnswer, stockAnswer, topAnswer } from './flows/records';
import { supplierAnswer, supplierEntry, supplierWhich } from './flows/suppliers';
import { L, cancelButton, example, heard as heardIn, lang, merge, money, name, orderQtyLabel, prefix, qtyLabel, reminderLink, reply, startOfDay, talkIn, yesNo } from './say';
import type { Button, Card, Reply, Via } from './say';
import { bareName, customerFromAI, namesAnother, onlyName, PRONOUNS, resolveMedicine, saidInLine, screenNamed, withPronouns } from './understanding';
import { followUp } from './followups';
import { undoReasonReply } from '../ui/format';
import { declined, flagOf, fuller, namedInLine, nothingToDo, qtySaid, readerLimit, readerOn, readingFromAI, readsEvery, readingOf, readingsFromAI, requestFor, SIMPLE, type Flag, type Reading } from './reader';

export type { Button, Card, Reply, Spot } from './say';
export { qtyLabel } from './say';
export { startRequests } from './flows/orders';
import { startRequests } from './flows/orders';
/** options: what each option on screen does, when the options are buttons. */
// qty: a question about one medicine ("पैन 40?") that a quantity alone also answers ("arre do kar do": yes, two).
/** which: the numbers a "2 or 3?" question offered; a bare one of them ("teen") answers it. */
type Step = { parse: Pending; ask: () => Reply; on: (i: Intent) => Reply | null; options?: Intent[]; qty?: (qty: number, unit: SaleUnit | null) => Reply; which?: number[]; /** A money question answered with another amount ("तीन सौ लिखो"). */ amount?: (n: number) => Reply };

let pending: Step | null = null;
/** The bill was just opened in a customer's name, with its medicines still to come. */
let namedFirst = false;
/** ...and the panel has not closed since: only then is a short "नहीं" about that bill. */
let namedThisOpening = false;
/** The line being read had "it" filled in from what was talked about: the owner did not name the medicine. */
let pointed = false;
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
export function askText(question: () => string, then: (text: string) => Reply | null, buttons: () => Button[] = () => [], onNo?: () => Reply, person = false): Reply {
  return ask({
    parse: { kind: 'name', ...(person ? { person } : {}) },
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
/** came: stock arriving, so "how many came?", not "how many are wanted?" (that sounds like a sale). */
export function askQty(m: Medicine, then: (qty: number, unit: SaleUnit) => Reply, came = false): Reply {
  return ask({
    parse: { kind: 'qty', medicine: m },
    ask: () => ({
      text: came ? L(`${name(m)}, कितने ${m.unit === 'strip' ? 'पत्ते' : ''} आए?`.replace('  ', ' '), `${name(m)}, how many came?`) : L(`${name(m)}, कितने चाहिए?`, `${name(m)}, how many?`),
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
/** ifSure, where a quantity said instead of a yes ("do kar do") is a yes at that quantity. */
export function ifSureQty(m: Medicine, sure: boolean, then: () => Reply, withQty: (qty: number, unit: SaleUnit | null) => Reply): Reply {
  const r = ifSure(m, sure, then);
  if (!sure && pending) pending.qty = (qty, unit) => { remember({ type: 'ask.stock', medicine: m }, store.getState().customers); namedAgain(); return withQty(qty, unit); };
  return r;
}
export function ifSure(m: Medicine, sure: boolean, then: () => Reply): Reply {
  if (sure) return then();
  // On "yes" the guess is settled, so it is remembered.
  return confirm(() => L(`${name(m)}?`, `${name(m)}?`), () => { remember({ type: 'ask.stock', medicine: m }, store.getState().customers); namedAgain(); return then(); }, () => reply('ठीक है, दोबारा बोलिए।', 'OK, please say it again.', { again: true }));
}

/** Said when talk that is not for the app has filled the turn: nothing is waiting any more, and the mic goes off. */
const letGo = () => reply('कोई बात नहीं, जब ज़रूरत हो माइक दबाइए।', 'No problem. Tap the mic when you need me.');
/** The question already asked again once: a second unclear answer lets it go, so talk in the room never holds the mic. */
let askedAgain: Step | null = null;
function repeat(): Reply {
  if (askedAgain === pending) { pending = null; askedAgain = null; return letGo(); }
  askedAgain = pending;
  const r = pending!.ask();
  return prefix(L('समझ नहीं आया।', "Sorry, I didn't get that."), r);
}

// ---------- entry points ----------
/** The question waiting for an answer. Options shown as buttons are not one: they never hold the conversation. */
/** The question still waiting, asked again (the panel opened on it), or null. */
export function askAgain(): Reply | null { return pending ? pending.ask() : null; }
export function getPending(): Pending | null { return pending && pending.parse.kind !== 'pick' ? pending.parse : null; }
export function cancelPending() { pending = null; queue = []; wanted = null; turn++; }
/** The panel closed: a question that was waiting is dropped. What is being talked about stays (see memory.ts). */
export function endConversation() { cancelPending(); namedThisOpening = false; panelClosed(); said = []; }
// A bill opened in a name with its medicines still to come lasts as long as that customer's context; then the name goes too.
onContextEnd(() => {
  namedFirst = false;
  const s = store.getState();
  if (!s.openBill.length && s.billFor) store.setBillFor(null);
});

export function handle(text: string): Reply {
  const helper = helperReply(text);
  if (helper) return helper;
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
  // ...and once the panel has closed, "it" is not filled into the answer to any other waiting question either.
  const asSaid = pending?.parse.kind === 'name' || pending?.parse.kind === 'yesno' || (pending && pending.parse.kind !== 'pick' && pointingIsCold());
  const text = asSaid ? raw : withPronouns(raw, ctx);
  pointed = text !== raw;
  if (pending && pending === twoWay && pending.parse.kind === 'pick') {
    // The second reader's two-way question. The line that raised it, said again, is asked about again.
    const again: Intent = { type: 'unclear', guesses: [] };
    if (canon(raw) === twoWayLine) return again;
    // "दूसरा वाला कर दो ना": a ना right after the verb asks, it does not refuse. "बिल वाला ना" refuses.
    const line = new Line(new Line(text).tokens.filter((w, i, all) => !(TAG_NA.has(w) && VERB_END.has(all[i - 1] ?? ''))).join(' '));
    const refuses = line.has(REFUSES);
    // Only the option's own words, or its place, pick it. One word more ("ना", "क्यों", "never") and it is not a pick.
    const asPick = refuses ? null : interpret(text, { ...ctx, pending: pending.parse });
    if (asPick?.type === 'pick' && plainPick(line, pending.parse.labels, asPick)) return asPick;
    // A line of its own about something else ("जिंकोविट नहीं है", "होम पर जाओ") runs as itself. A line about what the
    // two options are about does not: with a "no" or a "wrong" in it neither is done, and anything else is asked again.
    const fresh = interpret(text, { ...ctx, pending: null });
    // A missed sale said as one ("क्रोसिन 650 नहीं है", not a bare "नहीं") is the core line: it runs even about the same
    // medicine (live on 13 Dec it was read as "no" and the miss was lost).
    if (COMMANDS.has(fresh.type) && !(refuses && fresh.type === 'nav') && (!aboutTwoWay(fresh) || fresh.type === 'demand')) { pending = null; return whoMeant(fresh); }
    return refuses ? { type: 'no' } : again;
  }
  if (pending?.parse.kind === 'pick') {
    const asPick = interpret(text, { ...ctx, pending: pending.parse });
    if (asPick.type === 'pick' && asPick.ordinal) return asPick;
    const fresh = interpret(text, { ...ctx, pending: null });
    // "I want to add 50 units of that" while the medicine's options wait: not the "Add to bill" chip with one unit,
    // but that medicine with 50, asked bill or order book like any "add".
    const recalled = recall().medicine;
    const words = canon(text).split(' ');
    // "शेलकाल के" cut off by the recogniser, then "दो पत्ते": only a quantity with its unit, for the medicine on screen.
    const qtyLine = new Line(text);
    // Not for a medicine already on the bill: there "do patta" would add on top (a quantity nobody said is set elsewhere).
    const onlyQty = !!firstNumber(qtyLine)?.unit && qtyLine.tokens.every((t) => !!readNumber([t], 0) || !!unitOf(t) || QTY_FILL.has(t))
      && !!recalled && !store.getState().openBill.some((l) => l.medicineId === recalled.id);
    if (recalled && fresh.type === 'unclear' && numbersSaid(text).length && (onlyQty || words.some((w) => ADD_WORDS.has(w))) && !words.some((w) => CLEAR_PLACE.has(w))) {
      const named = interpret(`${recalled.name} ${text}`, { ...ctx, pending: null });
      if (named.type === 'bill.add' && named.items.length === 1) { pending = null; return named; }
    }
    // One offer ("बिल में जोड़ूँ?"): a yes takes it.
    if (fresh.type === 'yes' && pending.parse.labels.length === 1) return { type: 'pick', index: 0, ordinal: false };
    if ((asPick.type === 'pick' || asPick.type === 'no') && fresh.type === 'unclear') return asPick;
    pending = null;
    return whoMeant(fresh);
  }
  if (!pending) return whoMeant(interpret(text, { ...ctx, pending: null }));
  // A question is waiting. An answer answers it; a line that is clearly a new command ("go home", "two strips dolo")
  // drops the question and runs, the way a tap does. A name question accepts any words, so only a clear command
  // (not a person's balance or credit) counts there.
  const asAnswer = interpret(text, { ...ctx, pending: pending.parse });
  const fresh = interpret(text, { ...ctx, pending: null });
  // "रद्द करो" is a yes only to a question that itself asks about taking something back ("बिल रद्द कर दूं?"). At "बिल सेव कर दूं?"
  // or "₹200 उधार लिख दूं?" its "करो" is not a yes: "बिल रद्द कर दो" is asked about on its own, anything else is a no.
  if (asAnswer.type === 'yes' && pending.parse.kind === 'yesno' && new Line(text).has(SAYS_CANCEL)) {
    const asked = pending.parse.words ?? [];
    const cancelling = asked.some((w) => SAYS_CANCEL.includes(w));
    // "वापस ले लूं?", "बिल से हटा दूं?": a yes there takes something back too, so "रद्द कर दो" agrees with it. But
    // "बिल रद्द कर दो" is about the bill unless the question is.
    const takingBack = asked.some((w) => TAKES_BACK.includes(w));
    const aboutBill = asked.some((w) => W.bill.includes(w));
    if (!cancelling && fresh.type === 'bill.cancel' && !(takingBack && aboutBill)) { pending = null; queue = []; return fresh; }
    if (!cancelling && !takingBack) return { type: 'no' };
  }
  const isName = pending.parse.kind === 'name';
  // "actually cash" at "whose account?": cash or UPI said there changes the payment; an account named answers it.
  const switchPay = fresh.type === 'bill.pay' && fresh.payment !== 'udhaar';
  const command = COMMANDS.has(fresh.type) && !(isName && !switchPay && (fresh.type === 'ask.udhaar' || fresh.type === 'udhaar.give' || fresh.type === 'udhaar.pay' || fresh.type === 'bill.pay'));
  // "लक्ष्मी ट्रेडर्स से आया" answers "which supplier?": a stock-in line with no medicine and no quantity is the answer.
  const justArrived = fresh.type === 'stockin' && !fresh.medicine && fresh.qty === null;
  if (command && (asAnswer.type === 'unclear' || isName) && !(isName && justArrived)) { pending = null; queue = []; return whoMeant(fresh); }
  return whoMeant(asAnswer);
}

/** Words that only point at a person ("his", "वो", "उनके"), never part of a name. */
const POINTING_NAME = new Set(N(['his', 'her', 'him', 'he', 'she', 'they', 'their', 'them', 'वो', 'wo', 'vo', 'woh', 'वह', 'ये', 'यह', 'ye', 'yeh',
  'उनका', 'उनके', 'उनकी', 'इनका', 'इनके', 'इनकी', 'unka', 'unke', 'unki', 'inka', 'inke', 'inki', 'उनको', 'इनको', 'unko', 'inko', 'उन्हें', 'इन्हें', 'उसका', 'उसके', 'uska', 'uske']));
const NAME_FILL = new Set(N(['bhi', 'भी', 'ab', 'अब', 'ye', 'ये', 'yeh', 'यह', 'now', 'still', 'also', 'to', 'तो', 'aur', 'और', 'and', 'पूरा', 'pura', 'poora']));
/** Forms of address, each with its spellings: "दीदी" said names the customer whose name carries it. */
const HONOR_GROUPS = [['दीदी', 'didi'], ['जी', 'ji'], ['भैया', 'bhaiya'], ['साहब', 'sahab', 'saheb'], ['आंटी', 'aunty', 'anty'], ['अंकल', 'uncle'], ['भाई', 'bhai'], ['मैडम', 'madam']].map((g) => N(g));
/**
 * "Put it on his account", "दीदी के udhaar में लिख दो", "वो आज 2000 जमा कर गया": a customer said only by pointing, or by a
 * form of address alone, is the one this is about: the open bill's own customer, the customer just talked about, or the
 * only customer whose name carries that form of address. With none of those the line is left as said (and asked about).
 */
function whoMeant(said0: Intent): Intent {
  if (said0.type !== 'bill.pay' && said0.type !== 'udhaar.give' && said0.type !== 'udhaar.pay' && said0.type !== 'ask.udhaar') return said0;
  if ((said0.type === 'bill.pay' && said0.payment !== 'udhaar') || !said0.customerName) return said0;
  const s0 = store.getState();
  // "Bablu ko 250 udhaar likho": a new name keeps the letters it was heard with ("Bablu", not "bablu").
  const heardWords = heard.split(/\s+/).map((x) => x.replace(/[,.?!।]/g, ''));
  const cased = said0.customerName.split(' ').map((w) => heardWords.find((x) => x.toLowerCase() === w.toLowerCase()) ?? w).join(' ');
  const i = s0.customers.some((c) => c.name === said0.customerName) ? said0 : { ...said0, customerName: cased };
  if (!i.customerName) return i;
  // "bhi गुप्ता जी", "अब शर्मा जी": small words at the edges of a known customer's name are not part of it.
  const said = i.customerName.split(' ').filter(Boolean);
  while (said.length > 1 && NAME_FILL.has(N([said[0]])[0])) said.shift();
  while (said.length > 1 && NAME_FILL.has(N([said[said.length - 1]])[0])) said.pop();
  const exact = s0.customers.find((c) => c.name === said.join(' '));
  if (exact && exact.name !== i.customerName) return { ...i, customerName: exact.name };
  const words = N(i.customerName.split(' ').filter(Boolean));
  const groups = words.map((w) => HONOR_GROUPS.find((g) => g.includes(w))).filter((g): g is string[] => !!g);
  if (!words.length || !words.every((w) => POINTING_NAME.has(w) || HONOR_GROUPS.some((g) => g.includes(w)))) return i;
  const s = store.getState();
  const known = (n: string | null | undefined) => (n && s.customers.some((c) => c.name === n) ? n : null);
  const carries = (n: string) => groups.every((g) => N(n.split(' ')).some((w) => g.includes(w)));
  const focus = known(recall().customer);
  const owner = i.type === 'bill.pay' ? known(s.billFor) : null;
  const only = groups.length ? s.customers.filter((c) => carries(c.name)) : [];
  const who = owner ?? (focus && (!groups.length || carries(focus)) ? focus : null) ?? (only.length === 1 ? only[0].name : null);
  return who ? { ...i, customerName: who } : i;
}
const SAYS_CANCEL = ['रद्द', 'radd', 'cancel', 'कैंसल', 'कैंसिल', 'cancil'].map(normalize);
/** Questions whose yes takes something back without the word cancel: undoing an entry, taking a line off the bill. */
const TAKES_BACK = ['वापस', 'undo', 'हटा', 'remove'].map(normalize);
/** Intents that are a new command in their own right, never an answer to a question. */
// 'bill.pay' too: "शर्मा जी के खाते में" or "नकद" while "ऑर्डर में डालूं?" waits settles the bill (seen on the Railway run).
const COMMANDS = new Set<Intent['type']>(['nav', 'bill.add', 'bill.remove', 'bill.total', 'bill.cancel', 'bill.pay', 'demand', 'stockout', 'stockin', 'order.add', 'order.remove', 'order.list',
  'ask.stock', 'ask.sales', 'ask.expiry', 'ask.substitute', 'ask.udhaar', 'ask.udhaarAll', 'ask.top', 'ask.stockAll', 'ask.meaning', 'chat',
  'udhaar.give', 'udhaar.pay', 'ambiguous', 'many', 'brief', 'customer.add', 'supplier.add', 'medicine.add',
  'supplier.bill', 'supplier.pay', 'supplier.money', 'ask.supplier', 'ask.day', 'ask.missed']);

// "क्रोसिन की जगह डोलो", "क्रोसिन के बदले डोलो", "क्रोसिन नहीं, डोलो देना", "dolo instead of crocin": the medicine on the
// bill goes and the other comes. Only in that order around the marker; a question or a "not ... is fine" changes nothing.
const SWAP_BEFORE = new Set(['जगह', 'jagah', 'jagha', 'बदले', 'badle', 'बजाय', 'bajay'].map(canon));
const SWAP_NO = new Set(['नहीं', 'नही', 'nahi', 'nahin'].map(canon));
const SWAP_JOIN = new Set(['की', 'के', 'का', 'ki', 'ke', 'ka', 'of'].map(canon));
const SWAP_HEDGE = new Set(['चाहिए', 'chahiye', 'है', 'hai', 'तो', 'to', 'ठीक', 'theek', 'fine', 'क्या', 'kya', 'is', 'चलेगा', 'chalega', 'wanted', 'था', 'थी'].map(canon));
/** The line is a quantity with a unit and nothing else but a yes or filler ("arre do kar do", "haan 3 patte"). */
/** "तीन सौ लिखो", "नहीं 300 कर दो", "250 rupees": one amount and small words, with a verb, "rupees" or a "no" so that
 * "हाँ दो" (yes, give) is never read as ₹2. */
const AMOUNT_FILL = new Set(N(['लिखो', 'लिख', 'दो', 'दे', 'करो', 'कर', 'likho', 'likh', 'do', 'de', 'karo', 'kar', 'रुपये', 'रुपए', 'rupaye', 'rupees', 'rs', 'ka', 'का', 'जी', 'ji', 'नहीं', 'nahi', 'no', 'make', 'it', 'write', 'put']));
const AMOUNT_SURE = N(['लिखो', 'लिख', 'करो', 'कर', 'likho', 'likh', 'karo', 'kar', 'रुपये', 'रुपए', 'rupaye', 'rupees', 'rs', 'नहीं', 'nahi', 'no', 'make', 'write']);
function amountOnly(text: string): number | null {
  const line = new Line(text.replace(/₹/g, ' '));
  if (numbersSaid(text).length !== 1 || !line.has(AMOUNT_SURE)) return null;
  const n = firstNumber(line);
  if (!n || n.unit || n.value <= 0) return null;
  return line.tokens.every((t) => !!readNumber([t], 0) || AMOUNT_FILL.has(t)) ? n.value : null;
}
function quantityOnly(text: string): { value: number; unit: SaleUnit | null } | null {
  const line = new Line(text);
  const n = firstNumber(line);
  const verbDo = (i: number) => ['दो', 'do'].map(canon).includes(line.tokens[i]) && ['दे', 'de', 'कर', 'kar'].map(canon).includes(line.tokens[i - 1]);
  const counted = line.tokens.filter((t, i) => !!readNumber([t], 0) && !verbDo(i)).length;
  if (!n || counted !== 1) return null;
  // With no unit, only "do kar do" / "teen karo" sets a number: "haan do", "ji do" is a yes, the दो meaning "give".
  if (!n.unit && !line.tokens.some((t) => ['kar', 'कर', 'karo', 'करो'].map(canon).includes(t))) return null;
  const ok = line.tokens.every((t) => !!readNumber([t], 0) || !!unitOf(t) || QTY_FILL.has(t) || W.yes.includes(t) || YES_FILL.has(t));
  return ok ? { value: n.value, unit: (n.unit ?? null) as SaleUnit | null } : null;
}
const YES_FILL = new Set(N(['arre', 'अरे', 'wahi', 'वही', 'yahi', 'यही', 'accha', 'अच्छा', 'ok', 'theek', 'ठीक', 'है', 'hai', 'ya', 'या', 'nahi', 'नहीं']));
const FIRST_ONE = N(['pehle wala', 'pehla wala', 'pehle wali', 'pehli wali', 'पहले वाला', 'पहला वाला', 'पहले वाली', 'पहली वाली', 'first wala', 'first one', 'the first one', 'pehla', 'पहला']);
const POINT_WORDS = new Set(['unka', 'uska', 'inka', 'iska', 'उनका', 'उसका', 'इनका', 'इसका', 'unke', 'uske', 'उनके', 'उसके', 'his', 'her', 'their'].map(canon));
const QTY_FILL = new Set(N(['दे', 'दो', 'दें', 'दीजिए', 'देना', 'de', 'do', 'dena', 'dijiye', 'कर', 'kar', 'करो', 'karo', 'जी', 'ji', 'के', 'ke', 'वाले', 'wale', 'bas', 'बस']));
const NOTE_WRITE = N(['likh', 'लिख', 'likho', 'लिखो', 'likh lo', 'लिख लो', 'note', 'नोट', 'daal', 'डाल', 'dalo', 'डालो', 'jod', 'जोड़', 'add', 'ऐड', 'write']);
const NOTE_NOT = N(['मत', 'mat', "don't", 'dont', 'do not', 'udhaar', 'udhar', 'उधार', 'khata', 'khaata', 'khate', 'khaate', 'खाता', 'खाते', 'account']);
// "okacet maanga tha khatam tha likh lo": asked for, in the past. Only here, beside a write verb and an out word: in the
// line reader these words would make a whole line a missed sale, a sale in its other half included.
const ASKED_PAST = N(['maanga tha', 'manga tha', 'maangi thi', 'mangi thi', 'मांगा था', 'माँगा था', 'मांगी थी', 'माँगी थी']);
/** The miss word is what is written: "demand में लिख लो", "miss note karo", "note it as missed". Not "add karo, demand bahut hai". */
const MISS_ONE = new Set(N(['demand', 'डिमांड', 'miss', 'मिस', 'missed']));
const WRITE_ONE = new Set(N(['likh', 'लिख', 'likho', 'लिखो', 'note', 'नोट', 'daal', 'डाल', 'dalo', 'डालो', 'jod', 'जोड़', 'add', 'ऐड', 'write']));
const INTO = new Set(N(['as', 'to', 'in', 'into', 'mein', 'me', 'में']));
function missWritten(t: string[]): boolean {
  return t.some((w, i) => MISS_ONE.has(w) && t.some((v, j) => WRITE_ONE.has(v) && (
    (j > i && j - i <= 3) || (j < i && i - j <= 3 && t.slice(j + 1, i).some((x) => INTO.has(x))))));
}
function missedNote(text: string, intent: Intent): Reply | null {
  if (intent.type === 'demand' || (pending && pending.parse.kind !== 'pick')) return null;
  const line = new Line(text);
  if (!line.has(NOTE_WRITE) || line.has(NOTE_NOT)) return null;
  if (!missWritten(line.tokens) && !((line.has(ASKED) || line.has(ASKED_PAST)) && line.has(W.out))) return null;
  const said = intent.type === 'ask.stock' || intent.type === 'stockout' ? intent.medicine
    : intent.type === 'bill.add' && intent.items.length === 1 && intent.items[0].sure ? intent.items[0].medicine : null;
  const m = said ?? recall().medicine;
  if (!m) return null;
  pending = null;
  return confirm(() => L(`${name(m)}, ग्राहक को नहीं मिली: मिस नोट करूँ?`, `${name(m)}, the customer did not get it: note it as missed?`), () => route({ type: 'demand', medicine: m, sure: true }), () => reply('ठीक है, कुछ नहीं लिखा।', 'OK, nothing written.'));
}
// "डोलो 650 लिख लेना", "इसको लिख लेना", "shelcal likh lena yaar": the order book, in the shop's own words. Saved at
// once (it touches no money or stock, and the reply carries Undo): at the medicine's usual quantity unless one is said,
// under its usual supplier. Never the bill ("बिल में लिख लो" is the bill), never credit (a customer, an amount, उधार).
const WRITE_IT = N(['लिख लो', 'लिख लेना', 'लिख लीजिए', 'likh lo', 'likh lena', 'likh lijiye', 'likhlo', 'लिखलो',
  // Cut short or said politely: "इसको लिख ले", "लिख लें", "लिख लेंगे".
  'लिख ले', 'लिख लें', 'लिख लेंगे', 'लिख लीजिये', 'likh le', 'likh lein', 'likh lenge',
  // "टेल्मा 40 मंगवाना है": wanted from the supplier, the usual quantity unless one is said.
  'मंगवाना है', 'मंगाना है', 'mangwana hai', 'mangana hai', 'मंगवा लेना', 'mangwa lena']);
// "इसको लिख दो": the order book only right after a miss, pointing at it. Otherwise "लिख दो" stays the bill ("इसको भी
// लिख दो" after a sale is one more on the bill).
const WRITE_POINTED = N(['लिख दो', 'लिख दीजिए', 'लिख दीजिये', 'likh do', 'likh dijiye']);
const NOT_WRITE = N(['नहीं', 'नही', 'nahi', 'nahin', 'मत', 'mat', 'क्या', 'kya',
  // Money: "500 जमा लिख लो" is a payment.
  'जमा', 'jama', 'दिए', 'diye', 'दिया', 'diya', 'payment', 'पेमेंट', 'वापस', 'wapas', 'रुपये', 'रुपए', 'rupaye', 'rupees']);
const NO_FIRST_WORD = new Set(N(['नहीं', 'नही', 'nahi', 'nahin', 'no', 'ना', 'na']));
/** The last miss noted by voice in this conversation, and the medicine in focus when it was noted. */
let missedHere: { id: string; focus: string | null } | null = null;
const WRITE_ABOUT = new Set<Intent['type']>(['bill.add', 'order.add', 'ambiguous', 'ask.stock', 'stockout', 'demand', 'unclear']);
// Only words that point at a thing: "उसका" may be a person ("उसका 500 जमा लिख लो").
const MEDICINE_POINTERS = new Set(PRONOUNS.filter(([, kind]) => kind === 'medicine').map(([w]) => canon(w)));
/** What "लिख लो" writes in the order book, or null when the line is not that. Changes nothing. */
function planWrite(text: string, intent: Intent): Intent | null {
  const line = new Line(text);
  const pointed = canon(text).split(' ').some((w) => MEDICINE_POINTERS.has(w));
  if (!(line.has(WRITE_IT) || (pointed && line.has(WRITE_POINTED))) || line.has(W.bill) || line.has(NOTE_NOT) || line.has(NOT_WRITE) || /₹/.test(text)) return null;
  // "रजिस्टर में लिख लो": the order book or the bill? Asked, as before.
  if (line.tokens.some((w) => AMBIGUOUS_PLACE.has(w)) && !line.tokens.some((w) => CLEAR_PLACE.has(w))) return null;
  // "ek madam maang rahi thi, likh lo", "demand में लिख लो": a customer did not get it, noted as missed (asked first).
  if (line.has(ASKED) || line.has(ASKED_PAST) || missWritten(line.tokens)) return null;
  const s = store.getState();
  if (customerIn(line, s.customers)) return null;
  // Only a line about a medicine.
  if (!WRITE_ABOUT.has(intent.type)) return null;
  // "इसको": the medicine just talked about. Right after a miss (nothing else named since, or only the alternative taken
  // for it), the missed one: the miss itself is not kept as "talked about" while its alternative is being asked.
  const recent = context().focus.medicines[0] ?? null;
  const miss = missedHere ? s.demand.find((d) => d.id === missedHere!.id) : undefined;
  const missedMed = miss ? s.meds.find((m) => m.id === miss.medicineId) ?? null : null;
  const stillOnMiss = !!missedMed && ((recent?.id ?? null) === missedHere!.focus || (!!miss!.sub?.taken && miss!.sub.medicineId === recent?.id));
  if (!line.has(WRITE_IT) && !stillOnMiss) return null;
  const target = pointed ? (stillOnMiss ? missedMed : recent) : null;
  // A quantity is one the owner said: not a medicine's strength ("डोलो 650", "टेल्मा 40"), nor the 1 put in when none is said.
  const named = [...(intent.type === 'bill.add' ? intent.items.map((x) => x.medicine) : []), ...(target ? [target] : [])];
  const strengths = new Set(named.flatMap((m) => (m.name.match(/\d+/g) ?? []).map(Number)));
  const nums = numbersSaid(text).filter((n) => !strengths.has(n));
  const qtySaid = (x: { qty: number }) => nums.includes(x.qty);
  // No quantity said: what is already ordered (said back, nothing changes), else how many is asked (never filled in),
  // for its usual supplier.
  const toOrder = (m: Medicine, qty: number | null): Intent => {
    const open = s.orders.find((o) => o.medicineId === m.id && o.status === 'open');
    const usual = s.suppliers.find((x) => x.id === m.defaultSupplierId)?.name;
    return { type: 'order.add', medicine: m, qty: qty ?? open?.qty ?? null, ...(qty === null && !open && usual ? { supplierName: usual } : {}) };
  };
  const strips = (m: Medicine, qty: number, unit: SaleUnit) => (unit === 'tablet' && m.unit === 'strip' ? Math.max(1, Math.round(qty / m.packSize)) : qty);
  if (target && !(intent.type === 'bill.add' && intent.items.some((x) => x.medicine.id !== target.id && qtySaid(x)))) {
    const item = intent.type === 'bill.add' ? intent.items.find((x) => x.medicine.id === target.id) : undefined;
    return toOrder(target, item && qtySaid(item) ? strips(target, item.qty, item.unit) : null);
  }
  if (intent.type === 'bill.add' && intent.items.length) {
    const all = intent.items.map((x) => toOrder(x.medicine, qtySaid(x) ? strips(x.medicine, x.qty, x.unit) : null));
    return all.length === 1 ? all[0] : { type: 'many', intents: all };
  }
  if (intent.type === 'ambiguous' && intent.then.type === 'bill.add' && intent.then.items.length === 1) return { ...intent, then: toOrder(intent.candidates[0], null) };
  if (intent.type === 'order.add') {
    const o = toOrder(intent.medicine, intent.qty);
    return intent.supplierName ? { ...o, supplierName: intent.supplierName } as Intent : o;
  }
  if (intent.type === 'ask.stock' || intent.type === 'stockout' || intent.type === 'demand') return toOrder(intent.medicine, null);
  return null;
}
/** "डोलो 650 लिख लेना": written in the order book. A yes/no question that was waiting ("डोलो 650 है, वो दे दूं?",
 * "पिछला बिल सेव करूँ?") still waits, asked again; "नहीं, इसको लिख लेना" answers it no first. */
function writeDown(text: string, intent: Intent, waiting: Step | null): Reply | null {
  if (waiting && waiting.parse.kind !== 'pick' && waiting.parse.kind !== 'yesno') return null;
  const write = (order: Intent): Reply => { pending = null; lastAsked = 'order'; questionsSince = 0; return press(order); };
  const words = canon(text).split(' ').filter(Boolean);
  if (waiting?.parse.kind === 'yesno' && words.length > 1 && NO_FIRST_WORD.has(words[0])) {
    const rest = words.slice(1).join(' ');
    const st = store.getState();
    const order = planWrite(rest, interpret(rest, { pending: null, meds: st.meds, customers: st.customers, suppliers: st.suppliers }));
    if (!order) return null;
    pending = null;
    const no = waiting.on({ type: 'no' }) ?? reply('', '');
    const next = pending as Step | null;
    return askAfter(merge(no, write(order)), next);
  }
  const order = planWrite(text, intent);
  if (!order) return null;
  const keep = waiting?.parse.kind === 'yesno' ? waiting : null;
  return askAfter(write(order), keep);
}
/** The question that was waiting ("बिल सेव कर दूं?") comes back once the write is done: at once, or after the order's
 * own question ("कितने चाहिए?") is answered, so neither is lost. */
function askAfter(r: Reply, next: Step | null): Reply {
  if (!next) return r;
  if (!pending) { pending = next; return merge(r, next.ask()); }
  pending = thenAsk(pending, next);
  return r;
}
/** What comes once this reply's own question (if any) is answered: "and send it" after "how many?". */
function thenDo(r: Reply, next: () => Reply): Reply {
  if (!pending) return merge(r, next());
  pending = chainAfter(pending, (out) => merge(out, next()));
  return r;
}
/** The waiting question comes back once this one is answered. */
function thenAsk(step: Step, next: Step): Step {
  return chainAfter(step, (out) => { pending = next; return merge(out, next.ask()); });
}
/** A question whose answer is followed by done(), once no further question of its own is left (a step asked again
 * keeps the one wrapper, so done() runs once). */
const chained = new WeakSet<Step>();
function chainAfter(st: Step, done: (out: Reply) => Reply): Step {
  const after = (out: Reply | null): Reply | null => {
    if (!out) return out;
    if (pending) { if (!chained.has(pending)) pending = chainAfter(pending, done); return out; }
    return done(out);
  };
  const w: Step = { ...st, on: (i) => after(st.on(i)), ...(st.qty ? { qty: (q, u) => after(st.qty!(q, u))! } : {}) };
  chained.add(w);
  return w;
}
// "ग्राहक डोलो मांग रहा है", "वो आदमी डोलो पूछ रहा था": someone asking for a medicine that is on the shelf. It is never
// a missed sale. Asked now, it is offered for the bill after a yes; told as a story ("था"), only the stock is said.
// A line that says it was not there ("नहीं थी", "खत्म", "miss") or names a quantity is left as it was read.
const GONE = N(['ग्राहक चला गया', 'ग्राहक चल गया', 'grahak chal gaya', 'customer chal gaya', 'ग्राहक चली गई', 'ग्राहक चले गए', 'ग्राहक लौट गया', 'ग्राहक लौट गई', 'grahak chala gaya', 'customer chala gaya', 'customer chali gayi', 'customer chale gaye', 'customer left', 'customer went away', 'they left', 'he left', 'she left', 'वो चला गया', 'वो चली गई', 'वो चले गए', 'woh chala gaya', 'wo chala gaya']);
/** "रहने दो, ग्राहक चला गया", "customer left": with a bill open, cancelling it is offered (and asked). With none, it is
 * talk in the room and is left alone. A line naming a medicine is about that medicine. */
function customerGone(text: string): Reply | null {
  const s = store.getState();
  const line = new Line(text);
  if (!s.openBill.length || !line.has(GONE) || findMedicine(line.tokens, s.meds).status !== 'none') return null;
  pending = null;
  return route({ type: 'bill.cancel' });
}
const TOLD_PAST = N(['था', 'थी', 'थे', 'tha', 'thi', 'was', 'were', 'wanted', 'asked']);
const NOT_THERE = N(['miss', 'मिस', 'missed', 'demand', 'डिमांड']);
const HAD_NONE = N(["didn't have", 'didnt have', 'did not have', 'had none', 'we had none', "don't have", 'dont have']);
function askedForStocked(text: string, intent: Intent): Reply | null {
  if (pending) return null;
  const line = new Line(text);
  // "someone wanted Shelcal 500 but we had none": what the shop lacked then is a missed sale, whatever the shelf says now.
  if (!line.has(ASKED) || line.has(W.out) || line.has(NEGATION) || line.has(NOT_THERE) || line.has(LACK) || line.has(HAD_NONE)) return null;
  const m = intent.type === 'demand' ? intent.medicine : intent.type === 'bill.add' && intent.items.length === 1 ? intent.items[0].medicine : null;
  if (!m) return null;
  // "एक ग्राहक" is "a customer", and "Dolo 650" is the medicine's strength: a quantity has a unit, or is a number
  // above one that is not the medicine's own.
  const n = firstNumber(line);
  const strengths = (m.name.match(/\d+/g) ?? []).map(Number);
  if ((n && n.unit) || numbersSaid(text).some((v) => v > 1 && !strengths.includes(v))) return null;
  const q = stockOf(m.id, store.getState().batches);
  if (q <= 0) return null;
  if (line.has(TOLD_PAST)) return stockAnswer(m);
  return confirm(
    () => L(`${name(m)} स्टॉक में है, ${qtyLabel(m, q)}। बिल में जोड़ दूं?`, `${name(m)} is in stock, ${qtyLabel(m, q)}. Add it to the bill?`),
    () => route({ type: 'bill.add', items: [{ medicine: m, qty: 1, unit: m.unit === 'strip' ? 'strip' : 'piece', sure: true }] }),
    () => reply('ठीक है।', 'OK.'),
  );
}
// "Undo that, I meant Pantocid", "गलत, मेरा मतलब पैंटोसिड था": the line last put on the bill becomes the medicine meant,
// with the same quantity, after a yes.
const MEANT = new Set(['meant', 'मतलब', 'matlab'].map(canon));
function meantOnBill(text: string): Reply | null {
  const s = store.getState();
  if (!s.openBill.length || pending || /\?/.test(text)) return null;
  const words = canon(text.replace(/[,.!।]/g, ' ')).split(' ').filter(Boolean);
  const at = words.findIndex((w) => MEANT.has(w));
  if (at < 0) return null;
  // "matlab dolo 650 bhi de do" is filler and one more, not a correction: "matlab" counts only as "mera matlab ... tha"
  // or beside "galat"/"undo"; "bhi", "aur", "also" never replace.
  if (words.some((w) => ALSO_WORDS.has(w))) return null;
  const CORRECT = ['mera', 'मेरा', 'tha', 'था', 'thi', 'थी', 'galat', 'गलत', 'undo', 'nahi', 'नहीं', 'sorry'].map(canon);
  if (words[at] !== canon('meant') && !words.some((w) => CORRECT.includes(w))) return null;
  const named = findMedicine(words.slice(at + 1), s.meds);
  if (named.status !== 'one') return null;
  const lastLine = s.openBill[s.openBill.length - 1];
  const old = s.meds.find((m) => m.id === lastLine.medicineId);
  const add = named.medicine;
  if (!old || old.id === add.id || s.openBill.some((l) => l.medicineId === add.id)) return null;
  const strips = lastLine.saleUnit === 'strip' && add.unit === 'strip' ? lastLine.qty / old.packSize : null;
  const item = { medicine: add, qty: strips ?? lastLine.qty, unit: (strips !== null ? 'strip' : lastLine.saleUnit) as never, sure: true };
  const swap = () => { store.removeFromBill(old.id); return pickable(prefix(L(`${old.nameHi} हटा दी।`, `Removed ${old.name}.`), addItems([item], 0))); };
  return confirm(() => L(`${old.nameHi} की जगह ${name(add)}, ${qtyLabel(add, toBase(add, item.qty, item.unit))}?`, `${name(add)} instead of ${old.name}, ${qtyLabel(add, toBase(add, item.qty, item.unit))}?`), swap, () => pickable(billSummary()));
}
const ALSO_WORDS = new Set(['aur', 'और', 'bhi', 'भी', 'also', 'too', 'more', 'ek aur'].map(canon));
function swapOnBill(text: string): Reply | null {
  const s = store.getState();
  if (!s.openBill.length || (pending && pending.parse.kind !== 'pick') || /\?/.test(text)) return null;
  const meant = meantOnBill(text);
  if (meant) return meant;
  const words = canon(text).split(' ').filter(Boolean);
  let outWords: string[] = [];
  let inWords: string[] = [];
  let askFirst = false;
  let sameName: Medicine | null = null;
  const at = words.findIndex((w) => SWAP_BEFORE.has(w));
  const no = words.findIndex((w) => SWAP_NO.has(w));
  const instead = words.indexOf(canon('instead'));
  if (at > 0) { outWords = words.slice(0, at); inWords = words.slice(at + 1); }
  else if (instead > 0 && words[instead + 1] === canon('of')) { inWords = words.slice(0, instead); outWords = words.slice(instead + 2); }
  else if (no > 0 && !words.some((w) => SWAP_HEDGE.has(w))) { outWords = words.slice(0, no); inWords = words.slice(no + 1); }
  // "nahi cipcal de do" right after Shelcal went on: the "no" is about the medicine put on last.
  // Never with "aur", "bhi", "also": "nahi bhaiya, ek dolo aur de do" is one more, not instead. And always asked.
  else if (no === 0 && words.length > 1 && !words.some((w) => SWAP_HEDGE.has(w) || ALSO_WORDS.has(w))) {
    askFirst = true;
    const last = s.meds.find((m) => m.id === s.openBill[s.openBill.length - 1].medicineId);
    if (!last) return null;
    outWords = canon(last.name).split(' ');
    // "नहीं नहीं जीपी वन": every "no" in front goes.
    inWords = words.slice(words.findIndex((w) => !SWAP_NO.has(w)));
    sameName = last;
  }
  else return null;
  const strip = (ws: string[]) => ws.filter((w, i) => !(SWAP_JOIN.has(w) && (i === 0 || i === ws.length - 1))).join(' ');
  const ctx = { meds: s.meds, customers: s.customers, suppliers: s.suppliers, pending: null };
  const out = interpret(strip(outWords), ctx);
  let inn = interpret(strip(inWords), ctx);
  // "नहीं नहीं जीपी वन" after Glycomet 500: only the other strength is said. Read with the name in front, it counts
  // only as another medicine of that same name, and the count on the bill stays as it was unless a new one is said.
  // A plain count ("नहीं नहीं एक", "नहीं दस") names no strength: a word besides numbers must be said.
  if (sameName && inn.type !== 'bill.add' && strip(inWords).split(' ').some((w) => w && !readNumber([w], 0) && !unitOf(w))) {
    const prev = sameName;
    const base = canon(prev.base[0] ?? prev.name.split(' ')[0]);
    const tried = interpret(`${base} ${strip(inWords)}`, ctx);
    const other = tried.type === 'bill.add' && tried.items.length === 1 ? tried.items[0] : null;
    if (other && other.medicine.id !== prev.id && other.medicine.base.map(canon).includes(base)) {
      const own = other.medicine.variant.flatMap((v) => canon(v).split(' '));
      const counted = inWords.some((w) => !!unitOf(w)) || numbersSaid(strip(inWords)).some((n) => !own.includes(String(n)));
      const had = s.openBill.find((l) => l.medicineId === prev.id)!.qty;
      const strips = prev.unit === 'strip' && other.medicine.unit === 'strip' && had % prev.packSize === 0 ? had / prev.packSize : null;
      inn = counted || strips === null ? tried : { type: 'bill.add', items: [{ ...other, qty: strips, unit: 'strip' }] };
    }
  }
  if (out.type !== 'bill.add' || out.items.length !== 1 || inn.type !== 'bill.add' || inn.items.length !== 1) return null;
  const old = out.items[0].medicine;
  const add = inn.items[0];
  if (!s.openBill.some((l) => l.medicineId === old.id) || s.openBill.some((l) => l.medicineId === add.medicine.id)) return null;
  pending = null;
  // The old one goes only once the new one is on the bill: a guessed name is asked, one out of stock is said, and the
  // old medicine stays until then.
  if (stockOf(add.medicine.id, s.batches) < toBase(add.medicine, add.qty, add.unit)) return pickable(addItems([add], 0));
  const swap = () => { store.removeFromBill(old.id); return pickable(prefix(L(`${old.nameHi} हटा दी।`, `Removed ${old.name}.`), addItems([{ ...add, sure: true }], 0))); };
  if (add.sure && !askFirst) return swap();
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
/** A line of nothing but these drops a bill that was only named: "रद्द", "नहीं रहने दो", "cancel it". "ऑर्डर रद्द करो" is about something else. */
const ONLY_CANCEL = new Set([...W.cancel, ...N_LEAVE, 'नहीं', 'नही', 'nahi', 'no', 'कर', 'दो', 'करो', 'kar', 'do', 'karo', 'it', 'बिल', 'bill', 'the', 'जी', 'ji'].flatMap((w) => normalize(w).split(' ')));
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
const NO_FIRST = new Set(['नहीं', 'नही', 'nahi', 'nahin', 'no', 'not', 'nhi', 'nai'].map(canon));
// "500 का", "2 बजे", "फोन": a number that is money, a time or a call is not a quantity.
const NOT_QTY = new Set(['का', 'ka', 'रुपये', 'रुपए', 'rupaye', 'rupees', 'rs', 'बजे', 'baje', 'फोन', 'phone', 'call', 'कॉल', 'वाला', 'वाली', 'wala', 'wali'].map(canon));
// A line that changes a quantity says only that: the number, its unit, "कर दो" / "make it" and a few small words.
const QTY_OK = new Set(['arre', 'are', 'अरे', 'oh', 'it', 'to', 'बस', 'bas', 'सिर्फ', 'sirf', 'just', 'only', 'दो', 'do', 'दे', 'de', 'दीजिए', 'कीजिए', 'करना', 'है', 'hai', 'ना', 'na', 'ही', 'hi', 'की', 'के', 'ki', 'ke', 'वो', 'wo', 'उसे', 'use', 'उसको', 'please', 'भैया', 'जी', 'ji',
  // "isko do kar do": the pointing word is the medicine just added.
  'isko', 'iska', 'ise', 'usko', 'uska', 'inko', 'inka', 'unko', 'unka', 'इसको', 'इसका', 'इसे', 'उसका', 'इनको', 'इनका', 'उनको', 'उनका', 'ye', 'ये', 'yeh', 'यह',
  // "अच्छा तीन कर दो", "nahi bhaiya do hi kar do": said around the quantity at a counter.
  'अच्छा', 'accha', 'acha', 'achha', 'bhaiya', 'bhai', 'भाई', 'हाँ', 'हां', 'haan', 'han'].map(canon));
const qtyWord = (w: string) => QTY_OK.has(w) || SET_QTY.has(w) || NO_FIRST.has(w) || LESS.has(w) || MORE.has(w) || !!readNumber([w], 0) || !!unitOf(w);
/** "aur ek badha do": put that many more on. */
const MORE = new Set(['बढ़ा', 'बढ़ाओ', 'बढ़ा', 'बढ़ाओ', 'badha', 'badhao', 'badha', 'increase'].map(canon));
/** "एक कम कर दो": take that many off. */
const LESS = new Set(['कम', 'kam', 'less', 'घटा', 'घटाओ', 'ghata', 'ghatao', 'minus'].map(canon));
/** "X, 2 पत्ते या 3 पत्ते?": a quantity, or a bare one of the two ("teen", "haan ek", "do nahi ek"), answers it. */
function askEither(m: Medicine, lo: number, hi: number, unit: SaleUnit, then: (qty: number, unit: SaleUnit | null) => Reply, no: () => Reply): Reply {
  const ask = (): Reply => {
    const r = confirm(() => L(`${name(m)}, ${qtyLabel(m, toBase(m, lo, unit))} या ${qtyLabel(m, toBase(m, hi, unit))}?`, `${name(m)}, ${qtyLabel(m, toBase(m, lo, unit))} or ${qtyLabel(m, toBase(m, hi, unit))}?`), ask, no);
    if (pending) { pending.qty = then; pending.which = [lo, hi]; }
    return r;
  };
  return ask();
}
const WHICH_FILL = new Set(N(['ही', 'hi', 'सिर्फ', 'sirf', 'only', 'just', 'वाला', 'wala', 'वाले', 'wale', 'हाँ', 'हां', 'haan', 'han', 'भैया', 'bhaiya']));
/** The answer to "2 पत्ते या 3?": one of the two numbers, alone or with small words; after "नहीं", the one said last. */
function whichSaid(text: string, which: number[]): { value: number; unit: SaleUnit | null } | null {
  const words = canon(text).split(' ').filter(Boolean);
  if (!words.length || !words.every((w) => !!readNumber([w], 0) || !!unitOf(w) || QTY_FILL.has(w) || YES_FILL.has(w) || NO_FIRST.has(w) || WHICH_FILL.has(w))) return null;
  const nums = words.map((w) => readNumber([w], 0)?.value).filter((n): n is number => n !== undefined);
  const last = nums.at(-1);
  if (last === undefined || !which.includes(last) || (nums.length > 1 && !words.some((w) => NO_FIRST.has(w)))) return null;
  const u = words.map((w) => unitOf(w)).find(Boolean);
  return { value: last, unit: u ? (u as SaleUnit) : null };
}
function changeQty(text: string, intent: Intent, allow: Step | null = null): Reply | null {
  const s = store.getState();
  if (!s.openBill.length || (pending && pending.parse.kind !== 'pick' && pending !== allow)) return null;
  const words = canon(text).split(' ').filter(Boolean);
  const more = words.some((w) => MORE.has(w));
  // "aur ek badha do": the और goes with बढ़ा; without it, "और" is a new line.
  if (words.some((w) => (NOT_SET.has(w) && !more) || NOT_QTY.has(w)) || /₹/.test(text)) return null;
  const less = words.some((w) => LESS.has(w));
  const onBill = (id: string) => s.openBill.find((l) => l.medicineId === id);
  // "डोलो 2 नहीं 3 पत्ते" with 2 on the bill: the first number is what is there now, so the second replaces it.
  const no = words.findIndex((w, i) => i > 0 && NO_FIRST.has(w) && !!readNumber(words, i + 1));
  const was = no > 0 ? readNumber([words[unitOf(words[no - 1]) ? no - 2 : no - 1] ?? ''], 0) : null;
  const one = intent.type === 'bill.add' && intent.items.length === 1 ? intent.items[0] : null;
  const replaces = !!was && !!one && onBill(one.medicine.id)?.qty === toBase(one.medicine, was.value, one.unit);
  const setting = less || more || words.some((w) => SET_QTY.has(w)) || NO_FIRST.has(words[0]) || replaces;
  if (!setting) return null;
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
    // Once the talk has moved off the bill ("dolo hai kya", Sharma ji's account), a quantity alone is not for the bill.
    if (talkOffBill) return null;
    const n = firstNumber(new Line(text));
    const last = s.openBill.at(-1)!;
    const m = s.meds.find((x) => x.id === last.medicineId);
    // Short: besides small words, little more than the number and "कर दो".
    if (!n || !m || words.filter((w) => !QTY_OK.has(w) && !NO_FIRST.has(w)).length > 4 || !words.every((w) => qtyWord(w) || (more && NOT_SET.has(w)))) return null;
    if (!n.unit && !words.some((w) => SET_QTY.has(w) || MORE.has(w))) return null;
    if ((m.name.match(/\d+/g) ?? []).map(Number).includes(n.value)) return null;
    const unit = n.unit ?? (last.saleUnit === 'tablet' ? 'strip' : last.saleUnit);
    rows = [{ m, qty: n.value, unit }];
  }
  if (!rows.length || rows.some((r) => !(r.qty > 0))) return null;
  // "do teen patte kar do": two or three is asked.
  const range = words.map((_, i) => rangeAt(words, i)).find(Boolean);
  if (range && rows.length === 1) {
    const r0 = rows[0];
    pending = null;
    return askEither(r0.m, range.lo, range.hi, r0.unit, (qty, unit) => { rows = [{ m: r0.m, qty, unit: unit ?? r0.unit }]; return apply(); }, () => pickable(prefix(L('ठीक है, नहीं बदला।', 'OK, not changed.'), billSummary())));
  }
  const apply = () => {
    for (const r of rows) {
      const now = onBill(r.m.id)?.qty ?? 0;
      store.setBillQty(r.m.id, less ? now - toBase(r.m, r.qty, r.unit) : more ? now + toBase(r.m, r.qty, r.unit) : toBase(r.m, r.qty, r.unit));
    }
    return pickable(billSummary());
  };
  pending = null;
  // A big number is read back first, as a new line would be ("डोलो, 50 पत्ते? सही है?").
  const big = less || more ? undefined : rows.find((r) => (r.unit === 'tablet' ? r.qty >= 50 : r.qty >= 20));
  if (big) return confirm(() => L(`${name(big.m)}, ${qtyLabel(big.m, toBase(big.m, big.qty, big.unit))} कर दूं?`, `${name(big.m)}, make it ${qtyLabel(big.m, toBase(big.m, big.qty, big.unit))}?`), apply, () => pickable(prefix(L('ठीक है, नहीं बदला।', 'OK, not changed.'), billSummary())));
  return apply();
}

// "combiflam", "combiflam 2 patte", "combiflam wali": only a name. "combiflam ke 2 patte de do" is a sale of its own.
const NAME_ONLY = new Set(['का', 'ka', 'की', 'ki', 'के', 'ke', 'को', 'ko', 'वाला', 'वाली', 'wala', 'wali', 'जी', 'ji', 'हाँ', 'haan', 'है', 'hai', 'the', 'it', 'is', 'वो', 'wo', 'woh'].map(canon));
/** The line is this medicine's name, with at most a quantity: an answer to "which medicine?", not a new line. */
function justNamed(text: string, m: Medicine): boolean {
  const line = new Line(text);
  const found = findMedicine(line.tokens, [m]);
  const used = found.status === 'none' ? new Set<number>() : found.used;
  return line.tokens.every((w, i) => used.has(i) || !!readNumber([w], 0) || !!unitOf(w) || NAME_ONLY.has(w));
}

/**
 * The same as handle(), but a line the rules cannot parse (with no question pending) is first shown to the AI.
 * The AI's reading is read back and runs through handle() only on "yes", so every rule and guardrail still applies.
 */
// ---------- a helper's short answers ----------
/** "That is all": what ends a bill's list of medicines, answering "और कुछ?". */
const DONE_CORE = N(['बस', 'bas', 'हो गया', 'ho gaya', 'इतना ही', 'itna hi', 'कुछ नहीं', 'kuch nahi', 'kuch nahin', 'that s all', 'thats all', 'that all', 'nothing else', 'done', 'यही', 'yahi']);
const DONE_WORDS = new Set([...DONE_CORE.flatMap((w) => w.split(' ')), ...N(['और', 'aur', 'नहीं', 'नही', 'nahi', 'nahin', 'no', 'भैया', 'bhaiya', 'जी', 'ji', 'चलो', 'chalo', 'अब', 'ab', 'इतना', 'itna', 'ही', 'else', 'nothing', 'it', 'is'])]);
const PRAISE = new Set(N(['बढ़िया', 'बहुत बढ़िया', 'शाबाश', 'वाह', 'बहुत अच्छा', 'बहुत बढ़िया है', 'badhiya', 'bahut badhiya', 'shabash', 'wah', 'bahut achha', 'great', 'very good', 'good job', 'nice', 'awesome', 'well done', 'excellent']));
const ACK = new Set(N(['अच्छा', 'हम्म', 'हम', 'हूँ', 'ओह अच्छा', 'अच्छा अच्छा', 'achha', 'acha', 'accha', 'hmm', 'hm', 'oh achha', 'i see']));
const WAIT = new Set(N(['एक मिनट', 'एक सेकंड', 'ज़रा रुको', 'रुको ज़रा', 'रुकिए ज़रा', 'ज़रा रुकिए', 'एक मिनट रुको', 'रुको एक मिनट', 'ek minute', 'ek min', 'ek second', 'zara ruko', 'ruko zara', 'wait', 'one minute', 'one second', 'one sec', 'hold on', 'wait a minute', 'just a minute', 'wait a second']));

/** A bill is open, nothing but its options waits, and the line only says "that is all" ("बस", "हो गया", "और कुछ नहीं"). */
export function meansDone(text: string): boolean {
  if (!store.getState().openBill.length || (pending && pending.parse.kind !== 'pick')) return false;
  const words = canon(text).split(' ').filter(Boolean);
  // Matched on the words as said: Line drops fillers, and "कुछ नहीं" is nothing but fillers.
  const said = ` ${words.join(' ')} `;
  if (!words.length || words.length > 5 || !DONE_CORE.some((c) => said.includes(` ${c} `))) return false;
  return words.every((w) => DONE_WORDS.has(w));
}

/** The answers a helper gives without thinking: "that is all" moves the bill on; praise, "अच्छा" and "एक मिनट" get a word back. */
function helperReply(text: string): Reply | null {
  if (meansDone(text)) {
    pending = null;
    const total = money(store.openBillTotal());
    return pickable({ ...billSummary(), text: L(`ठीक है, कुल ${total}। पैसे कैसे मिले: नकद, UPI या उधार?`, `OK, total ${total}. How did they pay: cash, UPI or credit?`) });
  }
  // A question waiting is answered by these words ("अच्छा" to "save the bill?"): they are left to it.
  if (pending && pending.parse.kind !== 'pick') return null;
  const t = canon(text).trim();
  if (PRAISE.has(t)) return reply('शुक्रिया जी!', 'Thank you!');
  if (ACK.has(t)) return reply('जी।', 'Okay.');
  if (WAIT.has(t)) return reply('जी, आराम से।', 'Sure, take your time.');
  return null;
}

/** A lookup that changes nothing, and the screen it is the answer of. */
const LOOKUP_SCREEN: Partial<Record<Intent['type'], Screen>> = { 'order.list': 'orders', 'ask.stockAll': 'stock', 'ask.expiry': 'stock', 'ask.udhaarAll': 'udhaar', 'ask.sales': 'insights', brief: 'insights' };
/** Words for "a medicine" that name none ("ये दवा", "this medicine"). */
const GENERIC_MEDICINE = N(['दवा', 'दवाई', 'dawa', 'dava', 'dawai', 'davai', 'medicine', 'मेडिसिन', 'goli', 'गोली']);
const HINDI = new Set(['hindi', 'हिंदी', 'हिन्दी'].map(canon));
const ENGLISH = new Set(['english', 'इंग्लिश', 'अंग्रेज़ी', 'अंग्रेजी', 'angrezi', 'angreji'].map(canon));
const IN_LANGUAGE = new Set(['mein', 'me', 'में', 'in', 'bolo', 'बोलो', 'boliye', 'बोलिए', 'baat', 'बात', 'speak', 'talk', 'reply', 'language', 'भाषा'].map(canon));
/** The language a short line asks the replies to be in ("Hindi mein baat kijiye", "reply in english"), or null. */
function languageAsked(text: string): 'hi' | 'en' | null {
  const words = canon(text).split(' ').filter(Boolean);
  if (!words.length || words.length > 6 || !words.some((w) => IN_LANGUAGE.has(w))) return null;
  const hi = words.some((w) => HINDI.has(w));
  const en = words.some((w) => ENGLISH.has(w));
  return hi === en ? null : hi ? 'hi' : 'en';
}
export async function handleAsync(text: string, ask?: (r: RouteReq) => Promise<Routed | Understood>, find?: Find): Promise<Reply> {
  // The app's own words, heard back by the mic, change nothing and are not answered. A line that answers the question
  // waiting ("both", "the order book") is an answer, whatever words it shares with the question.
  if (heardBack(text)) {
    const st = store.getState();
    const answers = pending && interpret(text, { meds: st.meds, customers: st.customers, suppliers: st.suppliers, pending: pending.parse }).type !== 'unclear';
    if (!answers) return { text: '', buttons: [], stale: true };
  }
  // Ten idle minutes end the context, and a question left waiting that long goes with it: a late "हाँ" answers nothing.
  if (touch()) cancelPending();
  // The reply is in the language of this line, when it tells one.
  heardIn(text);
  // "Hindi mein baat kijiye", "please speak in English": the replies change language; the bill and any question stay.
  const asked = languageAsked(text);
  if (asked) {
    // The assistant's language, not the screen's: the screen keeps its own setting.
    talkIn(asked);
    const said = L('ठीक है, अब हिंदी में बात करूँगा।', "OK, I'll speak in English now.");
    const again = askAgain();
    const r = again ? prefix(said, again) : reply(said, said);
    spoke(r.text);
    return r;
  }
  // "बस" to "और कुछ?", "बढ़िया", "एक मिनट": answered as a helper at the counter would, before the rules or the AI.
  const helper = helperReply(text);
  if (helper) { spoke(helper.text); return helper; }
  const again = saidAgain(text);
  if (again) { spoke(again.text); return again; }
  // "एक और", "उसे हटा दो", "क्या किया?": about what was just done, read before the rules; never while a question waits.
  const follow = !medicineNameNext && (!pending || (pending.parse.kind === 'pick' && pending !== twoWay)) ? followUp(text) ?? customerGone(text) : null;
  const id = context().id;
  const before = { asked: pending && pending.parse.kind !== 'pick' ? pending : null, bill: store.getState().openBill.map((l) => ({ ...l })), misses: store.getState().demand.length };
  const r = follow ?? await lineAsync(text, ask, find);
  noteDone(text, follow || r.stale ? null : before);
  // The line that finished a customer ("हाँ" to saving the bill, "अगला ग्राहक") is not the next customer's.
  if (context().id === id) heardLine(text);
  spoke(r.text);
  return r;
}

// ---------- the same line twice ----------
/**
 * The last line that, on its own (no question waiting), added to the bill or noted a missed sale. Said again word for
 * word within REPEAT_MS, it is the recogniser sending it twice or the owner unsure it was heard: a bill line is asked
 * about instead of added twice, and a missed sale is not counted twice (it is what moves a medicine up the order book).
 * Said later, or with another line between, it is a new request. Only a line that adds to the bill counts: one that
 * sets a quantity ("teen patte kar do") said twice is harmless. A line whose answer came too late is not recorded.
 */
const REPEAT_MS = 20_000;
/** after: the question the line itself left waiting ("डोलो 650 है, वो दे दूं?" after a miss). */
type DoneLine = { key: string; at: number; ctx: string; adds: { medicineId: string; qty: number; saleUnit: SaleUnit }[]; misses: { id: string; medicineId: string }[]; after: Step | null };
let lastLine: DoneLine | null = null;
const waiting = () => (pending && pending.parse.kind !== 'pick' ? pending : null);

function noteDone(text: string, before: { asked: Step | null; bill: { medicineId: string; qty: number }[]; misses: number } | null) {
  const s = store.getState();
  if (!before || before.asked) { lastLine = null; return; }
  const had = (id: string) => before.bill.filter((l) => l.medicineId === id).reduce((n, l) => n + l.qty, 0);
  const ids = [...new Set(s.openBill.map((l) => l.medicineId))];
  // A medicine the line names: "make it 3 strips" is about the one in focus, and sets its quantity.
  const tokens = new Line(text).tokens;
  const named = (id: string) => { const m = s.meds.find((x) => x.id === id); return !!m && findMedicine(tokens, [m]).status !== 'none'; };
  const adds = lineIntent !== 'bill.add' ? [] : ids.filter(named).flatMap((id) => {
    const now = s.openBill.filter((l) => l.medicineId === id);
    const qty = now.reduce((n, l) => n + l.qty, 0) - had(id);
    return qty > 0 ? [{ medicineId: id, qty, saleUnit: now[now.length - 1].saleUnit }] : [];
  });
  const misses = s.demand.slice(before.misses).map((d) => ({ id: d.id, medicineId: d.medicineId }));
  lastLine = adds.length || misses.length ? { key: normalize(text), at: Date.now(), ctx: context().id, adds, misses, after: waiting() } : null;
}

function saidAgain(text: string): Reply | null {
  const d = lastLine;
  if (!d || normalize(text) !== d.key || Date.now() - d.at > REPEAT_MS || context().id !== d.ctx) return null;
  // Buttons offered on the last reply are not a question waiting (see parseLine); the line's own question is allowed
  // for a miss, and asked again.
  const q = waiting();
  const s = store.getState();
  const med = (id: string) => s.meds.find((m) => m.id === id);
  if (d.adds.length) {
    if (q) return null;
    // Only while what it added is still on the bill: after the bill is saved, the same line is the next customer's.
    if (!d.adds.every((a) => s.openBill.some((l) => l.medicineId === a.medicineId) && med(a.medicineId))) return null;
    lastLine = null;
    const what = d.adds.map((a) => `${name(med(a.medicineId)!)} ${qtyLabel(med(a.medicineId)!, a.qty)}`).join(', ');
    // A yes goes through the usual adding, so short stock is said and the shortfall is noted as a miss.
    const items: BillItem[] = d.adds.map((a) => {
      const m = med(a.medicineId)!;
      return a.saleUnit === 'strip' ? { medicine: m, qty: a.qty / m.packSize, unit: 'strip', sure: true, readBack: true } : { medicine: m, qty: a.qty, unit: a.saleUnit, sure: true, readBack: true };
    });
    return confirm(
      () => L(`अभी जोड़ा था: ${what}। एक बार और जोड़ूँ?`, `Just added: ${what}. Add it again?`),
      () => addItems(items, 0, true),
      () => prefix(L('ठीक है, एक ही बार रखा।', 'OK, kept it once.'), billSummary()),
    );
  }
  if (q && q !== d.after) return null;
  // A miss undone since (the Undo button) is noted again; the window is not stretched by the repeats.
  const live = d.misses.filter((x) => s.demand.some((y) => y.id === x.id));
  if (!live.length) return null;
  const names = [...new Set(live.map((x) => x.medicineId))].flatMap((id) => { const m = med(id); return m ? [name(m)] : []; }).join(', ');
  const r = reply(`${names}: मिस पहले ही नोट है।`, `${names}: already noted as missed.`);
  return q ? prefix(r.text, q.ask()) : r;
}

// ---------- the app's own words heard back ----------
/** What the app said last: a loud room, or speakers near the mic, hand it back as the next line. */
let said: string[] = [];
const spoke = (text: string) => { if (text.trim()) said = [...said, text].slice(-2); };
/** The words a reply is made of, as a line would be read: numbers left out, since speech says "₹66" as words. */
const wordsOf = (text: string) => new Line(text.replace(/[₹:,।.?!/]/g, ' ')).tokens.filter((t) => !readNumber([t], 0));
/**
 * A line is the app's own words when it is a piece of what the app just said: four or more words besides numbers,
 * nearly all of them (one may be misheard) in the app's words, three or more in a row as said. The owner's line has
 * words of its own ("डोलो 650 के 2 पत्ते", "हाँ ... जोड़ दो").
 */
function heardBack(text: string): boolean {
  const line = wordsOf(text);
  if (line.length < 4) return false;
  return said.some((t) => {
    const app = wordsOf(t);
    const inApp = line.filter((w) => app.includes(w)).length;
    if (inApp < line.length - (line.length >= 5 ? 1 : 0)) return false;
    let best = 0;
    for (let i = 0; i < line.length; i++) for (let j = 0; j < app.length; j++) {
      let k = 0;
      while (i + k < line.length && j + k < app.length && line[i + k] === app[j + k]) k++;
      best = Math.max(best, k);
    }
    return best >= 3;
  });
}
/** Second reader: a line the rules read, but with a risk marker, is shown to the AI before anything is done. Called
 * only where the line would otherwise simply be done (press), so every line the app handles in a way of its own (a
 * changed quantity, a swap, a price, "bill or order book?") is untouched. Only a different reading changes what
 * happens: then nothing is done, and one question states both. The same reading, no answer or a slow one leaves the
 * line to the rules, exactly as without the reader. */
async function secondLook(text: string, intent: Intent, ask: (r: RouteReq) => Promise<Routed | Understood>): Promise<Reply | null> {
  const step = pending;
  // Never while a question waits. Options on screen are not one.
  if (step && step.parse.kind !== 'pick') return null;
  let flag: Flag | null;
  let mine: Reading | null;
  if (intent.type === 'pick') {
    // "that last one was a mistake", "एक second ..." would pick the last or the second option. A pick in a long line,
    // or beside a take-back word, is shown to the reader first. (Not the answer to its own two-way question.)
    if (!step || step === twoWay || step.parse.kind !== 'pick') return null;
    const label = step.parse.labels[intent.index];
    flag = label && (canon(text).split(' ').filter(Boolean).length >= 5 || flagOf(text, intent, true) === 'take-back') ? 'long-pick' : null;
    // What that option does, where it can be said, so the reader reading the same thing is seen to agree.
    const option = step.options?.[intent.index];
    const known = option ? readingOf(option) : null;
    mine = flag ? { same: known?.same ?? `pick|${intent.index}`, ask: known?.ask ?? (() => L(`"${label}" चुनूँ?`, `Choose "${label}"?`)), run: () => { pending = step; return press(intent); }, changes: true } : null;
  } else {
    // With "every" on, a line with no risk marker is shown too: a reading the rules are sure of can still be wrong.
    flag = flagOf(text, intent, pointed) ?? (readsEvery() ? 'every' : null);
    mine = flag ? readingOf(intent) : null;
  }
  if (!flag || !mine) return null;
  const at = ++turn;
  const answer = await within(ask(requestFor(text)), readerLimit()).catch(() => null);
  via = 'asked';
  if (turn !== at) return { text: '', buttons: [], stale: true };
  // What has nothing to act on ("customer requests" with none waiting, out of stock for a medicine already at zero) is
  // left out of what it read; with nothing left it is no answer, and the line is the rules', as without the reader.
  const idle = (x: { action: string; details: Record<string, string | number> }) => nothingToDo(x.action, readingFromAI(x.action, x.details, text)?.intent);
  const kept = answer?.kind === 'action' ? (idle(answer) ? [] : [answer]) : answer?.kind === 'actions' ? answer.list.filter((x) => !idle(x)) : null;
  if (kept && !kept.length) return null;
  const u = answer?.kind === 'actions' && kept?.length === 1 ? { kind: 'action' as const, ...kept[0], sure: true } : answer?.kind === 'actions' && kept ? { ...answer, list: kept } : answer;
  let theirs = u?.kind === 'action' ? readingFromAI(u.action, u.details, text) : u?.kind === 'actions' ? readingsFromAI(u.list, text) : null;
  // Whose bill it is was read by the rules, and the reader is not asked that: its sale is in the same customer's name.
  const sales = theirs?.intent?.type === 'many' ? theirs.intent.intents : theirs?.intent ? [theirs.intent] : [];
  if (intent.type === 'bill.add' && intent.customerName && sales.length && sales.every((x) => x.type === 'bill.add' && !x.customerName)) {
    theirs = readingOf({ type: 'bill.add', items: sales.flatMap((x) => (x.type === 'bill.add' ? x.items : [])), customerName: intent.customerName, askName: intent.askName });
  }
  if (theirs?.same === mine.same) { via = 'agreed'; return null; }
  // "क्रोसिन 650 नहीं है भैया" read as "how much Crocin 650 is left", with none left: the line already answers that, so it
  // is the miss the rules read (live on 12 Dec this made the demo's opening line a question).
  const asked = theirs?.intent;
  if (intent.type === 'demand' && asked?.type === 'ask.stock' && !/[?]|(^|\s)(क्या|kya)(\s|$)/i.test(text) && asked.medicine.id === intent.medicine.id && stockOf(intent.medicine.id, store.getState().batches) === 0) { via = 'agreed'; return null; }
  // "Crocin 650 नहीं है, Dolo 650 दे दूँ?" read as a Dolo sale, or how much Dolo is left: the rules read the miss with
  // that same-salt alternative offered, which the app then offers itself (live on 12 Dec this was a two-way question).
  // Only when the medicine offered is the one the app will offer, and the AI read only the miss and that medicine. A
  // stock-out or stock question of the missed medicine while it is in stock is still asked, as on its own line.
  if (intent.type === 'demand' && sales.length) {
    const s = store.getState();
    const both = offeredWithMiss(text, { meds: s.meds, customers: s.customers, suppliers: s.suppliers, pending: null });
    const offered = both && both.missed.medicine.id === intent.medicine.id && substituteOffered(intent.medicine)?.id === both.offered.id ? both.offered : null;
    const none = stockOf(intent.medicine.id, s.batches) === 0;
    const isMissed = (x: Intent) => (x.type === 'demand' || (x.type === 'ask.stock' && none)) && x.medicine.id === intent.medicine.id;
    const isOffered = (x: Intent) => (x.type === 'ask.stock' && x.medicine.id === offered?.id) || (x.type === 'bill.add' && x.items.every((i) => i.medicine.id === offered?.id));
    if (offered && sales.every((x) => isMissed(x) || isOffered(x))) { via = 'agreed'; return null; }
  }
  // The same action with a detail one side left out is not a second reading. With every line shown, a change on a line
  // the rules read as a question counts only if the line itself names what it changes (not the bill's medicines again).
  const full = theirs ? fuller(mine, theirs) : null;
  if (full === mine) { via = 'agreed'; return null; }
  // Opening a screen is less than an answer that changes nothing ("Aastha Medicos का ऑर्डर" read as "open orders"):
  // the rules' answer stands, and nothing is asked.
  if (theirs?.intent?.type === 'nav' && !mine.changes) { via = 'agreed'; return null; }
  // ...and the other way round: "ऑर्डर बुक दिखाओ" read by the rules as opening Orders and by the reader as the order
  // book itself. The lookup on that same screen answers, without asking (both changed nothing either way).
  if (intent.type === 'nav' && theirs?.intent && !theirs.changes && LOOKUP_SCREEN[theirs.intent.type] === intent.screen) {
    via = 'reader';
    pending = null;
    queue = [];
    wanted = null;
    return theirs.run();
  }
  if (flag === 'every' && theirs && !full && !mine.changes && theirs.changes && !namedInLine(theirs, text)) return null;
  if (!theirs) {
    // It read another action, but one that cannot be done as said (the medicine was not named, what "the same" meant
    // has moved on). That is still a different reading: a change the rules read is asked about first, not made.
    // (A sale with an unread word is already asked about by the rules.)
    const another = (u?.kind === 'action' && u.action !== mine.same.split('|')[0]) || u?.kind === 'actions';
    if (!another || !mine.changes || mine.asks || flag === 'unread') return null;
    via = 'reader';
    pending = null;
    queue = [];
    wanted = null;
    return confirm(mine.ask, mine.run, () => reply('ठीक है, नहीं किया। दोबारा बोलिए।', 'OK, not done. Please say it again.', { again: true }));
  }
  via = 'reader';
  pending = null;
  queue = [];
  wanted = null;
  if (full) return !full.changes || full.asks ? full.run() : confirm(full.ask, full.run, full.no ?? declined);
  // "शर्मा जी का ₹200 उधार लिख दो" read by the rules as a balance question: what only tells gives way to a change the
  // reader read, which is still named first and done only on a yes.
  if (flag === 'every' && !mine.changes && theirs.changes) return !theirs.asks ? confirm(theirs.ask, theirs.run, theirs.no ?? declined) : theirs.run();
  // A sale with a word the rules could not read: the reader's reading is the question, in place of the vague one.
  if (flag === 'unread') return confirm(theirs.ask, theirs.run, () => reply('ठीक है, नहीं किया। दोबारा बोलिए।', 'OK, not done. Please say it again.', { again: true }));
  return either(theirs, mine);
}
/** The line could not be read: the reply asks again, and the line is noted as a quiet 👎 for improving the app. */
const unclear = (...a: Parameters<typeof reply>): Reply => ({ ...reply(...a), miss: 'unclear' });
const symptomReply = () => reply('बीमारी सुनकर दवा मैं नहीं सुझाता, यह डॉक्टर या फ़ार्मासिस्ट तय करते हैं। दवा का नाम बोलिए, मैं जोड़ दूँगा।',
  "I don't suggest medicines for symptoms; that is the doctor's or pharmacist's call. Say the medicine's name and I'll add it.", { again: true });
/** "... ऑर्डर बुक में डालूँ? या ... बिल में जोड़ दूं?": two readings of one line, neither done until one is picked. */
let twoWay: Step | null = null;
const CANCEL_ONLY = new Set(['kar', 'कर', 'do', 'दो', 'karo', 'करो', 'it', 'please', 'ji', 'जी', 'sab', 'सब'].map(canon));
/** "बिल सेव कर दो", "save the bill", "बिल पूरा करो" with nothing else said: finishing the bill. */
const SAVE_ONLY = new Set(['सेव', 'save', 'बिल', 'bill', 'the', 'it', 'this', 'ये', 'यह', 'ye', 'कर', 'kar', 'करो', 'karo', 'दो', 'do',
  'दीजिए', 'dijiye', 'कीजिए', 'kijiye', 'please', 'ji', 'जी', 'अब', 'ab', 'now', 'अभी', 'abhi', 'ना', 'na'].map(canon));
const FINISH = new Set(['पूरा', 'pura', 'poora', 'finish', 'complete', 'close'].map(canon));
/** Whether the last line asked about sales, and the words a short follow-up about another period may carry. */
let lastSales = false;
const PERIOD_FILL = new Set(N(['और', 'aur', 'and', 'what', 'about', 'how', 'does', 'did', 'do', 'this', 'look', 'looks', 'is', 'it', 'इस', 'की', 'का', 'के', 'ki', 'ka', 'ke',
  'अब', 'ab', 'तक', 'tak', 'अभी', 'abhi', 'so', 'far', 'then', 'तो', 'to', 'यह', 'ye', 'वाला', 'wala', 'बताओ', 'batao', 'कितना', 'kitna', 'कितनी', 'kitni', 'हुआ', 'hua', 'हुई', 'hui',
  'रहा', 'raha', 'रही', 'rahi', 'है', 'hai', 'था', 'tha', 'थी', 'thi', 'for', 'the', 'same', 'वाली', 'wali', 'जी', 'ji']));
/** The bill's total asked in few words: one of these, and nothing but the words around it. */
const TOTAL_ASK = new Set(['कितना', 'kitna', 'कितने', 'kitne', 'कितनी', 'kitni', 'हिसाब', 'hisaab', 'hisab', 'total', 'टोटल', 'कुल', 'kul', 'much'].map(canon));
const TOTAL_FILL = new Set(['का', 'ka', 'के', 'ke', 'की', 'ki', 'हुआ', 'hua', 'हुए', 'hue', 'हुई', 'hui', 'बना', 'bana', 'बने', 'bane', 'बनी', 'bani', 'हो', 'ho',
  'गया', 'gaya', 'गए', 'gaye', 'है', 'hai', 'हैं', 'hain', 'बिल', 'bill', 'सब', 'sab', 'मिला', 'mila', 'मिलाके', 'milake', 'करो', 'karo', 'कर', 'kar', 'दो', 'do',
  'बताओ', 'batao', 'बताइए', 'bataiye', 'बोलो', 'bolo', 'भैया', 'bhaiya', 'जी', 'ji', 'अब', 'ab', 'टोटल', 'how', 'is', 'it', 'the', 'what', 's', 'whats', 'amount', 'please',
  'रुपये', 'rupaye', 'पैसे', 'paise', 'इसका', 'iska', 'उनका', 'unka', 'इनका', 'inka', 'लेना', 'lena', 'देना', 'dena', 'में', 'mein', 'me'].map(canon));
/** What the owner did last: "also" after an order is another order, after stock came in is more stock coming in.
 * 'orderBook' is only looking at the order book (its list or its screen): a medicine said then is asked about first. */
let lastAsked: 'order' | 'orderBook' | 'stock' | 'stockQ' | 'bill' | null = null;
const ALSO_ORDER = new Set(['भी', 'bhi', 'also', 'too'].map(canon));
/** "जोड़ दो", "लिख दो", "डाल दो": the दो of a writing verb is not giving to a customer. */
const WRITE_VERB = new Set(['जोड़', 'jod', 'लिख', 'likh', 'डाल', 'daal', 'dal', 'add'].map(canon));
const WRITE_DOWN = new Set(['लिख', 'likh', 'लिखो', 'likho', 'note', 'नोट'].map(canon));
let questionsSince = 0;
/** The last lines asked about something other than the bill ("dolo hai kya", Sharma ji's account): a quantity said
 * alone is then not taken as a change to the bill's last line. */
let talkOffBill = false;
let lineIntent: Intent['type'] | null = null;
/** The intent of the line just handled (null when it had none). Read right after handleAsync. */
export const lastIntent = (): Intent['type'] | null => lineIntent;
/** A sale said as one: the bill, giving, a customer. */
const SET_VERB = new Set(['कर', 'kar'].map(canon));
/** "भेज दो": sending to the supplier, not giving to a customer. */
const SEND_VERB = new Set(['भेज', 'bhej', 'send'].map(canon));
const SALE_WORDS = new Set(['बिल', 'bill', 'दे', 'de', 'दो', 'देना', 'dena', 'दीजिए', 'give', 'him', 'her', 'ग्राहक', 'grahak', 'customer', 'उसे', 'use', 'को', 'ko', 'बेच', 'sell'].map(canon));
onContextEnd(() => { lastAsked = null; lastSales = false; talkOffBill = false; missedHere = null; });
/** The line that raised it, and the two questions' own words: the medicines and customers they are about. */
let twoWayLine = '';
let twoWayText = '';
// Any of these closes the question with neither done. A word missing here does no harm: the question is asked again.
const REFUSES = [...NEGATION, ...W.no, ...W.cancel, ...['galat', 'गलत', 'wrong', 'galti', 'गलती', 'mistake', 'kyun', 'kyu', 'kyon', 'kyo', 'क्यों', 'क्यूँ', 'क्यूं', 'why', 'na', 'ना', 'nai', 'nhi', 'never', 'neither', 'none', 'incorrect', 'alawa', 'अलावा', 'chhod', 'छोड़', "isn't", "don't", 'cancel'].map(normalize)];
/** Small words that may go with an option's own words when it is picked: "order book wala kar do". */
const PICK_OK = new Set([...OPTION_WORDS, ...['में', 'mein', 'me', 'को', 'ko', 'का', 'ka', 'की', 'ki', 'के', 'ke', 'haan', 'हाँ', 'हां', 'yes', 'ok', 'theek', 'ठीक', 'sahi', 'सही', 'right', 'please', 'ji', 'जी', 'kar', 'कर', 'do', 'दो', 'de', 'दे', 'daal', 'dal', 'डाल', 'chahiye', 'चाहिए', 'wahi', 'वही', 'yahi', 'यही', 'hai', 'है', 'hi', 'ही', 'arre', 'अरे', 'bhai', 'भाई', 'bhaiya', 'भैया'].map(normalize)]);
const PLACES = [...W.first, ...W.second].filter((w) => !/^\d+$/.test(w));
const TAG_NA = new Set(['na', 'ना'].map(normalize));
const VERB_END = new Set(['do', 'दो', 'karo', 'करो', 'dijiye', 'दीजिए', 'kijiye', 'कीजिए'].map(normalize));
function plainPick(line: Line, labels: string[], pick: Extract<Intent, { type: 'pick' }>): boolean {
  const own = normalize(labels[pick.index] ?? '').split(' ');
  // The same word in the other script ("book" for "बुक") scores a little under the mark used to choose between labels.
  const ofLabel = (t: string) => own.some((w) => t === w || (t.length >= 3 && w.length >= 3 && wordScore(t, w) >= 0.75));
  // A bare number ("दो", "2") is not a place here: it can be a quantity, or the verb.
  if (pick.ordinal && !line.tokens.some((t) => PLACES.includes(t))) return false;
  return line.tokens.every((t) => ofLabel(t) || PLACES.includes(t) || PICK_OK.has(t));
}
/** Whether a line read on its own names a medicine or a customer that the two options are about. */
function aboutTwoWay(i: Intent): boolean {
  const json = JSON.stringify(i);
  const s = store.getState();
  return s.meds.some((m) => json.includes(`"id":"${m.id}"`) && (twoWayText.includes(m.name) || twoWayText.includes(m.nameHi)))
    || s.customers.some((c) => json.includes(JSON.stringify(c.name).slice(1, -1)) && twoWayText.includes(c.name));
}
/** The two options' words. Two sales of the same medicines that differ only in some counts ("Pan 40 2 strips" or
 * "Pan 40 2 tablets") are asked about those medicines only, not read out twice in full. */
export function twoWayLabels(a: Reading, b: Reading): string[] {
  const full = [a, b].map((o) => o.ask().replace(/[?？]\s*$/, ''));
  const x = a.intent, y = b.intent;
  if (x?.type !== 'bill.add' || y?.type !== 'bill.add' || (x.customerName ?? '') !== (y.customerName ?? '')) return full;
  const ids = (l: typeof x.items) => l.map((i) => i.medicine.id).sort().join();
  if (ids(x.items) !== ids(y.items) || new Set(x.items.map((i) => i.medicine.id)).size !== x.items.length) return full;
  const base = (i: (typeof x.items)[number]) => toBase(i.medicine, i.qty, i.unit);
  const differ = x.items.filter((i) => base(i) !== base(y.items.find((j) => j.medicine.id === i.medicine.id)!)).map((i) => i.medicine.id);
  if (!differ.length) return full;
  const say = (l: typeof x.items) => differ.map((id) => l.find((i) => i.medicine.id === id)!).map((i) => `${name(i.medicine)} ${qtyLabel(i.medicine, base(i))}`).join(', ');
  return [say(x.items), say(y.items)];
}
function either(a: Reading, b: Reading): Reply {
  const options = [a, b];
  twoWayLine = canon(heard);
  // Whether the line pointed ("उसका") is still true when one of its readings is picked later.
  const linePointed = pointed;
  const labels = () => twoWayLabels(a, b);
  twoWayText = labels().join(' ');
  const step: Step = {
    parse: { kind: 'pick', labels: labels() },
    ask: () => ({ text: L(`${labels()[0]}? या ${labels()[1]}?`, `${labels()[0]}? Or ${labels()[1]}?`), buttons: [...labels().map((label, index) => ({ label, intent: { type: 'pick', index, ordinal: true } as Intent })), cancelButton()] }),
    on: (i) => {
      if (i.type === 'no') { pending = null; return reply('ठीक है, कुछ नहीं किया।', 'OK, nothing done.'); }
      if (i.type !== 'pick' || !options[i.index]) return null;
      pending = null;
      pointed = linePointed;
      return options[i.index].run();
    },
  };
  twoWay = step;
  return ask(step);
}
/** The reader's answer on a line the rules gave up on: a follow-up to what was just done, or several things at once. */
function fromReader(u: Routed, text: string): Reply | null {
  if (u.kind === 'actions') {
    const all = readingsFromAI(u.list, text);
    return !all ? null : all.changes ? confirm(all.ask, all.run, declined) : all.run();
  }
  if (u.kind !== 'action' || actionById(u.action)) return null;
  const one = readingFromAI(u.action, u.details, text);
  if (!one) return null;
  // What only tells is told; an entry that reads itself back does that; anything else is named and needs a yes.
  return !one.changes || one.asks ? one.run() : confirm(one.ask, one.run, one.no ?? declined);
}

/** The medicine just put on the bill at a quantity nobody said, and that quantity in base units. */
let defaultQty: { id: string; base: number } | null = null;
/** The line being read now; null for a button. */
let lineText: string | null = null;
let otherMedicine = false;
/** Which step read the line being handled; null while it answers a question the app asked. */
let via: Via | null = null;
async function lineAsync(text: string, ask?: (r: RouteReq) => Promise<Routed | Understood>, find?: Find): Promise<Reply> {
  lineText = text;
  otherMedicine = false;
  const wasDefault = defaultQty;
  const billBefore = JSON.stringify(store.getState().openBill);
  const missesBefore = store.getState().demand.length;
  lineIntent = null;
  // A reply's buttons are only offered (a soft pick): the next line is still read as a new line.
  via = pending && pending.parse.kind !== 'pick' ? null : 'rules';
  try {
    const r = await readLine(text, ask, find);
    return via && r.text && !r.stale ? { ...r, via } : r;
  } finally {
    lineText = null;
    const changed = JSON.stringify(store.getState().openBill) !== billBefore;
    const said = lineIntent as Intent['type'] | null;
    talkOffBill = changed || said === 'bill.add' ? false : said?.startsWith('ask.') ? true : talkOffBill;
    // A line that changed nothing on the bill ("kitne?", "aunty baith jao") keeps a quantity nobody said open to be said.
    if (!defaultQty && wasDefault && !otherMedicine && JSON.stringify(store.getState().openBill) === billBefore) defaultQty = wasDefault;
    noteMissSince(missesBefore);
    // A medicine named since the miss is what "इसको" means next, even one in focus before the miss (Dolo on the bill,
    // then the Crocin miss, then "डोलो 650 कितना है").
    if (store.getState().demand.length === missesBefore && findMedicine(new Line(text).tokens, store.getState().meds).status !== 'none') missedHere = null;
  }
}
/** A miss noted since `before` (by a line or a tap), with the medicine talked about at that moment: "इसको लिख लेना"
 * next may mean it. */
function noteMissSince(before: number) {
  const misses = store.getState().demand;
  if (misses.length > before) missedHere = { id: misses[misses.length - 1].id, focus: context().focus.medicines[0]?.id ?? null };
}
async function readLine(text: string, ask?: (r: RouteReq) => Promise<Routed | Understood>, find?: Find): Promise<Reply> {
  const s = store.getState();
  const wasDefault = defaultQty;
  defaultQty = null;
  // The answer to "दवा का नाम बोलिए" after "नई दवा": looked up like "नई दवा <name>".
  if (medicineNameNext && pending?.parse.kind === 'name') { medicineNameNext = false; pending = null; return addMedicineByVoice(text, find); }
  medicineNameNext = false;
  // The answer to "2 पत्ते या 3?" ("ek", "teen hi", "do nahi ek"), before the line is read another way (a bare "एक"
  // reads as "which one?" and would drop the question).
  const which = pending?.which && pending.qty ? whichSaid(text, pending.which) : null;
  if (which) { const p = pending!; pending = null; lineIntent = 'qty'; turn++; wanted = null; return p.qty!(which.value, which.unit); }
  // "बिल सेव कर दूं?" still waiting when the next customer's medicine is said.
  const saveStep = pending && pending.parse.kind === 'yesno' && SAVE_ASK.test(pending.ask().text) ? pending : null;
  const waiting = pending;
  const intent = parseLine(text);
  lineIntent = intent.type;
  // "dolo 650 bees patte? ... nahi": talk about another medicine ends the open quantity for the first.
  otherMedicine = !!wasDefault && intent.type !== 'unclear' && JSON.stringify(intent).includes('"id":"') && !JSON.stringify(intent).includes(`"id":"${wasDefault.id}"`);
  // "sharma ji ko bol do ki ...": nothing to do, but the talk is now about Sharma ji ("unka khata dekh lo").
  if (intent.type === 'unclear' && relayed(new Line(text))) {
    const who = customerIn(new Line(text), s.customers);
    if (who) remember({ type: 'ask.udhaar', customerName: who }, s.customers);
  }
  // A new line makes any AI answer still on its way for an older line stale.
  turn++;
  // The quick edits below answer the line themselves: a question asked before ("which medicine?") is dropped.
  const quick = (r: Reply): Reply => { wanted = null; return r; };
  // "डोलो 650 लिख लेना", "इसको लिख लेना": the order book, never the bill (not even with a bill waiting to be saved).
  const written = writeDown(text, intent, waiting);
  if (written) return quick(written);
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
  // "इनको पाँच पत्ते चाहिए थे, दो ही हैं, demand में लिख लो", "Zincovit khatam hai na? ek madam maang rahi thi, likh lo":
  // a customer wanted it and did not get it, and the owner says to write it down. The medicine is the one named, else
  // the one just talked about; it is noted as missed after a yes.
  const missed = missedNote(text, intent);
  if (missed) return quick(missed);
  const onShelf = askedForStocked(text, intent);
  if (onShelf) return quick(onShelf);
  // "combiflam dena" then "do patta": the quantity nobody said is now said. Only while that line is still as it was put.
  if (wasDefault && (!pending || pending.parse.kind === 'pick') && (intent.type !== 'bill.add' || (intent.items.length === 1 && intent.items[0].medicine.id === wasDefault.id))) {
    const n = quantityOnly(text);
    const m = s.meds.find((x) => x.id === wasDefault.id);
    const onBillNow = s.openBill.find((l) => l.medicineId === wasDefault.id)?.qty;
    // The unit has to be one this medicine is sold in: "do bottle" is not two tablets of Combiflam.
    const fits = n?.unit && m ? (m.unit === 'strip' ? n.unit === 'strip' || n.unit === 'tablet' : n.unit === 'piece') : false;
    if (n && n.unit && m && fits && onBillNow === wasDefault.base) {
      pending = null;
      const base = toBase(m, n.value, n.unit);
      const set = () => { store.setBillQty(m.id, base); return pickable(prefix(L(`ठीक है, ${name(m)} ${qtyLabel(m, store.getState().openBill.find((l) => l.medicineId === m.id)?.qty ?? base)}।`, `OK, ${name(m)} ${qtyLabel(m, store.getState().openBill.find((l) => l.medicineId === m.id)?.qty ?? base)}.`), billSummary())); };
      // A big number is read back first, the same as changeQty does.
      if (n.unit === 'tablet' ? n.value >= 50 : n.value >= 20) return quick(confirm(() => L(`${name(m)}, ${qtyLabel(m, base)} कर दूं?`, `${name(m)}, make it ${qtyLabel(m, base)}?`), set, () => pickable(billSummary())));
      return quick(set());
    }
  }
  // "₹200 उधार लिख दूं?" answered "तीन सौ लिखो", "नहीं, ढाई सौ": the same entry at the amount said, asked again.
  if (pending?.amount) {
    const n = amountOnly(text);
    if (n) { const p = pending; pending = null; return quick(p.amount!(n)); }
  }
  // "पैन 40?" answered "arre do kar do", "haan wahi do patta": yes, at that quantity.
  if (pending?.qty && intent.type !== 'bill.add' && intent.type !== 'no') {
    const n = quantityOnly(text);
    if (n) { const p = pending; pending = null; return quick(p.qty!(n.value, n.unit)); }
  }
  // "डोलो नहीं", "no dolo", "dolo mat daalo" with Dolo on the bill: take it off? Asked, never done on a "no".
  const saidNo = intent.type === 'unclear' && intent.guesses.length === 1 ? intent.guesses[0] : intent.type === 'demand' && canon(text).split(' ')[0] === 'no' ? intent.medicine : null;
  if (saidNo && (!pending || pending.parse.kind === 'pick') && s.openBill.some((l) => l.medicineId === saidNo.id)) {
    const line = new Line(text);
    // "अरे वोलीनी नहीं चाहिए उनको निकालो": the remove verb after the "not" is the same request ("हटाओ नहीं" is not).
    const noThenRemove = line.has(W.remove) && line.indexOf(W.remove) > Math.max(line.indexOf(W.no), line.indexOf(NEGATION));
    if ((line.has(W.no) || line.has(NEGATION)) && (!line.has(W.remove) || noThenRemove) && !line.has(N(['मत', 'mat', "don't", 'dont']))) {
      const m = saidNo;
      pending = null;
      return quick(confirm(() => L(`${name(m)} बिल से हटा दूं?`, `Remove ${name(m)} from the bill?`), () => press({ type: 'bill.remove', medicine: m }), () => pickable(prefix(L('ठीक है, बिल में रहने दिया।', 'OK, it stays on the bill.'), billSummary()))));
    }
  }
  // "And yesterday?", "और आज अभी तक", "aur is mahine ab tak" right after a sales question: the same question, another period.
  const salesBefore = lastSales;
  lastSales = intent.type === 'ask.sales' || (salesBefore && intent.type === 'unclear');
  if (salesBefore && intent.type !== 'ask.sales' && (!pending || pending.parse.kind === 'pick')) {
    const line = new Line(text);
    const period = line.has(MONTH) ? 'month' : line.has(WEEK) ? 'week' : line.has(YESTERDAY) ? 'yesterday' : line.has(N(['आज', 'aaj', 'today', 'अभी तक', 'abhi tak', 'ab tak', 'अब तक', 'so far'])) ? 'today' : null;
    const own = new Set([...MONTH, ...WEEK, ...YESTERDAY, ...N(['आज', 'aaj', 'today'])].flatMap((p) => p.split(' ')));
    if (period && line.tokens.every((w) => own.has(w) || PERIOD_FILL.has(w))) { lastSales = true; return quick(press({ type: 'ask.sales', period })); }
  }
  // "पूरा दे गए, 2350", "500 जमा कर गए" with no name: the customer just talked about, read back before it is written.
  const focusWho = recall().customer;
  if (intent.type === 'unclear' && !intent.guesses.length && focusWho && !pending && numbersSaid(text).length && new Line(text).has(W.paid)) {
    const st = store.getState();
    const theirs = interpret(`${focusWho} ${text}`, { pending: null, meds: st.meds, customers: st.customers, suppliers: st.suppliers });
    if ((theirs.type === 'udhaar.pay' || theirs.type === 'udhaar.give') && theirs.customerName === focusWho) return quick(route(theirs));
  }
  // "kitna?", "कितने हुए सब मिला के", "hisaab karo", "How much is it?" with a bill open and nothing else said: its total.
  if (s.openBill.length && (!pending || pending.parse.kind === 'pick') && intent.type !== 'bill.total') {
    const t = canon(text).split(' ').filter(Boolean);
    if (t.some((w) => TOTAL_ASK.has(w)) && t.every((w) => TOTAL_ASK.has(w) || TOTAL_FILL.has(w))) { pending = null; return quick(press({ type: 'bill.total' })); }
  }
  // "क्या Atorva 10 bill में add करूँ", "should I add Telma?": a question, so it is read back before anything is written.
  if (intent.type === 'bill.add' && (!pending || pending.parse.kind === 'pick')) {
    const t = canon(text).split(' ');
    if (['क्या', 'kya'].map(canon).includes(t[0]) || t.some((w) => ['करूँ', 'करूं', 'karu', 'karun', 'karoon'].map(canon).includes(w)) || /\bshould i\b/i.test(text)) {
      const items = intent.items.map((x) => `${name(x.medicine)}, ${qtyLabel(x.medicine, toBase(x.medicine, x.qty, x.unit))}`).join('; ');
      pending = null;
      return quick(confirm(() => L(`${items} बिल में जोड़ दूं?`, `Add ${items} to the bill?`), () => route(intent), declined));
    }
  }
  // "pehle wala hata do" with two or more lines on the bill: the first one, asked first.
  if ((!pending || pending.parse.kind === 'pick') && s.openBill.length > 1 && new Line(text).has(FIRST_ONE) && new Line(text).has(W.remove) && findMedicine(new Line(text).tokens, s.meds).status === 'none') {
    const m = s.meds.find((x) => x.id === s.openBill[0].medicineId)!;
    pending = null;
    return quick(confirm(() => L(`${name(m)} बिल से हटा दूं?`, `Remove ${name(m)} from the bill?`), () => press({ type: 'bill.remove', medicine: m }), () => pickable(billSummary())));
  }
  // "doctor ne LC likha hai, ye wala hatao", "isko nikaal do": no medicine named, so "this one" is the line just added. Asked first.
  if (s.openBill.length && (!pending || pending.parse.kind === 'pick') && intent.type === 'unclear' && !intent.guesses.length) {
    const line = new Line(text);
    // A line that calls the last entry wrong or says "last" ("galat bol diya wapas hata do", "आखिरी वाला हटाओ") is an
    // undo of the last entry, handled where undo is: it may take back only the last quantity said, not the whole line.
    const undoSaid = line.has(N(['गलत', 'galat', 'गलती', 'galti', 'wrong', 'mistake', 'undo', 'वापस', 'wapas', 'wapis', 'आखिरी', 'aakhri', 'akhri', 'last', 'पिछला', 'pichla', 'abhi wala', 'अभी वाला']));
    if (!undoSaid && line.has(W.remove) && line.has(N(['ये', 'यह', 'ye', 'yeh', 'इसे', 'ise', 'इसको', 'isko', 'this', 'वाला', 'wala', 'वो', 'wo', 'that'])) && !line.has(N(['मत', 'mat', "don't", 'dont']))) {
      const m = s.meds.find((x) => x.id === s.openBill[s.openBill.length - 1].medicineId)!;
      pending = null;
      return quick(confirm(() => L(`${name(m)} बिल से हटा दूं?`, `Remove ${name(m)} from the bill?`), () => press({ type: 'bill.remove', medicine: m }), () => pickable(prefix(L('ठीक है, बिल में रहने दिया।', 'OK, it stays on the bill.'), billSummary()))));
    }
  }
  // After an order, "थायरोनॉर्म की भी तीन बोतल", "उसके भी पांच पत्ते लिख लो": more for the order book, not a sale.
  const heardWords = canon(text).split(' ');
  // "जोड़ दो", "लिख दो" write it down and "3 पत्ते कर दो" sets a number ("make it 3"): the "दो" there is not "give".
  const saleSaid = heardWords.some((w, i) => SALE_WORDS.has(w) && !(['दो', 'do'].map(canon).includes(w) && (WRITE_VERB.has(heardWords[i - 1]) || SET_VERB.has(heardWords[i - 1]) || SEND_VERB.has(heardWords[i - 1]))));
  const plainAdd = intent.type === 'bill.add' && !intent.customerName && !s.openBill.length && intent.items.every((x) => x.sure) && !saleSaid;
  const alsoSaid = heardWords.some((w) => ALSO_ORDER.has(w));
  // "and 6 strips of Okacet", "aur dolo 650 teen patte" right after an order: more for the order book, or a sale? Asked.
  const leadAnd = ['and', 'aur', 'और'].map(canon).includes(heardWords[0]);
  const toOrder = plainAdd && lastAsked === 'order' && alsoSaid
    // With a question in between, only "लिख लो" (write it down) still means the order book.
    && (questionsSince === 0 || heardWords.some((w) => WRITE_DOWN.has(w)));
  // Only looking at the order book: the medicine said next is most likely for it, but that is asked, never assumed.
  // "thyronorm 10 botal jod do" right after an order: a writing verb, so the order book or the bill? Asked.
  const writeSaid = heardWords.some((w) => WRITE_VERB.has(w));
  const toOrderAsked = plainAdd && (lastAsked === 'orderBook' || (lastAsked === 'order' && questionsSince === 0 && (leadAnd || writeSaid) && !alsoSaid));
  // After stock came in, "pan forty bhi das patta": more stock coming in, read back before it is written.
  const toStock = plainAdd && lastAsked === 'stock' && alsoSaid && intent.type === 'bill.add' && intent.items.length === 1;
  // After "pan 40 ka stock batao", "aur omez 20 ka bhi" (no quantity, no sale word): the same question about Omez 20.
  // The only number allowed is the medicine's own strength ("omez 20").
  const onlyStrength = intent.type === 'bill.add' && !new Line(text).tokens.some((t) => unitOf(t))
    && numbersSaid(text).every((n) => intent.items.some((x) => (x.medicine.name.match(/\d+/g) ?? []).map(Number).includes(n)));
  const stockFollow = lastAsked === 'stockQ' && intent.type === 'bill.add' && !intent.customerName && alsoSaid && !saleSaid && onlyStrength;
  if (stockFollow && intent.type === 'bill.add') {
    const asks: Intent[] = intent.items.map((x) => ({ type: 'ask.stock', medicine: x.medicine }));
    return quick(press(asks.length === 1 ? asks[0] : { type: 'many', intents: asks }));
  }
  // A question in between ("और पैंटोसिड कितनी बची है") keeps it; anything that does something ends it.
  const ordering = intent.type === 'order.add' || (intent.type === 'many' && intent.intents.every((x) => x.type === 'order.add')) || toOrder || toOrderAsked;
  const lookingAtOrders = intent.type === 'order.list' || (intent.type === 'nav' && intent.screen === 'orders');
  questionsSince = ordering ? 0 : questionsSince + 1;
  // The yes or no that finishes it ("हाँ" to the stock read-back) keeps it too.
  lastAsked = ordering ? 'order' : lookingAtOrders ? 'orderBook' : intent.type === 'stockin' || toStock ? 'stock'
    : intent.type === 'ask.stock' && (lastAsked === null || lastAsked === 'stockQ' || lastAsked === 'bill') ? 'stockQ'
    : intent.type.startsWith('ask.') || intent.type === 'yes' || intent.type === 'no' ? lastAsked : null;
  if ((toOrder || toOrderAsked) && intent.type === 'bill.add') {
    // "Add five more Thyronorm", "पाँच और जोड़ दो": more on top of what is already ordered (the order flow reads the new total back).
    const more = heardWords.includes('more') || heardWords.some((w, i) => ['और', 'aur'].map(canon).includes(w) && WRITE_VERB.has(heardWords[i + 1]));
    const open = (id: string) => s.orders.find((o) => o.medicineId === id && o.status === 'open');
    const orders = intent.items.map((x): Intent => {
      const q = x.unit === 'tablet' && x.medicine.unit === 'strip' ? (x.qty % x.medicine.packSize === 0 ? x.qty / x.medicine.packSize : null) : x.qty;
      return { type: 'order.add', medicine: x.medicine, qty: q !== null && more ? q + (open(x.medicine.id)?.qty ?? 0) : q };
    });
    const all: Intent = orders.length === 1 ? orders[0] : { type: 'many', intents: orders };
    // "Crocin 650 add करो और भेज दो" after the order book: into the order (how many is asked when not said), then that
    // line sent to its supplier.
    if (toOrderAsked && orders.length === 1 && heardWords.some((w) => SEND_VERB.has(w)) && intent.type === 'bill.add') {
      const m = intent.items[0].medicine;
      const strength = (m.name.match(/\d+/g) ?? []).map(Number);
      const counted = numbersSaid(text).some((n) => !strength.includes(n));
      pending = null;
      const first = press(counted ? all : { type: 'order.add', medicine: m, qty: null, ...(open(m.id) ? {} : { supplierName: s.suppliers.find((x) => x.id === m.defaultSupplierId)?.name }) });
      return quick(thenDo(first, () => orderList(undefined, m)));
    }
    // An order already open for it is read back by the order flow itself ("पहले 5, अब 10 कर दूं?"), so it is not asked twice.
    if (toOrder || intent.items.every((x) => open(x.medicine.id))) return quick(press(all));
    const said = intent.items.map((x) => `${name(x.medicine)} ${x.qty}`).join(', ');
    return quick(confirm(() => L(`ऑर्डर बुक में लिख दूं: ${said}?`, `Write in the order book: ${said}?`), () => press(all), () => reply('ठीक है, कुछ नहीं लिखा।', 'OK, nothing written.')));
  }
  if (toStock && intent.type === 'bill.add') {
    const x = intent.items[0];
    return quick(route({ type: 'stockin', medicine: x.medicine, spokenName: null, qty: x.qty, unit: x.unit, supplierName: null, batchNo: null, expiry: null, mrp: null }));
  }
  // "cancel", "cancel kar do", with a bill open and nothing else named: the bill (asked first).
  if (s.openBill.length && (!pending || pending.parse.kind === 'pick') && new Line(text).has(W.cancel) && canon(text).split(' ').every((w) => W.cancel.includes(w) || CANCEL_ONLY.has(w))) {
    pending = null;
    return quick(press({ type: 'bill.cancel' }));
  }
  // "save the bill" before the payment is said: the payment is asked (its own yes comes after), not the topic menu.
  const finishing = canon(text).split(' ');
  if (s.openBill.length && (!pending || pending.parse.kind === 'pick') && intent.type !== 'bill.pay'
    && (finishing.includes(canon('सेव')) || finishing.includes('save') || (finishing.some((w) => FINISH.has(w)) && finishing.some((w) => W.bill.includes(w))))
    && finishing.every((w) => SAVE_ONLY.has(w) || FINISH.has(w))) {
    pending = null;
    return quick(prefix(L('पैसे कैसे मिले: नकद, UPI या उधार?', 'How did they pay: cash, UPI or credit?'), billSummary()));
  }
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
  // "नया बिल" with no bill open: the customer before it is finished.
  if (!pending && intent.type === 'nav' && intent.screen === 'bill' && !s.openBill.length && canon(text).split(' ').some((w) => NEW_WORDS.has(w))) resetContext();
  // "this is for sharma ji", "ये बिल शर्मा जी का है": the open bill is in that customer's name, and nothing is added.
  // "रद्द", "नहीं रहने दो" right after "रमेश वर्मा का बिल बनाओ": that bill is not made, and the name goes.
  if (namedFirst && !pending && !s.openBill.length) {
    const line = new Line(text);
    // Once the panel has closed, only a plain "रद्द" / "रहने दो" is about that bill: "ज़िंकोविट नहीं है" is a missed sale.
    const refuses = namedThisOpening ? line.has(W.cancel) || line.has(W.no) || line.has(N_LEAVE) : (line.has(W.cancel) || line.has(N_LEAVE)) && line.tokens.every((t) => ONLY_CANCEL.has(t));
    if (line.size <= 4 && refuses) {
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
    if (who) { setBillFor(who); namedFirst = true; namedThisOpening = true; return quick(reply(`${who} का बिल। दवा बोलिए।`, `${who}'s bill. Say the medicines.`, { nav: 'bill', again: true })); }
  }
  // "सुनीता दीदी को उधार" before any medicine: this customer's bill, on credit. ("सुनीता दीदी का उधार" asks her balance.)
  if (!pending && !s.openBill.length && intent.type === 'bill.pay' && intent.payment === 'udhaar' && intent.customerName && canon(text).split(' ').some((w) => w === canon('को') || w === 'ko')) {
    const c = matchName(intent.customerName, s.customers);
    const who = c && s.customers.find((x) => x.id === c.id)!.name;
    if (who) { setBillFor(who); namedFirst = true; namedThisOpening = true; return quick(reply(`${who} का बिल, उधार में। दवा बोलिए।`, `${who}'s bill, on credit. Say the medicines.`, { nav: 'bill', again: true })); }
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
    const only = intent.type === 'bill.add' && intent.items.length === 1 && !intent.unknown?.length && justNamed(text, intent.items[0].medicine) ? intent.items[0] : null;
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
  // "dolo ke do patte de do, expiry kya hai dekh lena" says a count: that is a sale, the remark is for the helper.
  const counted = intent.type === 'bill.add' && numbersSaid(text).some((n) => !intent.items.some((it) => (it.medicine.name.match(/\d+/g) ?? []).map(Number).includes(n)));
  if (!pending && intent.type === 'bill.add' && intent.items.length === 1) {
    const w = canon(text).split(' ');
    const m = intent.items[0].medicine;
    if (w.some((x) => PRICE_WORDS.has(x))) { turn++; return pickable(priceAnswer(m)); }
    if (!counted && w.some((x) => EXPIRY_WORDS.has(x))) { turn++; return pickable(route({ type: 'ask.stock', medicine: m })); }
  }
  // Only a medicine's name ("डोलो 650", "zincovit"): what to do with it is asked, never assumed. Its strength is not
  // a quantity. A few other words the rules do not know ("dolo ka kya scene hai") go to the AI first, with that
  // medicine as what is being discussed; the menu is the fallback.
  if (!pending && intent.type === 'bill.add' && intent.items.length === 1 && bareName(text, intent.items[0].medicine)) {
    const m = intent.items[0].medicine;
    const mine = ++turn;
    if (ask && !onlyName(text, m)) {
      remember({ type: 'ask.stock', medicine: m }, s.customers);
      namedAgain();
      const u = await ask({ mode: 'route', text, lang: lang(), memory: { medicine: m.name }, actions: ACTION_LINES }).catch(() => null);
      via = 'asked';
      if (turn !== mine) return { text: '', buttons: [], stale: true };
      if (u?.kind === 'action') { const r = fromAI(u, text); if (r) { fails = 0; via = 'ai'; return pickable(r); } }
    }
    return pickable(medicineMenu(m));
  }
  // A close variant of something the app does ("Order book में add करो", "तुम और क्या क्या can do"): from the
  // action list's example phrases, with the medicine just discussed filled in.
  if (intent.type === 'unclear' && !intent.notStocked && s.meds.length) {
    const id = matchExample(text);
    const r = id ? byExample(id) : null;
    if (r) { turn++; via = 'example'; return pickable(r); }
  }
  // Stock of a medicine not on the list: found in the catalogue and added in the same conversation (day-one setup).
  if (intent.type === 'stockin' && !intent.medicine && intent.spokenName && !pending && find) {
    const mine = ++turn;
    const hit = await find(intent.spokenName, true).catch(() => null);
    if (turn !== mine) return { text: '', buttons: [], stale: true };
    const own = hit?.picked ? onListAs(hit.picked) : null;
    if (own) return press({ ...intent, medicine: own });
    if (hit) { via = 'catalogue'; return pickable(stockFromCatalogue(hit, intent)); }
    return press(intent);
  }
  // A yes/no waits and the line is no answer the rules can place ("नहीं, मुझे बताओ कौन सी दवाई खत्म है"): the AI reads it.
  // A question about the shop is answered, since that changes nothing. With a "no" in the line the waiting question
  // goes; otherwise it is asked again after the answer. Only a line that asks something, with no yes in it: talk in the
  // room ("भैया वो बुखार वाली") and a short line ("हम्म") cost no AI call and are asked about again as before.
  if (intent.type === 'unclear' && pending?.parse.kind === 'yesno' && ask && s.meds.length && new Line(text).tokens.length >= 3 && new Line(text).has(ASKS_SOMETHING) && !new Line(text).has(W.yes)) {
    const asked = pending;
    const mine = ++turn;
    const u = await within(ask(requestFor(text)), readerOn() ? readerLimit() : AI_MS).catch(() => null);
    if (turn !== mine) return { text: '', buttons: [], stale: true };
    const lookup = u?.kind === 'action' ? readingFromAI(u.action, u.details, text) : null;
    if (lookup?.intent && !lookup.changes && READ_ONLY.has(lookup.intent.type)) {
      via = 'ai';
      pending = null;
      askedAgain = null;
      const r = lookup.run();
      if (pending || new Line(text).has(REFUSES)) return r;
      pending = asked;
      return prefix(r.text, asked.ask());
    }
  }
  // A salt the shop has nothing with is answered from the shop's own list: no catalogue lookup, no AI call.
  if (intent.type !== 'unclear' || pending || !s.meds.length || intent.salt) {
    const second = readerOn() && ask && intent.type !== 'unclear' && s.meds.length ? await secondLook(text, intent, ask) : null;
    return second ?? press(intent);
  }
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
  if (own) { via = 'catalogue'; return press({ type: 'ask.stock', medicine: own }); }
  if (hit) { via = 'catalogue'; return pickable(realNotStocked(hit)); }
  if (!ask) return press(intent);
  // No medicine or customer list goes to the AI: the line, what was just discussed, and the action
  // list. The names it returns are checked here, against the shop's own lists.
  const mem = recall();
  const memory = { ...(mem.medicine ? { medicine: mem.medicine.name } : {}), ...(mem.customer ? { customer: mem.customer } : {}) };
  // With the second reader on, the names in focus and the owner's last lines go too, and the answer is given 2.5 s.
  // Today's path waits at most 5 s: a slow or hung relay leaves the line to the rules, as with no AI.
  const u = readerOn() ? (await within(ask(requestFor(text)), readerLimit()).catch(() => null)) ?? { kind: 'none' as const } : (await within(ask({ mode: 'route', text, lang: lang(), memory, actions: ACTION_LINES }), AI_MS).catch(() => null)) ?? { kind: 'none' as const };
  via = 'asked';
  // A tap, another line or closing the panel happened while the AI was thinking: its answer no longer applies.
  if (turn !== mine) return { text: '', buttons: [], stale: true };
  if (u.kind === 'not_shop') {
    fails = 0;
    via = 'notShop';
    return reply('यह दुकान का काम नहीं लगता। दवा, बिल, स्टॉक, ऑर्डर या उधार के बारे में बोलिए।', "That doesn't sound like shop work. Ask me about medicines, bills, stock, orders or credit.", { again: true });
  }
  if (u.kind === 'command') {
    const cmd = u.text.replace(/["“”]/g, '');
    via = 'ai';
    // Showing a screen or answering a question changes nothing: run it at once. Anything that saves is read back first.
    const st = store.getState();
    const seen = interpret(cmd, { pending: null, meds: st.meds, customers: st.customers, suppliers: st.suppliers });
    if (READ_ONLY.has(seen.type)) { fails = 0; return press(seen); }
    return confirm(() => L(`समझा: "${cmd}"। सही है?`, `Understood: "${cmd}". Is that right?`), () => handle(cmd), () => reply('ठीक है, दोबारा बोलिए।', 'OK, please say it again.', { again: true }));
  }
  if (readerOn() && (u.kind === 'action' || u.kind === 'actions')) { const r = fromReader(u, text); if (r) { fails = 0; via = 'ai'; return pickable(r); } }
  if (u.kind === 'action') { const r = fromAI(u, text); if (r) { fails = 0; via = 'ai'; return pickable(r); } }
  if (u.kind === 'choices') { const r = whichAction(u.actions, text); if (r) { fails = 0; via = 'ai'; return pickable(r); } }
  return press(intent);
}

/** Words that ask for something to be told: "कौन सी दवाई खत्म है", "मुझे बताओ", "which ones". */
const ASKS_SOMETHING = N(['कौन', 'kaun', 'kon', 'कौनसा', 'कौनसी', 'कौनसे', 'konsa', 'konsi', 'kaunsa', 'kaunsi', 'बताओ', 'batao', 'बताइए', 'बताइये', 'bataiye', 'बताना', 'batana', 'क्या', 'kya', 'कितना', 'कितनी', 'कितने', 'kitna', 'kitni', 'kitne', 'which', 'what', 'how', 'tell']);
/** How long today's AI path is waited for at the counter. */
const AI_MS = 5000;
/** The AI's action, turned into the app's own intent: names checked, numbers kept only if said, one yes per change. */
function fromAI(u: Extract<Routed, { kind: 'action' }>, text: string): Reply | null {
  const a = actionById(u.action);
  if (!a) return null;
  // "customer requests" with none waiting: nothing to act on, so it is no answer and the rules' reading stands (live on
  // 13 Dec, "kal Crocin 650 ke baare mein ek customer pooch raha tha" got "no new customer requests").
  if (a.needs.length === 0 && nothingToDo(a.id)) return null;
  const d = u.details;
  const said = numbersSaid(text);
  const num = (k: string) => (typeof d[k] === 'number' && said.includes(d[k] as number) ? (d[k] as number) : null);
  // With the second reader on, what it may also carry: a period, a unit that was said, a medicine named from the focus.
  const reading = readerOn() ? readingFromAI(u.action, d, text) : null;
  if (a.id === 'ask.sales' && reading && d.period) return reading.run();
  if (a.needs.length === 0) return byExample(a.id);
  if (a.id === 'nav') { const screen = screenNamed(d.screen); return screen ? route({ type: 'nav', screen }) : null; }
  if (a.needs.includes('medicine')) {
    let m = recall().medicine;
    // "इसे" or "memory" as the name means what was just discussed, or nothing yet.
    const pointer = typeof d.medicine === 'string' && (d.medicine.trim().toLowerCase() === 'memory' || PRONOUNS.some(([w]) => w === canon(d.medicine as string)));
    // A name counts only if it was said in the line: the AI can never choose a medicine (for a symptom, say) that the
    // person did not name. Unsaid, it is treated as no name at all, so the app asks which medicine.
    const given = typeof d.medicine === 'string' && !pointer && saidInLine(d.medicine, text) ? d.medicine : null;
    // What is done with the medicine, once it is known: a question naming the change, for a change.
    const propose = (med: Medicine): Reply => {
      const qty = qtySaid(d.qty, text, med);
      let intent = intentFor(a.id, med, qty)!;
      // A unit that was said ("5 goli"), where the medicine is sold in it.
      const unit = readerOn() && (d.unit === 'strip' || d.unit === 'tablet' || d.unit === 'piece') && (med.unit === 'strip' ? d.unit !== 'piece' : d.unit === 'piece') ? d.unit : null;
      if (unit && intent.type === 'bill.add') intent = { ...intent, items: [{ ...intent.items[0], unit }] };
      if (!a.changes && u.sure) return route(intent);
      const label = intent.type === 'bill.add' ? `${name(med)}, ${qtyLabel(med, toBase(med, intent.items[0].qty, intent.items[0].unit))}` : intent.type === 'order.add' && intent.qty ? `${name(med)}, ${orderQtyLabel(med, intent.qty)}` : name(med);
      const q = a.ask ? L(a.ask.hi(label), a.ask.en(label)) : L(`${label}, सही है?`, `${label}, is that right?`);
      const final = intent;
      return confirm(() => q, () => route(final), () => reply('ठीक है, नहीं किया।', 'OK, not done.'));
    };
    // Picking among names settles only which medicine; what is done with it is then asked, as for a name said plainly.
    const which = (meds: Medicine[], hi: string, en: string): Reply => {
      const buttons = meds.map((x, index) => ({ label: name(x), intent: { type: 'pick', index, ordinal: true } as Intent }));
      return ask({
        parse: { kind: 'pick', labels: buttons.map((b) => b.label) },
        ask: () => ({ text: L(hi, en), buttons: [...buttons, cancelButton()] }),
        on: (i) => {
          if (i.type === 'no') { pending = null; return reply('ठीक है।', 'OK.'); }
          if (i.type !== 'pick' || !meds[i.index]) return null;
          pending = null;
          return propose(meds[i.index]);
        },
      });
    };
    if (given) {
      const r = resolveMedicine(given);
      if ('candidates' in r) return which(r.candidates, `${r.candidates.map(name).join(' या ')}?`, `${r.candidates.map(name).join(' or ')}?`);
      if ('guesses' in r) {
        const head = L(`"${given}" दुकान की लिस्ट में नहीं है।`, `"${given}" is not on the shop's list.`);
        if (!r.guesses.length) return reply(`${head} ${L('दवा का नाम फिर से बोलिए।', 'Say the medicine again.')}`, '', { again: true, text: `${head} ${L('दवा का नाम फिर से बोलिए।', 'Say the medicine again.')}` });
        return which(r.guesses, `${head} इनमें से कोई?`, `${head} One of these?`);
      }
      m = r.medicine;
    }
    // A name from the context that was not said in this line: only a medicine being talked about, never another.
    // (Reader off: only the one in memory. A name that is no medicine of the shop is then no name at all.)
    if (typeof d.medicine === 'string' && !pointer && !given) {
      const r = resolveMedicine(d.medicine);
      const talkedAbout = readerOn() ? context().focus.medicines : m ? [m] : [];
      if ('medicine' in r) m = talkedAbout.find((x) => x.id === r.medicine.id) ?? null;
      else if (readerOn()) m = null;
    }
    // A medicine not said in this line is the one talked about before: never when a word of the line could name another.
    if (m && !given && namesAnother(text, m)) m = null;
    if (!m) { wanted = a.id; return reply(a.which?.hi ?? 'कौन सी दवा? नाम बोलिए।', a.which?.en ?? 'Which medicine? Say its name.', { again: true }); }
    return propose(m);
  }
  if (a.needs.includes('customer')) {
    // A name counts only if it was said in the line or is the customer being talked about: the AI can never choose
    // whose account it is. A pointing word ("उनका", "memory") means the customer being talked about.
    const who = customerFromAI(d.customer, text, true);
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
function whichAction(ids: string[], text: string): Reply | null {
  const remembered = recall().medicine;
  // The medicine talked about before, unless a word of the line could be another medicine's name.
  const m = remembered && !namesAnother(text, remembered) ? remembered : null;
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
  namedAgain();
  return reply(`${name(m)}: स्टॉक बताऊँ, बिल में जोड़ूँ, ऑर्डर बुक में डालूँ या मिस नोट करूँ?`, `${name(m)}: tell the stock, add to the bill, add to the order book, or note as missed?`, { buttons: [
    { label: L('स्टॉक बताएं', 'Tell stock'), intent: { type: 'ask.stock', medicine: m } },
    { label: L('बिल में जोड़ें', 'Add to bill'), intent: intentFor('bill.add', m, null)! },
    { label: L('ऑर्डर बुक में', 'To order book'), intent: { type: 'order.add', medicine: m, qty: null } },
    { label: L('मिस नोट करें', 'Note as missed'), intent: { type: 'demand', medicine: m, sure: true } },
  ] });
}

/** An action from the list, for one medicine, as the app's own intent. A quantity is never invented: the order flow
 * asks for it; a bill line without one is one strip (or piece), said out loud in the question before it is added. */
export function intentFor(id: string, m: Medicine, qty: number | null): Intent | null {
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
    true,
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
  if (SIMPLE[id]) { pending = null; queue = []; return route(SIMPLE[id]); }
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

/** The most words a complete short turn has ("डोलो कितना बचा है" is four). */
const QUICK_WORDS = 4;
/** Complete, short turns: an answer, a payment, a screen, a question. Anything that may go on ("दो पत्ते डोलो...") is not. */
const QUICK = new Set<Intent['type']>(['yes', 'no', 'pick', 'chose', 'qty', 'bill.pay', 'bill.cancel', 'bill.total', 'nav', 'ask.stock', 'ask.stockAll', 'ask.sales', 'ask.expiry', 'ask.udhaar', 'ask.udhaarAll', 'brief', 'order.list', 'chat']);
/** Whether these words, as heard so far, are a complete short turn, so listening can end sooner. */
export function quickTurn(text: string): boolean {
  if (!text.trim()) return false;
  // Only a short line: a longer one can read as complete midway ("... कहते हैं हेलो") while the sentence goes on.
  if (text.trim().split(/\s+/).length > QUICK_WORDS) return false;
  const s = store.getState();
  return QUICK.has(interpret(text, { pending: pending?.parse ?? null, meds: s.meds, customers: s.customers, suppliers: s.suppliers }).type);
}

/** Intents that only show or tell: an AI reading of one of these runs without "सही है?". */
const READ_ONLY = new Set<Intent['type']>(['requests', 'nav', 'ask.stock', 'ask.stockAll', 'ask.sales', 'ask.expiry', 'ask.substitute', 'ask.udhaar', 'ask.udhaarAll', 'brief', 'bill.total', 'chat', 'refuse']);

/** Said when voice opens a screen, the way a helper hands something over ("जी, ये रहा स्टॉक।"): the screen shows, the voice guides. */
const GUIDE: Record<Screen, [string, string]> = {
  home: ['जी, ये रहा होम। बिल, स्टॉक, ऑर्डर या उधार, जो चाहिए बोलिए।', "Here's Home. Say what you need: a bill, stock, orders or credit."],
  bill: ['जी, ये रहा बिल। दवा और कितना बोलिए, बिल बनता जाएगा।', "Here's the bill. Say a medicine and how much, and it adds up."],
  stock: ['जी, ये रहा स्टॉक। क्या कम है, क्या खत्म है और क्या जल्दी एक्सपायर होगा, सब यहीं दिखेगा।', "Here's your stock. What's low, out or expiring soon, it's all here."],
  orders: ['जी, ये रहे ऑर्डर। सप्लायर को जाने वाली लिस्ट यहीं बनती है।', "Here are your orders. The list for your suppliers is made here."],
  udhaar: ['जी, ये रहा उधार का खाता। किसका कितना बाकी है, यहीं दिखेगा।', "Here's the credit book. Who owes how much is right here."],
  insights: ['जी, ये रही रिपोर्ट। सेल, छूटी बिक्री और सबसे ज़्यादा माँगी गई दवाएं यहाँ हैं।', "Here's the report: sales, missed sales and the most asked-for medicines."],
  more: ['जी, ये रही सेटिंग। भाषा, थीम और दुकान की जानकारी यहाँ बदलिए।', 'Here are the settings: language, theme and shop details.'],
  suppliers: ['जी, ये रहा सप्लायरों का हिसाब। किसका कितना बाकी है, क्या माल आया और कौन से ऑर्डर गए।', "Here are your suppliers: what you owe each, what they sent, and the orders placed with them."],
  customer: ['जी, ये रहा ग्राहक वाला पेज।', "Here's the customer's view."],
  help: ['जी, ये रहे उदाहरण। जो काम करना हो, ऐसे ही बोलिए।', "Here are examples. Say what you need just like this."],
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
    options: buttons.map((b) => b.intent),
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
  if (touch()) cancelPending();
  pointed = false;
  if (pending && !ANSWERS.has(intent.type)) cancelPending();
  wanted = null;
  const missesBefore = store.getState().demand.length;
  const r = press(intent);
  noteMissSince(missesBefore);
  spoke(r.text);
  return r;
}

/** "how are you", "कैसे हो", "kya haal hai": asked after DawaDaar, not just a hello. */
const GOOD_TIME: [RegExp, string, string][] = [
  [/good morning|गुड मॉ?र्निंग|गुड मोर्निंग/i, 'गुड मॉर्निंग', 'Good morning'],
  [/good afternoon|गुड आफ्टरनून/i, 'गुड आफ्टरनून', 'Good afternoon'],
  [/good evening|गुड इवनिंग/i, 'गुड इवनिंग', 'Good evening'],
];
const HOW_ARE_YOU = /how are you|how's it going|kaise ho|kaise hain|कैसे हो|कैसे हैं|kya haal|क्या हाल|kaisa hai|कैसा है/i;

// ---------- routing ----------
/** Runs an intent. It is remembered only if it ran: no question left open about which medicine or customer it is
 * (a quantity or payment question is fine: what it is about is settled). */
function route(i: Intent): Reply {
  const r = routeOnce(i);
  // A medicine the owner named (not one filled in for "it") makes "it" fresh again after the panel had closed.
  // A credit line read back for a yes ("शर्मा जी से ₹500 जमा लिख दूं?") is settled about who it is: "अब उनका कितना बाकी है" next means them.
  const whoSettled = pending?.parse.kind === 'yesno' && (i.type === 'udhaar.give' || i.type === 'udhaar.pay' || i.type === 'ask.udhaar');
  if (i.type !== 'unclear' && (!pending || SETTLED.has(pending.parse.kind) || whoSettled) && remember(i, store.getState().customers, pointed) && !pointed) namedAgain();
  return r;
}
const SETTLED = new Set<Pending['kind']>(['qty', 'kind', 'payment']);

function routeOnce(i: Intent): Reply {
  if (i.type !== 'unclear') fails = 0;
  switch (i.type) {
    case 'bill.add': {
      // "combiflam dena": one medicine, no quantity said. A bare "do patta" next sets it (see lineAsync).
      // A number that is the medicine's own strength ("dolo 650 dena") is not a quantity said.
      const strength = i.items.length === 1 ? (i.items[0].medicine.name.match(/\d+/g) ?? []).map(Number) : [];
      defaultQty = i.items.length === 1 && lineText !== null && !numbersSaid(lineText).some((n) => !strength.includes(n)) ? { id: i.items[0].medicine.id, base: toBase(i.items[0].medicine, i.items[0].qty, i.items[0].unit) } : null;
      // A word in the line was not understood ("take ... off", "आधा दर्जन", a medicine the shop does not keep): what was
      // understood is read back first. Nothing about the bill changes, not even whose it is, until a yes.
      if (i.unknown?.length) {
        const names = i.unknown.join(', ');
        const what = i.items.map((x) => `${name(x.medicine)} ${qtyLabel(x.medicine, toBase(x.medicine, x.qty, x.unit))}`).join(', ');
        const r = confirm(
          () => L(`"${names}" दुकान की लिस्ट में नहीं है। ${what} बिल में जोड़ दूं?`, `"${names}" is not on the shop's list. Add ${what} to the bill?`),
          () => route({ ...i, unknown: undefined }),
          () => reply('ठीक है, नहीं जोड़ा। दोबारा बोलिए।', 'OK, not added. Please say it again.', { again: true }),
        );
        // "accha ek patta de do" in answer: yes, at that quantity. Only when one medicine was read back.
        const only = i.items.length === 1 ? i.items[0] : null;
        if (only && pending) pending.qty = (qty, unit) => route({ ...i, unknown: undefined, items: [{ ...only, qty, unit: unit ?? only.unit, sure: true }] });
        return r;
      }
      // "डोलो के दो तीन पत्ते": two or three? Asked; a quantity answers it, and nothing goes on the bill before. A second
      // range in the same line is asked next.
      const either = i.items.findIndex((x) => x.orQty);
      if (either >= 0) {
        const it = i.items[either];
        return askEither(it.medicine, it.qty, it.orQty!, it.unit, (qty, unit) => route({ ...i, items: i.items.map((x, k) => (k === either ? { ...x, qty, unit: unit ?? x.unit, orQty: undefined, sure: true } : x)) }),
          () => reply('ठीक है, नहीं जोड़ा।', 'OK, not added.'));
      }
      const st = store.getState();
      if (i.askName && !st.openBill.length && !i.customerName && !st.billFor) return askBillName(i);
      // A new bill (the last one saved or cancelled) starts with no customer unless this line names one.
      // A new bill starts with no name, unless the owner just opened it in someone's name ("रमेश वर्मा का बिल बनाओ").
      if (!store.getState().openBill.length && !namedFirst) setBillFor(i.customerName ?? null); else if (i.customerName) setBillFor(i.customerName);
      namedFirst = false;
      return addItems(i.items, 0);
    }
    case 'bill.send': return sendLastBill();
    case 'bill.remove': store.removeFromBill(i.medicine.id); return prefix(L(`${name(i.medicine)} हटा दी।`, `Removed ${name(i.medicine)}.`), billSummary());
    case 'bill.total': return billSummary();
    case 'bill.undoLast': {
      // The store's own undo of the newest saved bill: the bill goes, its stock returns, its credit entry goes.
      const s = store.getState();
      // Only today's, as on the screen's list of today's work. The newest one, even if already taken back there: an
      // older bill is never offered as "the last bill".
      const a = [...s.activity].reverse().find((x) => x.undo?.kind === 'bill' && x.at >= startOfDay());
      if (a?.undone) return reply('पिछला बिल पहले ही वापस लिया जा चुका है।', 'The last bill was already taken back.');
      const op = a?.undo?.kind === 'bill' ? a.undo : null;
      const bill = op ? s.bills.find((b) => b.id === op.billId) : null;
      if (!a || !bill) return reply('यहाँ कोई बिल सेव नहीं हुआ जिसे वापस लूं। आज के बिल, बिल वाली स्क्रीन पर हैं।', 'No bill has been saved here to take back. Today\'s bills are on the Bill screen.');
      const meds = [...new Set(bill.lines.flatMap((l) => { const m = s.meds.find((x) => x.id === l.medicineId); return m ? [m] : []; }))];
      return confirm(
        () => L(`पिछला बिल, ${money(bill.total)} (${list(meds.map((m) => m.nameHi), 'hi')}), वापस ले लूं? उसकी दवाएं स्टॉक में लौट जाएंगी।`, `Take back the last bill, ${money(bill.total)} (${list(meds.map((m) => m.name), 'en')})? Its medicines go back to stock.`),
        () => { const r = store.undo(a.id); return r.ok ? reply('वापस ले लिया।', 'Undone.') : undoReasonReply(r.reasonKey, lang()); },
        () => reply('ठीक है, बिल रहने दिया।', 'OK, the bill stays.'),
      );
    }
    case 'bill.cancel':
      if (!store.getState().openBill.length) { store.setBillFor(null); namedFirst = false; return reply('बिल खाली है।', 'The bill is empty.'); }
      return confirm(() => L('बिल रद्द कर दूं?', 'Cancel this bill?'), () => { store.cancelBill(); return reply('बिल रद्द कर दिया।', 'Bill cancelled.'); }, () => reply('ठीक है, बिल चालू है।', 'OK, the bill stays open.'));
    case 'bill.pay':
      // "सुनीता दीदी का उधार हटा दो", "उधार" with no bill open: about the credit, not a bill to settle.
      if (!store.getState().openBill.length && i.payment === 'udhaar') {
        const c = i.customerName ? matchName(i.customerName, store.getState().customers) : null;
        // "unka khata dekh lo": the customer just talked about, not everyone's credit.
        const pointed = !c && lineText !== null && canon(lineText).split(' ').some((w) => POINT_WORDS.has(w)) ? recall().customer : null;
        if (pointed) return route({ type: 'ask.udhaar', customerName: pointed });
        return route(c ? { type: 'ask.udhaar', customerName: store.getState().customers.find((x) => x.id === c.id)!.name } : { type: 'ask.udhaarAll' });
      }
      return pay(i.payment, i.customerName);
    case 'demand': return ifSure(i.medicine, i.sure, () => {
      const d = store.recordDemand(i.medicine.id, i.medicine.packSize, 'counter');
      const n = store.getState().demand.filter((x) => x.medicineId === i.medicine.id && x.at >= startOfDay()).length;
      // A same-salt medicine in stock is offered, as when the bill runs short; nothing is billed without a yes.
      const note = L(`${i.medicine.nameHi}, मिस नोट किया। आज ${n} बार।`, `${i.medicine.name}, noted as missed. ${n} today.`);
      // What was given in its place was already said: kept as the alternative taken, and not offered again.
      if (i.given) { store.noteSubstitute(d.id, i.given.id, true); return reply(note, note); }
      // Declined, the miss still stands, and is said so (live on 13 Dec a typed "रद्द" got an empty reply).
      return prefix(note, afterShort(i.medicine, i.medicine.packSize, d.id, (sub) => (sub ? reply('', '') : reply('ठीक है, सिर्फ़ मिस नोट किया।', 'OK, only the miss is noted.')), true));
    });
    case 'stockout': return ifSure(i.medicine, i.sure, () => stockout(i.medicine));
    case 'stockin': {
      // "कल 2 लोग 650 के 20 पत्ते आए" (a misheard "Dolo 650"): neither the shop's list nor the catalogue knows the name,
      // but the strength was heard. The shop's medicines of that strength are asked, not the misheard words read back.
      const strength = !i.medicine && i.spokenName ? Number(i.spokenName.split(' ').pop()) : NaN;
      if (Number.isInteger(strength) && strength > 1) {
        const same = store.getState().meds.filter((m) => (m.name.match(/\d+/g) ?? []).map(Number).includes(strength));
        if (same.length >= 2 && same.length <= 4) return route({ type: 'ambiguous', candidates: same, then: { ...i, medicine: same[0], spokenName: null } });
      }
      return stockInFlow(i);
    }
    case 'order.add': return orderFlow(i.medicine, i.qty, i.readBack, i.supplierName);
    case 'order.remove': return orderRemove(i.medicine);
    case 'order.list':
      // One medicine's order to send, but none is open for it: ordering it, as before.
      if (i.medicine && !store.getState().orders.some((o) => o.medicineId === i.medicine!.id && o.status === 'open')) return route({ type: 'order.add', medicine: i.medicine, qty: null });
      return orderList(i.supplierName, i.medicine);
    case 'requests': return startRequests();
    case 'ask.stock': return i.price ? priceAnswer(i.medicine) : stockAnswer(i.medicine);
    case 'ask.sales':
      if (i.unsure) {
        const at = (period: 'today' | 'yesterday' | 'week' | 'month', hi: string, en: string) => ({ label: L(hi, en), intent: { type: 'ask.sales', period } as Intent });
        return reply('रिपोर्ट में आज, कल, पिछले 7 दिन और पिछले 30 दिन की सेल है। कौन सी बताऊँ?', 'Reports have today, yesterday, the last 7 days and the last 30 days. Which one?',
          { buttons: [at('today', 'आज', 'Today'), at('yesterday', 'कल', 'Yesterday'), at('week', 'पिछले 7 दिन', 'Last 7 days'), at('month', 'पिछले 30 दिन', 'Last 30 days')] });
      }
      return salesAnswer(i.period ?? 'today');
    case 'ask.top': return topAnswer();
    case 'ask.day': return dayAnswer(i.day);
    case 'ask.missed': return missedAnswer();
    case 'ask.supplier': return supplierAnswer(i.supplierName);
    case 'supplier.money': return supplierWhich(i.supplierName, i.amount);
    case 'supplier.bill':
    case 'supplier.pay': {
      const asked = supplierEntry(i.type === 'supplier.bill' ? 'bill' : 'pay', i.supplierName, i.amount);
      // "नहीं, 4000": the amount said again.
      if (pending) pending.amount = (n) => route({ ...i, amount: n });
      return asked;
    }
    case 'ask.meaning': return meaningAnswer(i.item);
    case 'ask.stockAll': {
      const s = store.getState();
      const sum = stockSummary(s.meds, s.batches);
      if (i.kind === 'low') {
        const few = (meds: Medicine[]) => list(meds.slice(0, 6).map(name), lang());
        if (!sum.low.length && !sum.out.length) return reply('अभी कोई दवा कम नहीं है।', 'Nothing is running low right now.', { nav: 'stock' });
        const hi = [sum.out.length ? `${few(sum.out)} खत्म ${sum.out.length === 1 ? 'है' : 'हैं'}।` : '', sum.low.length ? `${few(sum.low)} कम ${sum.low.length === 1 ? 'है' : 'हैं'}।` : ''].filter(Boolean).join(' ');
        const en = [sum.out.length ? `Out of stock: ${few(sum.out)}.` : '', sum.low.length ? `Running low: ${few(sum.low)}.` : ''].filter(Boolean).join(' ');
        const rows = [...sum.out.map((m) => ({ name: name(m), detail: L('खत्म', 'Out') })), ...sum.low.map((m) => ({ name: name(m), detail: L(`कम: ${qtyLabel(m, sum.each.get(m.id)!.qty)}`, `Low: ${qtyLabel(m, sum.each.get(m.id)!.qty)}`) }))];
        return reply(hi, en, { nav: 'stock', card: { kind: 'list', title: L('कम और खत्म स्टॉक', 'Low and out of stock'), rows } });
      }
      // The screen has the details; the voice says one line.
      return reply(
        `आपके स्टॉक में ${sum.all} दवाएं हैं: ${sum.low.length} कम, ${sum.out.length} खत्म, ${sum.expiring} जल्दी एक्सपायर।`,
        `You have ${sum.all} medicines: ${sum.low.length} low, ${sum.out.length} out, ${sum.expiring} expiring soon.`,
        { nav: 'stock' });
    }
    case 'ask.expiry': {
      const s = store.getState();
      // The screen shows the full list; the voice says the first three.
      const all = nearExpiry(s.batches).map((b) => ({ m: name(s.meds.find((x) => x.id === b.medicineId)!), when: monthWords(b.expiry, lang()) }));
      const soon = all.slice(0, 3);
      const card: Card = { kind: 'list', title: L('60 दिन में एक्सपायर', 'Expiring in 60 days'), rows: all.map((x) => ({ name: x.m, detail: x.when })) };
      return soon.length ? reply(`सबसे पहले एक्सपायर होंगी: ${list(soon.map((x) => `${x.m} ${x.when} में`), 'hi')}।`, `Expiring first: ${list(soon.map((x) => `${x.m} in ${x.when}`), 'en')}.`, { nav: 'stock', card })
        : reply('अगले 60 दिन में कुछ एक्सपायर नहीं हो रहा।', 'Nothing expires in the next 60 days.', { nav: 'stock' });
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
      if (!owed.length) return reply('अभी किसी का उधार बाकी नहीं है।', 'Nobody owes anything right now.', { nav: 'udhaar' });
      const n = owed.length;
      const card: Card = { kind: 'list', title: L('उधार बाकी', 'Credit due'), rows: owed.map((x) => ({ name: x.c.name, detail: money(x.bal) })) };
      return reply(`कुल ${money(due)} उधार बाकी है, ${n} ${n === 1 ? 'ग्राहक' : 'ग्राहकों'} का। सबसे ज़्यादा ${owed[0].c.name} का, ${money(owed[0].bal)}।`,
        `${money(due)} is due from ${n} ${n === 1 ? 'customer' : 'customers'}. The most is ${owed[0].c.name}, ${money(owed[0].bal)}.`, { nav: 'udhaar', card });
    }
    case 'udhaar.give':
    case 'udhaar.pay': return withCustomer(i.customerName, (cid, who) => {
      const amt = i.amount;
      const give = i.type === 'udhaar.give';
      const asked = confirm(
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
      if (pending) pending.amount = (n) => route({ ...i, amount: n });
      return asked;
    });
    case 'nav': return reply(GUIDE[i.screen][0], GUIDE[i.screen][1], { nav: i.screen });
    case 'refuse':
      return reply('यह मैं बोलकर नहीं करता: सब एक साथ मिटाना जोखिम का काम है, एक गलत सुना शब्द पूरी दुकान खाली कर सकता है। एक-एक चीज़ बताइए, जैसे "डोलो खत्म हो गया"।',
        'I won\'t do that by voice: clearing all at once is too risky, one misheard word could empty the shop. Tell me one item at a time, like "Dolo is out of stock".', { nav: REFUSED[i.what] });
    case 'ambiguous': {
      const then = i.then;
      // "montair hata do" with only Montair 10 on the bill: taking off, or asking about the bill, can only mean that one.
      if (then.type === 'bill.remove') {
        const onBill = i.candidates.filter((m) => store.getState().openBill.some((l) => l.medicineId === m.id));
        if (onBill.length === 1) return route(swap(then, i.candidates[0], onBill[0]));
      }
      // A salt was said ("paracetamol"), not a brand: answered from the shop's own stock. To give or to check, only
      // what is on the shelf is offered; three at most; a combination is said to be one, and asked about, never given
      // as the plain salt.
      if (i.salt) {
        const said = i.salt.said;
        const batches = store.getState().batches;
        const has = (m: Medicine) => stockOf(m.id, batches) > 0;
        const giving = then.type === 'bill.add' || then.type === 'ask.stock';
        const shelf = giving ? i.candidates.filter(has) : [];
        // No plain brand on the shelf: a combination that is, before saying the shop has none.
        const combos = giving && !shelf.length ? (i.salt.also ?? []).filter(has) : [];
        const offer = (shelf.length ? shelf : combos.length ? combos : i.candidates).slice(0, 3);
        const label = (m: Medicine) => (isCombination(m.salt) ? `${name(m)} (${composition(m.salt)})` : name(m));
        const go = (m: Medicine) => route(swap(then, i.candidates[0], m));
        if (offer.length === 1) {
          const m = offer[0];
          if (!isCombination(m.salt)) {
            // The shop's only brand of it, or a question that changes nothing: answered by name, as a brand would be.
            if (i.candidates.length === 1 || then.type === 'ask.stock') return go(m);
            return ifSure(m, false, () => go(m));
          }
          // The plain brand the shop keeps is out: said first, and a "no" to the combination is that brand asked for.
          const out = combos.length && !isCombination(i.candidates[0].salt) ? i.candidates[0] : null;
          return confirm(
            () => (out
              ? L(`${name(out)} खत्म है। ${said} ${label(m)} में है। वही?`, `${name(out)} is out. ${label(m)} has ${said}. That one?`)
              : L(`${said} अकेला नहीं है, ${label(m)} में है। वही?`, `No plain ${said} here. ${label(m)} has it. That one?`)),
            () => go(m),
            () => (out ? go(out) : reply('ठीक है, छोड़ दिया।', 'OK, skipped.')),
          );
        }
        return ask({
          parse: { kind: 'choose', candidates: offer },
          ask: () => ({ text: L(`${offer.map(label).join(' या ')}?`, `${offer.map(label).join(' or ')}?`), buttons: [...offer.map((m) => ({ label: name(m), intent: { type: 'chose', medicine: m } as Intent })), cancelButton()] }),
          on: (a) => {
            if (a.type === 'no') { pending = null; return reply('ठीक है, छोड़ दिया।', 'OK, skipped.'); }
            if (a.type !== 'chose') return null;
            pending = null;
            return go(a.medicine);
          },
        });
      }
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
    case 'customer.add': return i.name ? addPerson('customer', i.name) : askText(() => L('ग्राहक का नाम बोलिए।', "What's the customer's name?"), () => addPerson('customer', heard), undefined, undefined, true);
    case 'supplier.add': return i.name ? addPerson('supplier', i.name) : askText(() => L('सप्लायर का नाम बोलिए।', "What's the supplier's name?"), () => addPerson('supplier', heard));
    case 'medicine.add':
      if (i.spokenName) return newMedicineForm(i.spokenName);
      medicineNameNext = true;
      return askText(() => L('कौन सी दवा? नाम बोलिए।', 'Which medicine? Say its name.'), () => newMedicineForm(heard));
    case 'chat':
      // A thank-you ends the turn, as it would at the counter: no question back, so the mic goes off.
      if (i.kind === 'thanks') return reply('जी, कोई बात नहीं।', "You're welcome.");
      if (i.kind === 'profit') {
        // No purchase price is recorded: say so, and give the sales that are known.
        const n = todayNumbers(store.getState());
        return reply(`मुनाफ़ा अभी नहीं बता सकता: खरीद के दाम दर्ज नहीं होते। आज ${money(n.sales)} की सेल हुई, ${n.bills} बिल।`,
          `I can't tell profit yet: purchase prices are not recorded. Today's sales are ${money(n.sales)} from ${n.bills} bills.`);
      }
      if (i.kind === 'print') return reply('प्रिंट अभी चालू नहीं है। बिल व्हाट्सऐप पर भेज सकता हूँ: बोलिए "बिल भेज दो"।', 'Printing is not set up yet. I can send the bill on WhatsApp: say "send the bill".');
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
      if (i.kind === 'splitPay') return reply('एक बिल एक ही तरह से लिखता हूँ। पूरा बिल किसमें लिखूँ: नकद, UPI या उधार?', 'A bill is saved one way. Which should the whole bill go as: cash, UPI or credit?', { again: true });
      if (i.kind === 'which') return reply(`कौन सी दवा? नाम बोलिए, जैसे ${example('hi')}।`, `Which medicine? Say its name, like ${example('en')}.`, { again: true });
      if (i.kind === 'who') return reply(`मैं दवादार हूँ, आपकी दुकान का सहायक। बोलकर बिल, स्टॉक, ऑर्डर और उधार संभालता हूँ। जैसे ${example('hi')}।`, `I'm DawaDaar, your shop assistant. I handle bills, stock, orders and credit by voice. Try ${example('en')}.`, { again: true });
      // "गुड मॉर्निंग" is said back as it was said.
      { const when = GOOD_TIME.find(([re]) => re.test(heard)); if (when) return reply(`${when[1]} जी! बताइए, क्या करना है?`, `${when[2]}! How can I help?`, { again: true }); }
      if (HOW_ARE_YOU.test(heard)) return reply('मैं बढ़िया हूँ, शुक्रिया! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?', "I'm doing well, thank you! How can I help you today?", { again: true });
      return reply('नमस्ते! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?', 'Hello! How can I help you today?', { again: true });
    case 'unclear': {
      if (!store.getState().meds.length) {
        return reply('दुकान में अभी कोई दवा नहीं जोड़ी गई है। पहले दवा जोड़िए, फिर बोलकर बिल बनाइए।', 'No medicines have been added to the shop yet. Add a medicine first, then bill by voice.',
          { nav: 'stock', openForm: { kind: 'medicine', prefill: {} } });
      }
      // "domperidone hai kya": a salt, and no medicine of the shop has it.
      if (i.salt) return reply(`${i.salt.said} वाली कोई दवा दुकान की लिस्ट में नहीं है।`, `No medicine with ${i.salt.said} is on the shop's list.`);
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
      if (lineText !== null) {
        const said = new Line(lineText);
        const found = findMedicine(said.tokens, store.getState().meds);
        // "kal Crocin 650 ke baare mein ek customer pooch raha tha": a medicine named plainly in talk the rules cannot
        // read. What to do with it is asked; nothing is done.
        if (found.status === 'one' && found.score >= 1) { fails = 0; return medicineMenu(found.medicine); }
        // "ये दवा स्टॉक में नहीं है": a missed sale with no medicine named. Which one is asked; the name said next is noted.
        if (found.status === 'none' && said.has(LACK) && said.has(GENERIC_MEDICINE)) { fails = 0; wanted = 'demand'; return byExample('demand')!; }
      }
      // "सिर दर्द की दवा दो" with no medicine read, by the rules or the AI: a medicine is never chosen for a symptom.
      fails++;
      // A third unclear line in a row is talk in the room, not a command: the mic goes off.
      if (fails >= 3) { fails = 0; return letGo(); }
      if (lineText !== null && new Line(lineText).has(SYMPTOM)) return symptomReply();
      if (fails >= 2) {
        // Never a row of guessed medicines here: a loose sound-alike from a line about something else ("request") is
        // not a medicine the owner meant.
        // Buttons keep the conversation open and sit inside the panel, where the owner is looking.
        return unclear(`किस बारे में? दवा और कितना बोलिए, जैसे ${example('hi')}, या नीचे से चुनिए। दवा लिस्ट में न हो तो "नई दवा" से जोड़िए।`, `Which is it about? Say a medicine and how much, like ${example('en')}, or pick below. Not on the list? Add it as a New medicine.`, { buttons: guided(), again: true });
      }
      // A question back, not "didn't understand".
      return unclear('दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?', 'Medicines, bills, stock, orders or credit: which one?', { buttons: guided(), again: true });
    }
    // "हाँ", "yes go ahead" with nothing asked: ready for the next request.
    case 'yes': return reply('जी, बताइए, क्या करना है?', 'Yes, how can I help you?', { again: true });
    // "नहीं" with nothing asked: taken as it is, and the turn ends.
    case 'no': return reply('ठीक है जी।', 'Okay.');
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

