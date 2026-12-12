// Questions about the whole shop: credit, sales and best sellers, what is on order, the whole stock, and wiping refused.

import { findMedicine, matchName, nameInText, normalize, SURE } from './match';
import type { Period } from './periods';
import { arrivalSaid, customerName, Intent } from './intents';
import { ALL_SHOP, ALL_WORDS, CREDIT_ASK, CREDIT_W, EVERY, FUTURE, LOW_HINDI, LOW_HINDI_OK, LOW_STRONG, LOW_WEAK, LYING, MEDICINE_WORDS, MONTH, MOVES, N, NOT_A_NAME, ORDER_DO, ORDER_Q, ORDER_WORD, ORDERED, SALE_W, SHOP_WORDS, STOCK_WORDS, TAKE_AWAY, TO_COME, TOP_ALONE, TOP_W, W, WEEK, WIPE, YESTERDAY } from './vocabulary';
import { firstNumber, Line } from './line';
import type { ParseCtx } from './intents';

/** "क्या क्या स्टॉक पड़ा है", "full stock", "low stock dikhao": the whole shelf, with no one medicine named. */
export function stockAll(line: Line, ctx: ParseCtx): Intent | null {
  if (line.has(W.expiry) || line.has(W.sales) || findMedicine(line.tokens, ctx.meds).status !== 'none') return null;
  // Money back, removing, ordering or stock arriving is not a question about the shelf ("सारी दवाई return कर दी").
  if (line.has(W.paid) || line.has(N(['return', 'returned', 'वापस', 'wapas', 'vapas'])) || line.has(W.remove) || line.has(W.orderW) || arrivalSaid(line)) return null;
  // "दुकान का total" is the bill's total, not the shelf's.
  if (line.has(W.total) && !line.has(N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory']))) return null;
  const about = line.has(STOCK_WORDS) || line.has(SHOP_WORDS);
  // "कम क्या चल रहा है", "kya kam hai": only a line of those words and small ones. "bill mein kya kam hai", "BP kam chal
  // raha hai" are about something else.
  if (line.has(LOW_HINDI) && (about || line.tokens.every((t) => LOW_HINDI_OK.has(t)))) return { type: 'ask.stockAll', kind: 'low' };
  if (line.has(LOW_STRONG) && (about || line.has(W.question))) return { type: 'ask.stockAll', kind: 'low' };
  if (line.has(LOW_WEAK) && line.has(MEDICINE_WORDS)) return { type: 'ask.stockAll', kind: 'low' };
  if (about && (line.has(ALL_WORDS) || (line.has(LYING) && line.has(W.question)))) return { type: 'ask.stockAll', kind: 'all' };
  return null;
}
export const BULK_TARGETS: [Extract<Intent, { type: 'refuse' }>['what'], string[]][] = [
  ['stock', N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory', 'medicine', 'medicines', 'दवा', 'दवाई', 'दवाइयां', 'दवाइयाँ', 'dawa', 'dawai', 'dawaiyan'])],
  ['bills', N(['bills', 'बिल', 'bill'])],
  ['udhaar', N(['udhaar', 'udhar', 'उधार', 'khata', 'खाता', 'credit'])],
  ['customers', N(['customers', 'customer', 'ग्राहक', 'grahak', 'suppliers', 'supplier', 'orders', 'order'])],
  ['everything', N(['everything', 'sab kuch', 'सब कुछ', 'data', 'डेटा', 'shop', 'दुकान', 'dukaan', 'app'])],
];
export function bulkWipe(line: Line, ctx: ParseCtx): Intent | null {
  const strong = line.has(WIPE);
  if (!strong && !line.has(TAKE_AWAY)) return null;
  if (findMedicine(line.tokens, ctx.meds).status !== 'none') return null;
  const target = BULK_TARGETS.find(([, words]) => line.has(words));
  const every = line.has(EVERY);
  if (!target && !every) return null;
  const what = target?.[0] ?? 'everything';
  // "हटा दो" or "remove" needs "सब/all"; "clear the bill" is the open bill, not every bill.
  if (!every && (!strong || what === 'bills')) return null;
  return { type: 'refuse', what };
}
/** "आई थी क्या?", "aaya kya": asking whether something came, not saying it arrived. */
export function askedIfArrived(line: Line): boolean {
  return line.has(N(['क्या', 'kya', 'kyaa'])) && !firstNumber(line);
}
/** "कितनी उधारी है", "gupta ji ka udhaar total kitna", "total credit outstanding": a credit question, not the bill. */
export function creditQuestion(line: Line, ctx: ParseCtx): Intent | null {
  if (!line.has(CREDIT_W) || !line.has(CREDIT_ASK)) return null;
  // "शर्मा जी का 200 उधार" gives credit; a number only stays a question with "how much" ("how much do ... owe").
  if (firstNumber(line) && !line.has(W.howMuch)) return null;
  const who = customerName(line);
  const known = who ? matchName(who, ctx.customers) : null;
  const named = customerIn(line, ctx.customers);
  if (known) return { type: 'ask.udhaar', customerName: who! };
  if (named) return { type: 'ask.udhaar', customerName: named };
  if (line.has(ALL_SHOP) || !who || who.split(' ').every((w) => NOT_A_NAME.has(w))) return { type: 'ask.udhaarAll' };
  return null;
}
/** Sales by period, what sells most, and what is on order: questions the shop's own records answer. */
export function recordsQuestion(line: Line, ctx: ParseCtx): Intent | null {
  const noMedicine = () => findMedicine(line.tokens, ctx.meds).status === 'none';
  if (line.has(ORDERED) && (line.has(W.howMuch) || line.has(N(['क्या', 'kya', 'what']))) && noMedicine()) return { type: 'order.list' };
  // "ऑर्डर में क्या क्या है", "how many orders are pending", "सप्लायर से क्या आना बाकी है".
  if (((line.has(ORDER_WORD) && line.has(ORDER_Q) && !line.has(ORDER_DO)) || (line.has(N(['सप्लायर', 'supplier'])) && line.has(TO_COME))) && noMedicine()) return { type: 'order.list' };
  // "sabse zyada kya nikal raha hai": the question is plain, so only a medicine named for sure makes it about one medicine.
  const noSureMedicine = () => { const m = findMedicine(line.tokens, ctx.meds); return m.status === 'none' || (m.status === 'one' && m.score < SURE); };
  if ((line.has(TOP_ALONE) || (line.has(TOP_W) && line.has(MOVES))) && noSureMedicine()) return { type: 'ask.top' };
  // "इस महीने का टोटल कितना हुआ": a period with "how much" or "total" is sales, not the bill.
  // "agle hafte denge", "agle mahine ka order": the period right after "next" is when something will happen, never a
  // period of sales. Only that period goes; "is mahine ki sale ..., agle mahine ka order" is still this month.
  const NEXT = N(['अगले', 'agle', 'next', 'अगला', 'agla', 'अगली', 'agli']);
  const nextPeriod = line.tokens.some((t, i) => NEXT.includes(line.tokens[i - 1] ?? '') && (MONTH.includes(t) || WEEK.includes(t)));
  const said = nextPeriod ? new Line(line.tokens.filter((t, i) => !NEXT.includes(t) && !NEXT.includes(line.tokens[i - 1] ?? '')).join(' ')) : line;
  const periodSaid = said.has(MONTH) || said.has(WEEK) || (said.has(YESTERDAY) && !said.has(FUTURE));
  // "agle hafte ki sale": sales that have not happened. The periods the reports have are offered.
  if (nextPeriod && !periodSaid) return line.has(SALE_W) && noMedicine() ? { type: 'ask.sales', unsure: true } : null;
  if (!line.has(SALE_W) && !(periodSaid && (line.has(W.howMuch) || line.has(W.total)) && !line.has(CREDIT_W))) return null;
  if (line.has(TOP_W) && noMedicine()) return { type: 'ask.top' };
  const period: Period | null = said.has(MONTH) ? 'month' : said.has(WEEK) ? 'week' : said.has(YESTERDAY) && !said.has(FUTURE) ? 'yesterday' : null;
  if (!noMedicine()) return null;
  if (otherPeriod(line)) return { type: 'ask.sales', unsure: true };
  if (period) return { type: 'ask.sales', period };
  // "धंधा कैसा रहा", "how was business": asked how it went, not how much.
  if (line.has(W.howMuch) || line.has(N(['कैसा', 'कैसी', 'kaisa', 'kaisi', 'how was', 'how is'])) || line.has(N(['आज', 'aaj', 'today', 'आज की', 'aaj ki', 'आज का', 'aaj ka']))) return { type: 'ask.sales', period: 'today' };
  return null;
}

// "परसों", "2 दिन पहले", "last 3 days", "सोमवार", "this year": a period the reports cannot show. Saying today's
// figure for it would be a confident wrong answer.
const OTHER_PERIOD = N(['परसों', 'parson', 'parso', 'day before', 'दिन पहले', 'din pehle', 'days ago', 'ago', 'साल', 'saal', 'year', 'वर्ष',
  'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार', 'रविवार', 'somvar', 'mangalvar', 'budhvar', 'guruvar', 'shukravar', 'shanivar', 'ravivar',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december']);
const DAYS = N(['दिन', 'din', 'days', 'day', 'दिनों', 'dinon', 'हफ्ते', 'हफ़्ते', 'hafte', 'weeks', 'महीने', 'mahine', 'months']);
function otherPeriod(line: Line): boolean {
  if (line.has(OTHER_PERIOD)) return true;
  // "पिछले 15 दिन", "last 3 days": a count of days other than 7 or 30 (or of weeks or months above one).
  return line.tokens.some((t, i) => {
    if (!DAYS.includes(t) || i === 0) return false;
    const n = Number(line.tokens[i - 1]);
    if (!Number.isFinite(n) || !/^\d+$/.test(line.tokens[i - 1])) return false;
    const unit = ['दिन', 'din', 'days', 'day', 'दिनों', 'dinon'].map(normalize).includes(t) ? 'day' : 'other';
    return unit === 'day' ? n !== 7 && n !== 30 : n > 1;
  });
}

/** A customer on the list whose name appears anywhere in the line, in either script. */
export function customerIn(line: Line, customers: { id: string; name: string }[]): string | null {
  const found = customersIn(line, customers);
  return found.length === 1 ? found[0] : null;
}
/** Every customer a line mentions. "रमेश शर्मा" mentions two (रमेश वर्मा and शर्मा जी): which one is asked, never guessed. */
export function customersIn(line: Line, customers: { id: string; name: string }[]): string[] {
  const text = line.tokens.join(' ');
  const whole = customers.filter((c) => matchName(c.name, [{ id: 'x', name: text }]) || text.includes(normalize(c.name).split(' ')[0]));
  // One of the name's words in another script ("Ramesh ka bill" for रमेश वर्मा): only a close match counts.
  const near = customers.filter((c) => { const hit = nameInText(text, [c]); return hit && hit.score >= 0.85; });
  const all = [...new Set([...whole, ...near])];
  // The customer with more of their name said wins ("रमेश वर्मा" over a plain "रमेश"); a tie is asked.
  const said = (c: { name: string }) => c.name.split(' ').filter((w) => (nameInText(text, [{ id: 'w', name: w }])?.score ?? 0) >= 0.85).length;
  const top = Math.max(0, ...all.map(said));
  const best = all.filter((c) => said(c) === top);
  return (best.length ? best : all).map((c) => c.name);
}
