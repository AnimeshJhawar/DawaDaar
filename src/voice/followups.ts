// Lines that only make sense after something was done: "एक और", "वही गुप्ता जी के लिए", "उसे हटा दो", "क्या किया?",
// and "अगला ग्राहक". Read from the conversation's context before the rules run, with no AI. Each is a closed set of
// whole lines; a longer line is left to the rules. Money and stock change only after a yes that names the change.
import { toBase } from '../domain/inventory';
import { firstNumber, Line, numbersSaid, unitOf, verbDo } from '../domain/line';
import { readNumber } from '../domain/numbers';
import { findMedicine, HONORIFICS, nameInText } from '../domain/match';
import { customerIn } from '../domain/questions';
import type { Customer, Medicine, SaleUnit } from '../domain/types';
import { canon } from '../domain/vocabulary';
import * as store from '../store/store';
import { undoReasonReply } from '../ui/format';
import { cancelPending, confirm, pickable, press } from './conversation';
import { billSummary } from './flows/billing';
import { context, resetContext, stillOnIt, type BillLine } from './memory';
import { L, lang, money, name, orderQtyLabel, qtyLabel, reply } from './say';
import type { Reply } from './say';

export const PHRASES = {
  more: ['एक और', 'और एक', 'एक और दो', 'एक और दे दो', 'एक और देना', 'एक और डाल दो', 'एक और जोड़ दो', 'और एक दे दो',
    'ek aur', 'aur ek', 'ek aur do', 'ek aur de do', 'ek aur dena', 'ek aur daal do', 'aur ek de do',
    'one more', 'add one more', 'another one', 'one more of that', 'one more of the same'],
  undo: ['उसे हटा दो', 'इसे हटा दो', 'उसको हटा दो', 'इसको हटा दो', 'वो हटा दो', 'गलत हो गया', 'गलती हो गई', 'वो गलत था', 'वापस लो', 'वापस ले लो', 'अंडू करो',
    'undo', 'undo that', 'undo it', 'undo karo', 'remove that', 'take that back', 'that was wrong', 'that was a mistake',
    'galat ho gaya', 'galti ho gayi', 'wapas lo', 'wapas le lo', 'usko hata do', 'isko hata do', 'use hata do', 'ise hata do',
    'uska hata do', 'iska hata do', 'unka hata do', 'inka hata do', 'उसका हटा दो', 'इसका हटा दो', 'उनका हटा दो', 'इनका हटा दो', 'ye wala hata do', 'ये वाला हटा दो', 'wo wala hata do', 'वो वाला हटा दो'],
  what: ['क्या किया', 'अभी क्या किया', 'क्या किया अभी', 'तुमने क्या किया', 'आपने क्या किया',
    'kya kiya', 'abhi kya kiya', 'kya kiya abhi', 'tumne kya kiya',
    'what did you do', 'what did you just do', 'what was that', 'what did you just add', 'what did i just add'],
  next: ['अगला ग्राहक', 'अगला कस्टमर', 'agla grahak', 'agla customer', 'next customer'],
};
const words = (list: string[]) => new Set(list.map((w) => canon(w)));
/** Said around a follow-up without changing it. */
const FILLER = words(['जी', 'ji', 'please', 'प्लीज', 'भैया', 'bhaiya', 'अरे', 'arre', 'यार', 'yaar']);
const bare = (text: string) => canon(text.replace(/[?!.,।]/g, ' ')).split(' ').filter((w) => w && !FILLER.has(w)).join(' ');
const sets = Object.fromEntries(Object.entries(PHRASES).map(([k, v]) => [k, new Set(v.map(bare))])) as Record<keyof typeof PHRASES, Set<string>>;

// "वही गुप्ता जी के लिए", "same for Gupta ji": a same-word, one customer, and nothing but these besides.
const SAME = words(['वही', 'यही', 'वैसा', 'उतना', 'same', 'wahi', 'yahi', 'waisa', 'utna']);
const FOR = words(['के', 'लिए', 'ke', 'liye', 'lie', 'for', 'का', 'की', 'ka', 'ki', 'भी', 'bhi', 'को', 'ko', 'also', 'too', 'ही', 'hi', 'कर', 'दो', 'kar', 'do', 'लिख', 'likh', 'entry', 'the']);

/** "उसे हटा दो" points at something: once the talk has moved to another medicine, it is not about an older entry. */
const POINTING_UNDO = new Set(['उसे हटा दो', 'इसे हटा दो', 'उसको हटा दो', 'इसको हटा दो', 'वो हटा दो', 'remove that', 'usko hata do', 'isko hata do', 'use hata do', 'ise hata do',
  'uska hata do', 'iska hata do', 'unka hata do', 'inka hata do', 'उसका हटा दो', 'इसका हटा दो', 'उनका हटा दो', 'इनका हटा दो', 'ye wala hata do', 'ये वाला हटा दो', 'wo wala hata do', 'वो वाला हटा दो'].map(bare));
/** "unka bhi ek aur": a pointing word or "also" around "one more" changes nothing. */
const MORE_FILL = words(['unka', 'uska', 'iska', 'inka', 'उनका', 'उसका', 'इसका', 'इनका', 'bhi', 'भी', 'wahi', 'वही', 'same', 'usi', 'उसी', 'ka', 'का', 'ki', 'की', 'ke', 'के']);
const medicine = (id: string) => store.getState().meds.find((m) => m.id === id);
const nothing = () => reply('वापस लेने को कुछ नहीं है।', 'There is nothing to undo.');

// "sorry that last one was a mistake, please undo it", "scrap that, he doesn't want it": the same undo inside a longer
// line. It names no medicine (then it is about that medicine), and is not told not to ("don't undo that").
const UNDO_INSIDE = ['undo it', 'undo that', 'undo this', 'undo karo', 'undo करो', 'undo कर दो', 'अंडू करो', 'गलत add हो गया', 'galat add ho gaya', 'take that back', 'take it back', 'was a mistake', 'scrap that', 'scrap it', 'wapas le lo', 'वापस ले लो', 'galat ho gaya', 'गलत हो गया', 'galti ho gayi', 'गलती हो गई',
  // "पहले वाला गलत डाला, वो वापस लो", "arre galat ho gaya, wapas karo": taken back with a plain "back" verb.
  'वापस लो', 'wapas lo', 'wapis lo', 'वापस करो', 'wapas karo', 'wapis karo', 'वापस कर दो', 'wapas kar do', 'गलत डाला', 'galat dala', 'galat daala', 'गलत डाल दिया', 'galat daal diya'].map(bare);
const TOLD_NOT = /(^| )(don t|dont|do not|mat|मत|never|na|ना)( |$)/;
// "gupta ji ke 200 wapas karo" names a person and an amount: money given back to them, not an undo of the last entry.
const undoInside = (said: string) => UNDO_INSIDE.some((p) => ` ${said} `.includes(` ${p} `)) && !TOLD_NOT.test(said) && findMedicine(said.split(' '), store.getState().meds).status === 'none'
  && !customerIn(new Line(said), store.getState().customers) && !((firstNumber(new Line(said))?.value ?? 0) > 1);

/** The reply to a follow-up, or null when the line is not one or there is nothing it can apply to. */
export function followUp(text: string): Reply | null {
  const said = bare(text);
  if (sets.next.has(said)) return nextCustomer();
  if (sets.what.has(said)) return ran(whatWasDone());
  // Taking back what the last reply did says that reply got it wrong: noted as a quiet 👎 on it.
  if (sets.undo.has(said)) return POINTING_UNDO.has(said) && !stillOnIt() && context().lastDone ? null : undoLast(POINTING_UNDO.has(said));
  if (undoInside(said)) return undoLast();
  if (sets.more.has(said) || sets.more.has(said.split(' ').filter((w) => !MORE_FILL.has(w)).join(' '))) return oneMore();
  const counted = moreCounted(said);
  if (counted) return counted;
  return sameFor(text) ?? sameAmountOf(text);
}
/** A follow-up is a turn of its own: a slow AI answer, or options still on screen, no longer apply. */
const ran = (r: Reply): Reply => { cancelPending(); return r; };

function nextCustomer(): Reply {
  const start = () => { resetContext(); store.setBillFor(null); return reply('ठीक है, अगला ग्राहक। दवा बोलिए।', 'OK, next customer. Say the medicines.', { again: true }); };
  cancelPending();
  if (!store.getState().openBill.length) return start();
  const total = money(store.openBillTotal());
  return confirm(
    () => L(`पिछला बिल (${total}) अभी खुला है। उसे रद्द करके अगला ग्राहक शुरू करूं?`, `The last bill (${total}) is still open. Cancel it and start the next customer?`),
    () => { store.cancelBill(); return start(); },
    () => pickable(billSummary()),
  );
}

/** "डोलो 650 2 पत्ते, पैन 40 1 पत्ता": the lines one spoken line put on the bill, those whose medicine is still known. */
function linesText(lines: BillLine[]): string {
  return lines.flatMap((l) => { const m = medicine(l.medicineId); return m ? [`${name(m)} ${qtyLabel(m, toBase(m, l.qty, l.unit))}`] : []; }).join(', ');
}

export function whatWasDone(): Reply {
  const done = context().lastDone;
  if (done?.kind === 'activity') {
    const a = store.getState().activity.find((x) => x.id === done.id);
    if (a) return reply(`अभी यह किया: ${a.textHi}।`, `Just done: ${a.textEn}.`);
  }
  if (done?.kind === 'bill' && linesText(done.lines)) return reply(`अभी बिल में जोड़ा: ${linesText(done.lines)}।`, `Just added to the bill: ${linesText(done.lines)}.`);
  return reply('इस ग्राहक के लिए अभी कुछ नहीं किया है।', 'Nothing has been done for this customer yet.');
}

/** One change that follows from what was just done: the question that names it, and how it is made. */
/** same: the key of the reading it is (see reader.ts), so the same thing read two ways is seen to be the same. */
export type Plan = { same: string; ask: () => string; run: () => Reply; no: () => Reply; /** run() reads the entry back and asks its own yes. */ asks?: boolean };
const kept = () => reply('ठीक है, वैसा ही रहने दिया।', 'OK, left as it is.');

/** Taking back the last thing done: the store's own undo for a saved entry, or the lines one spoken line put on the bill. */
/** one: "uska hata do" points at one thing, the medicine put on the bill last, even when one line added several. */
export function undoPlan(one = false): Plan | null {
  const done = context().lastDone;
  if (done?.kind === 'activity') {
    const a = store.getState().activity.find((x) => x.id === done.id);
    if (!a || a.undone || !a.undo) return null;
    return {
      same: 'undo.last',
      ask: () => L(`${a.textHi}: इसे वापस ले लूं?`, `${a.textEn}: undo this?`),
      run: () => { const r = store.undo(a.id); return r.ok ? reply('वापस ले लिया।', 'Undone.') : undoReasonReply(r.reasonKey, lang()); },
      no: kept,
    };
  }
  if (done?.kind === 'bill') {
    const onBill = (id: string) => store.getState().openBill.find((l) => l.medicineId === id)?.qty ?? 0;
    const all = done.lines.filter((l) => medicine(l.medicineId) && onBill(l.medicineId) > 0);
    if (!all.length) return null;
    const lines = one ? all.slice(-1) : all;
    return {
      same: 'undo.last',
      ask: () => L(`${linesText(lines)} बिल से हटा दूं?`, `Remove ${linesText(lines)} from the bill?`),
      run: () => {
        for (const l of lines) { const m = medicine(l.medicineId)!; store.setBillQty(m.id, Math.max(0, onBill(m.id) - toBase(m, l.qty, l.unit))); }
        return pickable(billSummary());
      },
      no: () => pickable(billSummary()),
    };
  }
  return null;
}
function undoLast(one = false): Reply {
  cancelPending();
  const p = undoPlan(one);
  if (!p) return nothing();
  // Taking back what a reply did says that reply got it wrong: once it is taken back (on the yes), it is noted as a
  // quiet 👎 on the reply that did it (src/domain/feedback.ts).
  const done = context().lastDone;
  return confirm(p.ask, () => {
    const r = p.run();
    const took = done?.kind === 'bill' || (done?.kind === 'activity' && !!store.getState().activity.find((a) => a.id === done.id)?.undone);
    return took && done ? { ...r, miss: 'tookBack', about: done } : r;
  }, p.no);
}

/** More of the one medicine just put on the bill, while it is still what is being talked about. A unit that medicine
 * is not sold in ("tablet" of a syrup) is not used: the unit of the line is. */
export function morePlan(qty: number, unit: SaleUnit | null): Plan | null {
  const done = stillOnIt();
  const line = done?.kind === 'bill' && done.lines.length === 1 ? done.lines[0] : null;
  const m = line ? medicine(line.medicineId) : null;
  if (!line || !m || !store.getState().openBill.some((l) => l.medicineId === m.id)) return null;
  const u: SaleUnit = unit && (m.unit === 'strip' ? unit !== 'piece' : unit === 'piece') ? unit : line.unit;
  const what = () => qtyLabel(m, toBase(m, qty, u));
  return {
    same: `bill.add|${m.id}:${toBase(m, qty, u)}|`,
    ask: () => L(`${name(m)}, ${what()} और बिल में जोड़ दूं?`, `Add ${what()} more of ${name(m)} to the bill?`),
    // Through the bill's own flow: short stock is offered, the bill is read back, and its save still needs a yes.
    run: () => press({ type: 'bill.add', items: [{ medicine: m, qty, unit: u, sure: true }] }),
    no: () => pickable(billSummary()),
  };
}

/** The last credit or payment entry, written by itself, again for another customer (a bill's own entry is the bill). */
export function sameCustomerPlan(customer: Customer): Plan | null {
  const done = stillOnIt();
  if (done?.kind !== 'activity') return null;
  const s = store.getState();
  const op = s.activity.find((a) => a.id === done.id && !a.undone)?.undo;
  const entry = op?.kind === 'remove' && op.coll === 'ledger' ? s.ledger.find((e) => e.id === op.id) : null;
  if (!entry || entry.billId || entry.customerId === customer.id || entry.amount === 0) return null;
  const owed = entry.amount > 0;
  return {
    same: `${owed ? 'udhaar.give' : 'udhaar.pay'}|${customer.id}:${Math.abs(entry.amount)}`,
    ask: () => L(`${customer.name} के नाम भी ${money(Math.abs(entry.amount))} ${owed ? 'उधार' : 'जमा'} लिख दूं?`, `${owed ? 'Add' : 'Record'} ${money(Math.abs(entry.amount))} ${owed ? 'credit' : 'paid'} for ${customer.name} too?`),
    // The credit flow reads the entry back with the name and the amount: that is the one yes.
    run: () => press(owed ? { type: 'udhaar.give', customerName: customer.name, amount: entry.amount } : { type: 'udhaar.pay', customerName: customer.name, amount: -entry.amount }),
    no: kept,
    asks: true,
  };
}

/** The last order-book entry again for another medicine, with the same quantity. */
export function sameMedicinePlan(m: Medicine): Plan | null {
  const done = stillOnIt();
  if (done?.kind !== 'activity') return null;
  const s = store.getState();
  const op = s.activity.find((a) => a.id === done.id && !a.undone)?.undo;
  const line = op?.kind === 'remove' && op.coll === 'orders' ? s.orders.find((o) => o.id === op.id && o.status === 'open') : null;
  if (!line || line.medicineId === m.id) return null;
  return {
    same: `order.add|${m.id}:${line.qty}`,
    ask: () => L(`${name(m)}, ${orderQtyLabel(m, line.qty)} ऑर्डर बुक में डालूँ?`, `Add ${orderQtyLabel(m, line.qty)} of ${name(m)} to the order book?`),
    run: () => press({ type: 'order.add', medicine: m, qty: line.qty, readBack: true }),
    no: () => reply('ठीक है, ऑर्डर नहीं डाला।', 'OK, not ordered.'),
  };
}

// "एक पत्ता और", "दो और दे दो", "aur do patte": how many more of the medicine just put on the bill, said with a number.
const MORE_WORD = words(['और', 'aur', 'more']);
const MORE_GIVE = words(['दे', 'दो', 'देना', 'दीजिए', 'डाल', 'डालो', 'जोड़', 'जोड़ो', 'de', 'do', 'dena', 'dijiye', 'daal', 'dalo', 'jod', 'jodo', 'add', 'give']);
function moreCounted(said: string): Reply | null {
  const line = new Line(said);
  if (!line.tokens.some((t) => MORE_WORD.has(t)) || numbersSaid(said).length !== 1) return null;
  const n = firstNumber(line);
  if (!n || n.value <= 0) return null;
  if (!line.tokens.every((t, i) => !!readNumber([t], 0) || !!unitOf(t) || MORE_WORD.has(t) || MORE_GIVE.has(t) || MORE_FILL.has(t) || verbDo(line, i))) return null;
  const p = morePlan(n.value, n.unit);
  if (!p) return null;
  cancelPending();
  return p.run();
}

function oneMore(): Reply | null {
  // Only while that line is still what is being talked about, and it was one medicine: which of two is not known.
  const p = morePlan(1, null);
  if (!p) return null;
  cancelPending();
  return p.run();
}

// "same quantity of Atorva 10 too", "उतने ही एमलोकाइंड 5 भी": the last quantity again, for another medicine, in the same
// place (the order book or the bill). A quantity-word, one medicine, and nothing but these besides.
const AMOUNT = words(['quantity', 'amount', 'number', 'मात्रा', 'matra', 'उतने', 'utne', 'इतने', 'itne', 'उतनी', 'utni', 'इतना', 'itna', 'उतना', 'utna']);
const AROUND = words(['of', 'as', 'well', 'and', 'और', 'aur', 'put', 'add', 'order', 'ऑर्डर', 'में', 'me', 'mein', 'in', 'book', 'डाल', 'daal', 'डालो', 'daalo', 'मंगवा', 'mangwa', 'लो', 'lo', 'please', 'ji', 'जी']);
function sameAmountOf(text: string): Reply | null {
  const done = stillOnIt();
  if (!done) return null;
  const tokens = bare(text).split(' ').filter(Boolean);
  if (!tokens.some((t) => AMOUNT.has(t)) && !(tokens.some((t) => SAME.has(t)) && tokens.some((t) => ['quantity', 'amount'].includes(t)))) return null;
  const found = findMedicine(tokens, store.getState().meds);
  if (found.status !== 'one') return null;
  const m = found.medicine;
  if (!tokens.every((t, i) => found.used.has(i) || /^\d+$/.test(t) && m.base.some((b) => canon(b).includes(t)) || SAME.has(t) || AMOUNT.has(t) || FOR.has(t) || AROUND.has(t))) return null;
  if (done.kind === 'activity') {
    // The quantity was not said in this line, so the order book is written only after a yes that names it.
    const p = sameMedicinePlan(m);
    if (!p) return null;
    cancelPending();
    return confirm(p.ask, p.run, p.no);
  }
  const line = done.lines.length === 1 ? done.lines[0] : null;
  const last = line ? medicine(line.medicineId) : null;
  if (!line || !last || last.id === m.id) return null;
  // The same count ("2 strips" of Dolo is 2 strips of Pan 40, 2 bottles of a syrup), in the unit this medicine is sold in.
  // Loose tablets are a count only another strip medicine can take: five tablets is never five bottles.
  if (line.unit === 'tablet' && m.unit !== 'strip') return null;
  const unit: SaleUnit = line.unit === 'tablet' ? 'tablet' : m.unit === 'strip' ? 'strip' : 'piece';
  const item = { medicine: m, qty: line.qty, unit, sure: true };
  cancelPending();
  return press({ type: 'bill.add', items: [item] });
}

function sameFor(text: string): Reply | null {
  if (stillOnIt()?.kind !== 'activity') return null;
  const s = store.getState();
  const tokens = bare(text).split(' ').filter(Boolean);
  if (!tokens.some((t) => SAME.has(t))) return null;
  const who = customerIn(new Line(text), s.customers);
  const customer = who ? s.customers.find((c) => c.name === who) : null;
  if (!customer) return null;
  // A word of the customer's name, in either script, or a title said with it ("दीदी", "bhai").
  const own = new Set(canon(customer.name).split(' '));
  const inName = (t: string) => own.has(t) || HONORIFICS.has(t) || (nameInText(t, [customer])?.score ?? 0) >= 0.85;
  if (!tokens.every((t) => SAME.has(t) || FOR.has(t) || inName(t))) return null;
  const p = sameCustomerPlan(customer);
  if (!p) return null;
  cancelPending();
  return p.run();
}
