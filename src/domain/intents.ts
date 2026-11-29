import type { Product } from './catalogue';
import { findMedicine, isNeverMedicine, matchName, nameInText, normalize, SURE, wordScore, type MedMatch } from './match';
import { readNumber } from './numbers';
export { canon } from './vocabulary';
export { numbersSaid } from './line';
import type { Period } from './periods';
import type { Medicine, SaleUnit, Screen } from './types';
import { ASKED, BARE_WORDS, CAN_DO, GENERIC, GENERIC_SUPPLIER, GIVE, HAVE, HONORIFIC_WORDS, LETTERS, GO_AHEAD, LYING, MAKE_BILL, MEANING, MONTHS, N, NOT_A_PERSON, NAME_JOIN, NEGATION, cleanName, BOX, RELATIONS, NEW_CUSTOMER, NEW_MEDICINE, NEW_SUPPLIER, NOT_A_NAME, NOT_SALE, OPTION_WORDS, RECORD_WORDS, TELL, UDHAAR, W, WHATSAPP } from './vocabulary';
import { defaultUnit, firstNumber, Line, one, unitOf, verbDo } from './line';
import { askedIfArrived, bulkWipe, creditQuestion, customerIn, recordsQuestion, stockAll } from './questions';

export type Pending =
  /** words: the question's own words, which a yes may say back ("हाँ उधार लिख दो"). */
  | { kind: 'yesno'; words?: string[] }
  | { kind: 'choose'; candidates: Medicine[] }
  | { kind: 'qty'; medicine: Medicine }
  | { kind: 'kind'; medicine: Medicine }
  | { kind: 'reply' }
  | { kind: 'name' }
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
export type BillItem = { medicine: Medicine; qty: number; unit: SaleUnit; sure: boolean; readBack?: boolean };

export type Intent =
  | { type: 'bill.add'; items: BillItem[]; customerName?: string; unknown?: string[]; askName?: boolean }
  | { type: 'ask.meaning'; item: BillItem }
  | { type: 'bill.remove'; medicine: Medicine }
  | { type: 'bill.total' }
  | { type: 'bill.pay'; payment: Payment; customerName: string | null }
  | { type: 'bill.cancel' }
  | { type: 'demand'; medicine: Medicine; sure: boolean }
  | { type: 'stockout'; medicine: Medicine; sure: boolean }
  | { type: 'stockin'; medicine: Medicine | null; spokenName: string | null; qty: number | null; unit: SaleUnit | null; supplierName: string | null; batchNo: string | null; expiry: string | null; mrp: number | null }
  | { type: 'order.add'; medicine: Medicine; qty: number | null; readBack?: boolean; supplierName?: string }
  | { type: 'order.list' }
  /** "ज़िंकोविट ऑर्डर से हटाओ", "zincovit ka order cancel karo": off the order book (asked first). */
  | { type: 'order.remove'; medicine: Medicine }
  /** Customers' messages asking whether a medicine is in stock: answered one by one. */
  | { type: 'requests' }
  | { type: 'ask.stock'; medicine: Medicine }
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
  /** "रमेश वर्मा को याद दिलाओ": a WhatsApp reminder of what they owe (null: the customer just discussed). */
  | { type: 'udhaar.remind'; customerName: string | null }
  | { type: 'nav'; screen: Screen }
  | { type: 'ambiguous'; candidates: Medicine[]; then: Intent }
  | { type: 'many'; intents: Intent[] }
  | { type: 'ask.kind'; medicine: Medicine }
  | { type: 'yes' }
  | { type: 'no' }
  | { type: 'chose'; medicine: Medicine }
  | { type: 'qty'; qty: number; unit: SaleUnit }
  | { type: 'reply'; inStock: boolean }
  | { type: 'name'; name: string }
  | { type: 'chat'; kind: 'greet' | 'thanks' | 'who' | 'can' | 'which' }
  /** Send the customer their last bill (WhatsApp). */
  | { type: 'bill.send' }
  | { type: 'brief' }
  /** notStocked.real: the strengths the brand really comes in (from the medicine catalogue), when known. */
  | { type: 'unclear'; guesses: Medicine[]; notStocked?: { medicine: Medicine; said: string; real?: number[] } }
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
  ['orders', N(['ऑर्डर', 'order', 'orders'])], ['udhaar', N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'खाता', 'khata', 'credit'])],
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
function quantities(line: Line, m: MedMatch): { medicine: Medicine; qty: number | null; unit: SaleUnit | null }[] {
  const named = namesAndPositions(m).map((x) => ({ ...x, start: Math.min(...x.pos), end: Math.max(...x.pos), qty: null as number | null, unit: null as SaleUnit | null }));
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
    const r = readNumber(line.tokens, i);
    if (!r) continue;
    let j = i + r.len;
    const unit = unitOf(line.tokens[j]);
    if (unit) j++;
    let k = j;
    while (k < line.size && W.numFiller.includes(line.tokens[k])) k++;
    const after = named.find((n) => n.start === k && n.qty === null);
    const before = unit ? [...named].reverse().find((n) => n.end < i && n.qty === null) : undefined;
    // "डोलो के दो पत्ते": a number after the medicine and its के/का/की belongs to that medicine.
    const ofPrev = W.numFiller.includes(line.tokens[i - 1]) ? named.find((n) => n.end === i - 2 && n.qty === null) : undefined;
    // "टेल्मा 40 दो": a bare number right after the name, ending the line, is the quantity.
    const trailing = !unit && j >= line.size ? named.find((n) => n.end === i - 1 && n.qty === null) : undefined;
    // Name-first speech ("dolo do patta, combiflam ek patta"): a number belongs to the medicine just before it.
    const firstNum = line.tokens.findIndex((_, x) => !used.has(x) && !!readNumber(line.tokens, x) && strengthEnd(x) < 0);
    const nameFirst = named.length > 0 && Math.min(...named.map((n) => n.start)) < firstNum;
    const prevNear = nameFirst ? [...named].reverse().find((n) => n.end < i && n.qty === null && line.tokens.slice(n.end + 1, i).every((x) => W.numFiller.includes(x) || W.filler.includes(x))) : undefined;
    const target = prevNear ?? ofPrev ?? after ?? before ?? trailing;
    if (target) { target.qty = r.value; target.unit = unit; i = j - 1; }
  }
  return named.map(({ medicine, qty, unit }) => ({ medicine, qty, unit }));
}

/** Does the line name a supplier by its distinctive word ("Lakshmi", "Aastha", not "Pharma")? */
function supplierIn(text: string, suppliers: { id: string; name: string }[]): boolean {
  const own = suppliers.map((sp) => ({ id: sp.id, name: normalize(sp.name).split(' ').filter((w) => !GENERIC_SUPPLIER.has(w)).join(' ') })).filter((sp) => sp.name);
  const m = nameInText(text, own);
  if (m && m.score >= 0.85) return true;
  // A name made only of common words ("Shree Pharma Distributors") must be said with at least two of them.
  const said = normalize(text).split(' ');
  return suppliers.some((sp) => {
    const words = normalize(sp.name).split(' ');
    if (words.some((w) => !GENERIC_SUPPLIER.has(w))) return false;
    return words.filter((w) => said.some((t) => wordScore(t, w) >= 0.75)).length >= 2;
  });
}

function personBefore(line: Line, ends: string[]): string | null {
  const i = line.indexOf(ends);
  return i > 0 ? line.tokens.slice(0, i).join(' ') : null;
}

/** "रमेश वर्मा के नाम दो पत्ते डोलो", "two dolo for Ramesh": a sale in a known customer's name, without the word बिल. */
const FOR_NAME = N(['के नाम', 'ke naam', 'ke nam', 'naam se', 'नाम से', 'for', 'के लिए', 'ke liye', 'ke lie']);

/** Words at the edge of a spoken name that are not part of it: "for ramesh", "sunita ke". */
const NAME_EDGE = N(['for', 'of', 'to', 'from', 'ka', 'ki', 'ke', 'का', 'की', 'के', 'in', 'me', 'mein', 'में', 'account', 's', 'has', 'also']);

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
  if (month === null || year === null) return null;
  if (year < 100) year += 2000;
  return `${year}-${String(month).padStart(2, '0')}`;
}

function stockIn(line: Line, meds: Medicine[]): Intent {
  const t = line.tokens;
  const markers = [line.indexOf(W.batch), line.indexOf(W.expiry), line.indexOf(W.mrp)].filter((i) => i >= 0).sort((a, b) => a - b);
  const segEnd = (start: number) => markers.find((x) => x > start) ?? t.length;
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
    // "डोलो के 20 पत्ते आए आस्था से": the supplier can come after "आए" too.
    const lastArrived = t.reduce((at, x, k) => (W.arrived.includes(x) && k < fromHi ? k : at), -1);
    const from = lastArrived >= 0 && lastArrived < fromHi ? lastArrived + 1 : 0;
    supplierName = t.slice(from, fromHi).filter((x) => !W.arrivedAux.includes(x)).join(' ') || null;
    for (let k = from; k <= fromHi; k++) mask.add(k);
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
  const said = numbers.find((n) => n.unit) ?? numbers[0] ?? null;
  // "2 डिब्बे": how many strips is asked in the next step.
  const qty = said && BOX.includes(line.tokens[said.end - 1]) && medicine?.unit === 'strip' ? null : said;
  const strength = said?.unit ? numbers.find((n) => !n.unit && n.at < said.at) ?? null : null;
  const own = medicine ? (medicine.name.match(/\d+/g) ?? []).map(Number) : [];
  if (medicine && strength && own.length && !own.includes(strength.value)) medicine = null;
  const nameWords = visible.filter((x, i) => x !== '·' && !(said && i >= said.at && i < said.end) && !W.arrived.includes(x) && !W.numFiller.includes(x) && !W.stockNoise.includes(x) && !W.arrivedAux.includes(x) && !W.filler.includes(x) && !unitOf(x) && !readNumber([x], 0));
  if (strength) nameWords.push(String(strength.value));
  const intent: Extract<Intent, { type: 'stockin' }> = {
    type: 'stockin',
    medicine,
    spokenName: medicine ? null : nameWords.join(' ') || null,
    qty: qty?.value ?? null,
    unit: qty?.unit ?? null,
    supplierName,
    batchNo: batchTokens && batchTokens.length ? batchLetters(spokenDigits(batchTokens).join('')).toUpperCase() : null,
    // "अप्रैल 2027 एक्सपायरी": the word can come after the date; a month name with a year anywhere also counts.
    expiry: (expiryTokens ? parseExpiry(expiryTokens) : null) ?? (t.some((x) => MONTHS[x]) ? parseExpiry(t.filter((_, i) => !(said && i >= said.at && i < said.end) && !(match.status === 'one' && match.used.has(i)))) : null),
    mrp: mrpTokens ? readNumber(mrpTokens, 0)?.value ?? null : null,
  };
  // "ग्लाइकोमेट के 10 पत्ते आए" with Glycomet 500, GP 1 and GP 2 on the list: which one is asked, never a new medicine.
  if (match.status === 'ambiguous' && !strength) return { type: 'ambiguous', candidates: match.candidates, then: { ...intent, medicine: match.candidates[0], spokenName: null } };
  return intent;
}

const JUST_YES = new Set([...W.yes, ...W.send, ...W.filler, ...N(['कर', 'करो', 'करें', 'करिए', 'दो', 'दे', 'दें', 'दीजिए', 'do', 'de', 'karo', 'kar', 'kardo', 'save', 'सेव', 'बिल', 'bill',
  'go', 'ahead', 'please', 'डाल', 'डालो', 'daal', 'dalo', 'लिख', 'लिखो', 'likh', 'likho', 'ले', 'लो', 'le', 'lo', 'रख', 'रखो', 'rakh', 'rakho', 'जोड़', 'जोड़ो', 'jod', 'jodo', 'add', 'ऐड',
  'हो', 'गया', 'ho', 'gaya', 'अच्छा', 'accha', 'achha', 'acha', 'चलो', 'chalo', 'बढ़िया', 'badhiya', 'fine', 'good', 'great', 'perfect', 'ऑर्डर', 'order', 'में', 'mein', 'me',
  'स्टॉक', 'stock', 'लिस्ट', 'list', 'भेजो', 'bhejo', 'दिया', 'diya', 'yup', 'yep', 'of', 'course', 'ना', 'na', 'हांजी', 'haanji', 'जी', 'ji', 'हैं', 'hain', 'है', 'hai', 'रद्द', 'radd', 'cancel', 'कैंसल',
  'बना', 'बनाओ', 'bana', 'banao', 'बस', 'bas', 'इतना', 'itna', 'ही', 'hi', 'प्रिंट', 'print', 'सर', 'फिर', 'phir', 'भी', 'bhi',
  'confirm', 'confirmed', 'right', 'record', 'yes', 'sure', 'the', 'thats', 's', 'that', 'its', 'all', 'पैसे', 'paise', 'मिल', 'मिले', 'mil', 'गए', 'gaye', 'बिलकुल', 'please'])].flatMap((w) => w.split(' ')));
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
  // The question's own words said back are part of the yes ("हाँ उधार लिख दो" to "₹300 उधार लिख दूं?").
  const echo = new Set([...(words ?? []), ...medWords]);
  if ((body.has(W.yes) || body.has(W.send)) && body.tokens.every((t) => JUST_YES.has(t) || echo.has(t))) return { type: 'yes' };
  // Only a yes and nothing more is a yes: "हाँ UPI से", "हाँ 600", "हाँ रुको", "yes but 400" say something else,
  // and run as what they say (or the question is asked again). Saving on half of a sentence saves the wrong thing.
  if ((line.has(W.yes) || line.has(W.send)) && line.tokens.every((t) => JUST_YES.has(t))) return { type: 'yes' };
  // "जी" on its own answers a question with yes.
  if (line.tokens.length === 1 && (line.tokens[0] === normalize('जी') || line.tokens[0] === 'ji')) return { type: 'yes' };
  if (line.has(W.yes) || line.has(W.send)) return null;
  // A bare "रद्द / cancel" backs out of the question; "हाँ रद्द करो" stays a yes (checked above).
  if (line.has(W.cancel)) return { type: 'no' };
  return null;
}

// "कितना", not "बाकी": "बाकी नकद" (the rest in cash) settles the bill.
const HOW_MUCH = N(['कितना', 'kitna', 'कितने', 'kitne', 'कितनी', 'kitni', 'how much', 'how many']);
function payment(line: Line): Intent | null {
  // "आज कितना cash आया" asks; "रमेश ने उधार चुका दिया" is money that came in. Neither settles the open bill.
  if (line.has(HOW_MUCH)) return line.has(W.cashW) || line.has(W.upiW) ? { type: 'ask.sales', period: 'today' } : null;
  if (line.has(W.account) && line.has(W.paid) && !line.has(W.payLater)) return null;
  if (line.has(W.cashW)) return { type: 'bill.pay', payment: 'cash', customerName: null };
  if (line.has(W.upiW)) return { type: 'bill.pay', payment: 'upi', customerName: null };
  if (line.has(W.account) || line.has(W.laterPay)) return { type: 'bill.pay', payment: 'udhaar', customerName: customerName(line) };
  return null;
}

function answer(line: Line, p: Pending, ctx: ParseCtx): Intent {
  const unclear: Intent = { type: 'unclear', guesses: [] };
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
      const n = firstNumber(line);
      return n ? { type: 'qty', qty: n.value, unit: n.unit ?? defaultUnit(p.medicine) } : unclear;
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
      const name = kept.length ? normalize(kept.join(' ')) : '';
      return name ? { type: 'name', name } : unclear;
    }
    case 'payment':
      return payment(line) ?? unclear;
    case 'pick': {
      // "आखिरी वाला हटाओ", "कितना UPI आया": a command or a question, not a tap on a chip.
      if (line.has(W.remove) || line.has(W.howMuch)) return unclear;
      const at = ordinal(line, p.labels.length);
      if (at !== null) return { type: 'pick', index: at, ordinal: true };
      const by = byLabel(line, p.labels);
      return by === null ? unclear : { type: 'pick', index: by, ordinal: false };
    }
  }
}

/**
 * A position among n options: "पहला", "second one", "तीसरा वाला", "आखिरी", "option 2", "नंबर दो".
 * A bare number counts only when the line is that number and option words, so "दो पत्ते डोलो" is not "option 2".
 */
function ordinal(line: Line, n: number): number | null {
  const ok = (i: number) => (i >= 0 && i < n ? i : null);
  const words: [string[], number][] = [[W.first, 0], [W.second, 1], [W.third, 2], [W.fourth, 3]];
  const named = (list: string[]) => line.tokens.some((t) => list.includes(t) && !/^\d+$/.test(t));
  for (const [list, i] of words) if (named(list)) return ok(i);
  if (line.has(W.last)) return ok(n - 1);
  const rest = line.tokens.filter((t) => !OPTION_WORDS.includes(t));
  if (rest.length === 1) {
    const v = readNumber(rest, 0);
    if (v && v.len === 1 && Number.isInteger(v.value)) return ok(v.value - 1);
  }
  return null;
}

/** The option whose own words were said ("Meftal TX वाला"), when exactly one fits best. */
/** Small words that say nothing about which option: "में" in "उधार में" must not pick it for "धंधा कैसा हुआ … में". */
const LABEL_FILLER = new Set(N(['में', 'mein', 'me', 'का', 'की', 'के', 'ka', 'ki', 'ke', 'से', 'se', 'को', 'ko', 'है', 'hai', 'पर', 'par', 'and', 'the', 'to', 'in', 'of', 'by']));

function byLabel(line: Line, labels: string[]): number | null {
  // "दोनों", "both to the order book and the bill": the Both option, though the line also names each.
  const both = labels.findIndex((l) => W.both.includes(normalize(l).split(' ')[0]));
  // "not both, just the bill": the Both option is out, the rest decides.
  const notBoth = both >= 0 && line.has(W.both) && line.has(W.no);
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

/** Builds the intent for a line once the medicine match is known. */
function withMedicine(line: Line, match: MedMatch, supplierSaid = false): Intent {
  const meds = namesAndPositions(match);
  const sure = match.status === 'one' ? match.score >= SURE : true;
  const each = (make: (m: Medicine) => Intent): Intent => (meds.length > 1 ? { type: 'many', intents: meds.map((x) => make(x.medicine)) } : make(meds[0].medicine));
  const out = line.has(W.out);
  const order = line.hasPrefix(W.orderPrefix) || line.has(W.orderW) || supplierSaid;

  // "pan 40 नहीं, pantocid 40 दो पत्ते": a correction. The second medicine is the sale.
  const no = line.indexOf(N(['नहीं', 'nahi', 'nahin', 'no']));
  if (meds.length === 2 && no > Math.max(...meds[0].pos) && no < Math.min(...meds[1].pos) && firstNumber(line, match.status === 'none' ? new Set() : match.used)) {
    const q = quantities(line, match)[1];
    return { type: 'bill.add', items: [{ medicine: meds[1].medicine, qty: q.qty ?? 1, unit: q.unit ?? defaultUnit(meds[1].medicine), sure }] };
  }
  // "एक पत्ता निकालो" (take one out for the customer) is a sale; "निकालो" with no quantity removes it from the bill.
  const nikalSale = line.has(N(['निकालो', 'nikalo', 'निकाल', 'nikal'])) && !line.has(N(['हटाओ', 'hatao', 'हटा', 'hata', 'remove', 'delete', 'बिल से', 'bill se'])) && !!firstNumber(line, match.status === 'none' ? new Set() : match.used);
  // "ऑर्डर से हटाओ", "remove from order", "order cancel karo": the order book, never the bill.
  if (line.has(W.orderW) && (line.has(W.remove) || line.has(W.cancel))) return each((m) => ({ type: 'order.remove', medicine: m }));
  if (line.has(W.remove) && !nikalSale) return each((m) => ({ type: 'bill.remove', medicine: m }));
  if (line.has(W.subst)) return each((m) => ({ type: 'ask.substitute', medicine: m }));
  // "customer was asking for allegra but we ran out": someone asked and did not get it, a missed sale.
  if (out && line.has(ASKED)) return each((m) => ({ type: 'demand', medicine: m, sure }));
  if (out && order) {
    const q = quantities(line, match);
    return { type: 'many', intents: meds.flatMap((x, i) => [{ type: 'stockout', medicine: x.medicine, sure } as Intent, { type: 'order.add', medicine: x.medicine, qty: q[i].qty } as Intent]) };
  }
  if (order) {
    const q = quantities(line, match);
    return meds.length > 1 ? { type: 'many', intents: q.map((x) => ({ type: 'order.add', medicine: x.medicine, qty: x.qty })) } : { type: 'order.add', medicine: meds[0].medicine, qty: q[0].qty ?? firstNumber(line, match.status === 'none' ? new Set() : match.used)?.value ?? null };
  }
  if (out && line.has(W.askTag)) return each((m) => ({ type: 'ask.stock', medicine: m }));
  if (out) return each((m) => ({ type: 'stockout', medicine: m, sure }));
  // "is dolo available" asks; "dolo not available" is a customer who did not get it (a missed sale).
  // "zincovit aayi kya": asking whether it came is a stock question, not a missed sale.
  if (askedIfArrived(line)) return each((m) => ({ type: 'ask.stock', medicine: m }));
  if (line.has(W.stockQ) && !line.has(N(['not available', 'unavailable', 'nahi available', 'available nahi', 'available नहीं']))) return each((m) => ({ type: 'ask.stock', medicine: m }));
  if (line.has(W.missed) || line.tokens[0] === 'no') return each((m) => ({ type: 'demand', medicine: m, sure }));
  const q = quantities(line, match);
  // Advice questions, rules ("... मत देना"), chit-chat and the future name a medicine but are not a sale.
  // "मत", the future and "running short" hold even with a quantity ("कल दस पत्ते आएंगे").
  if (line.has(N(['मत', 'mat', "don't", 'dont'])) || line.has(W.notArrived) || (line.has(NOT_SALE) && q.every((x) => x.qty === null))) return { type: 'unclear', guesses: meds.map((x) => x.medicine) };
  // "zero patte": nothing to bill.
  if (q.some((x) => x.qty !== null && x.qty <= 0) || line.has(N(['माइनस', 'minus']))) return { type: 'unclear', guesses: meds.map((x) => x.medicine) };
  return { type: 'bill.add', items: q.map((x) => ({ medicine: x.medicine, qty: x.qty ?? 1, unit: x.unit ?? defaultUnit(x.medicine), sure })) };
}

/** "do patte nahi teen patte dolo": a quantity corrected mid-sentence keeps only the second one. */
function dropCorrections(text: string): string {
  const t = normalize(text).split(' ').filter(Boolean);
  const NO = N(['नहीं', 'nahi', 'nahin', 'no', 'नही']);
  for (let i = 0; i < t.length; i++) {
    const a = readNumber(t, i);
    if (!a) continue;
    let j = i + a.len;
    if (unitOf(t[j])) j++;
    if (NO.includes(t[j]) && readNumber(t, j + 1)) return [...t.slice(0, i), ...t.slice(j + 1)].join(' ');
  }
  return text;
}

export function interpret(text: string, ctx: ParseCtx): Intent {
  // "डोलो नहीं, कैलपोल दे दो", "dolo mat dena, crocin de do": only the part being asked for acts.
  const parts = text.split(/,|।| but | लेकिन | instead /).map((p) => p.trim()).filter(Boolean);
  if (!ctx.pending && parts.length >= 2 && parts.slice(0, -1).every((p) => new Line(p).has(NEGATION)) && new Line(parts[parts.length - 1]).has(GIVE)) {
    return interpret(parts[parts.length - 1], ctx);
  }
  let intent = interpretLine(text, ctx);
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
    const who = line.has(W.bill) || line.has(FOR_NAME) ? customerIn(line, ctx.customers) : null;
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
    if (line.size > 2 && !firstNumber(line) && !medicineTalk(text)) return { ...intent, items: intent.items.map((i) => ({ ...i, sure: false })) };
  }
  return intent;
}

function interpretLine(text: string, ctx: ParseCtx): Intent {
  const line = new Line(ctx.pending ? text : dropCorrections(text));
  if (!line.size) return { type: 'unclear', guesses: [] };
  if (ctx.pending) return answer(line, ctx.pending, ctx);
  // "yes go ahead", "haan bolo" with nothing asked: just a yes.
  if (line.tokens.every((t) => W.yes.includes(t) || GO_AHEAD.includes(t)) && !line.has(W.no)) return { type: 'yes' };
  const wipe = bulkWipe(line, ctx);
  if (wipe) return wipe;
  // "शर्मा जी को उधार मत देना", "combiflam nahi chahiye": a rule or a refusal, never an action.
  if (line.has(N(['मत', 'mat', "don't", 'dont'])) && (line.has(UDHAAR) || line.has(W.account))) return { type: 'unclear', guesses: [] };
  if (line.has(N(['नहीं चाहिए', 'नही चाहिए', 'nahi chahiye', 'nahin chahiye', 'nai chahiye', "don't want", 'not needed', 'no need']))) return { type: 'unclear', guesses: [] };
  // Credit asked about, in any of the ways people ask: one customer's, or the whole shop's.
  if (line.has(W.remind)) return { type: 'udhaar.remind', customerName: customerIn(line, ctx.customers) ?? customerName(line) };
  // "रमेश वर्मा को मैसेज भेजो", "व्हाट्सएप करो": a customer messaged is the credit reminder (a bill is "बिल भेजो").
  if ((line.has(WHATSAPP) || line.has(N(['मैसेज', 'मेसेज', 'message', 'msg']))) && !line.has(W.bill)) {
    const who = customerIn(line, ctx.customers);
    if (who) return { type: 'udhaar.remind', customerName: who };
  }
  // "credit list", "उधार की लिस्ट", "उधार बताओ", "कितना पैसा बाकी है": the credit, never the supplier list or the bill.
  const owedAsk = ((line.has(UDHAAR) || line.has(N(['credit']))) && (line.has(W.list) || line.has(TELL) || line.has(N(['दिखाओ', 'dikhao', 'show']))))
    || (line.has(N(['पैसा', 'पैसे', 'paisa', 'paise', 'money'])) && line.has(N(['बाकी', 'baaki', 'baki', 'pending', 'due', 'लेना', 'lena'])));
  if (owedAsk && !firstNumber(line) && findMedicine(line.tokens, ctx.meds).status === 'none') {
    const who = customerIn(line, ctx.customers);
    return who ? { type: 'ask.udhaar', customerName: who } : { type: 'ask.udhaarAll' };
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
  if (line.has(W.orderListQ) || (line.has(W.list) && line.has(W.orderW))) return { type: 'order.list' };
  if (line.has(W.requestsW)) return { type: 'requests' };
  // "आज का हिसाब" is the day; "शर्मा जी का हिसाब" is Sharma ji's account; "डोलो का हिसाब" is neither.
  if ((line.has(W.brief) || line.has(W.hisab)) && !firstNumber(line)) {
    const who = customerName(line);
    const person = who && !who.split(' ').every((w) => W.dayWords.includes(w)) ? who : null;
    if (person && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'ask.udhaar', customerName: person };
    if (!person && line.has(W.brief) && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'brief' };
  }
  // A bare "हाँ" / "नहीं" with no question pending: say there is no question (never a guess, never the AI).
  const BARE = new Set([...W.yes, ...W.no, ...N(['जी', 'ji', 'ठीक', 'है', 'hai'])]);
  if (line.size <= 4 && line.tokens.every((t) => BARE.has(t)) && (line.has(W.yes) || line.has(W.no))) return { type: line.has(W.no) ? 'no' : 'yes' };
  // "what can you do", "features batao": what it does, with examples.
  if (line.has(CAN_DO)) return { type: 'chat', kind: 'can' };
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
    const amount = (meSe >= 0 ? firstNumber(line, new Set(Array.from({ length: meSe + 1 }, (_, i) => i))) : null) ?? firstNumber(line);
    // "शर्मा जी 200 उधार": with no का/ने, the person is whatever comes before the amount.
    // "आधा दिया", "500 करोड़": an amount under a rupee or over ten lakh is not a counter payment; it is asked again.
    if (amount && (amount.value < 1 || amount.value > 1000000) && (line.has(W.paid) || line.has(UDHAAR) || line.has(W.owe))) return { type: 'unclear', guesses: [] };
    const nameBefore = () => customerName(line) ?? (amount && amount.at > 0 ? cleanName(line.tokens.slice(0, amount.at)).join(' ') || null : null);
    // The person a credit line is about: a known customer if the line names one anywhere ("write 500 in Sunita's
    // account"), else a short name-like phrase. Never a whole sentence ("account me 500 likh do sunita").
    let relation = false;
    const who = (candidate: string | null): string | null => {
      const c = candidate ? candidate.split(' ').filter((t, i, a) => !((i === 0 || i === a.length - 1) && NAME_EDGE.includes(t))).join(' ') : '';
      const words = c.split(' ').filter(Boolean);
      // A known customer only when every word said is theirs: "Sunita's son" is not Sunita Didi.
      const found = c ? matchName(c, ctx.customers) : null;
      const theirs = found ? ctx.customers.find((x) => x.id === found.id)!.name : '';
      if (found && words.every((t) => HONORIFIC_WORDS.includes(t) || nameInText(t, [{ id: 'x', name: theirs }]))) return c;
      // A new person said as a name ("राहुल शर्मा", "गुप्ता जी") stays a new person, never a known one sharing a word.
      // Someone related to a known customer ("Ramesh ke bhai", "Sunita's son") is not decided by the rules: no name,
      // so the line gets a question back instead of landing on Ramesh.
      const digits = words.some((t) => /\d/.test(t));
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
    // "रमेश का उधार 500 कम कर दो": less credit is money in.
    if (amount && line.has(UDHAAR) && line.has(N(['कम', 'kam', 'घटा', 'घटाओ', 'ghata', 'ghatao', 'reduce', 'minus', 'less']))) {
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
    if (amount && se > 0 && line.has(N(['आ गए', 'आ गये', 'आए', 'आये', 'मिले', 'मिल गए', 'aa gaye', 'mil gaye'])) && matchName(line.tokens.slice(0, se).join(' '), ctx.customers)) {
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
    if (arrivalSaid(line) || line.has(W.batch)) return stockIn(line, ctx.meds);
    if (line.has(W.who)) return { type: 'chat', kind: 'who' };
    if (line.has(W.thanks)) return { type: 'chat', kind: 'thanks' };
    if (line.has(W.greet)) return { type: 'chat', kind: 'greet' };
    if (match.other) return { type: 'unclear', guesses: match.guesses, notStocked: match.other };
    return { type: 'unclear', guesses: match.guesses };
  }
  if (arrivalSaid(line) || line.has(W.batch) || (line.has(W.expiry) && firstNumber(line, match.used))) return stockIn(line, ctx.meds);
  // A supplier named in a line with a medicine (and nothing arriving) is an order: "श्री फार्मा को बोलना है 5 बोतल डाइजीन".
  const rest = line.tokens.filter((_, i) => !match.used.has(i)).join(' ');
  // A customer is spoken of with जी / दीदी / भैया ("शर्मा जी को दो पत्ते दे दो" is a sale to Sharma ji, not an order).
  const customerSaid = !!honorificName(line, ctx.customers);
  // "... कम पड़ जाएगा, बोल देना लक्ष्मी को": running short is not an action, but telling a supplier is an order.
  const toldSupplier = line.has(TELL);
  const supplierSaid = !!rest && (!line.has(W.notArrived) || toldSupplier) && !customerSaid && supplierIn(rest, ctx.suppliers);
  if (match.status === 'ambiguous') {
    return { type: 'ambiguous', candidates: match.candidates, then: withMedicine(line, one(match.candidates[0], 1, [...match.used]), supplierSaid) };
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
      if (c) intent = { type: 'ambiguous', candidates: c, then: intent };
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
  return line.has(W.arrived) && !line.has(W.notArrived) && !askedIfArrived(line) && !line.has(LYING);
}

/** A word right after a quantity, a unit, "और" or "एक": where a medicine's name would be said. */
function namedLater(line: Line, i: number): boolean {
  const prev = line.tokens[i - 1];
  return !!prev && (/^\d+$/.test(prev) || !!readNumber([prev], 0) || !!unitOf(prev) || NAME_JOIN.includes(prev));
}
/** Could be a medicine's name: not a number, unit, known word or common word, at least three letters. */
function looksLikeName(t: string): boolean {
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
