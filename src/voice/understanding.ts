// Reading a line against what was just said: pronouns, the medicine named, and names from the AI checked against the shop.

import { AMBIGUOUS_PLACE, CLEAR_PLACE } from '../domain/actions';
import { canon, interpret, looksLikeName, supplierIn, type Intent } from '../domain/intents';
import { findMedicine, matchName, nameInText, normalize, SURE, wordScore } from '../domain/match';
import { readNumber } from '../domain/numbers';
import { customersIn } from '../domain/questions';
import type { Customer, Medicine, Screen, Supplier } from '../domain/types';
import * as store from '../store/store';
import { lastServed, pointingIsCold, recall } from './memory';
import { W } from '../domain/vocabulary';
import { Line, numbersSaid, unitOf } from '../domain/line';

export const SCREENS: Record<string, Screen> = { home: 'home', bill: 'bill', stock: 'stock', orders: 'orders', udhaar: 'udhaar', reports: 'insights', settings: 'more', help: 'help' };
/** A screen by the name an AI answer gives it; anything else ("constructor") is no screen. */
export const screenNamed = (given: unknown): Screen | null => (typeof given === 'string' && Object.hasOwn(SCREENS, given) ? SCREENS[given] : null);

/** Whether a name the AI returned was said in the line (the recognizer's spelling allowed). */
/**
 * Whether the line has a word that could be the name of a medicine other than m: then m, the medicine talked about
 * before, is not what the line means, whatever the AI answered. (Live on 13 Dec: a misheard "क्रोसिन" after Montair LC
 * looked like a line naming nothing, and the AI's "the one in memory" answered with Montair LC.)
 */
export function namesAnother(text: string, m: Medicine): boolean {
  const words = canon(text).split(' ').filter(Boolean);
  // A line that points back ("इसको", "वही", "uska", "woh pehle wali") means what was talked about, whatever else it says
  // ("woh wali ke 10 patte customer ke thaile mein"). "वो करोसिन" does not point back: there "वो" stands before a name.
  const pointer = new Set(PRONOUNS.filter(([, kind]) => kind !== 'customer').map(([w]) => canon(w)));
  const that = new Set(PRONOUNS.filter(([, kind]) => kind === 'customer').map(([w]) => canon(w)));
  const points = words.some((w, i) => pointer.has(w) || (WALA.has(w) && words.slice(Math.max(0, i - 2), i).some((x) => that.has(x))));
  if (points) return false;
  const own = new Set([...new Line(m.name).tokens, ...(m.nameHi ? new Line(m.nameHi).tokens : [])]);
  return new Line(text).tokens.some((t) => looksLikeName(t) && !own.has(t));
}

export function saidInLine(nameSaid: string, text: string): boolean {
  const line = canon(text).split(' ');
  const r = findMedicine(canon(nameSaid).split(' '), store.getState().meds);
  // A name that is one of the shop's medicines was said only if that medicine is in the line: one shared word
  // ("Thyronorm 50 patte" on a line with "patte") is not enough.
  if (r.status === 'one') {
    if (findMedicine(line, [r.medicine]).status !== 'none') return true;
    // ...or one word of that medicine's own name is ("vaporub" for Vicks Vaporub). A word only the answer has is not.
    // "syrup", "cold", "gel", "advance": a word many medicines could have is not this one's name.
    const own = new Set(canon(`${r.medicine.name} ${r.medicine.nameHi}`).split(' ').filter((w) => w.length > 2 && !/^\d+$/.test(w) && !NAME_GENERIC.has(w)));
    return line.some((w) => own.has(w));
  }
  // A name that is not one sure medicine of the shop: a word of it must be in the line, and a unit or a number
  // ("Crocin patte" on a line with "patte") is not a word of a name.
  return canon(nameSaid).split(' ').some((w) => w.length > 2 && !/^\d+$/.test(w) && !unitOf(w) && !readNumber([w], 0) && line.includes(w));
}

// "मिश्रा जी वाले में 200 और": somebody is named with जी / साहब, and it is not the customer being talked about.
const RESPECT = new Set(['ji', 'जी', 'sahab', 'साहब', 'saheb'].map(normalize));
const NOT_NAMES = new Set(['haan', 'हाँ', 'हां', 'theek', 'ठीक', 'accha', 'अच्छा', 'ok', 'arre', 'अरे', 'nahi', 'नहीं'].map(normalize));
function namesSomeoneElse(text: string, focus: string | null): boolean {
  const own = focus ? normalize(focus).split(' ') : [];
  const t = new Line(text).tokens;
  return t.some((w, i) => RESPECT.has(w) && i > 0 && !NOT_NAMES.has(t[i - 1]) && !RESPECT.has(t[i - 1]) && !own.some((o) => wordScore(t[i - 1], o) >= 0.8));
}

const NAME_GENERIC = new Set(['syrup', 'सिरप', 'cold', 'कोल्ड', 'gel', 'जेल', 'powder', 'पाउडर', 'advance', 'एडवांस', 'ointment', 'ऑइंटमेंट', 'cream', 'क्रीम', 'drops', 'ड्रॉप्स', 'tablet', 'टैबलेट',
  'capsule', 'कैप्सूल', 'plus', 'प्लस', 'forte', 'फोर्ट', 'spas', 'स्पास', 'lc', 'एलसी', 'gp', 'जीपी', 'rest', 'pan', 'पैन'].map((w) => canon(w)));
/** Whether a customer the AI returned was said in the line: the same customer on the list, or, for a new name, that name in either script. */
export function customerSaid(nameSaid: string, text: string, customers: Customer[]): boolean {
  const known = matchName(nameSaid, customers);
  if (known) return customersIn(new Line(text), customers).includes(customers.find((c) => c.id === known.id)!.name);
  // The whole word, not a near one: "में" is not Mohan and "कल" is not Kalu.
  return (nameInText(text, [{ id: 'said', name: nameSaid }])?.score ?? 0) >= SAID_EXACTLY;
}

const SAID_EXACTLY = 0.95;

/** The customer an AI answer means. A name counts only if it was said in the line, or is the customer being talked
 * about on a line that names nobody: the AI can never choose whose account it is. A pointing word ("उनका", "memory")
 * or no name means the customer being talked about, where focusOk allows that. */
export function customerFromAI(given: unknown, text: string, focusOk: boolean): string | null {
  const focus = focusOk ? recall().customer : null;
  const { customers, suppliers } = store.getState();
  if (typeof given === 'string' && given && !given.trim()) return null;
  // A line that names a supplier is about the supplier, whoever the answer says: it is asked whose account it is.
  if (supplierIn(text, suppliers)) return null;
  const named = typeof given === 'string' && given.trim().toLowerCase() !== 'memory' && !PRONOUNS.some(([w]) => w === canon(given)) ? given : null;
  if (!named) {
    // No name in the answer: the customer being talked about, unless the line itself names somebody else. Then it
    // is asked: what looks like a customer's name in the line can be a supplier's ("Shree Pharma").
    const inLine = customersIn(new Line(text), customers);
    const idOf = (n: string | null) => (n ? matchName(n, customers)?.id ?? null : null);
    // ...or a person who is not on the list at all ("मिश्रा जी").
    return inLine.every((n) => idOf(n) === idOf(focus)) && !namesSomeoneElse(text, focus) ? focus : null;
  }
  const idOf = (n: string | null) => (n ? matchName(n, customers)?.id ?? null : null);
  // The customer in focus counts only when the line names nobody: a line that names someone else is not about them.
  const isFocus = idOf(named) !== null && idOf(named) === idOf(focus) && !customersIn(new Line(text), customers).length;
  return isFocus || customerSaid(named, text, customers) ? named : null;
}

// "इनका", "unka", "उन्होंने अभी": words that point at a person. With nobody being talked about they are a question,
// never a new customer's name.
const THEY = new Set(['they', 'them', 'their', 'he', 'she', 'his', 'her', 'him'].map((w) => canon(w)));
/** What was given as a customer's name points at someone instead of naming them. */
export function onlyPointing(spoken: string): boolean {
  const said = canon(spoken).split(' ').filter(Boolean);
  const is = (w: string, ...kinds: string[]) => PRONOUNS.some(([p, kind]) => p === w && kinds.includes(kind));
  // A word that can only mean a person ("उन्होंने अभी"), or nothing but pointing words ("उसका भी").
  return said.some((w) => THEY.has(w) || is(w, 'customer')) || (said.length > 0 && said.every((w) => is(w, 'customer', 'either') || SUFFIX.has(w)));
}
const SUFFIX = new Set(['का', 'की', 'के', 'को', 'ने', 'से', 'भी', 'ka', 'ki', 'ke', 'ko', 'ne', 'se', 'bhi'].map((w) => canon(w)));

/** A name the AI heard, checked against the shop's own list. */
export function resolveMedicine(said: string): { medicine: Medicine } | { candidates: Medicine[] } | { guesses: Medicine[] } {
  const r = findMedicine(canon(said).split(' '), store.getState().meds);
  // A weak match ("Zincold" for Zincovit) is not the shop's medicine: it is offered as a close name.
  if (r.status === 'one') return r.score >= SURE ? { medicine: r.medicine } : { guesses: [r.medicine] };
  if (r.status === 'ambiguous') return { candidates: r.candidates };
  return { guesses: r.status === 'none' ? r.guesses.slice(0, 3) : [] };
}

// "इसे / इसको / it / same": the medicine just discussed; "इनका / उनका": the customer. Possessives keep their "का".
export const PRONOUNS: [string, 'medicine' | 'customer' | 'either', string][] = ([
  ['इसे', 'medicine', ''], ['इसको', 'medicine', ''], ['उसे', 'medicine', ''], ['उसको', 'medicine', ''], ['it', 'medicine', ''], ['this', 'medicine', ''], ['same', 'medicine', ''], ['वही', 'medicine', ''], ['यही', 'medicine', ''],
  ['इसका', 'either', 'का'], ['उसका', 'either', 'का'], ['इसकी', 'either', 'की'], ['उसकी', 'either', 'की'], ['इसके', 'either', 'के'], ['उसके', 'either', 'के'],
  // The same words as people type or dictate them in Roman letters and in English.
  ['wahi', 'medicine', ''], ['yahi', 'medicine', ''], ['isko', 'medicine', ''], ['usko', 'medicine', ''], ['ise', 'medicine', ''],
  ['उसी', 'either', ''], ['इसी', 'either', ''], ['usi', 'either', ''], ['isi', 'either', ''],
  ['iska', 'either', 'ka'], ['uska', 'either', 'ka'], ['iski', 'either', 'ki'], ['uski', 'either', 'ki'], ['iske', 'either', 'ke'], ['uske', 'either', 'ke'],
  ['inka', 'customer', 'ka'], ['unka', 'customer', 'ka'], ['inki', 'customer', 'ki'], ['unki', 'customer', 'ki'], ['inke', 'customer', 'ke'], ['unke', 'customer', 'ke'], ['inko', 'customer', 'ko'], ['unko', 'customer', 'ko'],
  ['इनका', 'customer', 'का'], ['उनका', 'customer', 'का'], ['इनकी', 'customer', 'की'], ['उनकी', 'customer', 'की'], ['इनके', 'customer', 'के'], ['उनके', 'customer', 'के'],
  ['इन्हें', 'customer', 'को'], ['उन्हें', 'customer', 'को'], ['इनको', 'customer', 'को'], ['उनको', 'customer', 'को'],
  // "उन्होंने 250 दिए", "unse 500 lene hain": the same person, doing or owing.
  // "वो आज 2000 जमा कर गया", "What does she still owe": the person (or thing) just talked about.
  ['वो', 'customer', ''], ['wo', 'customer', ''], ['woh', 'customer', ''], ['she', 'customer', ''], ['he', 'customer', ''], ['her', 'customer', ''], ['his', 'customer', ''], ['him', 'customer', ''],
  ['इन्होंने', 'customer', 'ने'], ['उन्होंने', 'customer', 'ने'], ['inhone', 'customer', 'ne'], ['unhone', 'customer', 'ne'],
  ['इनसे', 'customer', 'से'], ['उनसे', 'customer', 'से'], ['inse', 'customer', 'se'], ['unse', 'customer', 'se'],
] as [string, 'medicine' | 'customer' | 'either', string][]).map(([w, k, suffix]) => [canon(w), k, suffix]);

const WALA = new Set(['wala', 'wali', 'wale', 'वाला', 'वाली', 'वाले'].map(canon));
const SAME_ONE = new Set(['वही', 'wahi', 'vahi', 'यही', 'yahi', 'उसी', 'usi'].map(canon));
const WHOLE_WITHOUT_A_NAME = new Set<Intent['type']>(['bill.total', 'bill.pay', 'bill.cancel', 'bill.send', 'nav', 'yes', 'no']);
const CUSTOMER_INTENTS = new Set<Intent['type']>(['ask.udhaar', 'udhaar.give', 'udhaar.pay']);

const flatIntents = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flatIntents) : [i]);

const mentions = (i: Intent, m: Medicine) => flatIntents(i).some((x) => medicineOf(x)?.id === m.id);

/** The line with a pronoun replaced by what was just discussed, when that reading is about it; else the line. */
/** "5 पत्ते बिल में जोड़ दो" right after "एजिथ्राल 500 है क्या": a count and a place (the bill or the order book) with no
 * medicine named is the medicine just talked about, as "इसके 5 पत्ते" already is. Only while that talk is fresh, only
 * with a unit said, and only when the line then reads surely; else the line is left as said and asked about. */
function countForTheOneTalkedAbout(text: string, tokens: string[], ctx: { meds: Medicine[]; customers: Customer[]; suppliers: Supplier[] }): string | null {
  const { medicine } = recall();
  if (!medicine || pointingIsCold()) return null;
  const line = new Line(text);
  if (!numbersSaid(text).length || !tokens.some((t) => !!unitOf(t)) || !(line.has(W.bill) || line.has(W.orderW))) return null;
  if (findMedicine(tokens, ctx.meds).status !== 'none') return null;
  const t = `${medicine.name} ${text}`;
  const i = interpret(t, { ...ctx, pending: null });
  const guess = flatIntents(i).some((x) => ('sure' in x && x.sure === false) || (x.type === 'bill.add' && x.items.some((it) => !it.sure)));
  return mentions(i, medicine) && !guess ? t : null;
}
export function withPronouns(text: string, ctx: { meds: Medicine[]; customers: Customer[]; suppliers: Supplier[] }): string {
  const tokens = canon(text).split(' ');
  if (!tokens.some((t) => PRONOUNS.some(([w]) => w === t))) return countForTheOneTalkedAbout(text, tokens, ctx) ?? text;
  // "register में डाल दो इसको": the order book or the bill? The pronoun is not filled in, so the AI or a question decides.
  if (tokens.some((t) => AMBIGUOUS_PLACE.has(t)) && !tokens.some((t) => CLEAR_PLACE.has(t))) return text;
  // "not that", "isko rehne do": a refusal points at nothing to do.
  if ((tokens.length <= 3 && tokens.some((t) => W.no.includes(t))) || W.cancel.some((w) => ` ${tokens.join(' ')} `.includes(` ${w} `))) return text;
  // A line that already says something whole ("uska total batao", "usi ko cash") is read as it is.
  if (WHOLE_WITHOUT_A_NAME.has(interpret(text, { ...ctx, pending: null }).type)) return text;
  const { medicine, customer } = recall();
  const sub = (kind: 'medicine' | 'customer', value: string) => tokens.flatMap((t, i) => {
    // "this bill", "ये बिल", "is bill ko": the bill is what is pointed at, not the medicine just talked about.
    // "wo wala dolo": "that one" points at a medicine on the counter, never at a person.
    const p = (THIS_BILL.has(t) && W.bill.includes(tokens[i + 1] ?? '')) || WALA.has(tokens[i + 1] ?? '') ? undefined : PRONOUNS.find(([w]) => w === t);
    if (!p || (p[1] !== kind && p[1] !== 'either')) return [t];
    return p[2] ? [value, p[2]] : [value];
  }).join(' ');
  // The customer being talked about; or, only for "what do they owe", the customer whose bill was just saved.
  const who = customer ?? lastServed();
  if (who) {
    const t = sub('customer', who);
    const i = interpret(t, { ...ctx, pending: null });
    // "उनके लिए दो पत्ते डोलो bill करो": a sale in the name of the customer being talked about.
    const theirBill = i.type === 'bill.add' && !!i.customerName && matchName(i.customerName, ctx.customers)?.id === matchName(who, ctx.customers)?.id && !i.unknown?.length && i.items.every((x) => x.sure);
    if (customer ? CUSTOMER_INTENTS.has(i.type) || theirBill : i.type === 'ask.udhaar') return t;
  }
  if (medicine) {
    // "वही वाली नहीं है", "wahi wali": with no medicine named in the rest of the line, "that same one" is the medicine
    // just talked about ("wali" alone would be misheard as a medicine). "wo wala dolo" names its medicine, so is left.
    const at = tokens.findIndex((t, i) => SAME_ONE.has(t) && WALA.has(tokens[i + 1] ?? ''));
    if (at >= 0 && findMedicine([...tokens.slice(0, at), ...tokens.slice(at + 2)], ctx.meds).status === 'none') {
      const t = [...tokens.slice(0, at), medicine.name, ...tokens.slice(at + 2)].join(' ');
      const i = interpret(t, { ...ctx, pending: null });
      const guess = flatIntents(i).some((x) => ('sure' in x && x.sure === false) || (x.type === 'bill.add' && x.items.some((it) => !it.sure)));
      const stale = pointingIsCold() && !flatIntents(i).every((x) => x.type === 'ask.stock' || x.type === 'ask.substitute');
      if (mentions(i, medicine) && !guess && !stale) return t;
    }
    const t = sub('medicine', medicine.name);
    // Only a sure reading: "register में डाल दो इसको" is a guess (bill or order book?), so the AI or a question decides.
    const i = interpret(t, { ...ctx, pending: null });
    const guess = flatIntents(i).some((x) => ('sure' in x && x.sure === false) || (x.type === 'bill.add' && x.items.some((it) => !it.sure)));
    // "wahi theek hai", "yahi hai": agreeing with what was said asks for nothing.
    const onlyAgrees = tokens.every((w) => PRONOUNS.some(([p]) => p === w) || JUST_IS.has(w) || W.yes.includes(w));
    // The panel has closed since that medicine was named, so "it" may be stale: only a question about it, or an order
    // that will ask how many, is read with it. A line that would change something is left as said.
    const stale = pointingIsCold() && !flatIntents(i).every((x) => x.type === 'ask.stock' || x.type === 'ask.substitute' || (x.type === 'order.add' && x.qty === null));
    // "this is a small pharmacy", "give it a try": a line that would change something by pointing must say how much or
    // what to do with it ("उसके दो पत्ते", "इसे ऑर्डर में डाल दो"). Talk with an "it" in it is not about the medicine.
    const writes = flatIntents(i).some((x) => WRITES_BY_POINTING.has(x.type));
    const says = numbersSaid(text).length > 0 || tokens.some((w) => POINT_ACTION.has(w));
    if (mentions(i, medicine) && !guess && !onlyAgrees && !stale && (!writes || says)) return t;
  }
  return text;
}

const WRITES_BY_POINTING = new Set<Intent['type']>(['bill.add', 'order.add', 'demand', 'stockout', 'stockin']);
const POINT_ACTION = new Set(['डाल', 'डालो', 'daal', 'dal', 'dalo', 'daalo', 'जोड़', 'जोड़ो', 'jod', 'jodo', 'add', 'order', 'ऑर्डर', 'मंगवा', 'मंगवाओ', 'mangwa', 'mangwao', 'लिख', 'लिखो', 'likh', 'likho',
  'चढ़ा', 'chadha', 'और', 'aur', 'more', 'दे', 'de', 'देना', 'dena', 'मांग', 'माँग', 'मांगा', 'mang', 'maang', 'manga', 'पूछ', 'pooch', 'puch', 'चाहिए', 'chahiye', 'खत्म', 'khatam', 'मिस', 'miss', 'आया', 'aaya', 'आए', 'aaye', 'patta', 'पत्ता', 'patte', 'पत्ते', 'strip', 'strips', 'goli', 'गोली'].map((w) => canon(w)));
/** Words that make a line more than a name: a quantity, a verb, a question. */
const MORE_THAN_A_NAME = new Set([...W.unitStrip, ...W.unitTablet, ...W.unitPiece, ...['दे', 'दो', 'देना', 'दीजिए', 'de', 'do', 'dena', 'give', 'चाहिए', 'chahiye', 'बेच', 'sell', 'add', 'जोड़', 'डाल', 'daal', 'dal', 'निकाल', 'nikal', 'क्या', 'kya', 'कितना', 'kitna', 'कितनी', 'kitni', 'है', 'hai', 'नहीं', 'nahi', 'no', 'not', 'खत्म', 'khatam', 'order', 'ऑर्डर', 'मंगवा', 'mangwa', 'aayi', 'आई', 'aaya', 'आया', 'stock', 'स्टॉक'].map((w) => canon(w))]);
/** "है" alone asks for nothing ("yahi hai", "wahi theek hai"). */
const JUST_IS = new Set(['है', 'hai', 'हैं', 'hain', 'ही', 'hi', 'वाला', 'वाली', 'wala', 'wali'].map((w) => canon(w)));
const THIS_BILL = new Set(['this', 'ये', 'यह', 'ye', 'yeh', 'इस', 'is'].map((w) => canon(w)));
/** Only a medicine's name, perhaps misheard or with its strength in words ("telma forty"): no quantity, verb or question. */
export function bareName(text: string, m: Medicine): boolean {
  if (onlyName(text, m)) return true;
  const strength = (m.name.match(/\d+/g) ?? []).map(Number);
  if (numbersSaid(text).some((n) => !strength.includes(n))) return false;
  const words = canon(text).split(' ').filter(Boolean);
  return words.length <= 4 && !words.some((w) => MORE_THAN_A_NAME.has(w));
}

/** The line says nothing but the medicine's name (and politeness). */
const POLITE = new Set(['जी', 'ji', 'भैया', 'bhaiya', 'please', 'प्लीज', 'वाली', 'वाला', 'wali', 'wala'].map((w) => canon(w)));

export function onlyName(text: string, m: Medicine): boolean {
  const own = new Set([...canon(m.name).split(' '), ...canon(m.nameHi).split(' ')]);
  return canon(text).split(' ').every((t) => own.has(t) || POLITE.has(t));
}

/** The one medicine an intent is about, if it is about exactly one. */
function medicineOf(i: Intent): Medicine | null {
  if (i.type === 'bill.add') return i.items.length === 1 ? i.items[0].medicine : null;
  if (i.type === 'ask.stock' || i.type === 'order.add' || i.type === 'demand' || i.type === 'stockout' || i.type === 'ask.substitute' || i.type === 'chose') return i.medicine;
  if (i.type === 'stockin') return i.medicine ?? null;
  return null;
}
