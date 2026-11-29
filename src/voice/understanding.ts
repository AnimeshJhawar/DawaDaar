// Reading a line against what was just said: pronouns, the medicine named, and names from the AI checked against the shop.

import { AMBIGUOUS_PLACE, CLEAR_PLACE } from '../domain/actions';
import { canon, interpret, type Intent } from '../domain/intents';
import { findMedicine, SURE } from '../domain/match';
import type { Customer, Medicine, Screen, Supplier } from '../domain/types';
import * as store from '../store/store';
import { recall } from './memory';
import { W } from '../domain/vocabulary';
import { numbersSaid } from '../domain/line';

export const SCREENS: Record<string, Screen> = { home: 'home', bill: 'bill', stock: 'stock', orders: 'orders', udhaar: 'udhaar', reports: 'insights', settings: 'more', help: 'help' };

/** Whether a name the AI returned was said in the line (the recognizer's spelling allowed). */
export function saidInLine(nameSaid: string, text: string): boolean {
  const line = canon(text).split(' ');
  const r = findMedicine(canon(nameSaid).split(' '), store.getState().meds);
  if (r.status === 'one' && findMedicine(line, [r.medicine]).status !== 'none') return true;
  return canon(nameSaid).split(' ').some((w) => w.length > 2 && !/^\d+$/.test(w) && line.includes(w));
}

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
  ['इनका', 'customer', 'का'], ['उनका', 'customer', 'का'], ['इनकी', 'customer', 'की'], ['उनकी', 'customer', 'की'], ['इनके', 'customer', 'के'], ['उनके', 'customer', 'के'],
  ['इन्हें', 'customer', 'को'], ['उन्हें', 'customer', 'को'], ['इनको', 'customer', 'को'], ['उनको', 'customer', 'को'],
] as [string, 'medicine' | 'customer' | 'either', string][]).map(([w, k, suffix]) => [canon(w), k, suffix]);

const CUSTOMER_INTENTS = new Set<Intent['type']>(['ask.udhaar', 'udhaar.give', 'udhaar.pay']);

const flatIntents = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flatIntents) : [i]);

const mentions = (i: Intent, m: Medicine) => flatIntents(i).some((x) => medicineOf(x)?.id === m.id);

/** The line with a pronoun replaced by what was just discussed, when that reading is about it; else the line. */
export function withPronouns(text: string, ctx: { meds: Medicine[]; customers: Customer[]; suppliers: Supplier[] }): string {
  const tokens = canon(text).split(' ');
  if (!tokens.some((t) => PRONOUNS.some(([w]) => w === t))) return text;
  // "register में डाल दो इसको": the order book or the bill? The pronoun is not filled in, so the AI or a question decides.
  if (tokens.some((t) => AMBIGUOUS_PLACE.has(t)) && !tokens.some((t) => CLEAR_PLACE.has(t))) return text;
  const { medicine, customer } = recall();
  const sub = (kind: 'medicine' | 'customer', value: string) => tokens.flatMap((t) => {
    const p = PRONOUNS.find(([w]) => w === t);
    if (!p || (p[1] !== kind && p[1] !== 'either')) return [t];
    return p[2] ? [value, p[2]] : [value];
  }).join(' ');
  if (customer) {
    const t = sub('customer', customer);
    if (CUSTOMER_INTENTS.has(interpret(t, { ...ctx, pending: null }).type)) return t;
  }
  if (medicine) {
    const t = sub('medicine', medicine.name);
    // Only a sure reading: "register में डाल दो इसको" is a guess (bill or order book?), so the AI or a question decides.
    const i = interpret(t, { ...ctx, pending: null });
    const guess = flatIntents(i).some((x) => ('sure' in x && x.sure === false) || (x.type === 'bill.add' && x.items.some((it) => !it.sure)));
    if (mentions(i, medicine) && !guess) return t;
  }
  return text;
}

/** Words that make a line more than a name: a quantity, a verb, a question. */
const MORE_THAN_A_NAME = new Set([...W.unitStrip, ...W.unitTablet, ...W.unitPiece, ...['दे', 'दो', 'देना', 'दीजिए', 'de', 'do', 'dena', 'give', 'चाहिए', 'chahiye', 'बेच', 'sell', 'add', 'जोड़', 'डाल', 'daal', 'dal', 'निकाल', 'nikal', 'क्या', 'kya', 'कितना', 'kitna', 'कितनी', 'kitni', 'है', 'hai', 'नहीं', 'nahi', 'no', 'not', 'खत्म', 'khatam', 'order', 'ऑर्डर', 'मंगवा', 'mangwa', 'aayi', 'आई', 'aaya', 'आया', 'stock', 'स्टॉक'].map((w) => canon(w))]);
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
