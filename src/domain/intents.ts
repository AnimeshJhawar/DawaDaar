import type { Product } from './catalogue';
import { findMedicine, isNeverMedicine, matchName, nameInText, normalize, saltNamed, shopHasSalt, SURE, wordScore, type MedMatch, type SaidSalt } from './match';
import { sameComposition } from './salts';
import { NUMBER_WORDS, readNumber } from './numbers';
export { canon } from './vocabulary';
export { numbersSaid } from './line';
import type { Period } from './periods';
import type { Medicine, SaleUnit, Screen } from './types';
import { SALE_W, TO_COME } from './vocabulary';
import { dayKey } from './insights';
import { DATE_WORD, daySaid } from './days';
import { ALL_SHOP, REPORTED, ASKED, BARE_WORDS, CAN_DO, GENERIC, GENERIC_SUPPLIER, GIVE, HAVE, HONORIFIC_WORDS, LETTERS, GO_AHEAD, LYING, ZERO_WORDS, MAKE_BILL, MEANING, MONTHS, N, NOT_A_PERSON, NAME_JOIN, NEGATION, cleanName, BOX, RELATIONS, NEW_CUSTOMER, NEW_MEDICINE, NEW_SUPPLIER, NOT_A_NAME, NOT_SALE, OPTION_WORDS, RECORD_WORDS, TAKE_BACK as TAKE_BACK_WORDS, TELL, UDHAAR, W, WHATSAPP, MONTH, WEEK, YESTERDAY } from './vocabulary';
import { defaultUnit, firstNumber, Line, numbersSaid, one, unitOf, verbDo, withoutLeadIn } from './line';
import { askedIfArrived, bulkWipe, creditQuestion, customerIn, recordsQuestion, stockAll } from './questions';

export type Pending =
  /** words: the question's own words, which a yes may say back ("हाँ उधार लिख दो"). */
  | { kind: 'yesno'; words?: string[] }
  | { kind: 'choose'; candidates: Medicine[] }
  | { kind: 'qty'; medicine: Medicine }
  | { kind: 'kind'; medicine: Medicine }
  | { kind: 'reply' }
  /** person: the answer is someone's name, so a sentence ("gupta ji ne 100 diye", "next slide please") is not one. */
  | { kind: 'name'; person?: boolean }
  | { kind: 'payment' }
  /** Options shown as buttons: chosen by position ("दूसरा", "second") or by saying the option. */
  | { kind: 'pick'; labels: string[] };

export interface ParseCtx {
  pending: Pending | null;
  meds: Medicine[];
  customers: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
}

export type Payment = 'cash' | 'upi' | 'udhaar';
/** readBack: the quantity was already said back in a question the owner answered, so it is not asked again. */
/** orQty: "दो तीन पत्ते", two or three: qty is the first, orQty the other, and which one is asked. */
export type BillItem = { medicine: Medicine; qty: number; unit: SaleUnit; sure: boolean; readBack?: boolean; orQty?: number };

export type Intent =
  | { type: 'bill.add'; items: BillItem[]; customerName?: string; unknown?: string[]; askName?: boolean }
  | { type: 'ask.meaning'; item: BillItem }
  | { type: 'bill.remove'; medicine: Medicine }
  | { type: 'bill.total' }
  | { type: 'bill.pay'; payment: Payment; customerName: string | null }
  | { type: 'bill.cancel' }
  /** given: what the customer got in its place, already said in the line ("... nahi hai, Dolo 650 de diya"). */
  | { type: 'demand'; medicine: Medicine; sure: boolean; given?: Medicine }
  | { type: 'stockout'; medicine: Medicine; sure: boolean }
  | { type: 'stockin'; medicine: Medicine | null; spokenName: string | null; qty: number | null; unit: SaleUnit | null; supplierName: string | null; batchNo: string | null; expiry: string | null; mrp: number | null }
  | { type: 'order.add'; medicine: Medicine; qty: number | null; readBack?: boolean; supplierName?: string }
  | { type: 'order.list'; supplierName?: string; medicine?: Medicine }
  /** "ज़िंकोविट ऑर्डर से हटाओ", "zincovit ka order cancel karo": off the order book (asked first). */
  | { type: 'order.remove'; medicine: Medicine }
  /** Customers' messages asking whether a medicine is in stock: answered one by one. */
  | { type: 'requests' }
  | { type: 'ask.stock'; medicine: Medicine; price?: boolean }
  /** unsure: a period the shop's reports do not have ("परसों", "last 3 days"): the ones they have are offered. */
  | { type: 'ask.sales'; period?: Period; unsure?: boolean }
  /** What sells most (top sellers by amount). */
  | { type: 'ask.top' }
  | { type: 'ask.expiry' }
  | { type: 'ask.substitute'; medicine: Medicine }
  | { type: 'ask.udhaar'; customerName: string }
  /** The whole shop's udhaar: "कितनी उधारी है". */
  | { type: 'ask.udhaarAll' }
  | { type: 'udhaar.give' | 'udhaar.pay'; customerName: string; amount: number }
  /** The supplier account: a bill from them, a payment to them, or an amount said with neither (asked which). */
  | { type: 'supplier.bill' | 'supplier.pay' | 'supplier.money'; supplierName: string; amount: number }
  /** What the shop owes one supplier, or all of them (null). */
  | { type: 'ask.supplier'; supplierName: string | null }
  /** One calendar day's report (YYYY-MM-DD). */
  | { type: 'ask.day'; day: string }
  | { type: 'ask.missed' }
  /** "रमेश वर्मा को याद दिलाओ": a WhatsApp reminder of what they owe (null: the customer just discussed). */
  | { type: 'udhaar.remind'; customerName: string | null }
  | { type: 'nav'; screen: Screen }
  /** salt: the candidates were found by a salt said ("paracetamol"), not by a brand name. */
  | { type: 'ambiguous'; candidates: Medicine[]; then: Intent; salt?: SaidSalt }
  | { type: 'many'; intents: Intent[] }
  | { type: 'ask.kind'; medicine: Medicine }
  | { type: 'yes' }
  | { type: 'no' }
  | { type: 'chose'; medicine: Medicine }
  | { type: 'qty'; qty: number; unit: SaleUnit }
  | { type: 'reply'; inStock: boolean }
  | { type: 'name'; name: string }
  | { type: 'chat'; kind: 'greet' | 'thanks' | 'who' | 'can' | 'which' | 'splitPay' | 'profit' | 'print' }
  /** "delete the last bill": the last bill saved, taken back on a yes. */
  | { type: 'bill.undoLast' }
  /** Send the customer their last bill (WhatsApp). */
  | { type: 'bill.send' }
  | { type: 'brief' }
  /** notStocked.real: the strengths the brand really comes in (from the medicine catalogue), when known. */
  /** salt: a salt was said that no medicine of the shop has. */
  | { type: 'unclear'; guesses: Medicine[]; notStocked?: { medicine: Medicine; said: string; real?: number[] }; salt?: SaidSalt }
  /** A real medicine from the catalogue that the shop does not stock (chosen from buttons). */
  | { type: 'catalogue.add'; product: Product; heard: string; miss?: boolean; stockin?: Extract<Intent, { type: 'stockin' }> }
  /** ordinal: chosen by position ("दूसरा वाला"), not by saying the option's own words. */
  | { type: 'pick'; index: number; ordinal: boolean }
  | { type: 'customer.add' | 'supplier.add'; name: string | null }
  | { type: 'medicine.add'; spokenName: string | null }
  /** The whole stock ("क्या क्या स्टॉक पड़ा है") or what is low or out ("low stock dikhao"). */
  | { type: 'ask.stockAll'; kind: 'all' | 'low' }
  /** "clear all my stock", "सब कुछ मिटा दो": never done by voice; said back with the safe way instead. */
  | { type: 'refuse'; what: 'stock' | 'bills' | 'udhaar' | 'customers' | 'everything' };

const SCREENS: [Screen, string[]][] = [
  ['home', N(['होम', 'home'])], ['bill', N(['बिल', 'bill', 'billing'])], ['stock', N(['स्टॉक', 'stock', 'inventory', 'माल'])],
  ['orders', N(['ऑर्डर', 'order', 'orders'])], ['suppliers', N(['सप्लायर', 'supplier', 'suppliers'])], ['udhaar', N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'खाता', 'khata', 'credit'])],
  ['insights', N(['रिपोर्ट', 'रिपोर्ट्स', 'report', 'reports', 'insights', 'insight', 'इनसाइट', 'इनसाइट्स', 'trends'])], ['more', N(['more', 'सेटिंग', 'settings'])],
  ['customer', N(['ग्राहक', 'grahak', 'customer', 'customers'])],
  ['help', N(['मदद', 'madad', 'help', 'guide', 'गाइड', 'how to use'])],
];
function namesAndPositions(m: MedMatch): { medicine: Medicine; pos: number[] }[] {
  if (m.status === 'one') return [{ medicine: m.medicine, pos: [...m.used] }];
  if (m.status === 'many') return m.medicines.map((medicine, i) => ({ medicine, pos: m.positions[i] }));
  return [];
}

/** Quantity for each named medicine: a number directly before its name (or before a unit before it), or right after it with a unit. */
/** "दो तीन पत्ते", "ek-do patte", "do ya teen strip", "das gyarah goli": two numbers in a row, one apart, then a unit,
 *  are "two or three": which one is asked, never guessed. */
export function rangeAt(tokens: string[], i: number): { lo: number; hi: number; len: number } | null {
  const r = readNumber(tokens, i);
  if (!r || r.len !== 1 || r.value < 1) return null;
  const gap = N(['ya', 'या', 'or']).includes(tokens[i + 1]) ? 1 : 0;
  const r2 = readNumber(tokens, i + 1 + gap);
  if (!r2 || r2.len !== 1 || r2.value !== r.value + 1 || r2.value > 20 || !unitOf(tokens[i + 2 + gap])) return null;
  return { lo: r.value, hi: r2.value, len: 2 + gap };
}

function quantities(line: Line, m: MedMatch): { medicine: Medicine; qty: number | null; unit: SaleUnit | null; orQty?: number }[] {
  const named = namesAndPositions(m).map((x) => ({ ...x, start: Math.min(...x.pos), end: Math.max(...x.pos), qty: null as number | null, unit: null as SaleUnit | null, orQty: undefined as number | undefined }));
  const used = m.status === 'none' ? new Set<number>() : m.used;
  // A medicine's own strength said as a number ("डोलो छह सौ पचास", "dolo six fifty", "जीपी 1") is part of its name.
  const strengthEnd = (i: number): number => {
    const prev = [...named].reverse().find((n) => n.end < i && line.tokens.slice(n.end + 1, i).every((x) => used.has(line.tokens.indexOf(x)) || !readNumber([x], 0)));
    if (!prev || i - prev.end > 2) return -1;
    const own = prev.medicine.variant.map(normalize).filter((v) => /^\d+$/.test(v)).map(Number);
    const a = readNumber(line.tokens, i);
    if (!a || unitOf(line.tokens[i + a.len])) return -1;
    if (own.includes(a.value)) return i + a.len;
    const b = readNumber(line.tokens, i + a.len);
    if (b && own.includes(a.value * 100 + b.value) && !unitOf(line.tokens[i + a.len + b.len])) return i + a.len + b.len;
    return -1;
  };
  for (let i = 0; i < line.size; i++) {
    if (used.has(i) || verbDo(line, i)) continue;
    const skipTo = strengthEnd(i);
    if (skipTo > 0) { i = skipTo - 1; continue; }
    let r = readNumber(line.tokens, i);
    if (!r) continue;
    // "two or three" ("दो तीन पत्ते"). Not when another medicine's name follows the unit: "dolo ek, do patte combiflam"
    // is one Dolo and two Combiflam.
    const range = rangeAt(line.tokens, i);
    let orQty: number | undefined;
    if (range && !named.some((n) => n.start === i + range.len + 1)) { orQty = range.hi; r = { value: range.lo, len: range.len }; }
    let j = i + r.len;
    const unit = unitOf(line.tokens[j]);
    if (unit) j++;
    let k = j;
    while (k < line.size && W.numFiller.includes(line.tokens[k])) k++;
    // "तीन पत्ते कर दो डोलो के": with a unit said, "कर दो" / "दे दो" may stand between the quantity and its medicine.
    if (unit) while (k < line.size && (verbDo(line, k) || verbDo(line, k + 1) || W.numFiller.includes(line.tokens[k]))) k++;
    const after = named.find((n) => n.start === k && n.qty === null);
    const before = unit ? [...named].reverse().find((n) => n.end < i && n.qty === null) : undefined;
    // "डोलो के दो पत्ते": a number after the medicine and its के/का/की belongs to that medicine.
    const ofPrev = W.numFiller.includes(line.tokens[i - 1]) ? named.find((n) => n.end === i - 2 && n.qty === null) : undefined;
    // "टेल्मा 40 दो", "Augmentin bhi paanch", "allegra bhi paanch likh lo": a bare number after the name (with only "भी"
    // or "and" between), and nothing after it but a closing verb, is the quantity.
    const closing = line.tokens.slice(j).every((t) => TAIL_VERB.has(t));
    // "Amlokind 5 भी दो" is "give Amlokind too": दो after भी is the verb, not two.
    const gapOk = (n: { end: number }) => i === n.end + 1 || !GIVE_WORD.has(line.tokens[i]);
    const trailing = !unit && closing ? named.find((n) => n.end < i && n.qty === null && line.tokens.slice(n.end + 1, i).every((t) => ALSO_GAP.has(t)) && gapOk(n)) : undefined;
    // Name-first speech ("dolo do patta, combiflam ek patta"): a number belongs to the medicine just before it.
    // A number that is no quantity ("ek kaam karo montair 10 ek patta ...": neither a unit nor a medicine after it)
    // does not decide the order, when one that is a quantity comes later.
    const nums = line.tokens.map((_, x) => x).filter((x) => !used.has(x) && !!readNumber(line.tokens, x) && strengthEnd(x) < 0);
    const isQty = (x: number) => { const at = x + readNumber(line.tokens, x)!.len; return !!unitOf(line.tokens[at]) || named.some((n) => n.start === at); };
    const firstNum = nums.find(isQty) ?? nums[0] ?? -1;
    const nameFirst = named.length > 0 && Math.min(...named.map((n) => n.start)) < firstNum;
    const prevNear = nameFirst ? [...named].reverse().find((n) => n.end < i && n.qty === null && line.tokens.slice(n.end + 1, i).every((x) => W.numFiller.includes(x) || W.filler.includes(x))) : undefined;
    const target = prevNear ?? ofPrev ?? after ?? before ?? trailing;
    if (target) { target.qty = r.value; target.unit = unit; target.orQty = orQty; i = j - 1; }
  }
  return named.map(({ medicine, qty, unit, orQty }) => ({ medicine, qty, unit, ...(orQty ? { orQty } : {}) }));
}

/** Does the line name a supplier by its distinctive word ("Lakshmi", "Aastha", not "Pharma")? */
export const supplierIn = (text: string, suppliers: { id: string; name: string }[]): boolean => !!supplierNamed(text, suppliers);

/** The supplier a line names by its distinctive word, if any. */
export function supplierNamed<T extends { id: string; name: string }>(text: string, suppliers: T[]): T | null {
  const own = suppliers.map((sp) => ({ id: sp.id, name: normalize(sp.name).split(' ').filter((w) => !GENERIC_SUPPLIER.has(w)).join(' ') })).filter((sp) => sp.name);
  const m = nameInText(text, own);
  if (m && m.score >= 0.85) return suppliers.find((sp) => sp.id === m.id) ?? null;
  // A name made only of common words ("Shree Pharma Distributors") must be said with at least two of them.
  const said = normalize(text).split(' ');
  return suppliers.find((sp) => {
    const words = normalize(sp.name).split(' ');
    if (words.some((w) => !GENERIC_SUPPLIER.has(w))) return false;
    return words.filter((w) => said.some((t) => wordScore(t, w) >= 0.75)).length >= 2;
  }) ?? null;
}

/** The known customer a said name is, when every word said is theirs ("Sunita's son" is not Sunita Didi). */
function wholeKnown(said: string, customers: { id: string; name: string }[]): string | null {
  const found = said ? matchName(said, customers) : null;
  if (!found) return null;
  const theirs = customers.find((x) => x.id === found.id)!.name;
  return said.split(' ').filter(Boolean).every((t) => HONORIFIC_WORDS.includes(t) || nameInText(t, [{ id: 'x', name: theirs }])) ? theirs : null;
}
const THIS = N(['ये', 'यह', 'ye', 'yeh', 'इस', 'is', 'this']);
/** What may stand between a medicine and a bare number that is its quantity ("Augmentin bhi paanch"). */
const ALSO_GAP = new Set(N(['भी', 'bhi', 'also', 'too', 'और', 'aur', 'and']));
const GIVE_WORD = new Set(N(['दो', 'do']));
/** What may follow that number to the end of the line ("... paanch likh lo", "... दस दे दो"). */
const TAIL_VERB = new Set(N(['लिख', 'likh', 'लो', 'lo', 'ले', 'le', 'दे', 'de', 'दो', 'do', 'देना', 'dena', 'चाहिए', 'chahiye', 'डाल', 'daal', 'dal',
  'डालो', 'daalo', 'कर', 'kar', 'करो', 'karo', 'दीजिए', 'dijiye', 'please', 'जी', 'ji', 'भैया', 'bhaiya', 'ही', 'hi', 'भी', 'bhi', 'more']));
/** The same, when the words fit one customer on the list and no other ("ramesh" with two Rameshes names no one). */
const onlyKnown = (said: string, customers: { id: string; name: string }[]) => (said && customers.filter((c) => matchName(said, [c])).length === 1 ? wholeKnown(said, customers) : null);
/** Words that point at the open bill ("ये बिल", "this bill ko"): never part of the name it is put on. */
const THIS_BILL = N(['ये', 'यह', 'ye', 'yeh', 'इस', 'is', 'this', 'बिल', 'bill', 'bil', 'को', 'ko', 'उधार', 'udhaar', 'udhar', 'में', 'mein', 'me']);
/** Words that take back what was just said ("दो पत्ते, नहीं नहीं तीन", "three strips, no wait, make it two"). Only the
 *  unmistakable ones: a lone "नहीं", "मतलब", "sorry" and "I mean" mostly explain or add ("डोलो नहीं है, 10 पत्ते मंगवा
 *  दो"; "order karna hai matlab dolo ke 10 patte"), so they take nothing back here. */
const TAKE_BACK = /(?:\s|,)+(?:नहीं नहीं|नही नही|अरे नहीं|अरे नही|नहीं रुको|नहीं रुक|nahi nahi|nahin nahin|arre nahi|arey nahi|nahi ruko|nahi ruk|(?:sorry |no wait |actually )?make (?:that|it)|no wait|scratch that)(?:\s|,)+/i;
const ALSO = N(['भी', 'bhi', 'also', 'too']);
const ORDER_ASK = N(['क्या मंगवाना', 'क्या मंगाना', 'kya mangwana', 'kya mangana']);
const BILL_COUNT = N(['how many bills', 'number of bills', 'kitne bill', 'कितने बिल', 'bill kitne', 'बिल कितने']);
const OWES_MOST = N(['owes the most', 'owes most', 'who owes']);
// No purchase price is recorded, so profit is answered honestly, never guessed.
const PROFIT = N(['profit', 'मुनाफ़ा', 'मुनाफा', 'munafa', 'munaafa', 'margin', 'मार्जिन', 'प्रॉफिट', 'प्रोफिट']);
// No printer is wired in: printing is answered with the WhatsApp send that exists.
const PRINT = N(['print', 'प्रिंट', 'printout', 'प्रिंटआउट', 'छाप', 'chhap']);
// A symptom with no medicine named, where the app would otherwise show the generic menu: it never chooses a medicine for an illness.
export const SYMPTOM = N(['sir dard', 'सिर दर्द', 'sar dard', 'सर दर्द', 'headache', 'bukhar', 'bukhaar', 'बुखार', 'fever', 'khansi', 'खांसी', 'खाँसी', 'cough', 'zukam', 'jukam', 'जुकाम', 'ज़ुकाम',
  'pet dard', 'पेट दर्द', 'stomach ache', 'stomach pain', 'loose motion', 'दस्त', 'dast', 'ulti', 'उल्टी', 'vomiting', 'badan dard', 'बदन दर्द', 'body pain', 'dard ki dawai', 'दर्द की दवा']);
const PREVIOUS = N(['पिछला', 'पिछली', 'pichla', 'pichhla', 'pichli', 'previous']);
const UNDO_BILL = N(['delete', 'डिलीट', 'हटा', 'hata', 'हटाओ', 'hatao', 'मिटा', 'mita', 'मिटाओ', 'mitao', 'remove', 'undo']);
const NOT_DONE = N(['मत', 'mat', "don't", 'dont', 'नहीं', 'nahi', 'nahin', 'not']);
/** "है" said alone after a medicine's name: "डोलो है?" */
const HAI = new Set(N(['है', 'हैं', 'hai', 'hain']));
const RUPEES = N(['रुपये', 'रुपए', 'रुपया', 'rupaye', 'rupees', 'rupee', 'rs']);
/** The line with what was taken back replaced, or null when it takes nothing back. Two shapes only:
 *  a new count right after the take-back word replaces the count said before it, and the line is read again
 *  ("लिमसी के पांच नहीं नहीं आठ पत्ते मंगवा लो" is read as "लिमसी के आठ पत्ते मंगवा लो"); or a whole request of the
 *  same kind, said in full, replaces the one before it. */
function tookBack(text: string, ctx: ParseCtx): Intent | null {
  let cut: [string, string] | null = null;
  for (let m: RegExpExecArray | null, re = new RegExp(TAKE_BACK.source, 'gi'); (m = re.exec(text));) cut = [text.slice(0, m.index), text.slice(m.index + m[0].length)];
  if (!cut || !cut[0].trim() || !cut[1].trim()) return null;
  const [head, tail] = [new Line(cut[0]), new Line(cut[1])];
  const n = firstNumber(tail);
  const med = findMedicine(head.tokens, ctx.meds);
  if (n && n.at === 0) {
    // The count said first: the first number that is not part of the medicine's own name ("pan 40 ke do").
    const named = med.status === 'none' ? new Set<number>() : med.used;
    const strengths = med.status === 'one' ? (med.medicine.name.match(/\d+/g) ?? []).map(Number) : [];
    let at = -1;
    let len = 0;
    for (let i = 0; i < head.size && at < 0; i++) { const r = named.has(i) || verbDo(head, i) ? null : readNumber(head.tokens, i); if (r) { at = i; len = r.len; } }
    // A bare strength ("... नहीं नहीं 40") or a price ("... 15 rupaye" in a sale) is not a new count.
    const bare = !n.unit && tail.size === n.end;
    if (at < 0 || (bare && strengths.includes(n.value)) || (med.status !== 'none' && tail.has(RUPEES)) || tail.has(N(['वाली', 'वाला', 'wali', 'wala']))) return null;
    const hadUnit = !!unitOf(head.tokens[at + len]);
    const said = [...head.tokens.slice(0, at), ...tail.tokens.slice(0, n.end), ...head.tokens.slice(at + len + (hadUnit && n.unit ? 1 : 0)), ...tail.tokens.slice(n.end)].join(' ');
    const again = interpret(said, ctx);
    return again.type === 'unclear' ? null : again;
  }
  const [was, now] = [interpret(cut[0], ctx), interpret(cut[1], ctx)];
  const kind = (i: Intent) => (i.type === 'udhaar.pay' ? 'udhaar.give' : i.type);
  // A sale said in full names its count or says "give" / "bill"; "... भी" adds to what was said, it replaces nothing.
  const full = now.type !== 'bill.add' || tail.tokens.some((t) => !!unitOf(t)) || tail.has(GIVE) || tail.has(W.bill);
  // "गुप्ता जी नहीं नहीं शर्मा जी के खाते में ...": what was taken back may be just a customer's or a medicine's name.
  const justName = head.size <= 4 && (!!matchName(head.tokens.join(' '), ctx.customers) || (med.status === 'one' && head.tokens.every((t, i) => med.used.has(i) || W.numFiller.includes(t))));
  if (isWhole(now) && full && !tail.has(ALSO) && ((isWhole(was) && kind(was) === kind(now)) || justName)) return now;
  return null;
}
/** Requests complete enough to stand as one half of "... and ...". */
const WHOLE_REQUEST = new Set<Intent['type']>(['bill.add', 'order.add', 'udhaar.give', 'udhaar.pay', 'demand', 'stockout', 'supplier.bill', 'supplier.pay']);
const isWhole = (i: Intent) => WHOLE_REQUEST.has(i.type) && (i.type !== 'bill.add' || i.items.every((x) => x.sure)) && (i.type !== 'order.add' || i.qty !== null) && ((i.type !== 'demand' && i.type !== 'stockout') || i.sure);
/** Questions that can stand as one half of "... and ...": each is answered, nothing is saved. */
const ASKS = new Set<Intent['type']>(['ask.stock', 'ask.udhaar', 'ask.udhaarAll', 'ask.sales', 'ask.supplier', 'ask.day', 'ask.missed', 'ask.expiry', 'ask.top', 'ask.stockAll', 'order.list', 'brief', 'bill.total']);
const standsAlone = (i: Intent): boolean => isWhole(i) || ASKS.has(i.type) || (i.type === 'many' && i.intents.every(standsAlone));
const THEIRS = /(?:^|\s)(?:उनका|उनकी|उनके|उसका|उसकी|उसके|इनका|इनकी|इनके|unka|unki|unke|uska|uski|uske|inka|inki|inke|his|her|their)(?=\s|$)/i;
const JOINER = /\s+(?:और फिर|aur phir|aur fir|and then|और|aur|and|फिर|phir|then)\s+/i;
/** Who or what a request is about, to lend to the half of the line that only says "उनका" or "it". */
function subjectOf(i: Intent): string | null {
  if (i.type === 'many') return subjectOf(i.intents[i.intents.length - 1]);
  if (i.type === 'udhaar.give' || i.type === 'udhaar.pay' || i.type === 'ask.udhaar') return i.customerName;
  if (i.type === 'bill.add') return i.items.length === 1 ? i.items[0].medicine.name : null;
  if (i.type === 'order.add' || i.type === 'demand' || i.type === 'stockout' || i.type === 'ask.stock') return i.medicine.name;
  return null;
}

// "ye sab sharma ji ke khate me": "this all" in front is the bill, not part of the name.
const BILL_LEAD = new Set(N(['ye', 'ये', 'yeh', 'यह', 'sab', 'सब', 'saara', 'सारा', 'saare', 'सारे', 'isko', 'इसको', 'ise', 'इसे']));
function personBefore(line: Line, ends: string[]): string | null {
  const i = line.indexOf(ends);
  if (i <= 0) return null;
  let from = 0;
  // "ye bill rahul ke khate": the bill word after "this" goes too; alone it may be a name ("bill gates").
  while (from < i - 1 && (BILL_LEAD.has(line.tokens[from]) || (from > 0 && W.bill.includes(line.tokens[from])))) from++;
  return line.tokens.slice(from, i).join(' ');
}

/** "रमेश वर्मा के नाम दो पत्ते डोलो", "two dolo for Ramesh": a sale in a known customer's name, without the word बिल. */
// "Ramesh Verma wants Losar 50", "शर्मा जी को डोलो चाहिए": a known customer who wants it is the sale's customer.
const FOR_NAME = N(['के नाम', 'ke naam', 'ke nam', 'naam se', 'नाम से', 'for', 'के लिए', 'ke liye', 'ke lie', 'wants', 'needs', 'wanted', 'चाहिए', 'chahiye', 'लेंगे', 'लेंगी', 'lenge', 'lengi']);

/** Words at the edge of a spoken name that are not part of it: "for ramesh", "sunita ke". */
const CAME = N(['आई थी', 'आई थीं', 'आए थे', 'आये थे', 'आया था', 'aayi thi', 'aai thi', 'aaye the', 'aaya tha', 'came by', 'came in', 'came', 'was here', 'आई', 'आए', 'आया']);
const CAME_WORDS = new Set(N(['आई', 'थी', 'थीं', 'आए', 'आये', 'थे', 'आया', 'था', 'aayi', 'aai', 'thi', 'aaye', 'the', 'aaya', 'tha', 'came', 'by', 'in', 'was', 'here', 'today', 'aaj', 'आज']));
const PAY_VERB = new Set(N(['दे', 'de', 'दिए', 'दिये', 'diye', 'दिया', 'diya', 'जमा', 'jama', 'paid', 'pays', 'gave', 'चुका', 'chuka', 'चुकाए', 'चुकाया', 'लौटा', 'लौटाए', 'lautaye']));
const NAME_EDGE = N(['for', 'of', 'to', 'from', 'ka', 'ki', 'ke', 'का', 'की', 'के', 'in', 'me', 'mein', 'में', 'account', 's', 'has', 'also', 'just', 'aaj', 'आज', 'today', 'bhi', 'भी',
  'ab', 'अब', 'now', 'still', 'पूरा', 'pura', 'poora', 'पूरे', 'pure', 'full', 'तो', 'aur', 'और', 'and',
  // "ye sab sharma ji ke khate me": "this all" is the bill, not part of Sharma ji's name.
  'ye', 'ये', 'yeh', 'यह', 'sab', 'सब', 'saara', 'सारा', 'isko', 'इसको', 'iska', 'इसका']);

export function customerName(line: Line): string | null {
  const raw = rawCustomerName(line);
  const kept = raw ? cleanName(raw.split(' ').filter(Boolean)) : [];
  return kept.length ? kept.join(' ') : null;
}
function rawCustomerName(line: Line): string | null {
  const t = line.tokens;
  const naam = line.indexOf(N(['नाम', 'naam']));
  if (naam > 1 && W.nameEnd.includes(t[naam - 1])) return t.slice(0, naam - 1).join(' ');
  const does = t.indexOf('does');
  const owe = line.indexOf(N(['owe', 'owes']));
  if (does >= 0 && owe > does + 1) return t.slice(does + 1, owe).join(' ');
  const on = t.indexOf('on');
  const acc = t.indexOf('account');
  if (on >= 0 && acc > on + 1) return t.slice(on + 1, acc).filter((x) => x !== 's').join(' ');
  const hi = personBefore(line, W.nameEnd);
  if (hi) return hi;
  const en = personBefore(line, W.enNameEnd);
  if (en) return en;
  const u = line.indexOf(N(['udhaar', 'udhar', 'उधार']));
  // "सुनीता दीदी को उधार": the person before को, when credit comes right after.
  const ko = line.indexOf(N(['को', 'ko']));
  if (ko > 0 && ko <= 3 && u === ko + 1) return t.slice(0, ko).join(' ');
  // "udhaar ramesh" names him; "udhaar mein likh do" names no one.
  const after = u >= 0 ? t.slice(u + 1).filter((x) => !NOT_A_PERSON.includes(x)) : [];
  return after.length ? after.join(' ') : null;
}

/** Number words in a code become digits: "डी एक सौ" is D 100. */
function spokenDigits(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length;) {
    const n = /^\d+$/.test(tokens[i]) ? null : readNumber(tokens, i);
    if (n && Number.isInteger(n.value)) { out.push(String(n.value)); i += n.len; } else { out.push(tokens[i]); i++; }
  }
  return out;
}
function batchLetters(raw: string): string {
  if (!/[\u0900-\u097f]/.test(raw)) return raw;
  let out = '';
  let i = 0;
  while (i < raw.length) {
    if (/[0-9a-z]/i.test(raw[i])) { out += raw[i]; i++; continue; }
    const hit = LETTERS.find(([h]) => raw.startsWith(h, i));
    if (!hit) return raw; // not letter names after all: keep what was said
    out += hit[1];
    i += hit[0].length;
  }
  return out;
}

const NEXT_YEAR = N(['अगले साल', 'agle saal', 'agle sal', 'next year']);
const THIS_YEAR = N(['इस साल', 'is saal', 'is sal', 'this year']);
export function parseExpiry(said: string[]): string | null {
  // "3.28" is March 2028.
  const tokens = said.flatMap((t) => (/^\d+\.\d+$/.test(t) ? t.split('.') : [t]));
  let month: number | null = null;
  let year: number | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (month === null && MONTHS[t]) { month = MONTHS[t]; continue; }
    const r = readNumber(tokens, i);
    if (!r) continue;
    if (month === null && r.value >= 1 && r.value <= 12 && r.len === 1) { month = r.value; continue; }
    // "twenty twenty eight": a year said as two numbers.
    const next = r.value === 20 ? readNumber(tokens, i + r.len) : null;
    if (next && next.value >= 10 && next.value < 100) { year = 2000 + next.value; if (month !== null) break; i += r.len + next.len - 1; continue; }
    year = r.value;
    if (month !== null) break;
    // "2027 अगस्त": the year came first; keep looking for the month.
    i += r.len - 1;
  }
  // "अगले साल मार्च", "march this year": the year said in words.
  if (month !== null && year === null) {
    const words = ` ${tokens.join(' ')} `;
    const said = (ps: string[]) => ps.some((p) => words.includes(` ${p} `));
    if (said(NEXT_YEAR)) year = new Date().getFullYear() + 1;
    else if (said(THIS_YEAR)) year = new Date().getFullYear();
  }
  if (month === null || year === null) return null;
  if (year < 100) year += 2000;
  return `${year}-${String(month).padStart(2, '0')}`;
}

const PAST_TALK = N(['pichhli baar', 'pichli baar', 'पिछली बार', 'last time', 'pehle bhi', 'पहले भी', 'li thi', 'ली थी', 'liya tha', 'लिया था', 'le gaye the', 'ले गए थे', 'le gayi thi', 'ले गई थी', 'khayi thi', 'खाई थी', 'khaya tha', 'खाया था']);
const GIVE_NOW = N(['de do', 'दे दो', 'dedo', 'dena', 'देना', 'de dijiye', 'दे दीजिए', 'chahiye', 'चाहिए', 'add', 'जोड़', 'jod', 'daal', 'डाल', 'likh', 'लिख', 'bill', 'बिल']);
// "sharma ji ko bol do ki dolo 650 aa gayi hai": a message to pass on to someone, not a change to the shop's books.
export const RELAY = N(['bol do ki', 'bol dena ki', 'bata do ki', 'bata dena ki', 'keh do ki', 'kah do ki', 'बोल दो कि', 'बोल देना कि', 'बता दो कि', 'बता देना कि', 'कह दो कि', 'phone karke bata', 'फोन करके बता', 'call karke bata', 'message kar do', 'msg kar do', 'tell him', 'tell her', 'let him know', 'let her know']);
/** "sharma ji ko bol do ki dolo aa gayi": a message for someone else. "mujhe bata do ki dolo kitni hai" asks me. */
const TO_ME = N(['mujhe', 'मुझे', 'humko', 'hamein', 'hume', 'हमें', 'humein', 'me', 'mere ko', 'मेरे को']);
export function relayed(line: Line): boolean {
  if (!line.has(RELAY)) return false;
  const at = line.indexOf(N(['bol', 'bata', 'keh', 'kah', 'बोल', 'बता', 'कह', 'phone', 'फोन', 'call', 'message', 'msg', 'tell', 'let']));
  if (at < 0) return false;
  const before = new Line(line.tokens.slice(0, at).join(' '));
  return before.has(N(['ko', 'को'])) && !before.has(TO_ME) || line.has(N(['phone karke bata', 'message kar do', 'tell him', 'tell her']));
}
const SUPPLIER_WORD = new Set(N(['supplier', 'सप्लायर', 'distributor', 'डिस्ट्रीब्यूटर', 'agency', 'एजेंसी']));
const SUPPLIER_STOP = new Set(N(['ka', 'ki', 'ke', 'का', 'की', 'के', 'stock', 'स्टॉक', 'maal', 'माल', 'aaya', 'aaye', 'आया', 'आए', 'batch', 'बैच', 'exp', 'expiry', 'एक्सपायरी']));
const BATCH_WORD = new Set(N(['number', 'no', 'num', 'नंबर', 'नम्बर', 'हैं', 'है', 'hai', 'hain']));
function stockIn(line: Line, meds: Medicine[], suppliers: { name: string }[] = []): Intent {
  const t = line.tokens;
  // "... supplier mehta pharma": the supplier said by its label, like batch and expiry.
  const supAt = t.findIndex((x, k) => SUPPLIER_WORD.has(x) && k < t.length - 1);
  const markers = [line.indexOf(W.batch), line.indexOf(W.expiry), line.indexOf(W.mrp), supAt].filter((i) => i >= 0).sort((a, b) => a - b);
  // "batch AZ7781 expiry 03/28 ke 10 patte aaye": a batch or an expiry ends where the quantity ("ke 10 patte") or the
  // arrival ("aaye") starts, not only at the next label.
  const qtyAt = t.map((x, k) => (k > 0 && unitOf(x) && readNumber([t[k - 1]], 0) ? (W.numFiller.includes(t[k - 2] ?? '') ? k - 2 : k - 1) : -1)).filter((k) => k >= 0);
  const arrivedAt = t.map((x, k) => (W.arrived.includes(x) ? k : -1)).filter((k) => k >= 0);
  const segEnd = (start: number) => Math.min(markers.find((x) => x > start) ?? t.length, qtyAt.find((x) => x > start + 1) ?? t.length, arrivedAt.find((x) => x > start + 1) ?? t.length);
  const mask = new Set<number>();
  const segment = (list: string[]) => {
    const i = line.indexOf(list);
    if (i < 0) return null;
    const end = segEnd(i);
    for (let k = i; k < end; k++) mask.add(k);
    return t.slice(i + 1, end);
  };
  const batchTokens = segment(W.batch);
  const expiryTokens = segment(W.expiry);
  const mrpTokens = segment(W.mrp);
  let supplierName: string | null = null;
  const fromEn = t.indexOf('from');
  const fromHi = line.indexOf(N(['से', 'se']));
  if (fromEn >= 0) {
    const stops = new Set([...markers, ...t.map((x, i) => (W.arrived.includes(x) ? i : -1)).filter((i) => i > fromEn)]);
    let end = fromEn + 1;
    while (end < t.length && !stops.has(end)) end++;
    supplierName = t.slice(fromEn + 1, end).join(' ') || null;
    for (let k = fromEn; k < end; k++) mask.add(k);
  } else if (fromHi > 0) {
    // "डोलो के 20 पत्ते आए आस्था से": the supplier can come after "आए" too. Its name is the words right before से,
    // back to a number, a unit, a label or the arrival ("... exp 08 2027 sharma agencies se").
    let from = fromHi;
    while (from > 0 && !markers.includes(from - 1) && !readNumber([t[from - 1]], 0) && !unitOf(t[from - 1]) && !W.arrived.includes(t[from - 1]) && !SUPPLIER_STOP.has(t[from - 1])) from--;
    supplierName = t.slice(from, fromHi).filter((x) => !W.arrivedAux.includes(x)).join(' ') || null;
    for (let k = from; k <= fromHi; k++) mask.add(k);
  } else if (supAt >= 0) {
    const end = segEnd(supAt);
    supplierName = t.slice(supAt + 1, end).join(' ') || null;
    for (let k = supAt; k < end; k++) mask.add(k);
  }
  // "lakshmi traders ka maal aaya ...": a supplier on the shop's list, named anywhere in the line.
  if (!supplierName) {
    for (const sup of suppliers) {
      const words = normalize(sup.name).split(' ');
      const at = t.findIndex((x) => wordScore(x, words[0]) >= 0.9);
      if (at < 0) continue;
      let end = at + 1;
      while (end < t.length && end - at < words.length && wordScore(t[end], words[end - at]) >= 0.8) end++;
      supplierName = sup.name;
      for (let k = at; k < end; k++) mask.add(k);
      break;
    }
  }
  const visible = t.map((x, i) => (mask.has(i) ? '·' : x));
  const match = findMedicine(visible, meds);
  let medicine = match.status === 'one' ? match.medicine : null;
  const skip = new Set([...mask, ...(match.status === 'one' ? match.used : [])]);
  // The quantity is the number with a unit ("5 पत्ते"); a bare number before it is the strength said
  // ("Allegra 180 के 5 पत्ते"), part of the name. A strength the shop's medicine does not have is another medicine.
  const numbers: NonNullable<ReturnType<typeof firstNumber>>[] = [];
  for (const seen = new Set(skip); ;) {
    const n = firstNumber(line, seen);
    if (!n) break;
    numbers.push(n);
    for (let k = n.at; k < n.end; k++) seen.add(k);
  }
  // "दो डब्बे, हर डब्बे में 10 पत्ते", "ek box aaya, 20 patte wala": boxes times what one box holds.
  const isBox = (n: NonNullable<ReturnType<typeof firstNumber>>) => BOX.includes(line.tokens[n.end - 1]);
  const boxes = numbers.find(isBox);
  // Only when the line says it is per box ("har dabbe mein", "20 patte wala"): "2 dabba aur 5 patte" is two lots.
  const PER_BOX = N(['har', 'हर', 'each', 'per', 'wala', 'wale', 'वाला', 'वाले', 'mein', 'में', 'me', 'of']);
  const perBox = boxes && line.has(PER_BOX) && !line.has(N(['aur', 'और', 'and', 'plus'])) ? numbers.find((n) => n !== boxes && n.unit && !isBox(n)) : undefined;
  const said = boxes && perBox ? { ...perBox, value: boxes.value * perBox.value } : numbers.find((n) => n.unit) ?? numbers[0] ?? null;
  // "2 डिब्बे" alone: how many strips is asked in the next step.
  const qty = said && !perBox && BOX.includes(line.tokens[said.end - 1]) && medicine?.unit === 'strip' ? null : said;
  // The bare number nearest the quantity is the strength: "2 लोग 650 के 20 पत्ते" (a misheard "Dolo 650") is 650, not 2.
  const strength = said?.unit ? numbers.filter((n) => !n.unit && n.at < said.at).pop() ?? null : null;
  const own = medicine ? (medicine.name.match(/\d+/g) ?? []).map(Number) : [];
  if (medicine && strength && own.length && !own.includes(strength.value)) medicine = null;
  const nameWords = visible.filter((x, i) => x !== '·' && !(said && i >= said.at && i < said.end) && !W.arrived.includes(x) && !W.numFiller.includes(x) && !W.stockNoise.includes(x) && !W.arrivedAux.includes(x) && !W.filler.includes(x) && !DAY_SAID.includes(x) && !unitOf(x) && !readNumber([x], 0));
  if (strength) nameWords.push(String(strength.value));
  const intent: Extract<Intent, { type: 'stockin' }> = {
    type: 'stockin',
    medicine,
    spokenName: medicine ? null : nameWords.join(' ') || null,
    qty: qty?.value ?? null,
    unit: qty?.unit ?? null,
    supplierName,
    // "batch number CP 1190": the word "number" is not part of the code.
    batchNo: batchTokens && batchTokens.filter((x) => !BATCH_WORD.has(x)).length ? batchLetters(spokenDigits(batchTokens.filter((x) => !BATCH_WORD.has(x))).join('')).toUpperCase() : null,
    // "अप्रैल 2027 एक्सपायरी": the word can come after the date; a month name with a year anywhere also counts.
    expiry: (expiryTokens ? parseExpiry(expiryTokens) : null) ?? (t.some((x) => MONTHS[x]) ? parseExpiry(t.filter((_, i) => !(said && i >= said.at && i < said.end) && !(match.status === 'one' && match.used.has(i)))) : null),
    mrp: mrpTokens ? readNumber(mrpTokens, 0)?.value ?? null : null,
  };
  // "ग्लाइकोमेट के 10 पत्ते आए" with Glycomet 500, GP 1 and GP 2 on the list: which one is asked, never a new medicine.
  if (match.status === 'ambiguous' && !strength) return { type: 'ambiguous', candidates: match.candidates, then: { ...intent, medicine: match.candidates[0], spokenName: null }, salt: match.salt };
  return intent;
}

// Words that may go with a yes and say nothing else. No names of things ("bill", "stock", "order", "list"): said to
// another question those are another request. The question's own words are allowed beside these (see yesNo).
const JUST_YES = new Set([...W.yes, ...W.send, ...W.filler, ...N(['कर', 'करो', 'करें', 'करिए', 'दो', 'दे', 'दें', 'दीजिए', 'do', 'de', 'karo', 'kar', 'kardo', 'save', 'सेव',
  'go', 'ahead', 'please', 'डाल', 'डालो', 'daal', 'dalo', 'लिख', 'लिखो', 'likh', 'likho', 'ले', 'लो', 'le', 'lo', 'जोड़', 'जोड़ो', 'jod', 'jodo', 'add', 'ऐड',
  'हो', 'ho', 'अच्छा', 'accha', 'achha', 'acha', 'चलो', 'chalo', 'बढ़िया', 'badhiya', 'fine', 'good', 'great', 'perfect', 'में', 'mein', 'me',
  // "हाँ वही", "हाँ यही": the yes points at what was just asked. A yes-word must still be said.
  'वही', 'यही', 'wahi', 'vahi', 'yahi', 'bilkul', 'बिल्कुल', 'बिलकुल', 'that', 'this', 'one', 'exactly', 'right',
  'yup', 'yep', 'of', 'course', 'ना', 'na', 'हांजी', 'haanji', 'जी', 'ji', 'हैं', 'hain', 'है', 'hai', 'रद्द', 'radd', 'cancel', 'कैंसल',
  'सर', 'confirm', 'confirmed', 'right', 'yes', 'sure', 'the', 'thats', 's', 'that', 'its', 'all', 'बिलकुल', 'please',
  'बिल', 'bill', 'बना', 'बनाओ', 'bana', 'banao', 'बस', 'bas', 'इतना', 'itna', 'ही', 'hi', 'फिर', 'phir', 'भी', 'bhi', 'to', 'तो'])].flatMap((w) => w.split(' ')));
/** A yes that was meant: not "done" or "sent" overheard, which only answer a question about sending. */
const YES_STRAY = N(['done', 'हो गया', 'ho gaya', 'bhej di', 'भेज दी', 'bhej diya', 'भेज दिया', 'sent']);
/** "दे दो", "डाल दो", "जोड़ दो" give or add something: a yes only where the question asks to (see ownVerb). "save" only
 * where the question is about saving. "करो" with "बस" or "फिर" is "stop" or "later". */
const YES_GIVE = N(['दे दो', 'de do', 'डाल दो', 'daal do', 'dal do', 'जोड़ दो', 'jod do']);
const YES_SAVE = N(['सेव', 'save']);
const YES_DO = N(['करो', 'karo', 'kar do', 'कर दो']);
const STOP_LATER = N(['bas', 'बस', 'phir', 'फिर', 'baad', 'बाद', 'ruko', 'रुको']);
const YES_MEANT = W.yes.filter((w) => !YES_STRAY.includes(w) && !YES_GIVE.includes(w) && !YES_SAVE.includes(w));
/** Questions that take something back or wipe it: "शून्य कर दूं?", "वापस ले लूं?", "बिल रद्द कर दूं?". */
const REVERTS = N(['शून्य', 'zero', 'वापस', 'undo', 'हटा', 'remove', 'रद्द', 'cancel']);
/** There, "it is fine", "keep it", "save it" speak for how things are now: never a yes to changing them. */
const KEEPS = N(['sahi', 'सही', 'theek', 'ठीक', 'right', 'correct', 'save', 'सेव', 'rakho', 'रखो', 'rakh', 'रख', 'rehne', 'रहने', 'fine', 'good', 'great', 'perfect', 'accha', 'achha', 'अच्छा', 'bas', 'बस']);
const SEND_Q = N(['भेज', 'bhej', 'send', 'whatsapp', 'व्हाट्सएप']);
const GIVE_Q = N(['दे', 'डाल', 'जोड़', 'जोड']);
const LAUGH = N(['ha', 'हा']);
function yesNo(line: Line, ctx: ParseCtx, words?: string[]): Intent | null {
  if (line.size > 7) return null;
  // "हाँ डोलो वाला बिल सेव करो": a yes to saving may name what is on the bill; any other line with a medicine is not a yes.
  const med = findMedicine(line.tokens, ctx.meds);
  const saving = line.has(W.yes) && line.has(N(['सेव', 'save']));
  if (med.status !== 'none' && !saving) return null;
  if (line.size > 5 && !saving) return null;
  const medWords = med.status === 'none' ? [] : [...med.used].map((k) => line.tokens[k]);
  // "हाँ सेव कर दो ना": a ना at the end of a yes asks, it does not refuse.
  const tailNa = line.tokens.length > 1 && ['ना', 'na'].map(normalize).includes(line.tokens.at(-1)!) && line.has(W.yes);
  const body = tailNa ? new Line(line.tokens.slice(0, -1).join(' ')) : line;
  if (body.has(W.no)) return { type: 'no' };
  const asked = words ?? [];
  // The question's own words said back are part of the yes ("हाँ उधार लिख दो" to "₹300 उधार लिख दूं?", "bill save karo" to
  // "बिल सेव कर दूं?"), in either script. Never a number: "6 ही ठीक है" says something else.
  // "yes that one": the "one" points, it is no number.
  const number = (t: string, i: number) => !(t === 'one' && ['that', 'this'].includes(body.tokens[i - 1] ?? '')) && (/\d/.test(t) || (!verbDo(body, i) && !['do', normalize('दो')].includes(t) && !!readNumber([t], 0)));
  // "bill" beside "save" only where the question is about the bill: "save the bill" is not a yes to a credit entry.
  const aboutBill = asked.some((w) => W.bill.includes(w));
  // The same word in the other script ("bill" for "बिल", "udhaar" for "उधार"): a Roman word close to one of the question's.
  const echo = (t: string) => medWords.includes(t) || asked.includes(t) || (/^[a-z]{3,}$/.test(t) && asked.some((w) => w.length >= 3 && wordScore(t, w) >= 0.8)) || (saving && aboutBill && W.bill.includes(t));
  // "हा हा हा" is laughter.
  const laughs = body.tokens.filter((t) => LAUGH.includes(t)).length >= 2;
  // A question whose words are not known is taken as any question (sending included).
  const sending = !words || asked.some((w) => SEND_Q.some((p) => w.startsWith(p)));
  // "डाल दो" or "जोड़ दो" to "वो दे दूं?": any give-word answers a question that offers to give or add.
  // Not a question that also says what "no" does ("नहीं कहें तो इसी बिल में जुड़ेगी"), and never one that takes back.
  const giving = asked.some((w) => GIVE_Q.some((p) => w.startsWith(p))) && !asked.some((w) => W.no.includes(w)) && !asked.some((w) => REVERTS.includes(w));
  const reverting = asked.some((w) => REVERTS.includes(w));
  // "लिख दो" to "उधार लिख दूं?": the question's own verb with "do" is a yes.
  const ownVerb = !asked.some((w) => W.no.includes(w)) && body.tokens.some((t, i) => verbDo(body, i + 1) && asked.some((w) => w === t || (/^[a-z]{3,}$/.test(t) && wordScore(t, w) >= 0.8)));
  const savingAsked = asked.some((w) => YES_SAVE.includes(w));
  // The yes-words said, leaving out a "करो" that only goes with "बस" or "फिर".
  // A yes-word the question itself does not have: "सही है" to "...? सही है?" or "save the bill" to "Save the bill?" may
  // be the app heard back. "हाँ सही है", "yes save it" have one of their own. A question whose words are not known
  // is taken as any question.
  const plainYes = (body.has(YES_MEANT.filter((w) => !(YES_DO.includes(w) && body.has(STOP_LATER)))) || (savingAsked && body.has(YES_SAVE)) || (giving && body.has(YES_GIVE)))
    && !(words && body.tokens.every((t) => asked.includes(t)));
  const meant = reverting ? (plainYes || ownVerb) && !body.has(KEEPS) : plainYes || ownVerb || (sending && (body.has(W.send) || body.has(YES_STRAY)));
  // Only a yes and nothing more is a yes: "हाँ UPI से", "हाँ 600", "हाँ रुको", "yes but 400", "bill de do" say something
  // else, and run as what they say (or the question is asked again). Saving on half of a sentence saves the wrong thing.
  if (meant && !laughs && body.tokens.every((t, i) => !number(t, i) && (JUST_YES.has(t) || echo(t)))) return { type: 'yes' };
  // "जी" on its own answers a question with yes.
  if (line.tokens.length === 1 && (line.tokens[0] === normalize('जी') || line.tokens[0] === 'ji')) return { type: 'yes' };
  if (line.has(W.yes) || line.has(W.send)) return null;
  // A bare "रद्द / cancel" backs out of the question; "हाँ रद्द करो" stays a yes (checked above).
  if (line.has(W.cancel)) return { type: 'no' };
  return null;
}

// "कितना", not "बाकी": "बाकी नकद" (the rest in cash) settles the bill.
const HOW_MUCH = N(['कितना', 'kitna', 'कितने', 'kitne', 'कितनी', 'kitni', 'how much', 'how many']);
function payment(given: Line): Intent | null {
  // "cash नहीं, UPI": a way of paying followed by "no" is not it. "उधार नहीं" alone is no way of paying.
  const refused = (i: number) => W.no.includes(given.tokens[i + 1] ?? '');
  const methods = [...W.cashW, ...W.upiW, ...W.account];
  const line = new Line(given.tokens.filter((t, i) => !(methods.includes(t) && refused(i)) && !W.no.includes(t)).join(' '));
  if (given.tokens.some((t, i) => methods.includes(t) && refused(i)) && !line.tokens.some((t) => methods.includes(t))) return null;
  // "आज कितना cash आया" asks; "रमेश ने उधार चुका दिया" is money that came in. Neither settles the open bill.
  if (line.has(HOW_MUCH)) return line.has(W.cashW) || line.has(W.upiW) ? { type: 'ask.sales', period: 'today' } : null;
  if (line.has(W.account) && line.has(W.paid) && !line.has(W.payLater)) return null;
  // "सौ कैश दिया बाकी फोन पे से", "आधा कैश, आधा खाते में": two ways at once. A bill is saved one way: which is asked.
  if ([W.cashW, W.upiW, [...W.account, ...W.laterPay]].filter((ws) => line.has(ws)).length >= 2) return { type: 'chat', kind: 'splitPay' };
  if (line.has(W.cashW)) return { type: 'bill.pay', payment: 'cash', customerName: null };
  if (line.has(W.upiW)) return { type: 'bill.pay', payment: 'upi', customerName: null };
  if (line.has(W.account) || line.has(W.laterPay)) {
    const who = customerName(line);
    // "सब का उधार बताओ": everyone's credit, asked. "सब" is never a customer the bill goes on.
    if (who && who.split(' ').every((w) => ALL_SHOP.includes(w) || NOT_A_NAME.has(w))) return { type: 'ask.udhaarAll' };
    return { type: 'bill.pay', payment: 'udhaar', customerName: who };
  }
  return null;
}

const QTY_ONLY = new Set(N(['bas', 'बस', 'sirf', 'सिर्फ', 'hi', 'ही', 'only', 'just', 'kar', 'कर', 'do', 'दो', 'de', 'दे', 'mangwa', 'मंगवा', 'lo', 'लो', 'chahiye', 'चाहिए', 'haan', 'हाँ', 'हां',
  'ke', 'के', 'ka', 'का', 'ki', 'की', 'please', 'ji', 'जी', 'abhi', 'अभी', 'daal', 'डाल', 'likh', 'लिख', 'karo', 'करो', 'dena', 'देना', 'of', 'the',
  'aaye', 'आए', 'aaya', 'आया', 'aayi', 'आई', 'aai', 'mile', 'मिले', 'came', 'arrived', 'aa', 'आ', 'gaye', 'गए', 'gaya', 'गया', 'hain', 'हैं', 'hai', 'है',
  'make', 'it', 'put', 'get', 'give', 'add', 'order', 'ऑर्डर', 'karo', 'lena', 'लेना', 'is', 'fine', 'ok', 'okay', 'yes', 'them', 'around', 'about', 'lagbhag', 'लगभग', 'we', 'got', 'need', 'want',
  'theek', 'ठीक', 'sahi', 'सही', 'chalega', 'चलेगा', 'kar', 'कर', 'to', 'तो',
  // "बीस आए थे", "दस ही थे": the answer said in the past.
  'था', 'थे', 'थी', 'tha', 'thi', 'thay']));
// Words no person is called: with one of these the line is a sentence, not a name.
const NOT_IN_NAME = new Set(N(['ne', 'ने', 'diye', 'दिए', 'diya', 'दिया', 'likho', 'लिखो', 'udhaar', 'उधार', 'jama', 'जमा', 'balance', 'बैलेंस', 'kitna', 'कितना', 'phone', 'फोन', 'please', 'next', 'slide',
  'pata', 'पता', 'nahi', 'नहीं', 'mujhe', 'मुझे', 'sirf', 'सिर्फ', 'card', 'credit', 'karo', 'करो', 'the', 'is', 'are', 'you', 'can', 'see', 'this', 'that', 'thank']));
function answer(line: Line, p: Pending, ctx: ParseCtx): Intent {
  const unclear: Intent = { type: 'unclear', guesses: [] };
  // "रहने दो शेलकैल नहीं चाहिए" under the chips of a bill: about that medicine, read as a line of its own.
  if (p.kind === 'pick' && line.has(W.cancel) && line.size > 2 && findMedicine(line.tokens, ctx.meds).status !== 'none') return unclear;
  if (p.kind !== 'yesno' && line.has(W.cancel)) return { type: 'no' };
  switch (p.kind) {
    case 'yesno':
      return yesNo(line, ctx, p.words) ?? unclear;
    case 'choose': {
      if (line.size <= 2 && line.has(W.no)) return { type: 'no' };
      const byVariant = p.candidates.filter((m) => m.variant.some((v) => line.tokens.includes(normalize(v))));
      if (byVariant.length === 1) return { type: 'chose', medicine: byVariant[0] };
      const at = ordinal(line, p.candidates.length);
      if (at !== null) return { type: 'chose', medicine: p.candidates[at] };
      const r = findMedicine(line.tokens, p.candidates);
      if (r.status === 'one') return { type: 'chose', medicine: r.medicine };
      // "एडवान्स", "ऐडवांस वाला": a word that tells the options apart, heard a little differently.
      const own = p.candidates.map((m) => new Set(m.variant.flatMap((v) => normalize(v).split(' '))));
      const shared = (w: string) => own.every((s) => s.has(w));
      const close = p.candidates.filter((_, k) => [...own[k]].some((w) => !shared(w) && !/^\d+$/.test(w) && line.tokens.some((t) => wordScore(t, w) >= 0.75)));
      return close.length === 1 ? { type: 'chose', medicine: close[0] } : unclear;
    }
    case 'qty': {
      // Only a quantity answers "how many?": one number, its unit and a few small words. A line that says more
      // ("gupta ji ka 20 udhaar", "ek minute", "pan 40") is another line, and its number is not this quantity.
      // The medicine asked about may be named again with its strength ("डोलो 650 के 20 पत्ते आए").
      const own = findMedicine(line.tokens, [p.medicine]);
      const named = own.status === 'none' ? new Set<number>() : own.used;
      const rest = new Line(line.tokens.filter((_, i) => !named.has(i)).join(' '));
      const n = firstNumber(rest);
      const bare = numbersSaid(rest.tokens.join(' ')).length === 1 && rest.tokens.every((t, i) => !!readNumber([t], 0) || !!unitOf(t) || verbDo(rest, i) || QTY_ONLY.has(t));
      return n && bare ? { type: 'qty', qty: n.value, unit: n.unit ?? defaultUnit(p.medicine) } : unclear;
    }
    case 'kind': {
      const m = p.medicine;
      if (line.has(W.out)) return { type: 'stockout', medicine: m, sure: true };
      if (line.hasPrefix(W.orderPrefix) || line.has(W.orderW)) return { type: 'order.add', medicine: m, qty: firstNumber(line)?.value ?? null };
      if (line.has(W.missed)) return { type: 'demand', medicine: m, sure: true };
      if (line.has(W.sell)) return { type: 'bill.add', items: [{ medicine: m, qty: 1, unit: defaultUnit(m), sure: true }] };
      return unclear;
    }
    case 'reply':
      if (line.has(W.no) || line.has(N(['not available', 'unavailable']))) return { type: 'reply', inStock: false };
      if (line.has(W.yes) || line.has(N(['है', 'hai', 'available', 'मिलेगा', 'milega']))) return { type: 'reply', inStock: true };
      return unclear;
    case 'name': {
      if (line.has(N(['no name', 'without name', 'bina naam', 'बिना नाम', 'कोई नाम नहीं', 'walk in']))) return { type: 'name', name: 'no name' };
      if (line.size <= 2 && line.has(W.no)) return { type: 'no' };
      // "हाँ" or "ok" is not anyone's name: ask again.
      if (line.size <= 2 && line.has(W.yes)) return unclear;
      // "उधार में", "दोनों", "के नाम पर बनाओ": payment and command words are nobody's name.
      const kept = cleanName(line.tokens);
      // A person's name is a few words with no number in it; "gupta ji ne 100 diye", "next slide please", "बजाइए" are sentences.
      if (p.person && (line.tokens.some((t) => /\d/.test(t) || (!!readNumber([t], 0) && !['do', normalize('दो')].includes(t))) || kept.length > 3 || kept.some((t) => NOT_IN_NAME.has(t) || /(इए|iye)$/.test(t)))) return unclear;
      const name = kept.length ? normalize(kept.join(' ')) : '';
      return name ? { type: 'name', name } : unclear;
    }
    case 'payment':
      return payment(line) ?? unclear;
    case 'pick': {
      // "आखिरी वाला हटाओ", "कितना UPI आया": a command or a question, not a tap on a chip.
      if (line.has(W.remove) || line.has(W.howMuch)) return unclear;
      // "order book में मत डालो", "पहला नहीं दूसरा", "order book क्यों": a "no", a "not" or a "why" beside an option's
      // words does not pick it. Only "not both, just the bill" does, and byLabel reads that.
      const refuses = refusesPick(line);
      const at = refuses ? null : ordinal(line, p.labels.length);
      if (at !== null) return { type: 'pick', index: at, ordinal: true };
      // "save the bill" names the bill but asks to save it: not the "add to the bill" option.
      const saves = line.has(N(['save', 'सेव'])) && !p.labels.some((l) => /save|सेव/i.test(l));
      const by = saves ? null : byLabel(line, p.labels, refuses);
      return by === null ? unclear : { type: 'pick', index: by, ordinal: false };
    }
  }
}

/**
 * A position among n options: "पहला", "second one", "तीसरा वाला", "आखिरी", "option 2", "नंबर दो".
 * A bare number counts only when the line is that number and option words, so "दो पत्ते डोलो" is not "option 2".
 */
/** Words that go with a choice and say nothing else: "अरे दूसरा वाला ही कर दो ना भाई", "mujhe doosra wala chahiye". */
const PLACE_FILLER = new Set(N(['arre', 'अरे', 'ही', 'hi', 'कर', 'kar', 'दो', 'do', 'दे', 'de', 'ना', 'na', 'भाई', 'bhai', 'भैया', 'bhaiya', 'जी', 'ji', 'please', 'हाँ', 'haan', 'तो', 'बस', 'bas',
  'mujhe', 'मुझे', 'chahiye', 'चाहिए', 'wahi', 'वही', 'sahi', 'सही', 'i', 'want', 'take', 'pick', 'lena', 'लेना', 'karna', 'करना', 'is', 'it',
  'देना', 'dena', 'give', 'think', 'me', 'दीजिए', 'dijiye', 'please']));
/** With a bare number these make it a place: "number 2", "option 2", "2 वाला". "दो" or "4" alone is a quantity. */
const NUMBER_PLACE = N(['वाला', 'वाली', 'वाले', 'wala', 'wali', 'option', 'ऑप्शन', 'नंबर', 'number']);
/** "one second", "just a second", "ek second": time, not the second option. */
const BEFORE_TIME = N(['one', 'a', 'ek', 'एक', 'just', 'me', 'wait', 'two', 'do']);
function ordinal(line: Line, n: number): number | null {
  const ok = (i: number) => (i >= 0 && i < n ? i : null);
  const second = [...W.second, ...N(['दूसरे', 'dusre', 'doosre'])];
  const words: [string[], number][] = [[W.first, 0], [second, 1], [W.third, 2], [W.fourth, 3]];
  const places = [...W.first, ...second, ...W.third, ...W.fourth, ...W.last];
  // A line that says anything else ("that last one was a mistake", "last slide", "second monitor") is not a choice.
  if (line.tokens.some((t) => !places.includes(t) && !OPTION_WORDS.includes(t) && !LABEL_FILLER.has(t) && !PLACE_FILLER.has(t) && !readNumber([t], 0))) return null;
  const named = (list: string[]) => line.tokens.some((t, i) => list.includes(t) && !/^\d+$/.test(t) && !readNumber([t], 0) && !BEFORE_TIME.includes(line.tokens[i - 1] ?? ''));
  for (const [list, i] of words) if (named(list)) return ok(i);
  if (line.tokens.some((t, i) => W.last.includes(t) && !BEFORE_TIME.includes(line.tokens[i - 1] ?? ''))) return ok(n - 1);
  const rest = line.tokens.filter((t) => !OPTION_WORDS.includes(t));
  if (rest.length === 1 && line.tokens.some((t) => NUMBER_PLACE.includes(t))) {
    const v = readNumber(rest, 0);
    if (v && v.len === 1 && Number.isInteger(v.value)) return ok(v.value - 1);
  }
  return null;
}

/** The option whose own words were said ("Meftal TX वाला"), when exactly one fits best. */
/** Small words that say nothing about which option: "में" in "उधार में" must not pick it for "धंधा कैसा हुआ … में". */
const LABEL_FILLER = new Set(N(['में', 'mein', 'me', 'का', 'की', 'के', 'ka', 'ki', 'ke', 'से', 'se', 'को', 'ko', 'है', 'hai', 'पर', 'par', 'and', 'the', 'to', 'in', 'of', 'by']));
const NO_PICK = N([...NEGATION, ...W.no, 'kyon', 'kyo', 'kyun', 'kyu', 'क्यों', 'क्यूँ', 'क्यूं', 'why', 'na', 'ना', 'nai', 'nhi', 'never', 'neither', 'incorrect', "isn't", 'alawa', 'अलावा']);
const ASKING_NA = N(['na', 'ना']);
const AFTER_VERB = N(['do', 'दो', 'karo', 'करो', 'dijiye', 'दीजिए', 'kijiye', 'कीजिए']);
/** Whether a line said to a set of options refuses or questions. "कर दो ना": a ना right after the verb only asks. */
export function refusesPick(line: Line): boolean {
  const kept = line.tokens.filter((w, i, all) => !(ASKING_NA.includes(w) && AFTER_VERB.includes(all[i - 1] ?? '')));
  return new Line(kept.join(' ')).has(NO_PICK);
}

function byLabel(line: Line, labels: string[], refuses = false): number | null {
  // "दोनों", "both to the order book and the bill": the Both option, though the line also names each.
  const both = labels.findIndex((l) => W.both.includes(normalize(l).split(' ')[0]));
  // "not both, just the bill": the Both option is out, the rest decides.
  const notBoth = both >= 0 && line.has(W.both) && line.has(W.no);
  if (refuses && !notBoth) return null;
  if (both >= 0 && line.has(W.both) && !notBoth) return both;
  const said = line.tokens.filter((t) => !OPTION_WORDS.includes(t) && !LABEL_FILLER.has(t));
  if (!said.length) return null;
  const scores = labels.map((l) => {
    const words = normalize(l).split(' ');
    return said.filter((t) => words.some((w) => t === w || (t.length >= 3 && w.length >= 3 && wordScore(t, w) >= 0.85))).length;
  });
  if (notBoth) scores[both] = 0;
  const top = Math.max(...scores);
  if (top === 0 || scores.filter((x) => x === top).length !== 1) return null;
  return scores.indexOf(top);
}

/** Words that write a thing down: "note कर लो", "लिख लो", "डाल दो". */
const NOTE_IT = N(['note', 'नोट', 'likh', 'लिख', 'likho', 'लिखो', 'likh lo', 'लिख लो', 'daal', 'डाल', 'dalo', 'डालो', 'write']);
const SELF = N(['मुझे', 'mujhe', 'मुझको', 'mujhko', 'हमें', 'hame', 'hamein', 'humein', 'हमको', 'hamko', 'me', 'us']);
/** Builds the intent for a line once the medicine match is known. */
const SEND_ORDER = N(['bhej', 'भेज', 'भेजो', 'भेजें', 'भेजिए', 'भेजना', 'भेजदो', 'bhejo', 'bhejen', 'bhejiye', 'bhejna', 'send']);
function withMedicine(line: Line, match: MedMatch, supplierSaid = false): Intent {
  const meds = namesAndPositions(match);
  const sure = match.status === 'one' ? match.score >= SURE : true;
  const each = (make: (m: Medicine) => Intent): Intent => (meds.length > 1 ? { type: 'many', intents: meds.map((x) => make(x.medicine)) } : make(meds[0].medicine));
  const out = line.has(W.out);
  // "distributor ko bol do becosules ke tees patte": what the supplier is told ("को") is an order. "supplier ne bheje",
  // "distributor wale bhaiya ko dolo do patte" are not.
  const order = line.hasPrefix(W.orderPrefix) || line.has(W.orderW) || supplierSaid || line.tokens.some((t, k) => SUPPLIER_WORD.has(t) && N(['को', 'ko']).includes(line.tokens[k + 1] ?? ''));
  // "we don't have it" is not told not to.
  const toldNot = new Line(line.tokens.join(' ').replace(/\b(don t|dont|do not) have\b/g, 'lack')).has(N(['मत', 'mat', "don't", 'dont', 'do not', 'never']));
  // "मंगवाने हैं क्या", "did we order", "kal mangwaye the", "return kiye": a question or the past, never an entry.
  const asks = /\?/.test(line.tokens.join(' ')) || line.has(N(['क्या', 'kya', 'did', 'did we', 'have we', 'was it', 'किसने', 'kisne']));
  const past = (line.has(N(['the', 'थे', 'tha', 'था', 'thi', 'थी'])) && line.has(N(['mangwaye', 'मंगवाए', 'mangwaya', 'मंगवाया', 'mangwayi', 'मंगवाई'])))
    || line.has(N(['ordered', 'order ho gaya', 'order ho gya', 'ऑर्डर हो गया']));
  // "order mat karo", "nahi mangwana", "don't order": an order refused.
  const orderRefused = line.has(N(['order nahi', 'order mat', 'ऑर्डर नहीं', 'ऑर्डर मत', 'nahi mangwa', 'mat mangwa', 'नहीं मंगवा', 'मत मंगवा', "don't order", 'dont order', 'do not order', 'never order']));
  const returned = line.has(N(['return', 'रिटर्न', 'returned', 'wapas kiye', 'वापस किए', 'lauta', 'लौटा', 'लौटाए', 'lautaye']));
  // "for example two strips dolo", "he said two strips dolo": talking about the app, not using it.
  const talking = line.has(N(['as you can see', 'for example', 'for instance', 'example', 'he said', 'she said', 'can i say', 'did not say', 'didnt say', "didn't say", 'let me show', 'i will show', 'नमूना', 'उदाहरण']));
  if (talking || (order && (asks || past || orderRefused || returned))) return { type: 'unclear', guesses: meds.map((x) => x.medicine) };

  // "pan 40 नहीं, pantocid 40 दो पत्ते": a correction. The second medicine is the sale.
  const no = line.indexOf(N(['नहीं', 'nahi', 'nahin', 'no']));
  if (meds.length === 2 && no > Math.max(...meds[0].pos) && no < Math.min(...meds[1].pos) && firstNumber(line, match.status === 'none' ? new Set() : match.used)) {
    const q = quantities(line, match)[1];
    return { type: 'bill.add', items: [{ medicine: meds[1].medicine, qty: q.qty ?? 1, unit: q.unit ?? defaultUnit(meds[1].medicine), sure }] };
  }
  // "एक पत्ता निकालो" (take one out for the customer) is a sale; "निकालो" with no quantity removes it from the bill.
  const nikalSale = line.has(N(['निकालो', 'nikalo', 'निकाल', 'nikal'])) && !line.has(N(['हटाओ', 'hatao', 'हटा', 'hata', 'remove', 'delete', 'बिल से', 'bill se', 'bill से', 'बिल se'])) && !!firstNumber(line, match.status === 'none' ? new Set() : match.used)?.unit;
  // "ऑर्डर से हटाओ", "remove from order", "order cancel karo": the order book, never the bill.
  // "मत हटाओ", "don't remove it": told not to, so nothing is taken off.
  if (!toldNot && line.has(W.orderW) && (line.has(W.remove) || line.has(W.cancel))) return each((m) => ({ type: 'order.remove', medicine: m }));
  if (!toldNot && line.has(W.remove) && !nikalSale) return each((m) => ({ type: 'bill.remove', medicine: m }));
  if (line.has(W.subst)) return each((m) => ({ type: 'ask.substitute', medicine: m }));
  // "Zincovit khatam hai, order me daal do, maang rahe the": missed, and the order the owner asked for is kept.
  if (out && order && line.has(ASKED) && !arrivalSaid(line)) {
    const q = quantities(line, match);
    return { type: 'many', intents: meds.flatMap((x, i) => [{ type: 'demand', medicine: x.medicine, sure } as Intent, { type: 'order.add', medicine: x.medicine, qty: q[i].qty } as Intent]) };
  }
  // "customer was asking for allegra but we ran out": someone asked and did not get it, a missed sale.
  if ((out || line.has(N(["didn't have", 'did not have', 'didnt have', 'had none', 'nahi thi', 'nahi tha', 'nahin thi', 'nahin tha', 'नहीं थी', 'नहीं था', 'नही थी', 'नही था']))) && line.has(ASKED) && !arrivalSaid(line)) {
    // "char patey shelcal laga do aur kisi ne omez maangi thi, nhi thi": the one said with a quantity is a sale.
    const said = quantities(line, match);
    if (meds.length > 1 && said.some((x) => x.qty !== null) && said.some((x) => x.qty === null)) return { type: 'many', intents: said.map((x) => (x.qty !== null ? { type: 'bill.add', items: [{ medicine: x.medicine, qty: x.qty, unit: x.unit ?? defaultUnit(x.medicine), sure }] } : { type: 'demand', medicine: x.medicine, sure }) as Intent) };
    return each((m) => ({ type: 'demand', medicine: m, sure }));
  }
  // "खत्म है, ग्राहक लौट गया": the customer went without it.
  if (line.has(N(['laut gaya', 'लौट गया', 'laut gayi', 'लौट गई', 'laut gaye', 'लौट गए', 'chala gaya', 'चला गया', 'chale gaye', 'चले गए', 'khali haath', 'खाली हाथ', 'went back', 'left without'])) && !toldNot) return each((m) => ({ type: 'demand', medicine: m, sure }));
  // "Crocin 650 stock out हो गई है, note कर लो, 3 पत्ते": out, with how many to get and a word to write it down, is
  // the stock-out and an order of that many. Stock that came in ("खत्म हो गया था, 10 पत्ते आए") is not.
  const countToGet = out && !order && line.has(NOTE_IT) && !arrivalSaid(line) && quantities(line, match).some((x) => x.qty !== null && !!x.unit);
  if (out && (order || countToGet)) {
    const q = quantities(line, match).map((x) => (x.orQty ? { ...x, qty: null } : x));
    return { type: 'many', intents: meds.flatMap((x, i) => [{ type: 'stockout', medicine: x.medicine, sure } as Intent, { type: 'order.add', medicine: x.medicine, qty: q[i].qty } as Intent]) };
  }
  // "सिर्फ क्रोसिन 650 का ऑर्डर भेजो": send that medicine's order to its supplier (no count said: nothing new is ordered).
  if (order && meds.length === 1 && line.has(SEND_ORDER) && quantities(line, match).every((x) => x.qty === null)) return { type: 'order.list', medicine: meds[0].medicine };
  if (order) {
    // The order book counts strips (or bottles): "10 गोली" is not 10 strips. Whole strips are kept; anything else is asked.
    // "do teen patte order karo": how many is asked, never guessed. Nor are "बीस डिब्बे" of a strip medicine: a box
    // holds strips, how many is asked.
    const q = quantities(line, match).map((x) => (x.orQty || (x.unit === 'piece' && x.medicine.unit === 'strip') ? { ...x, qty: null } : x)).map((x) => (x.unit === 'tablet' && x.medicine.unit === 'strip' && x.qty !== null ? { ...x, qty: x.qty % x.medicine.packSize === 0 ? x.qty / x.medicine.packSize : null } : x));
    if (q.some((x) => x.unit === 'tablet')) return meds.length > 1 ? { type: 'many', intents: q.map((x) => ({ type: 'order.add', medicine: x.medicine, qty: x.qty })) } : { type: 'order.add', medicine: meds[0].medicine, qty: q[0].qty };
    return meds.length > 1 ? { type: 'many', intents: q.map((x) => ({ type: 'order.add', medicine: x.medicine, qty: x.qty })) } : { type: 'order.add', medicine: meds[0].medicine, qty: q[0].orQty || (q[0].unit === 'piece' && q[0].medicine.unit === 'strip') ? null : q[0].qty ?? firstNumber(line, match.status === 'none' ? new Set() : match.used)?.value ?? null };
  }
  if (out && line.has(W.askTag)) return each((m) => ({ type: 'ask.stock', medicine: m }));
  if (out) return each((m) => ({ type: 'stockout', medicine: m, sure }));
  // "is dolo available" asks; "dolo not available" is a customer who did not get it (a missed sale).
  // "zincovit aayi kya": asking whether it came is a stock question, not a missed sale.
  if (askedIfArrived(line)) return each((m) => ({ type: 'ask.stock', medicine: m }));
  if (line.has(W.stockQ) && !line.has(N(['not available', 'unavailable', 'nahi available', 'available nahi', 'available नहीं']))) return each((m) => ({ type: 'ask.stock', medicine: m }));
  // "डोलो है?": only the name and "है" is asking whether it is there, never a sale of one strip. A sound-alike ("loser
  // hai") is not, nor a name after a lead-in ("accha loser hai", "loser hai tu" is talk): those stay a sale that is
  // asked about first.
  if (sure && heardWords === line.tokens.length && 'used' in match && line.tokens.length > match.used.size && line.tokens.every((w, i) => match.used.has(i) || HAI.has(w))) return each((m) => ({ type: 'ask.stock', medicine: m }));
  // A missed sale is said as one: "नहीं है", "नहीं मिला", "मांगा था", "miss". A bare "नहीं" is not one ("डोलो नहीं",
  // "डोलो नहीं देना", "नहीं बिकता"), nor a line told not to ("miss mat karo"), nor one about need ("ज़रूरत नहीं").
  // English "no zincovit" (we have none) is one too.
  const missedSaid = (line.has(MISSED_SAID) || (line.tokens[0] === 'no' && quantities(line, match).every((x) => x.qty === null))) && !toldNot && !line.has(NOT_MISSED);
  const q = quantities(line, match);
  if (missedSaid) {
    // "डोलो 2 पत्ते और ज़िंकोविट नहीं है": the one with a quantity is a sale, the other is missed.
    if (meds.length > 1 && q.some((x) => x.qty !== null) && q.some((x) => x.qty === null)) return { type: 'many', intents: q.map((x) => (x.qty !== null ? { type: 'bill.add', items: [{ medicine: x.medicine, qty: x.qty, unit: x.unit ?? defaultUnit(x.medicine), sure }] } : { type: 'demand', medicine: x.medicine, sure }) as Intent) };
    return each((m) => ({ type: 'demand', medicine: m, sure }));
  }
  // Advice questions, rules ("... मत देना"), chit-chat and the future name a medicine but are not a sale.
  // "मत", the future and "running short" hold even with a quantity ("कल दस पत्ते आएंगे").
  // Nor is a line that takes something back or calls it wrong ("डोलो गलत लिख दिया", "scrap the dolo").
  // ...and a "no" or a "not" that is not a corrected quantity ("dolo nahi", "nobody asked for dolo", "do not add").
  // "dolo 650 2 strips, no bag": a "no" after every medicine has its quantity is about something else.
  const lastMed = Math.max(...meds.flatMap((x) => x.pos));
  // "डोलो ना बे पत्ता" (Gujarati "of"): a ना right before a number is not a no.
  // "दीजिए ना", "de do na": a ना after the verb only asks.
  const of = (i: number) => N(['ना', 'na']).includes(line.tokens[i]) && (!!readNumber(line.tokens, i + 1) || i === line.size - 1 || [...AFTER_VERB, ...TAG_VERBS].includes(line.tokens[i - 1] ?? ''));
  const negAt = line.tokens.map((t, i) => ((NEGATION.includes(t) || W.no.includes(t)) && !of(i) ? i : -1)).filter((i) => i >= 0);
  const aside = negAt.length > 0 && q.every((x) => x.qty !== null) && negAt.every((i) => i > lastMed + 1);
  // "maang raha tha, hamare paas nahi he", "पूछ के लौट गए": someone asked and did not get it.
  if (line.has(LACK) && !line.has(N(['ki nahi', 'ya nahi', 'कि नहीं', 'या नहीं'])) && !toldNot && (line.has(ASKED) || line.has(ASKED_FOR)) && !line.has(NOT_MISSED) && !line.has(W.orderW)) return each((m) => ({ type: 'demand', medicine: m, sure }));
  // "kal dolo ki paanch goli dena": for tomorrow, not this bill ("कल" is no longer a not-arrived word: "कल आए थे" came).
  if (toldNot || (negAt.length > 0 && !aside) || line.has(TAKE_BACK_WORDS) || line.has(W.notArrived) || line.has(N(['कल', 'kal'])) || (line.has(NOT_SALE) && q.every((x) => x.qty === null))) return { type: 'unclear', guesses: meds.map((x) => x.medicine) };
  // "zero patte": nothing to bill.
  if (q.some((x) => x.qty !== null && x.qty <= 0) || line.has(N(['माइनस', 'minus'])) || line.tokens.some((t, i) => ZERO_WORDS.includes(t) && unitOf(line.tokens[i + 1]))) return { type: 'unclear', guesses: meds.map((x) => x.medicine) };
  return { type: 'bill.add', items: q.map((x) => ({ medicine: x.medicine, qty: x.qty ?? 1, unit: x.unit ?? defaultUnit(x.medicine), sure, ...(x.orQty ? { orQty: x.orQty } : {}) })) };
}

const TAG_VERBS = N(['दे', 'de', 'देना', 'dena', 'देंगे', 'denge', 'जोड़ो', 'jodo', 'डालो', 'daalo', 'dalo', 'लिखो', 'likho', 'दीजिए', 'dijiye']);
const ASKED_FOR = N(['maangi', 'मांगी', 'माँगी', 'maanga', 'मांगा', 'माँगा', 'mangi', 'manga', 'पूछ के', 'pooch ke', 'puchh ke', 'पूछा', 'poocha', 'pucha']);
const MISSED_SAID = [...W.missed.filter((w) => !N(['नहीं', 'nahi', 'nahin', 'asked', 'पूछ', 'पूछा']).includes(w)),
  // "पूछ के गए": asked and left without it. A bare "पूछ" is not one ("price पूछ रहा था").
  ...N(['पूछ के गए', 'पूछ कर गए', 'पूछ के गया', 'पूछ कर गया', 'पूछ के गई', 'पूछ कर गई', 'puch ke gaye', 'pooch ke gaye', 'puch ke gaya', 'pooch ke gaya', 'puchh ke gaye']),
  ...N(['nahin hai', 'nahi he', 'nai hai', 'nahi h', 'नही है', 'नहीं मिली', 'नही मिली', 'nahi mili', 'is not there', 'not there', 'we have no', 'have no', 'hai nahi', 'है नहीं', 'nahi hain', 'नहीं हैं'])];
/** The shop did not have it: "नहीं थी", "paas nahi he", "थी ही नहीं". */
export const LACK = N(['nahi he', 'nahi h', 'nhi h', 'nahi hai', 'nahin hai', 'nahin thi', 'nahi thi', 'nahi tha', 'nahin tha', 'paas nahi', 'पास नहीं', 'नहीं है', 'नहीं थी', 'नहीं था', 'नही है', 'थी ही नहीं', 'thi hi nahi', 'not available', "didn't have", 'did not have']);
const REFUSED = N(['नहीं चाहिए', 'नही चाहिए', 'nahi chahiye', 'nahin chahiye', 'nai chahiye', "don't want", 'not needed', 'no need']);
const NOT_MISSED = N(['ज़रूरत', 'जरूरत', 'zaroorat', 'jarurat', 'chahiye nahi', 'चाहिए नहीं', 'nobody', 'koi nahi', 'कोई नहीं']);

/** "do patte nahi teen patte dolo": a quantity corrected mid-sentence keeps only the second one. */
function dropCorrections(text: string): string {
  const t = normalize(text).split(' ').filter(Boolean);
  const NO = N(['नहीं', 'nahi', 'nahin', 'no', 'नही', 'nhi', 'nai']);
  const OPENING = N(['arre', 'are', 'अरे', 'oh', 'ओह']);
  for (let i = 0; i < t.length; i++) {
    const a = readNumber(t, i);
    if (!a) continue;
    let j = i + a.len;
    if (unitOf(t[j])) j++;
    if (NO.includes(t[j]) && readNumber(t, j + 1)) {
      // "अरे नहीं, 2 नहीं 3 पत्ते": the "no" in front refuses what was said before, it is not a missed sale.
      const head = t.slice(0, i);
      return [...(head.every((w) => NO.includes(w) || OPENING.includes(w)) ? [] : head), ...t.slice(j + 1)].join(' ');
    }
  }
  return text;
}

const PRONOUN_OWNER = new Set(N(['his', 'her', 'their', 'him', 'them', 'uska', 'uski', 'unka', 'unki', 'inka', 'inki', 'iska', 'uske', 'unke', 'inke', 'iske', 'उसका', 'उसकी', 'उनका', 'उनकी', 'उनके', 'इनका', 'इनकी', 'इनके', 'इसका', 'उसके', 'इसके']));
const COUNTED = N(['गिनती', 'गिना', 'गिने', 'गिनी', 'ginti', 'gina', 'gine', 'counted', 'count kiya', 'check kiya', 'चेक किया']);
const OFF_SHELF = N(['expire ho gaye', 'expire ho gayi', 'expire ho gaya', 'एक्सपायर हो गए', 'एक्सपायर हो गई', 'एक्सपायर हो गया', 'एक्सपायरी वाली', 'expiry wali',
  'expired', 'टूट गई', 'टूट गया', 'टूट गए', 'toot gayi', 'toot gaya', 'tut gayi', 'tut gaya', 'damaged', 'broken']);
const EVERYONE = N(['सबको', 'sabko', 'सब लोग', 'sab log', 'सभी को', 'sabhi ko', 'everyone', 'everyones', 'everybody', 'everybodys']);
const RETURNING = N(['returning', 'returned', 'return kar', 'वापस कर रहे', 'वापस कर रही', 'वापस करने', 'wapas kar rahe', 'wapas kar rahi', 'wapas karne', 'लौटा रहे', 'लौटा रही', 'lauta rahe', 'lauta rahi']);
const SHELF_HINT = /सब|sab|every|return|वापस|wapas|लौटा|lauta|expir|एक्सपा|टूट|toot|tut|खराब|kharab|damag|broken|गिन|gin|count|check|चेक|बैच|batch|exp|डेट|date/i;
const SHELF_Q = N(['कौन', 'kaun', 'कब', 'kab', 'which', 'when', 'क्या', 'kya']);
/**
 * The shelf itself: "गिनती की, डोलो तीस ही पत्ते हैं", "शेलकाल का बैच कौन सा चल रहा है", "volini ke teen tube expire ho
 * gaye, nikaal do stock se". Stock is not changed by voice. A count or a batch question gets that medicine's stock
 * (count and nearest expiry); a write-off is not done. Neither is ever stock coming in, or a sale.
 */
function shelfLine(line: Line, ctx: ParseCtx): Intent | null {
  // The medicine search is costly: only a line with one of these words is looked at.
  if (!line.has(EVERYONE) && !line.has(RETURNING) && !line.has(OFF_SHELF) && !line.has(COUNTED) && !line.has(N(['बैच', 'batch'])) && !line.has(W.expiry)) return null;
  const f = findMedicine(line.tokens, ctx.meds);
  // "डोलो तो सबको चाहिए आजकल", "everyone's asking for Allegra these days": talk about a medicine, no count said.
  // "this gentleman is returning five dolo tablets": a return, which the app does not take by voice.
  // The medicine's own strength ("डोलो 650") is no count said.
  const counted = f.status === 'none' ? firstNumber(line) : firstNumber(line, f.used);
  if (f.status !== 'none' && ((line.has(EVERYONE) && !counted) || line.has(RETURNING))) return { type: 'unclear', guesses: [] };
  // "dolo ke 5 patte damaged aaye": damaged or expired stock is never stock coming in either.
  if (f.status !== 'none' && line.has(OFF_SHELF)) return { type: 'unclear', guesses: [] };
  // A strength the shop does not have ("डोलो तीस") counts only in a count of strips ("... ही पत्ते हैं").
  const m = f.status === 'one' ? f.medicine : f.status === 'none' && f.other && line.tokens.some((t) => unitOf(t) === 'strip') ? f.other.medicine : null;
  if (!m || arrivalSaid(line)) return null;
  // "Sunita didi ne 1000 diye, gin ke rakh diye": a customer's money, and "diye" is no Digene.
  if ((f.status === 'one' && f.score < SURE) || nameInText(line.tokens.join(' '), ctx.customers)) return null;
  // "dolo ke do patte de do, expiry kya hai dekh lena" is a sale first: a count or a give is not a stock question.
  const selling = line.has(GIVE) || (f.status !== 'none' && !!counted && !line.has(COUNTED));
  if (!selling && (line.has(COUNTED) || ((line.has(N(['बैच', 'batch'])) || line.has(W.expiry)) && line.has(SHELF_Q)))) return { type: 'ask.stock', medicine: m };
  return null;
}

/** "डोलो कितने का है", "रेट क्या है", "dolo ka price": the price is asked, not how many are left. */
/** "कल", "आज": when it came, never part of a medicine's name. */
const DAY_SAID = N(['कल', 'kal', 'आज', 'aaj', 'परसों', 'parso', 'parson', 'yesterday', 'today']);
const PRICE = N(['कितने का', 'कितने की', 'कितने के', 'kitne ka', 'kitne ki', 'kitne ke', 'रेट', 'rate', 'दाम', 'daam', 'dam', 'कीमत', 'keemat', 'kimat', 'price', 'cost', 'कितने रुपये', 'कितने रुपए', 'kitne rupaye', 'kitne rupee',
  // "how much is dolo": the price; "how much dolo is left" (below) is the stock.
  'how much is', 'how much does', 'how much for', 'how much it costs']);
const LEFT_ASKED = N(['left', 'remaining', 'in stock', 'बचा', 'बची', 'बचे', 'bacha', 'bachi', 'bache', 'stock', 'स्टॉक']);
/** How many words the line had as heard, before a lead-in ("accha", "हाँ तो") was set aside. */
let heardWords = -1;
/** Offered to the customer, first person: "डोलो दे दूँ?", "dolo de du?". */
const OFFER = N(['दे दूँ', 'दे दूं', 'दे दू', 'de du', 'de doon', 'de dun']);
/** "पैन 40 6 की जगह 3 पत्ते कर दो", "instead of 6, 3 strips": the number being replaced is dropped, so 3 is the quantity. */
const REPLACED = /\d+\s*(?:पत्ते|पत्ता|patte|patta|strips?)?\s*(?:की जगह|के बजाय|की बजाय|के बदले(?:\s*में)?|ki jagah|ke bajaye|ke bajay|ke badle)\s*|instead of\s*\d+\s*(?:strips?)?\s*,?\s*/gi;
export function interpret(heardLine: string, ctx: ParseCtx): Intent {
  heardLine = heardLine.replace(REPLACED, ' ').replace(/\s+/g, ' ').trim();
  heardWords = new Line(heardLine).tokens.length;
  let i: Intent;
  try { i = interpretHeard(heardLine, ctx); } finally { heardWords = -1; }
  if (i.type === 'ask.stock' && !ctx.pending && new Line(heardLine).has(PRICE) && !new Line(heardLine).has(LEFT_ASKED)) return { ...i, price: true };
  // "डोलो कब तक आएगा", "when will dolo come": asked about one medicine's coming. Its stock is the answer (an open order
  // for it is said there); nothing is recorded.
  if (i.type === 'unclear' && !ctx.pending) {
    const line = new Line(heardLine);
    const med = findMedicine(line.tokens, ctx.meds);
    const asksWhen = line.has(N(['कब', 'kab', 'when'])) && (line.has(W.notArrived) || line.has(W.arrived) || line.has(N(['come', 'coming', 'arrive'])));
    // "डोलो आ जाए तो बताना", "let me know when dolo comes": the same question, asked as a request.
    const tellWhen = line.has(N(['आ जाए तो', 'आ जाये तो', 'aa jaye to', 'aa jaaye to', 'let me know when', 'tell me when']));
    if (med.status === 'one' && (asksWhen || tellWhen)) return { type: 'ask.stock', medicine: med.medicine };
  }
  // "नकद में दे दिए बिल बना दो": the payment finishes the bill; "बिल बना दो" beside it only asks for that, not the screen.
  if (i.type === 'nav' && i.screen === 'bill' && !ctx.pending) {
    let rest = ` ${new Line(heardLine.replace(/[,।]/g, ' ')).tokens.join(' ')} `;
    for (const p of MAKE_BILL) rest = rest.replace(` ${p} `, ' ');
    const pay = rest.trim() ? interpretHeard(rest.trim(), ctx) : null;
    if (pay?.type === 'bill.pay') return pay;
  }
  return i;
}
/** A line as said, in the clauses its commas and joining words split it into. */
const clausesOf = (text: string) => text.replace(/\b(came by|came in)\b(?!,)/gi, '$1,').split(/,|।|\?| but | लेकिन | instead /).map((p) => p.trim()).filter(Boolean);
/**
 * "क्रोसिन 650 नहीं है, डोलो दे दूँ?": not a change of mind but a miss, and another brand of the same salt offered to
 * the customer. The miss is the request; the app offers that same alternative itself. Any other medicine offered, or a
 * sale said ("दो पत्ते दे दूं"), is not this.
 */
function missAndOffer(parts: string[], ctx: ParseCtx): { missed: Extract<Intent, { type: 'demand' }>; offered: Medicine } | null {
  if (parts.length !== 2 || !new Line(parts[0]).has(LACK) || !new Line(parts[1]).has(OFFER)) return null;
  const missed = interpret(parts[0], ctx);
  const offered = interpret(parts[1], ctx);
  const one = offered.type === 'bill.add' && offered.items.length === 1 ? offered.items[0].medicine : null;
  const strength = new Set((one?.name.match(/\d+/g) ?? []).map(Number));
  const alt = one && numbersSaid(parts[1]).every((x) => strength.has(x)) ? one : null;
  return missed.type === 'demand' && alt && alt.id !== missed.medicine.id && alt.salt && sameComposition(alt.salt, missed.medicine.salt) ? { missed, offered: alt } : null;
}
/** The miss and the same-salt alternative offered with it, when a line with no question waiting is that (see above). */
export const offeredWithMiss = (heardLine: string, ctx: ParseCtx) => (ctx.pending ? null : missAndOffer(clausesOf(withoutLeadIn(heardLine)), ctx));
function interpretHeard(heardLine: string, ctx: ParseCtx): Intent {
  // "pan card" is not Pan 40.
  const said = heardLine.replace(/(^|\s)(pan|पैन|पेन)\s+(card|कार्ड)(?=\s|$)/gi, '$1pancard');
  // "सुनो ...", "okay so ...": the opening word is not part of the request. An answer to a question is left whole.
  const text = ctx.pending ? said : withoutLeadIn(said);
  // A cheap look at the words first: most lines are none of these, and building a Line costs.
  const shelf = ctx.pending || !SHELF_HINT.test(text) ? null : shelfLine(new Line(text), ctx);
  if (shelf) return shelf;
  // "डोलो नहीं, कैलपोल दे दो", "dolo mat dena, crocin de do": only the part being asked for acts.
  const parts = clausesOf(text);
  // "Sunita दीदी आई थी, डेढ़ सौ दे गई", "Ramesh Verma came by, paid 1000 cash": the first clause only says which known
  // customer came; the rest is what they did, read with them named.
  if (!ctx.pending && parts.length >= 2) {
    const first = new Line(parts[0]);
    const rest = first.tokens.filter((t) => !CAME_WORDS.has(t));
    if (first.has(CAME) && rest.length && rest.length < first.size) {
      const who = wholeKnown(rest.join(' '), ctx.customers);
      const did = who ? interpret(`${who} ${parts.slice(1).join(', ')}`, ctx) : null;
      if (did && (did.type === 'udhaar.pay' || did.type === 'udhaar.give' || did.type === 'ask.udhaar')) return did;
    }
  }
  // "Disprin hata do, Calpol hi lenge", "paanch din? toh augmentin nikaal do": the clause with the remove verb and a
  // medicine is the request; the other clauses only explain it, and a medicine named there is not touched.
  const removing = ctx.pending ? [] : parts.filter((p) => new Line(p).has(W.remove));
  if (parts.length >= 2 && removing.length === 1 && removing[0] !== text.trim()) {
    const own = interpret(removing[0], ctx);
    if (own.type === 'bill.remove' || (own.type === 'many' && own.intents.every((i) => i.type === 'bill.remove'))) return own;
  }
  // "dolo ke do patte de do, expiry kya hai dekh lena": the sale is the request; the expiry remark is for the helper.
  if (!ctx.pending && parts.length >= 2) {
    const remark = (p: string) => { const l = new Line(p); return (l.has(W.expiry) || l.has(N(['बैच', 'batch']))) && l.has(SHELF_Q); };
    const sale = parts.filter((p) => !remark(p));
    if (sale.length < parts.length && sale.some((p) => new Line(p).has(GIVE))) {
      const own = interpret(sale.join(', '), ctx);
      if (own.type === 'bill.add') return own;
    }
  }
  const both = ctx.pending ? null : missAndOffer(parts, ctx);
  if (both) return both.missed;
  if (!ctx.pending && parts.length >= 2 && parts.slice(0, -1).every((p) => new Line(p).has(NEGATION)) && new Line(parts[parts.length - 1]).has(GIVE)) {
    const sale = interpret(parts[parts.length - 1], ctx);
    // "Crocin 650 nahi hai, lekin Dolo 650 de diya": not a correction but a miss, and what was given instead. A first
    // clause that is a missed sale on its own ("नहीं है", not a bare "नहीं") is kept, so the miss is never lost.
    const missed = parts.length === 2 ? interpret(parts[0], ctx) : null;
    if (missed?.type === 'demand' && sale.type === 'bill.add' && sale.items.every((i) => i.medicine.id !== missed.medicine.id)) {
      return { type: 'many', intents: [{ ...missed, ...(sale.items.length === 1 ? { given: sale.items[0].medicine } : {}) }, sale] };
    }
    return sale;
  }
  const fixed = ctx.pending ? null : tookBack(text, ctx);
  // "शर्मा जी का 250 उधार लिख दो और 30 पत्ते ओमेज 20 मंगवाने हैं": two requests joined by "and", each complete on its
  // own and of a different kind, are both done. (Two medicines on one bill are one request, read below.)
  // A take-back is read first; the steps below (supplier, customer) still see the whole line.
  let intent = fixed ?? interpretLine(text, ctx);
  // "sorry undo that 80, he paid it": an undo takes the last entry back; it never writes a new credit entry.
  if (!ctx.pending && (intent.type === 'udhaar.pay' || intent.type === 'udhaar.give') && new Line(text).has(N(['undo', 'अंडू', 'take back', 'take that back', 'take it back']))) return { type: 'unclear', guesses: [] };
  // "one strip of Pan forty and a Digene syrup, cash please", "एक मोंटेयर टेन, कैश": the sale, and how it was paid.
  if (!ctx.pending && intent.type === 'bill.add' && parts.length >= 2) {
    // All the parts after the sale, read together: one clean way only ("aadha cash, aadha udhaar", "cash, nahi UPI",
    // "cash baad mein", "cash 50, baaki ..." are not).
    const tail = new Line(parts.slice(1).join(' '));
    const clean = tail.size <= 3 && !firstNumber(tail) && !tail.has(NEGATION) && !tail.has(W.account) && !tail.has(W.laterPay) && !tail.has(N(['बाद', 'baad', 'later', 'बाकी', 'baaki', 'baki', 'आधा', 'aadha', 'adha', 'half']));
    const paid = clean ? payment(tail) : null;
    if (paid?.type === 'bill.pay' && paid.payment !== 'udhaar') return { type: 'many', intents: [intent, paid] };
  }
  if (!ctx.pending && intent.type === 'stockin' && !intent.medicine && intent.qty) {
    const line = new Line(text);
    const payer = line.has(RUPEES) && line.has(N(['received'])) && line.has(N(['from'])) && !line.has(N(['maal', 'माल', 'stock', 'strip', 'strips'])) ? customerIn(line, ctx.customers) : null;
    if (payer) intent = { type: 'udhaar.pay', customerName: payer, amount: intent.qty };
  }
  // "… और …", "… and then …": two requests in one line, each complete on its own, are both done. A question may be
  // one of them ("डाइजीन बिल में डालो और बताओ डिस्प्रिन कितनी बची है"). Every place the line could be cut is tried.
  for (let m: RegExpExecArray | null, re = new RegExp(JOINER.source, 'gi'); !ctx.pending && !fixed && (m = re.exec(text));) {
    const halves = [text.slice(0, m.index), text.slice(m.index + m[0].length)];
    const a = interpret(halves[0], ctx);
    let b = interpret(halves[1], ctx);
    // "… फिर बताओ अब उनका कितना बचा", "… and order five strips": the second half leans on who or what the first named.
    // "a customer asked for X and we did not have it" is one event: "asked for" is no question there.
    const told = new Line(text).has(ASKED);
    const ok = (i: Intent) => standsAlone(i) && !(told && ASKS.has(i.type));
    const about = ok(a) ? subjectOf(a) : null;
    const tailLine = new Line(halves[1]);
    const points = THEIRS.test(` ${halves[1]} `) || tailLine.has(W.orderW) || tailLine.hasPrefix(W.orderPrefix) || tailLine.has(N(['left', 'बचा', 'बची', 'बचे', 'bacha', 'bachi', 'bache']));
    if (!ok(b) && about && points) {
      // The name goes where the pointing word is ("अब उनका कितना बचा" is "अब शर्मा जी का कितना बचा"), else in front.
      const named = halves[1].replace(THEIRS, ` ${about} का `);
      for (const tried of [named, `${about} ${halves[1]}`]) {
        const leaning = interpret(tried, ctx);
        if (!ok(leaning)) continue;
        // The customer is the one the first half named, whatever other words ended up beside the name.
        const person = a.type === 'udhaar.give' || a.type === 'udhaar.pay' || a.type === 'ask.udhaar';
        b = person && (leaning.type === 'ask.udhaar' || leaning.type === 'udhaar.give' || leaning.type === 'udhaar.pay') ? { ...leaning, customerName: about } : leaning;
        break;
      }
    }
    // "... लिखो और फिर ऑर्डर बुक दिखाओ": a screen may be opened after something is done, never two screens at once.
    const second = ok(b) || (b.type === 'nav' && isWhole(a));
    // A half with a medicine and a quantity but no verb of its own ("डोलो 650 के 10 पत्ते और टेल्मा 40 के 5 पत्ते मंगवा
    // दो", "... का 1 पत्ता नहीं है") takes the other half's verb, so the line is one request, read whole below. It
    // stands alone as a sale only beside a credit line, or when it comes first and the English half after it opens
    // with its own verb ("2 strips of Dolo and order 10 of Telma"; "order 10 of Dolo and 5 of Telma" is one order).
    const kind = (i: Intent) => (i.type === 'demand' || i.type === 'stockout' ? 'not there' : i.type);
    const alone = (i: Intent, h: string, other: Intent, otherHalf: string, first: boolean) => {
      if (i.type !== 'bill.add') return true;
      const l = new Line(h);
      if (l.has(GIVE) || l.has(W.bill)) return true;
      if (!l.tokens.some((t) => unitOf(t))) return false;
      return other.type === 'udhaar.give' || other.type === 'udhaar.pay' || (first && /^(please )?(order|reorder|add|put|write|note|mark|record)\b/i.test(otherHalf.trim()));
    };
    // Two questions are two requests when they ask about different things ("डोलो कितना है और कैलपोल कितना है").
    const differ = kind(a) !== kind(b) || (ASKS.has(a.type) && JSON.stringify(a) !== JSON.stringify(b));
    if (ok(a) && second && differ && alone(a, halves[0], b, halves[1], true) && alone(b, halves[1], a, halves[0], false)) {
      // "शर्मा जी ने 200 दिए और डोलो 650 2 पत्ते": the sale beside a known customer's credit line is that customer's bill.
      const payer = [a, b].map((i) => ((i.type === 'udhaar.give' || i.type === 'udhaar.pay') ? wholeKnown(i.customerName, ctx.customers) : null)).find(Boolean);
      return { type: 'many', intents: [a, b].map((i) => (i.type === 'bill.add' && !i.customerName && payer ? { ...i, customerName: payer } : i)) };
    }
  }
  // "ये बिल रमेश वर्मा के खाते में डाल दो": the bill goes on the customer named, by their name on the list when every
  // word said is theirs; the words that point at the bill are not part of a new name.
  if (!ctx.pending && intent.type === 'bill.pay' && intent.payment === 'udhaar') {
    const said = intent.customerName ?? '';
    const words = said.split(' ').filter(Boolean);
    const lead = words.findIndex((t) => !THIS_BILL.includes(t));
    const name = (lead < 0 ? [] : words.slice(lead)).join(' ');
    // A new name keeps its own words ("bill gates") unless the line pointed at the bill first ("ये बिल राहुल ...").
    const pointed = lead > 0 && THIS.includes(words[0]);
    // "put this bill on the credit of Sunita didi": in English the name comes last, after "of" / "for" / "to".
    const all = new Line(text).tokens;
    const after = Math.max(all.lastIndexOf('of'), all.lastIndexOf('for'), all.lastIndexOf('to'));
    const last = after >= 0 ? onlyKnown(all.slice(after + 1).join(' '), ctx.customers) : null;
    // "this is for Sharma ji, put it on his account": "his" is the one named in the line; with none named, the word is
    // left for the conversation to settle (the customer just talked about).
    const pron = words.length > 0 && words.every((w) => PRONOUN_OWNER.has(w));
    // Not with a relative ("Ramesh ke bete ke liye"), a "not", or two known names: then it is the conversation's to settle.
    const named = ctx.customers.filter((c) => nameInText(text, [c]));
    const unsure = new Line(text).has(RELATIONS) || new Line(text).has(NEGATION) || all.includes('sent') || named.length !== 1;
    const known = pron && !unsure ? nameInText(text, ctx.customers) : null;
    // "Ramesh Verma ke bete ke liye hai, uske khate mein likh do": "uske" may be the son. A relative or a "not" beside an
    // owner word leaves the name unsaid, to be asked.
    const owner = all.find((w) => PRONOUN_OWNER.has(w));
    if (!pron && owner && unsure) intent = { ...intent, customerName: owner };
    else intent = pron
      ? { ...intent, customerName: known ? ctx.customers.find((x) => x.id === known.id)!.name : intent.customerName }
      : { ...intent, customerName: wholeKnown(said, ctx.customers) ?? wholeKnown(name, ctx.customers) ?? last ?? (pointed ? name || null : intent.customerName) };
  }
  // "Aastha Medicos से डोलो 10 पत्ते मंगवाओ": the supplier said is the one it is ordered from.
  // Only the supplier's own first word counts ("mehta traders" is not Lakshmi Traders), and never with a "not".
  if (!ctx.pending && intent.type === 'order.add' && !intent.supplierName) {
    const line = new Line(text);
    const sup = line.has(NEGATION) ? undefined : ctx.suppliers.find((x) => line.tokens.some((t) => wordScore(t, normalize(x.name).split(' ')[0]) >= 0.9));
    if (sup) intent = { ...intent, supplierName: sup.name };
  }
  // "two strips dolo 650, what does that mean?": explained, never billed.
  if (!ctx.pending && intent.type === 'bill.add' && intent.items.length === 1 && new Line(text).has(MEANING)) return { type: 'ask.meaning', item: intent.items[0] };
  // "रमेश वर्मा का बिल, तीन पत्ते ग्लाइकोमेट": a customer on the list named anywhere in a bill line is the bill's customer.
  if (!ctx.pending && intent.type === 'bill.add' && !intent.customerName) {
    const line = new Line(text);
    // "रमेश वर्मा को 2 पत्ते ... दे दो": को right after a customer on the list says whose sale it is.
    const to = line.indexOf(N(['को', 'ko']));
    // Everything said before को must be that customer's name ("राहुल शर्मा जी को" is not Sharma ji).
    const given = to > 0 && to <= 3 ? onlyKnown(line.tokens.slice(0, to).join(' '), ctx.customers) : null;
    const who = line.has(W.bill) || line.has(FOR_NAME) ? customerIn(line, ctx.customers) : given;
    if (who) intent = { ...intent, customerName: who };
  }
  // The same when one medicine needs a "which one?" first: the customer waits with the rest of the line.
  if (!ctx.pending && intent.type === 'ambiguous' && intent.then.type === 'bill.add' && !intent.then.customerName) {
    const line = new Line(text);
    const who = line.has(W.bill) || line.has(FOR_NAME) ? customerIn(line, ctx.customers) : null;
    if (who) intent = { ...intent, then: { ...intent.then, customerName: who } };
  }
  // "loser hai tu", "okay set kar do AC ko": a sale with no quantity and no medicine words around it is only a guess.
  if (!ctx.pending && intent.type === 'bill.add' && intent.items.some((i) => i.sure)) {
    const line = new Line(text);
    // "ye dolo 650 wali pichhli baar bhi li thi na": about last time. Asked ("डोलो 650?"), never billed on its own.
    if (line.has(PAST_TALK) && !line.has(GIVE_NOW)) return { ...intent, items: intent.items.map((i) => ({ ...i, sure: false })) };
    if (new Line(said).size > 2 && !firstNumber(line) && !medicineTalk(text)) return { ...intent, items: intent.items.map((i) => ({ ...i, sure: false })) };
  }
  return intent;
}

const SUPPLIER_W = N(['सप्लायर', 'सप्लायरों', 'supplier', 'suppliers', 'vendor', 'vendors', 'wholesaler', 'wholesalers', 'distributor', 'distributors']);
// With an amount: a bill from the supplier (owed more), or a payment to them.
const SUP_BILL = N(['बिल', 'bill', 'invoice', 'माल', 'maal', 'mal', 'उधार', 'udhaar', 'udhar', 'देने', 'dene', 'देना', 'dena', 'बाकी', 'baaki', 'baki', 'owe', 'owes', 'due']);
const SUP_PAID = N(['दिए', 'diye', 'दिया', 'diya', 'paid', 'pay', 'payment', 'पेमेंट', 'चुकाया', 'chukaya', 'चुका', 'chuka', 'भेजे', 'bheje', 'जमा', 'jama', 'gave', 'transfer', 'ट्रांसफर']);
// With no amount: what is owed.
const SUP_ASK = N(['कितना', 'kitna', 'kitne', 'how much', 'बाकी', 'baaki', 'baki', 'हिसाब', 'hisaab', 'hisab', 'खाता', 'khata', 'account', 'दिखाओ', 'dikhao', 'show',
  'बताओ', 'batao', 'balance', 'owe', 'देना', 'dena', 'देने', 'dene', 'लिस्ट', 'list']);
const REPORT_W = N(['रिपोर्ट', 'रिपोर्ट्स', 'report', 'reports', 'बिका', 'bika', 'बिकी', 'biki', 'कितने बिल', 'kitne bill', 'how many bills']);

/** "लक्ष्मी को 5000 दिए", "Lakshmi ka 12000 ka bill aaya", "Lakshmi ka kitna baaki", "supplier dikhao": the supplier
 * account. A line that names a medicine, an order or a customer is not about it. */
function supplierLine(line: Line, ctx: ParseCtx): Intent | null {
  if (line.has(W.orderW) || line.has(TO_COME) || customerIn(line, ctx.customers) || findMedicine(line.tokens, ctx.meds).status !== 'none') return null;
  const sp = supplierNamed(line.tokens.join(' '), ctx.suppliers ?? []);
  // "5 tarikh ko 5000 diye", "5 december ko ...": the day said is not the amount.
  const dates = new Set(line.tokens.flatMap((_, i) => (DATE_WORD.includes(line.tokens[i + 1]) || Object.hasOwn(MONTHS, line.tokens[i + 1] ?? '') || Object.hasOwn(MONTHS, line.tokens[i - 1] ?? '') ? [i] : [])));
  const amount = firstNumber(line, dates);
  // "WhatsApp पे supplier को list भेज", "Lakshmi को list भेज दो": the order list goes to them, not their account.
  // With an amount ("Lakshmi को 2000 भेजे") it is still money.
  const sendsList = !amount && (line.has(W.send) || line.has(N(['whatsapp', 'व्हाट्सएप', 'व्हाट्सऐप', 'वॉट्सऐप']))) && (!!sp || line.has(SUPPLIER_W));
  if (sendsList) return sp ? { type: 'order.list', supplierName: sp.name } : { type: 'order.list' };
  if (sp) {
    // "how much do we owe Lakshmi": a question (the "do" is not two).
    if (line.has(N(['कितना', 'कितने', 'kitna', 'kitne', 'how much']))) return { type: 'ask.supplier', supplierName: sp.name };
    if (amount) {
      if (amount.unit) return null;
      // "5000 nahi diye" is not a payment; a phone number or a crore is not a bill. Both go to the AI as unclear.
      if (line.has(NEGATION) || amount.value < 1 || amount.value > 1000000) return { type: 'unclear', guesses: [] };
      const bill = line.has(SUP_BILL);
      const paid = line.has(SUP_PAID);
      return { type: bill && !paid ? 'supplier.bill' : paid && !bill ? 'supplier.pay' : 'supplier.money', supplierName: sp.name, amount: amount.value };
    }
    return line.has(SUP_ASK) ? { type: 'ask.supplier', supplierName: sp.name } : null;
  }
  if (line.has(SUPPLIER_W) && !amount && (line.has(SUP_ASK) || line.tokens.every((t) => SUPPLIER_W.includes(t)))) return { type: 'ask.supplier', supplierName: null };
  return null;
}

/** "लक्ष्मी ट्रेडर्स का ऑर्डर", "Lakshmi ka order bhej do": that supplier's card in the order book. Not a medicine ordered
 * from them ("Aastha से डोलो 10 पत्ते मंगवाओ"), not a number, not a "don't". */
function supplierOrder(line: Line, ctx: ParseCtx): Intent | null {
  if (!line.has(N(['order', 'ऑर्डर', 'आर्डर', 'orders'])) || line.has(NEGATION) || firstNumber(line)) return null;
  // "ka order cancel karo / hata do", "ka order aaya / kab aayega": about an order, not a request to read and send it.
  if (line.has(W.cancel) || line.has(W.remove) || line.has(W.arrived) || line.has(W.notArrived) || line.has(TO_COME) || line.has(N(['कब', 'kab', 'when', 'आएगा', 'aayega', 'aaega', 'आएगी', 'aayegi']))) return null;
  if (customerIn(line, ctx.customers) || findMedicine(line.tokens, ctx.meds).status !== 'none') return null;
  const sp = supplierNamed(line.tokens.join(' '), ctx.suppliers ?? []);
  return sp ? { type: 'order.list', supplierName: sp.name } : null;
}

/** "aaj kya kya miss hua", "आज क्या क्या नहीं मिला": today's missed medicines. Not about one medicine or customer. */
const MISS_ASKED = N(['miss', 'मिस', 'missed', 'नहीं मिला', 'नहीं मिली', 'नहीं मिलीं', 'nahi mila', 'nahi mili', 'छूटा', 'छूटी', 'chhoota', 'chhuta']);
const WHAT_ASKED = N(['क्या', 'kya', 'कौन', 'kaun', 'कौनसी', 'कौन सी', 'kaunsi', 'what', 'which', 'कितनी', 'kitni', 'कितने', 'kitne']);
function missedAsk(line: Line, ctx: ParseCtx): Intent | null {
  if (!line.has(MISS_ASKED) || !line.has(WHAT_ASKED) || line.has(NEGATION_NOT_MISS) || line.has(NOT_TODAYS_MISSES)) return null;
  if (findMedicine(line.tokens, ctx.meds).status !== 'none' || customerIn(line, ctx.customers)) return null;
  return { type: 'ask.missed' };
}
const NEGATION_NOT_MISS = N(['मत', 'mat', "don't", 'dont']);
// Another day ("kal kya miss hua") or money and bills ("kya payment nahi mila"): not today's missed medicines.
const NOT_TODAYS_MISSES = N(['कल', 'kal', 'परसों', 'parson', 'हफ्ते', 'हफ़्ते', 'hafte', 'week', 'महीने', 'mahine', 'month', 'yesterday',
  'पहले', 'pehle', 'payment', 'पेमेंट', 'upi', 'यूपीआई', 'पैसे', 'paise', 'paisa', 'रुपये', 'रुपए', 'rupaye', 'बिल', 'bill', 'उधार', 'udhaar', 'udhar']);

/** "5 दिसंबर की रिपोर्ट", "pichhle somvar ki sale", "3 din pehle ka hisaab": one day's report. "आज" and "कल" keep the
 * today and yesterday reports. Not about a medicine, a customer or a supplier. */
function dayLine(line: Line, ctx: ParseCtx): Intent | null {
  if (!line.has(SALE_W) && !line.has(W.hisab) && !line.has(REPORT_W)) return null;
  if (findMedicine(line.tokens, ctx.meds).status !== 'none' || customerIn(line, ctx.customers) || supplierNamed(line.tokens.join(' '), ctx.suppliers ?? [])) return null;
  const d = daySaid(line.tokens.join(' '));
  if (!d) return null;
  if (!d.plain) return { type: 'ask.day', day: d.day };
  // "kal ki report": yesterday's report.
  return d.day !== dayKey(new Date()) && line.has(N(['रिपोर्ट', 'रिपोर्ट्स', 'report', 'reports'])) ? { type: 'ask.sales', period: 'yesterday' } : null;
}

function interpretLine(text: string, ctx: ParseCtx): Intent {
  const line = new Line(ctx.pending ? text : dropCorrections(text));
  if (!line.size) return { type: 'unclear', guesses: [] };
  if (ctx.pending) return answer(line, ctx.pending, ctx);
  if (relayed(line)) return { type: 'unclear', guesses: [] };
  // "yes go ahead", "haan bolo" with nothing asked: just a yes.
  if (line.tokens.every((t) => W.yes.includes(t) || GO_AHEAD.includes(t)) && !line.has(W.no)) return { type: 'yes' };
  // "रमेश वर्मा के खाते में ढाई सौ रुपये उधार जोड़ा गया": a report of what was written (often the app's own reply heard
  // back), not a request. Nothing is written or offered; a request says the verb as one ("जोड़ दो", "likh do").
  if (line.has(REPORTED) && !line.has(N(['जोड़ दो', 'जोड़ो', 'jod do', 'jodo', 'लिख दो', 'likh do', 'लिखो', 'likho', 'डाल दो', 'daal do', 'add karo', 'add कर दो', 'add kar do'])) && !line.has(W.stockQ)) return { type: 'unclear', guesses: [] };
  const wipe = bulkWipe(line, ctx);
  if (wipe) return wipe;
  // "शर्मा जी को उधार मत देना", "combiflam nahi chahiye": a rule or a refusal, never an action.
  if (line.has(N(['मत', 'mat', "don't", 'dont'])) && (line.has(UDHAAR) || line.has(W.account))) return { type: 'unclear', guesses: [] };
  if (!(line.indexOf(W.remove) >= 0 && line.indexOf(W.remove) < line.indexOf(N(['नहीं', 'नही', 'nahi', 'nahin', 'nai'])) && !line.has(N(['मत', 'mat']))) && line.has(REFUSED)) {
    // "dolo 2 patte, bag nahi chahiye": a medicine with its quantity, then something else refused. The sale stands.
    const med = findMedicine(line.tokens, ctx.meds);
    const at = line.indexOf(N(['नहीं', 'नही', 'nahi', 'nahin', 'nai', 'don', "don't", 'not', 'no']));
    const before = med.status === 'one' && Math.max(...med.at) < at - 1 && !!firstNumber(line, med.used) && line.tokens.slice(Math.max(...med.at) + 1, at).some((t) => !readNumber([t], 0) && !unitOf(t) && !W.numFiller.includes(t));
    // "डोलो नहीं चाहिए": that medicine is not wanted (the app asks before taking it off the bill).
    if (!before) return { type: 'unclear', guesses: med.status === 'one' ? [med.medicine] : [] };
  }
  const money = supplierOrder(line, ctx) ?? supplierLine(line, ctx) ?? dayLine(line, ctx) ?? missedAsk(line, ctx);
  if (money) return money;
  // Credit asked about, in any of the ways people ask: one customer's, or the whole shop's.
  if (line.has(W.remind)) return { type: 'udhaar.remind', customerName: customerIn(line, ctx.customers) ?? customerName(line) };
  // "रमेश वर्मा को मैसेज भेजो", "व्हाट्सएप करो": a customer messaged is the credit reminder (a bill is "बिल भेजो").
  if ((line.has(WHATSAPP) || line.has(N(['मैसेज', 'मेसेज', 'message', 'msg']))) && !line.has(W.bill)) {
    const who = customerIn(line, ctx.customers);
    if (who) return { type: 'udhaar.remind', customerName: who };
  }
  // "credit list", "उधार की लिस्ट", "उधार बताओ", "कितना पैसा बाकी है": the credit, never the supplier list or the bill.
  const owedAsk = ((line.has(UDHAAR) || line.has(N(['credit']))) && (line.has(W.list) || line.has(TELL) || line.has(N(['दिखाओ', 'dikhao', 'show']))))
    || (line.has(N(['पैसा', 'पैसे', 'paisa', 'paise', 'money'])) && line.has(N(['बाकी', 'baaki', 'baki', 'pending', 'due', 'लेना', 'lena', 'फंसा', 'फँसा', 'फसा', 'phansa', 'fasa', 'fansa', 'stuck', 'अटका', 'atka'])));
  if (owedAsk && !firstNumber(line) && findMedicine(line.tokens, ctx.meds).status === 'none') {
    const who = customerIn(line, ctx.customers);
    return who ? { type: 'ask.udhaar', customerName: who } : { type: 'ask.udhaarAll' };
  }
  // "शर्मा जी कितना बाकी है": a known customer and "how much is left", with no "का" between them, is what they owe.
  if (line.has(W.howMuch) && line.has(N(['बाकी', 'baaki', 'baki', 'due', 'owe', 'owes'])) && !firstNumber(line) && findMedicine(line.tokens, ctx.meds).status === 'none') {
    const who = customerIn(line, ctx.customers);
    if (who) return { type: 'ask.udhaar', customerName: who };
  }
  const credit = creditQuestion(line, ctx);
  if (credit) return credit;
  const records = recordsQuestion(line, ctx);
  if (records) return records;

  // Navigation and whole-shop commands.
  if (line.has(N(['नया बिल', 'naya bill', 'new bill']))) return { type: 'nav', screen: 'bill' };
  // "ek bill banao": "one" bill, not a quantity.
  if (line.has(MAKE_BILL) && (firstNumber(line)?.value ?? 1) === 1 && !firstNumber(line)?.unit && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'nav', screen: 'bill' };
  // Asking for help needs no "open" word: "मदद", "help", "how to use".
  if (line.size <= 3 && line.has(N(['मदद', 'madad', 'help', 'guide', 'गाइड', 'how to use']))) return { type: 'nav', screen: 'help' };
  if (line.has(N(['मदद चाहिए', 'madad chahiye', 'कैसे चलाते', 'कैसे चलाएं', 'kaise chalate', 'how do i use', 'how to use', 'kaise use', 'use kaise', 'कैसे यूज़', 'यूज़ कैसे', 'how does this work', 'how does it work', 'kaise kaam karta', 'कैसे काम करता']))) return { type: 'nav', screen: 'help' };
  if (line.has(W.expiry) && (line.has(W.question) || line.has(W.list)) && !firstNumber(line) && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'ask.expiry' };
  // "put fifteen strips of Montair 10 on the order list" adds to the list; it does not ask to see it.
  const adds = !!firstNumber(line) && findMedicine(line.tokens, ctx.meds).status !== 'none' && line.has(N(['add', 'put', 'daal', 'dal', 'डाल', 'डालो', 'जोड़ो', 'jodo', 'चढ़ा', 'chadha', 'लिख', 'likh'])) && !line.has(N(['क्या', 'kya', 'is', 'are']));
  if (line.has(W.orderListQ) || (line.has(W.list) && line.has(W.orderW) && !adds)) return { type: 'order.list' };
  // "आज क्या मंगवाना है": the order list, when no medicine or customer is named ("sharma ji ne kya mangwana tha" is not).
  if (line.has(ORDER_ASK) && findMedicine(line.tokens, ctx.meds).status === 'none' && !customerName(line) && !customerIn(line, ctx.customers)) return { type: 'order.list' };
  if (line.has(W.requestsW)) return { type: 'requests' };
  // "आज का हिसाब" is the day; "शर्मा जी का हिसाब" is Sharma ji's account; "डोलो का हिसाब" is neither.
  // "aaj ka brief do": a दो that ends the line is the verb, not two.
  const num = firstNumber(line);
  if ((line.has(W.brief) || line.has(W.hisab)) && (!num || (GIVE_WORD.has(line.tokens[num.at]) && num.at === line.size - 1))) {
    // "मुझे आज का हिसाब", "हमें कल का हिसाब": me or us is the owner asking, never the name of a customer.
    const who = customerName(line)?.split(' ').filter((w) => !SELF.includes(w)).join(' ') || null;
    // "कल का हिसाब", "is hafte ka hisaab": a day or a week is not a customer. Its sales, with no customer named.
    // Only when the name read is nothing but those time words: "pintu ka kal ka hisaab" is Pintu's.
    const timeOnly = !who || who.split(' ').every((w) => YESTERDAY.includes(w) || WEEK.includes(w) || MONTH.includes(w) || W.dayWords.includes(w));
    const when = timeOnly && !customerIn(line, ctx.customers) && line.has(W.hisab) && !line.has(N(['अगले', 'agle', 'next'])) ? (line.has(MONTH) ? 'month' : line.has(WEEK) ? 'week' : line.has(YESTERDAY) ? 'yesterday' : null) : null;
    if (when && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'ask.sales', period: when };
    const person = who && !who.split(' ').every((w) => W.dayWords.includes(w)) ? who : null;
    if (person && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'ask.udhaar', customerName: person };
    // "aaj ka brief do", "Morning summary please": a summary word said outright is not undone by a loose medicine guess.
    const med = findMedicine(line.tokens, ctx.meds);
    const strong = line.has(N(['brief', 'ब्रीफ', 'briefing', 'ब्रीफिंग', 'morning summary', 'aaj ka summary', 'आज का summary']));
    if (!person && line.has(W.brief) && (med.status === 'none' || (strong && !(med.status === 'one' && med.score >= SURE)))) return { type: 'brief' };
  }
  // A bare "हाँ" / "नहीं" with no question pending: say there is no question (never a guess, never the AI).
  const BARE = new Set([...W.yes, ...W.no, ...N(['जी', 'ji', 'ठीक', 'है', 'hai'])]);
  if (line.size <= 4 && line.tokens.every((t) => BARE.has(t)) && (line.has(W.yes) || line.has(W.no))) return { type: line.has(W.no) ? 'no' : 'yes' };
  // "what can you do", "features batao": what it does, with examples.
  if (line.has(CAN_DO)) return { type: 'chat', kind: 'can' };
  // Whole-shop questions that name no medicine: how many bills, who owes most, profit, taking back the last bill.
  if (findMedicine(line.tokens, ctx.meds).status === 'none' && !firstNumber(line)) {
    if (line.has(BILL_COUNT)) return { type: 'ask.sales', period: 'today' };
    if (line.has(OWES_MOST)) return { type: 'ask.udhaarAll' };
    if (line.has(PROFIT)) return { type: 'chat', kind: 'profit' };
    if (line.has(PRINT)) return { type: 'chat', kind: 'print' };
    // Only "last bill" / "पिछला बिल" said together is a saved bill: "is bill ko cancel karo last wala" is the open one,
    // "bill ka last item" a line on it. "pichla bill wapas bhej do" sends it again; "delete nahi karna" is told not to.
    const lastBill = line.tokens.some((w, k) => (W.last.includes(w) || PREVIOUS.includes(w)) && W.bill.includes(line.tokens[k + 1] ?? ''));
    if (lastBill && (line.has(W.cancel) || line.has(UNDO_BILL)) && !line.has(W.send) && !line.has(NOT_DONE)) return { type: 'bill.undoLast' };
  }
  // "दवा", "पत्ता", "medicine" alone: ask which one.
  if (line.size <= 2 && line.tokens.every((t) => GENERIC.has(t) || BARE.has(t))) return { type: 'chat', kind: 'which' };
  // "बिल भेज दो", "send the bill", "व्हाट्सएप पर भेज दो" (not the order list): the customer's last bill.
  if ((line.has(W.bill) && line.has(W.send)) || (line.has(WHATSAPP) && !line.has(W.orderW) && !line.has(W.list) && !line.has(N(['सप्लायर', 'supplier'])))) return { type: 'bill.send' };
  // "नया ग्राहक जोड़ो राहुल शर्मा", "add new supplier", "नई दवा जोड़ो meftal spas" (not a stock-in: "नई दवा X आई").
  if (!line.has(W.arrived) && !line.has(W.batch)) {
    const made = newRecord(line);
    if (made) return made;
  }
  const shelf = stockAll(line, ctx);
  if (shelf) return shelf;
  if (line.has(W.bill) && line.has(W.cancel) && !line.has(N(['मत', 'mat', "don't", 'dont']))) return { type: 'bill.cancel' };
  if (line.has(W.navTrigger)) {
    const screen = SCREENS.find(([, words]) => line.has(words));
    if (screen) return { type: 'nav', screen: screen[0] };
    const who = customerName(line);
    if (who && matchName(who, ctx.customers)) return { type: 'nav', screen: 'udhaar' };
  }
  const match = findMedicine(line.tokens, ctx.meds);
  if (match.status === 'none') {
    if (line.has(W.list) || line.has(W.send)) return { type: 'order.list' };
    // "कितनी उधारी है", "total udhaar kitna hai": the whole shop's udhaar.
    // A name that is only question words ("कितना है", "is due") is no customer.
    if (line.has(UDHAAR) && !firstNumber(line) && (line.has(W.howMuch) || line.has(W.total))) {
      const who = customerName(line);
      if (!who || who.split(' ').every((w) => NOT_A_NAME.has(w))) return { type: 'ask.udhaarAll' };
    }
    // Sales first: "आज का गल्ला कितना हुआ" has the bill-total words too.
    if (line.has(W.sales)) return { type: 'ask.sales' };
    if (line.has(W.total)) return { type: 'bill.total' };
    if (line.has(W.expiry) && line.has(W.question)) return { type: 'ask.expiry' };
    // Money owed or paid by a person.
    const meSe = line.tokens.findIndex((x, i) => (x === normalize('से') || x === 'se') && ['में', 'me', 'mein'].map(normalize).includes(line.tokens[i - 1]));
    const amount0 = (meSe >= 0 ? firstNumber(line, new Set(Array.from({ length: meSe + 1 }, (_, i) => i))) : null) ?? firstNumber(line);
    // "पिंटू को 1 50 उधार दिए": a recogniser writes 150 as "1 50". A single digit followed by two written digits, with no
    // unit, is one amount; the read-back says ₹150 before anything is written.
    const next = amount0 && !amount0.unit ? line.tokens[amount0.end] : undefined;
    const amount = amount0 && /^[1-9]$/.test(line.tokens[amount0.at]) && next && /^\d\d$/.test(next) ? { ...amount0, value: amount0.value * 100 + Number(next), end: amount0.end + 1 } : amount0;
    // "शर्मा जी 200 उधार": with no का/ने, the person is whatever comes before the amount.
    // "आधा दिया", "500 करोड़": an amount under a rupee or over ten lakh is not a counter payment; it is asked again.
    if (amount && (amount.value < 1 || amount.value > 1000000) && (line.has(W.paid) || line.has(UDHAAR) || line.has(W.owe))) return { type: 'unclear', guesses: [] };
    // "शर्मा जी दे गए 2350": the amount said after the verb; the name ends where the verb starts.
    const verbAt = line.tokens.findIndex((t) => PAY_VERB.has(t));
    const nameEnd = amount ? (verbAt > 0 && verbAt < amount.at ? verbAt : amount.at) : 0;
    const nameBefore = () => customerName(line) ?? (amount && nameEnd > 0 ? cleanName(line.tokens.slice(0, nameEnd)).join(' ') || null : null);
    // The person a credit line is about: a known customer if the line names one anywhere ("write 500 in Sunita's
    // account"), else a short name-like phrase. Never a whole sentence ("account me 500 likh do sunita").
    let relation = false;
    const who = (candidate: string | null): string | null => {
      const edged = (words: string[]) => words.filter((t, i, a) => !((i === 0 || i === a.length - 1) && NAME_EDGE.includes(t))).join(' ');
      // "gupta ji dhai sau ka udhaar ...": the amount is not part of Gupta ji's name. A name that is not on the list
      // keeps every word said ("abdul sattar").
      const plain = candidate ? edged(candidate.split(' ').filter((t) => !/^\d+$/.test(t) && !NUMBER_WORDS.has(t))) : '';
      const c = plain && wholeKnown(plain, ctx.customers) ? plain : candidate ? edged(candidate.split(' ')) : '';
      const words = c.split(' ').filter(Boolean);
      // A known customer only when every word said is theirs: "Sunita's son" is not Sunita Didi.
      const found = c ? matchName(c, ctx.customers) : null;
      if (wholeKnown(c, ctx.customers)) return c;
      // A new person said as a name ("राहुल शर्मा", "गुप्ता जी") stays a new person, never a known one sharing a word.
      // Someone related to a known customer ("Ramesh ke bhai", "Sunita's son") is not decided by the rules: no name,
      // so the line gets a question back instead of landing on Ramesh.
      const digits = (candidate ?? '').split(' ').some((t) => /\d/.test(t));
      if (found) { relation = true; return null; }
      if (words.length && !digits && words.length <= 3 && !words.some((t) => isKnownWord(t) && !HONORIFIC_WORDS.includes(t))) return c;
      // Only a sentence with no name in front ("account me 500 likh do Sunita ke", "write 500 in Sunita's account")
      // is searched for a known customer.
      if (c && !digits) return null;
      const known = nameInText(line.tokens.join(' '), ctx.customers);
      return known ? ctx.customers.find((x) => x.id === known.id)!.name : null;
    };
    const owes = line.has(W.owe) || line.has(W.oweLater);
    // "500 नहीं दिए" (did not pay), "रमेश की पत्नी को 300" (someone else): not a credit line the rules decide.
    if (amount && (line.has(W.paid) || owes || line.has(UDHAAR)) && (line.has(NEGATION) || line.has(RELATIONS))) return { type: 'unclear', guesses: [] };
    // "रमेश का उधार 500 कम कर दो", "गुप्ता जी ने 500 गूगल पे किए, खाते से कम कर दो": less credit is money in.
    const LESS_W = N(['कम', 'kam', 'घटा', 'घटाओ', 'ghata', 'ghatao', 'reduce', 'minus', 'less']);
    // On a khaata line (no "उधार") only "कम" as the verb counts ("खाते से कम कर दो"), and never beside a writing verb
    // ("खाते में 300 लिख दो, कैश कम था" is credit given).
    const lessVerb = line.tokens.some((t, k) => LESS_W.includes(t) && N(['कर', 'kar', 'करो', 'karo', 'करना', 'karna', 'कीजिए', 'kijiye', 'करें', 'karein']).includes(line.tokens[k + 1] ?? ''))
      && !line.has(N(['लिख', 'likh', 'लिखो', 'likho', 'जोड़', 'jod', 'जोड़ो', 'jodo', 'add', 'डाल', 'daal', 'dal', 'डालो', 'daalo', 'और', 'aur']));
    if (amount && ((line.has(UDHAAR) && line.has(LESS_W)) || (line.has(W.account) && lessVerb))) {
      const name = who(customerName(line));
      if (name) return { type: 'udhaar.pay', customerName: name, amount: amount.value };
    }
    // "सुनीता दीदी को 400 उधार दिया": को marks who was given credit.
    const ko = line.indexOf(N(['को', 'ko']));
    if (amount && ko > 0 && owes) {
      const name = who(line.tokens.slice(0, ko).join(' '));
      if (name) return { type: 'udhaar.give', customerName: name, amount: amount.value };
      if (relation) return { type: 'unclear', guesses: [] };
    }
    // "गुप्ता जी से 300 आ गए": money came in from a known customer.
    const se = line.indexOf(N(['से', 'se']));
    if (amount && se > 0 && line.has(N(['आ गए', 'आ गये', 'आए', 'आये', 'मिले', 'मिल गए', 'aa gaye', 'mil gaye', 'received', 'वसूल', 'vasool', 'wasool', 'aa gye', 'आए हैं'])) && !line.has(N(['वसूल करना', 'vasool karna', 'wasool karna', 'लेना है', 'lena hai'])) && matchName(line.tokens.slice(0, se).join(' '), ctx.customers)) {
      return { type: 'udhaar.pay', customerName: who(line.tokens.slice(0, se).join(' ')) ?? line.tokens.slice(0, se).join(' '), amount: amount.value };
    }
    // "put 200 on Gupta ji's account", "शर्मा जी के खाते में 200 डाल दो": an amount onto an account is credit given.
    if (amount && line.has(W.account) && !line.has(W.paid)) {
      const name = who(customerName(line));
      if (name) return { type: 'udhaar.give', customerName: name, amount: amount.value };
    }
    if (amount && line.has(W.paid) && !line.has(W.payLater)) {
      const name = who(nameBefore());
      if (name) return { type: 'udhaar.pay', customerName: name, amount: amount.value };
    }
    if (amount && owes) {
      const name = who(nameBefore());
      if (name) return { type: 'udhaar.give', customerName: name, amount: amount.value };
    }
    if (!amount && line.has(W.howMuch) && (line.has(W.owe) || line.has(W.howMuch))) {
      const name = customerName(line);
      if (name) return { type: 'ask.udhaar', customerName: name };
    }
    const pay = payment(line);
    if (pay) return pay;
    if (arrivalSaid(line) || line.has(W.batch)) return stockIn(line, ctx.meds, ctx.suppliers);
    if (line.has(W.who)) return { type: 'chat', kind: 'who' };
    if (line.has(W.thanks)) return { type: 'chat', kind: 'thanks' };
    // "do hi kar do", "teen hi dena": a Latin "hi" beside a number or a verb is ही (only), not hello.
    const onlyHi = !line.has(W.greet.filter((w) => w !== 'hi')) && (!!firstNumber(line) || line.has(N(['kar', 'karo', 'कर', 'करो', 'dena', 'de', 'lena'])));
    if (line.has(W.greet) && !onlyHi) return { type: 'chat', kind: 'greet' };
    if (match.other) return { type: 'unclear', guesses: match.guesses, notStocked: match.other };
    // "domperidone hai kya": a salt no medicine of the shop has. Said plainly; sound-alike names are not offered for it.
    // An order line still goes on to the catalogue: a medicine the shop does not keep yet can be ordered by its salt.
    const salt = ctx.pending || line.has(W.orderW) || line.hasPrefix(W.orderPrefix) ? null : saltNamed(line.tokens);
    if (salt && !shopHasSalt(salt.key, ctx.meds)) return { type: 'unclear', guesses: [], salt };
    return { type: 'unclear', guesses: match.guesses };
  }
  if (arrivalSaid(line) || line.has(W.batch) || (line.has(W.expiry) && firstNumber(line, match.used))) return stockIn(line, ctx.meds, ctx.suppliers);
  // A supplier named in a line with a medicine (and nothing arriving) is an order: "श्री फार्मा को बोलना है 5 बोतल डाइजीन".
  const rest = line.tokens.filter((_, i) => !match.used.has(i)).join(' ');
  // A customer is spoken of with जी / दीदी / भैया ("शर्मा जी को दो पत्ते दे दो" is a sale to Sharma ji, not an order).
  const customerSaid = !!honorificName(line, ctx.customers);
  // "... कम पड़ जाएगा, बोल देना लक्ष्मी को": running short is not an action, but telling a supplier is an order.
  const toldSupplier = line.has(TELL);
  const supplierSaid = !!rest && (!line.has(W.notArrived) || toldSupplier) && !customerSaid && supplierIn(rest, ctx.suppliers);
  if (match.status === 'ambiguous') {
    return { type: 'ambiguous', candidates: match.candidates, then: withMedicine(line, one(match.candidates[0], 1, [...match.used]), supplierSaid), salt: match.salt };
  }
  let intent = withMedicine(line, match, supplierSaid);
  // "दो पत्ते डोलो और एक meftal": a name after a quantity or "और" that is not the shop's is said back, never dropped.
  if (intent.type === 'bill.add' || intent.type === 'many') {
    const unknown = line.tokens.filter((t, i) => !match.used.has(i) && namedLater(line, i) && looksLikeName(t));
    if (unknown.length) intent = withUnknown(intent, unknown);
  }
  // "शर्मा जी को दो पत्ते टेल्मा": the bill is Sharma ji's, so "उधार" later needs no name.
  if (customerSaid && intent.type === 'bill.add') {
    const name = ctx.customers.find((x) => x.id === honorificName(line, ctx.customers))?.name;
    if (name) intent = { ...intent, customerName: name };
  }
  if (match.status === 'many') {
    // Ask about each look-alike group in turn; the first candidate is the placeholder the answer replaces.
    for (let g = match.choices.length - 1; g >= 0; g--) {
      const c = match.choices[g];
      if (c) intent = { type: 'ambiguous', candidates: c, then: intent, salt: match.salts?.[g] ?? undefined };
    }
  }
  return intent;
}

/**
 * Whether a line sounds like talk about a medicine: a quantity or unit, asking for one or whether the shop has it,
 * missing it, ordering it, or stock arriving. The medicine catalogue is consulted only then, because 132,361 real
 * brand names include everyday words ("Water", "Match", "Dard").
 */
export function medicineTalk(text: string): boolean {
  const line = new Line(text);
  // "मत देना", advice questions ("ले सकते हैं क्या"): not a request the shop should act on.
  if (line.has(N(['मत', 'mat', "don't", 'dont'])) || line.has(NOT_SALE)) return false;
  return firstNumber(line) !== null || line.tokens.some((t) => unitOf(t) !== null) || line.has(HAVE) || line.has(W.missed) || line.has(W.out) || line.has(W.orderW) || line.has(W.arrived) || line.has(W.stockQ);
}

/** Every word the parser already knows (units, verbs, question, money, expiry and month words): never a brand name. */
let known: Set<string> | null = null;
export function isKnownWord(normalizedWord: string): boolean {
  known ??= new Set([...Object.values(W).flat(), ...Object.keys(MONTHS), ...HAVE].flatMap((p) => p.split(' ')).filter(Boolean));
  return known.has(normalizedWord);
}

/** A command to add a customer, supplier or medicine, with the name that followed (null when none was said). */
function newRecord(line: Line): Intent | null {
  const rest = () => { const r = line.tokens.filter((t) => !RECORD_WORDS.has(t)).join(' '); return r || null; };
  if (line.has(NEW_CUSTOMER)) return { type: 'customer.add', name: rest() };
  if (line.has(NEW_SUPPLIER)) return { type: 'supplier.add', name: rest() };
  if (line.has(NEW_MEDICINE)) return { type: 'medicine.add', spokenName: rest() };
  return null;
}

/**
 * The customer spoken of with जी / दीदी / भैया: the one or two words before it, matched as a whole name.
 * "शर्मा जी को" is Sharma ji; "राहुल शर्मा जी को" is not (Rahul is a different person).
 */
function honorificName(line: Line, customers: { id: string; name: string }[]): string | null {
  const at = line.tokens.findIndex((t, i) => i > 0 && HONORIFIC_WORDS.includes(t));
  if (at < 0) return null;
  const two = at >= 2 ? matchName(line.tokens.slice(at - 2, at).join(' '), customers) : null;
  if (two) return two.id;
  const before = line.tokens[at - 2];
  // A name-like word before the one-word match is part of the name ("राहुल शर्मा"): then it is someone else.
  if (before && !/^\d+$/.test(before) && !readNumber([before], 0) && !isKnownWord(before) && before.length > 2) return null;
  return matchName(line.tokens[at - 1], customers)?.id ?? null;
}

/** Stock arriving: "माल आया", "dolo ka maal aa gaya 50 strips", not a question about it. */
export function arrivalSaid(line: Line): boolean {
  // "kitna maal hai" asks about the stock; it does not record any arriving.
  if (line.has(W.howMuch) && !firstNumber(line)) return false;
  // "मैं घर से आया हूं", "हम लोग आए हैं": someone said they came; stock never arrives in the first person.
  if (line.has(N(['मैं', 'मै', 'main', 'हूं', 'हूँ', 'hoon', 'hun', 'हम', 'hum']))) return false;
  // "राहुल आया था", "वो कल आया था": a story about someone; a delivery being recorded says how much came.
  if (line.has(N(['था', 'थी', 'थे', 'tha', 'thi'])) && !firstNumber(line)) return false;
  // "... lene aayi thi": a customer came for it; nothing came in.
  // "... jaldi karo bhaiya bus आ गई": something other than stock came (a bus, a customer, the rain).
  const COMES = '(aaya|aayi|aaye|aai|आया|आई|आए|आये|aa gaya|aa gayi|aa gaye|aa gai|आ गया|आ गई|आ गए|आ गये)';
  const OTHER = '(bus|बस|train|ट्रेन|auto|ऑटो|gaadi|गाड़ी|customer|ग्राहक|grahak|baarish|बारिश|मेहमान|mehmaan|time|टाइम|number|नंबर|aunty|auntie|आंटी|uncle|अंकल|madam|मैडम|didi|दीदी|bhabhi|भाभी|aadmi|आदमी|ladka|लड़का|ladki|लड़की|amma|अम्मा|dada|दादा|dadi|दादी|patient|पेशेंट|mareez|मरीज़|मरीज)';
  const rest = new Line(line.tokens.join(' ').replace(new RegExp(`(^| )((lene|लेने)|${OTHER}) ${COMES}(?= |$)`, 'g'), ' '));
  return rest.has(W.arrived) && !line.has(W.notArrived) && !askedIfArrived(line) && !line.has(LYING);
}

/** A word right after a quantity, a unit, "और" or "एक": where a medicine's name would be said. */
function namedLater(line: Line, i: number): boolean {
  const prev = line.tokens[i - 1];
  return !!prev && (/^\d+$/.test(prev) || !!readNumber([prev], 0) || !!unitOf(prev) || NAME_JOIN.includes(prev));
}
/** Could be a medicine's name: not a number, unit, known word or common word, at least three letters. */
export function looksLikeName(t: string): boolean {
  return !/^\d+$/.test(t) && !readNumber([t], 0) && !unitOf(t) && !isKnownWord(t) && !GENERIC.has(t) && !NAME_JOIN.includes(t)
    && !BARE_WORDS.has(t) && t.replace(/[^a-zऀ-ॿ]/g, '').length >= 3 && !isNeverMedicine(t);
}
function withUnknown(i: Intent, unknown: string[]): Intent {
  if (i.type === 'bill.add') return { ...i, unknown };
  if (i.type === 'many') {
    const at = i.intents.findIndex((x) => x.type === 'bill.add');
    if (at >= 0) return { ...i, intents: i.intents.map((x, k) => (k === at ? withUnknown(x, unknown) : x)) };
  }
  return i;
}
