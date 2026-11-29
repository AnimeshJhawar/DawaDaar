import { distinct, strengthsOf, type CatalogueHit, type Product } from '../domain/catalogue';
import { ACTION_LINES, AMBIGUOUS_PLACE, CLEAR_PLACE, actionById, matchExample } from '../domain/actions';
import { canon, interpret, numbersSaid, parseExpiry, type BillItem, type Intent, type Payment, type Pending } from '../domain/intents';
import { expiryProblem, nearExpiry, stockOf, stockSummary, substitutes, toBase } from '../domain/inventory';
import { mostMissed, topSellers } from '../domain/insights';
import { billsIn, periodRange, salesSummary, type Period } from '../domain/periods';
import { todayNumbers } from '../domain/today';
import { balance } from '../domain/ledger';
import { findMedicine, matchName, normalize, SURE, wordScore } from '../domain/match';
import type { Customer, Medicine, SaleUnit, Screen, Supplier } from '../domain/types';
import * as store from '../store/store';
import type { RouteReq, Routed, Understood } from './brain';
import { forget, recall, remember } from './memory';
import { list, monthWords } from './spoken';

export type Button = { label: string; intent: Intent };
/** Detail shown under the app's line in the chat (spec Part C). The voice says only the reply's text. */
export type Card =
  | { kind: 'bill'; rows: { name: string; qty: string; amount: number }[]; total: number; payment?: Payment }
  | { kind: 'list'; title: string; rows: { name: string; detail: string }[] }
  | { kind: 'stock'; name: string; qty: string; expiry: string | null; status: 'ok' | 'low' | 'out' }
  | { kind: 'udhaar'; name: string; balance: number }
  | { kind: 'chart'; title: string; bars: { label: string; value: number }[] };
export type Reply = {
  text: string;
  buttons: Button[];
  nav?: Screen;
  openForm?: { kind: 'medicine' | 'stockin'; prefill: Record<string, string | number> };
  /** A link the UI opens (WhatsApp share). */
  share?: string;
  /** Ask the UI to open the tap list of medicines. */
  tapList?: boolean;
  /** The person should simply say it again (the voice session keeps listening). */
  again?: boolean;
  /** An AI answer that arrived after the conversation moved on: show and say nothing. */
  stale?: boolean;
  card?: Card;
  /** The record this reply touched, highlighted on the screen it opens. */
  spot?: Spot;
  /** The period the Reports screen should show. */
  period?: Period;
};
export type Spot = { kind: 'bill' | 'order' | 'customer' | 'medicine'; id: string };

type Step = { parse: Pending; ask: () => Reply; on: (i: Intent) => Reply | null };

let pending: Step | null = null;
let queue: Intent[] = [];
let fails = 0;
/** Whether a voice session is open: a bill saved then counts as made by voice. */
let voiceOpen = false;
export function setVoiceSession(open: boolean) { voiceOpen = open; }
/** Bumped by every line, tap and cancel, so a slow AI answer can tell the conversation has moved on. */
let turn = 0;

// ---------- language helpers ----------
const lang = () => store.getState().lang;
const L = (hi: string, en: string) => (lang() === 'hi' ? hi : en);
const reply = (hi: string, en: string, extra: Partial<Reply> = {}): Reply => ({ text: L(hi, en), buttons: [], ...extra });
const name = (m: Medicine) => (lang() === 'hi' ? m.nameHi : m.name);
const money = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)}`;
const monthText = (expiry: string) => { const [y, m] = expiry.split('-'); return `${m}/${y}`; };

/** "2 पत्ते", "1 पत्ता 5 गोली", "3 बोतल" in the current language. */
export function qtyLabel(m: Medicine, qtyBase: number): string {
  if (m.unit !== 'strip') {
    const word = m.unit === 'bottle' ? L('बोतल', qtyBase === 1 ? 'bottle' : 'bottles') : L('ट्यूब', qtyBase === 1 ? 'tube' : 'tubes');
    return `${qtyBase} ${word}`;
  }
  const strips = Math.floor(qtyBase / m.packSize);
  const tabs = qtyBase % m.packSize;
  const parts: string[] = [];
  if (strips) parts.push(`${strips} ${L(strips === 1 ? 'पत्ता' : 'पत्ते', strips === 1 ? 'strip' : 'strips')}`);
  if (tabs || !strips) parts.push(`${tabs} ${L('गोली', tabs === 1 ? 'tablet' : 'tablets')}`);
  return parts.join(' ');
}
const orderQtyLabel = (m: Medicine, qty: number) => qtyLabel(m, m.unit === 'strip' ? qty * m.packSize : qty);

const cancelButton = (): Button => ({ label: L('रद्द', 'Cancel'), intent: { type: 'no' } });
const yesNo = (): Button[] => [{ label: L('हाँ', 'Yes'), intent: { type: 'yes' } }, { label: L('नहीं', 'No'), intent: { type: 'no' } }];
const prefix = (text: string, r: Reply): Reply => ({ ...r, text: `${text} ${r.text}`.trim() });
function merge(a: Reply, b: Reply): Reply {
  return { ...a, ...b, text: `${a.text} ${b.text}`.trim(), buttons: b.buttons.length ? b.buttons : a.buttons, nav: b.nav ?? a.nav, share: b.share ?? a.share, openForm: b.openForm ?? a.openForm, card: b.card ?? a.card, spot: b.spot ?? a.spot };
}

// ---------- pending questions ----------
function ask(step: Step): Reply {
  pending = step;
  return step.ask();
}
function confirm(question: () => string, onYes: () => Reply, onNo: () => Reply, card?: () => Card | undefined): Reply {
  return ask({
    parse: { kind: 'yesno' },
    ask: () => ({ text: question(), buttons: yesNo(), card: card?.() }),
    on: (i) => {
      if (i.type === 'yes') { pending = null; return onYes(); }
      if (i.type === 'no') { pending = null; return onNo(); }
      return null;
    },
  });
}
function askText(question: () => string, then: (text: string) => Reply | null, buttons: () => Button[] = () => [], onNo?: () => Reply): Reply {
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
function askQty(m: Medicine, then: (qty: number, unit: SaleUnit) => Reply): Reply {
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
function ifSure(m: Medicine, sure: boolean, then: () => Reply): Reply {
  if (sure) return then();
  // On "yes" the guess is settled, so it is remembered.
  return confirm(() => L(`${name(m)}?`, `${name(m)}?`), () => { remember({ type: 'ask.stock', medicine: m }, store.getState().customers); return then(); }, () => reply('ठीक है, दोबारा बोलिए।', 'OK, please say it again.', { again: true }));
}

/** A spoken example built from a medicine this shop actually has. */
function example(l: 'hi' | 'en'): string {
  const meds = store.getState().meds;
  const m = meds.find((x) => x.unit === 'strip') ?? meds[0];
  const nm = m ? (l === 'hi' ? m.nameHi : m.name) : (l === 'hi' ? 'डोलो' : 'Dolo');
  if (!m || m.unit === 'strip') return l === 'hi' ? `"दो पत्ते ${nm}"` : `"two strips ${nm}"`;
  return l === 'hi' ? `"एक ${nm}"` : `"one ${nm}"`;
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
export function endConversation() { cancelPending(); forget(); }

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
  const text = pending?.parse.kind === 'name' ? raw : withPronouns(raw, ctx);
  if (pending?.parse.kind === 'pick') {
    const asPick = interpret(text, { ...ctx, pending: pending.parse });
    if (asPick.type === 'pick' && asPick.ordinal) return asPick;
    const fresh = interpret(text, { ...ctx, pending: null });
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
  const command = COMMANDS.has(fresh.type) && !(isName && (fresh.type === 'ask.udhaar' || fresh.type === 'udhaar.give' || fresh.type === 'udhaar.pay' || fresh.type === 'bill.pay'));
  if (command && (asAnswer.type === 'unclear' || isName)) { pending = null; queue = []; return fresh; }
  return asAnswer;
}
/** Intents that are a new command in their own right, never an answer to a question. */
// 'bill.pay' too: "शर्मा जी के खाते में" or "नकद" while "ऑर्डर में डालूं?" waits settles the bill (seen on the Railway run).
const COMMANDS = new Set<Intent['type']>(['nav', 'bill.add', 'bill.remove', 'bill.total', 'bill.cancel', 'bill.pay', 'demand', 'stockout', 'stockin', 'order.add', 'order.list',
  'ask.stock', 'ask.sales', 'ask.expiry', 'ask.substitute', 'ask.udhaar', 'udhaar.give', 'udhaar.pay', 'ambiguous', 'many', 'brief', 'customer.add', 'supplier.add', 'medicine.add']);

/**
 * The same as handle(), but a line the rules cannot parse (with no question pending) is first shown to the AI.
 * The AI's reading is read back and runs through handle() only on "yes", so every rule and guardrail still applies.
 */
export async function handleAsync(text: string, ask?: (r: RouteReq) => Promise<Routed | Understood>, find?: Find): Promise<Reply> {
  const s = store.getState();
  // The answer to "दवा का नाम बोलिए" after "नई दवा": looked up like "नई दवा <name>".
  if (medicineNameNext && pending?.parse.kind === 'name') { medicineNameNext = false; pending = null; return addMedicineByVoice(text, find); }
  medicineNameNext = false;
  const intent = parseLine(text);
  if (intent.type === 'medicine.add' && intent.spokenName) return addMedicineByVoice(intent.spokenName, find);
  // The answer to "किस दवा को ऑर्डर बुक में डालूँ?": a medicine named now fills the action that was asked about.
  if (wanted) {
    const id = wanted;
    wanted = null;
    // Only a name (with or without a quantity) answers it; any other command runs as itself (final review, item 1).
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
  // "रजिस्टर में लिख लो मोंटेयर एलसी": the order book or the bill? Asked with that medicine, never guessed (round 3).
  if (!pending && intent.type === 'bill.add' && intent.items.length === 1) {
    const words = canon(text).split(' ');
    if (words.some((w) => AMBIGUOUS_PLACE.has(w)) && !words.some((w) => CLEAR_PLACE.has(w))) {
      const m = intent.items[0].medicine;
      turn++;
      return pickable(reply(`${name(m)}: ऑर्डर बुक या बिल?`, `${name(m)}: order book or bill?`, { buttons: [
        { label: L('ऑर्डर बुक', 'Order book'), intent: { type: 'order.add', medicine: m, qty: null } },
        { label: L('बिल', 'Bill'), intent: intentFor('bill.add', m, null)! },
      ] }));
    }
  }
  // Only a medicine's name ("डोलो 650", "zincovit"): what to do with it is asked, never assumed. Its strength is not
  // a quantity.
  if (!pending && intent.type === 'bill.add' && intent.items.length === 1 && intent.items[0].sure && onlyName(text, intent.items[0].medicine)) {
    turn++;
    return pickable(medicineMenu(intent.items[0].medicine));
  }
  // A close variant of something the app does ("Order book में add करो", "तुम और क्या क्या can do"): from the
  // action list's example phrases, with the medicine just discussed filled in.
  if (intent.type === 'unclear' && !intent.notStocked && s.meds.length) {
    const id = matchExample(text);
    const r = id ? byExample(id) : null;
    if (r) { turn++; return pickable(r); }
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
  // No medicine or customer list goes to the AI (founder, 29 Nov): the line, what was just discussed, and the action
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

const SCREENS: Record<string, Screen> = { home: 'home', bill: 'bill', stock: 'stock', orders: 'orders', udhaar: 'udhaar', reports: 'insights', settings: 'more', help: 'help' };

/** Whether a name the AI returned was said in the line (the recognizer's spelling allowed). */
function saidInLine(nameSaid: string, text: string): boolean {
  const line = canon(text).split(' ');
  const r = findMedicine(canon(nameSaid).split(' '), store.getState().meds);
  if (r.status === 'one' && findMedicine(line, [r.medicine]).status !== 'none') return true;
  return canon(nameSaid).split(' ').some((w) => w.length > 2 && !/^\d+$/.test(w) && line.includes(w));
}

/** A name the AI heard, checked against the shop's own list. */
function resolveMedicine(said: string): { medicine: Medicine } | { candidates: Medicine[] } | { guesses: Medicine[] } {
  const r = findMedicine(canon(said).split(' '), store.getState().meds);
  // A weak match ("Zincold" for Zincovit) is not the shop's medicine: it is offered as a close name (final review, item 4).
  if (r.status === 'one') return r.score >= SURE ? { medicine: r.medicine } : { guesses: [r.medicine] };
  if (r.status === 'ambiguous') return { candidates: r.candidates };
  return { guesses: r.status === 'none' ? r.guesses.slice(0, 3) : [] };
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
    const amount = num('amount');
    if (amount === null) return reply(`कितने रुपये? जैसे "${who} का दो सौ उधार"।`, `How much? Like "${who} owes two hundred".`, { again: true });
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

// ---------- memory, pronouns and the action list (understanding v2) ----------
/** An action asked about with no medicine ("किस दवा को ऑर्डर बुक में डालूँ?"): the next medicine named fills it. */
let wanted: string | null = null;

// "इसे / इसको / it / same": the medicine just discussed; "इनका / उनका": the customer. Possessives keep their "का".
const PRONOUNS: [string, 'medicine' | 'customer' | 'either', string][] = ([
  ['इसे', 'medicine', ''], ['इसको', 'medicine', ''], ['उसे', 'medicine', ''], ['उसको', 'medicine', ''], ['it', 'medicine', ''], ['this', 'medicine', ''], ['same', 'medicine', ''], ['वही', 'medicine', ''], ['यही', 'medicine', ''],
  ['इसका', 'either', 'का'], ['उसका', 'either', 'का'], ['इसकी', 'either', 'की'], ['उसकी', 'either', 'की'], ['इसके', 'either', 'के'], ['उसके', 'either', 'के'],
  ['इनका', 'customer', 'का'], ['उनका', 'customer', 'का'], ['इनकी', 'customer', 'की'], ['उनकी', 'customer', 'की'], ['इनके', 'customer', 'के'], ['उनके', 'customer', 'के'],
  ['इन्हें', 'customer', 'को'], ['उन्हें', 'customer', 'को'], ['इनको', 'customer', 'को'], ['उनको', 'customer', 'को'],
] as [string, 'medicine' | 'customer' | 'either', string][]).map(([w, k, suffix]) => [canon(w), k, suffix]);
const CUSTOMER_INTENTS = new Set<Intent['type']>(['ask.udhaar', 'udhaar.give', 'udhaar.pay']);
const flatIntents = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flatIntents) : [i]);
const mentions = (i: Intent, m: Medicine) => flatIntents(i).some((x) => medicineOf(x)?.id === m.id);

/** The line with a pronoun replaced by what was just discussed, when that reading is about it; else the line. */
function withPronouns(text: string, ctx: { meds: Medicine[]; customers: Customer[]; suppliers: Supplier[] }): string {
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

/** "डोलो 650: स्टॉक बताऊँ, बिल में जोड़ूँ, ऑर्डर बुक में डालूँ या मिस नोट करूँ?", each answer a button or a spoken pick. */
function medicineMenu(m: Medicine): Reply {
  return reply(`${name(m)}: स्टॉक बताऊँ, बिल में जोड़ूँ, ऑर्डर बुक में डालूँ या मिस नोट करूँ?`, `${name(m)}: tell the stock, add to the bill, add to the order book, or note as missed?`, { buttons: [
    { label: L('स्टॉक बताएं', 'Tell stock'), intent: { type: 'ask.stock', medicine: m } },
    { label: L('बिल में जोड़ें', 'Add to bill'), intent: intentFor('bill.add', m, null)! },
    { label: L('ऑर्डर बुक में', 'To order book'), intent: { type: 'order.add', medicine: m, qty: null } },
    { label: L('मिस नोट करें', 'Note as missed'), intent: { type: 'demand', medicine: m, sure: true } },
  ] });
}

/** The line says nothing but the medicine's name (and politeness). */
const POLITE = new Set(['जी', 'ji', 'भैया', 'bhaiya', 'please', 'प्लीज', 'वाली', 'वाला', 'wali', 'wala'].map((w) => canon(w)));
function onlyName(text: string, m: Medicine): boolean {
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

/** A line that is one of an action's example phrases: run it, ask "shall I?" with the remembered medicine, or ask which. */
function byExample(id: string): Reply | null {
  const a = actionById(id);
  if (!a) return null;
  const simple: Record<string, Intent> = {
    'help.can': { type: 'chat', kind: 'can' }, 'order.list': { type: 'order.list' }, 'bill.total': { type: 'bill.total' }, brief: { type: 'brief' },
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
/** Whether these words, as heard so far, are a complete short turn, so listening can end sooner (founder, 29 Nov). */
export function quickTurn(text: string): boolean {
  if (!text.trim()) return false;
  const s = store.getState();
  return QUICK.has(interpret(text, { pending: pending?.parse ?? null, meds: s.meds, customers: s.customers, suppliers: s.suppliers }).type);
}

/** Intents that only show or tell: an AI reading of one of these runs without "सही है?". */
const READ_ONLY = new Set<Intent['type']>(['nav', 'ask.stock', 'ask.stockAll', 'ask.sales', 'ask.expiry', 'ask.substitute', 'ask.udhaar', 'ask.udhaarAll', 'brief', 'bill.total', 'chat', 'refuse']);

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
function pickable(r: Reply): Reply {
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

// ---------- routing ----------
/** Runs an intent. It is remembered only if it ran: no question left open about which medicine or customer it is
 * (a quantity or payment question is fine: what it is about is settled). Spec, settled point 7; final review, item 2. */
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
      // A new bill (the last one saved or cancelled) starts with no customer unless this line names one.
      if (!store.getState().openBill.length) setBillFor(i.customerName ?? null); else if (i.customerName) setBillFor(i.customerName);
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
      if (!store.getState().openBill.length) return reply('बिल खाली है।', 'The bill is empty.');
      return confirm(() => L('बिल रद्द कर दूं?', 'Cancel this bill?'), () => { store.cancelBill(); return reply('बिल रद्द कर दिया।', 'Bill cancelled.'); }, () => reply('ठीक है, बिल चालू है।', 'OK, the bill stays open.'));
    case 'bill.pay': return pay(i.payment, i.customerName);
    case 'demand': return ifSure(i.medicine, i.sure, () => {
      store.recordDemand(i.medicine.id, i.medicine.packSize, 'counter');
      const n = store.getState().demand.filter((d) => d.medicineId === i.medicine.id && d.at >= startOfDay()).length;
      return reply(`${i.medicine.nameHi}, मिस नोट किया। आज ${n} बार।`, `${i.medicine.name}, noted as missed. ${n} today.`);
    });
    case 'stockout': return ifSure(i.medicine, i.sure, () => stockout(i.medicine));
    case 'stockin': return stockInFlow(i);
    case 'order.add': return orderFlow(i.medicine, i.qty);
    case 'order.list': return orderList();
    case 'ask.stock': return stockAnswer(i.medicine);
    case 'ask.sales': return salesAnswer(i.period ?? 'today');
    case 'ask.top': return topAnswer();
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
        () => (give ? L(`${who}, ${money(amt)} उधार लिख दूं?`, `Add ${money(amt)} to ${who}'s credit?`) : L(`${who} से ${money(amt)} जमा लिख दूं?`, `Record ${money(amt)} paid by ${who}?`)),
        () => { store.addLedger(cid, give ? amt : -amt, null); const b = balance(cid, store.getState().ledger); return reply(`लिख दिया। अब ${money(b)} बाकी।`, `Done. ${who} now owes ${money(b)}.`, { nav: 'udhaar', spot: { kind: 'customer', id: cid } }); },
        () => reply('ठीक है, नहीं लिखा।', 'OK, not recorded.'),
      );
    });
    case 'nav': return reply(GUIDE[i.screen][0], GUIDE[i.screen][1], { nav: i.screen });
    case 'refuse':
      return reply('यह मैं बोलकर नहीं करती: सब एक साथ मिटाना जोखिम का काम है, एक गलत सुना शब्द पूरी दुकान खाली कर सकता है। एक-एक चीज़ बताइए, जैसे "डोलो खत्म हो गया"।',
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
    case 'catalogue.add': return i.miss === false ? offerAddOnly(i.product, i.heard) : offerAdd(i.product, i.heard);
    case 'customer.add': return i.name ? addPerson('customer', i.name) : askText(() => L('ग्राहक का नाम बोलिए।', "What's the customer's name?"), () => addPerson('customer', heard));
    case 'supplier.add': return i.name ? addPerson('supplier', i.name) : askText(() => L('सप्लायर का नाम बोलिए।', "What's the supplier's name?"), () => addPerson('supplier', heard));
    case 'medicine.add':
      if (i.spokenName) return newMedicineForm(i.spokenName);
      medicineNameNext = true;
      return askText(() => L('कौन सी दवा? नाम बोलिए।', 'Which medicine? Say its name.'), () => newMedicineForm(heard));
    case 'chat':
      if (i.kind === 'thanks') return reply('आपका स्वागत है! और कुछ मदद चाहिए?', "You're welcome! Anything else I can help with?", { again: true });
      if (i.kind === 'can') {
        // A short line to hear, the whole list to read (founder, 29 Nov): each job with a line to say for it.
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
        return reply('मैं बोलकर बिल, स्टॉक, ऑर्डर और उधार संभालती हूँ, और कुछ भी आपकी हाँ के बाद ही सेव होता है। नीचे हर काम का उदाहरण है।', 'I run bills, stock, orders and credit by voice, and save nothing without your yes. Each job is below with an example.', {
          again: true,
          card: { kind: 'list', title: L('मैं ये कर सकती हूँ', 'What I can do'), rows: jobs.map(([h, e, sh, se]) => ({ name: L(h, e), detail: `"${L(sh, se)}"` })) },
        });
      }
      if (i.kind === 'which') return reply(`कौन सी दवा? नाम बोलिए, जैसे ${example('hi')}।`, `Which medicine? Say its name, like ${example('en')}.`, { again: true });
      if (i.kind === 'who') return reply(`मैं दवादार हूँ, आपकी दुकान की सहायक। बोलकर बिल, स्टॉक, ऑर्डर और उधार संभालती हूँ। जैसे ${example('hi')}।`, `I'm DawaDaar, your shop assistant. I handle bills, stock, orders and credit by voice. Try ${example('en')}.`, { again: true });
      return reply(`नमस्ते! मैं ठीक हूँ। बोलिए क्या करना है, जैसे ${example('hi')} या "स्टॉक दिखाओ"।`, `Hello! I'm good. Tell me what to do, like ${example('en')} or "show stock".`, { again: true });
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
        if (i.guesses.length) return reply('इनमें से कोई?', 'One of these?', { buttons: i.guesses.map((m) => ({ label: name(m), intent: { type: 'bill.add', items: [{ medicine: m, qty: 1, unit: m.unit === 'strip' ? 'strip' : 'piece', sure: true }] } as Intent })) });
        // Buttons keep the conversation open and sit inside the panel, where the owner is looking.
        return reply(`किस बारे में है? बिल, स्टॉक, ऑर्डर या उधार चुनिए, या दवा का नाम बोलिए, जैसे ${example('hi')}। दवा लिस्ट में न हो तो स्टॉक में "नई दवा" से जोड़िए।`, `Which is it about? Pick bill, stock, orders or credit, or say a medicine, like ${example('en')}. If a medicine is not on the list, add it under Stock, New medicine.`, { buttons: guided(), again: true });
      }
      // A question back, not "didn't understand" (spec: understanding v2, goal 4).
      return reply('दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?', 'Medicines, bills, stock, orders or credit: which one?', { buttons: guided(), again: true });
    }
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

// ---------- the shop's records ----------
const PERIOD_WORDS: Record<Period, [string, string]> = { today: ['आज', 'today'], yesterday: ['कल', 'yesterday'], week: ['पिछले 7 दिन में', 'in the last 7 days'], month: ['पिछले 30 दिन में', 'in the last 30 days'] };

/** Sales for a period, with a day-by-day chart, on the Reports screen. */
function salesAnswer(period: Period): Reply {
  const s = store.getState();
  const { total, count } = salesSummary(billsIn(s.bills, periodRange(period)));
  const [hi, en] = PERIOD_WORDS[period];
  const days = period === 'month' ? 30 : 7;
  const bars = Array.from({ length: days }, (_, k) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1 - k));
    const next = d.getTime() + 86_400_000;
    return { label: d.toLocaleDateString(lang() === 'hi' ? 'hi-IN' : 'en-IN', days === 7 ? { weekday: 'short' } : { day: 'numeric' }), value: s.bills.filter((b) => b.at >= d.getTime() && b.at < next).reduce((n, b) => n + b.total, 0) };
  });
  return reply(`यह रिपोर्ट है: ${hi} ${money(total)} की सेल, ${count} बिल।`, `This is Reports: ${money(total)} in sales ${en}, from ${count} bills.`, {
    nav: 'insights', period, card: { kind: 'chart', title: L(`पिछले ${days} दिन की सेल`, `Sales, last ${days} days`), bars },
  });
}

/** What sells most, by amount over the last 30 days. */
function topAnswer(): Reply {
  const s = store.getState();
  const top = topSellers(billsIn(s.bills, periodRange('month')), s.meds, 5);
  if (!top.length) return reply('अभी कोई बिक्री दर्ज नहीं है।', 'No sales recorded yet.', { nav: 'insights' });
  const names = top.slice(0, 3).map((x) => name(x.medicine));
  return reply(`यह रिपोर्ट है: सबसे ज़्यादा बिकती हैं ${list(names, 'hi')}।`, `This is Reports: your best sellers are ${list(names, 'en')}.`, {
    nav: 'insights', period: 'month', card: { kind: 'chart', title: L('सबसे ज़्यादा बिकी (30 दिन)', 'Top sellers (30 days)'), bars: top.map((x) => ({ label: name(x.medicine), value: x.amount })) },
  });
}

// ---------- real medicines the shop does not stock (medicine catalogue) ----------
function realNotStocked(hit: CatalogueHit): Reply {
  fails = 0;
  if (hit.picked) return offerAdd(hit.picked, hit.said);
  const brand = hit.products[0].label.split(' ')[0];
  const options = distinct(hit.products).slice(0, 4);
  return reply(`${brand} दुकान की लिस्ट में नहीं है। कौन सी पूछी गई?`, `${brand} is not on the shop's list. Which one was asked for?`, {
    buttons: options.map((p) => ({ label: p.label, intent: { type: 'catalogue.add', product: p, heard: hit.said } as Intent })),
  });
}

function offerAdd(p: Product, heard: string): Reply {
  return confirm(
    () => L(`${p.label} दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर मिस नोट करूँ?`, `${p.label} is not on the shop's list. Add it and note the missed sale?`),
    () => addAndMiss(p, heard),
    () => reply('ठीक है।', 'OK.', { again: true }),
  );
}

type Find = (text: string, named?: boolean) => Promise<CatalogueHit | null>;

/** Latin names in title case ("rahul sharma" is Rahul Sharma); Devanagari as said. */
const titled = (n: string) => n.replace(/[।.,!?]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** "नया ग्राहक जोड़ो राहुल शर्मा": read back, add on yes, never twice. */
function addPerson(kind: 'customer' | 'supplier', spoken: string): Reply {
  const nameSaid = titled(spoken);
  if (!nameSaid) return reply('नाम समझ नहीं आया।', "I didn't catch the name.", { again: true });
  const list = kind === 'customer' ? store.getState().customers : store.getState().suppliers;
  const same = matchName(nameSaid, list);
  if (same && same.score >= 0.9) {
    const who = list.find((x) => x.id === same.id)!;
    return reply(`${who.name} पहले से ${kind === 'customer' ? 'ग्राहकों' : 'सप्लायरों'} में है।`, `${who.name} is already on the ${kind} list.`);
  }
  return confirm(
    () => L(`नया ${kind === 'customer' ? 'ग्राहक' : 'सप्लायर'} ${nameSaid}, जोड़ दूं?`, `New ${kind} ${nameSaid}. Add them?`),
    () => { const x = kind === 'customer' ? store.addCustomer(nameSaid) : store.addSupplier(nameSaid); return reply(`${x.name} जोड़ दिया।`, `Added ${x.name}.`); },
    () => reply('ठीक है, नहीं जोड़ा।', 'OK, not added.'),
  );
}

/** Without the catalogue: already on the list, or the new-medicine form with the name filled in. */
function newMedicineForm(spoken: string): Reply {
  const have = onList(spoken);
  if (have) return reply(`${name(have)} पहले से लिस्ट में है।`, `${name(have)} is already on the list.`);
  return confirm(
    () => L(`"${spoken}" दवाओं की लिस्ट में नहीं मिला। नई दवा का फॉर्म खोल दूँ?`, `"${spoken}" was not found in the medicine list. Open the new-medicine form?`),
    () => reply('फॉर्म खोल दिया। बाकी जानकारी भरिए।', 'Form opened. Fill in the rest.', { nav: 'stock', openForm: { kind: 'medicine', prefill: { name: titled(spoken) } } }),
    () => reply('ठीक है।', 'OK.'),
  );
}
/** A shop medicine whose name covers every word said ("मेफ्टाल स्पास" is not Meftal 500: "स्पास" is not in its name). */
const onList = (spoken: string) => {
  const said = normalize(spoken).split(' ').filter(Boolean);
  const r = findMedicine(said, store.getState().meds);
  if (r.status !== 'one' || r.score < SURE) return null;
  const own = normalize(`${r.medicine.name} ${r.medicine.nameHi} ${r.medicine.variant.join(' ')}`).split(' ');
  return said.every((t) => own.some((o) => o === t || wordScore(t, o) >= 0.8)) ? r.medicine : null;
};

/** "नई दवा जोड़ो meftal spas": the real medicine from the catalogue is added (no stock) on yes. */
async function addMedicineByVoice(spoken: string, find?: Find): Promise<Reply> {
  const have = onList(spoken);
  if (have) return reply(`${name(have)} पहले से लिस्ट में है।`, `${name(have)} is already on the list.`);
  const mine = ++turn;
  const hit = find ? await find(spoken, true).catch(() => null) : null;
  if (turn !== mine) return { text: '', buttons: [], stale: true };
  if (!hit) return press({ type: 'medicine.add', spokenName: spoken });
  if (hit.picked) return offerAddOnly(hit.picked, hit.said);
  const options = distinct(hit.products).slice(0, 4);
  const r = reply(`${options[0].label.split(' ')[0]} की कौन सी?`, `Which ${options[0].label.split(' ')[0]}?`, {
    buttons: options.map((p) => ({ label: p.label, intent: { type: 'catalogue.add', product: p, heard: hit.said, miss: false } as Intent })),
  });
  return pickable(r);
}

/** Adds a catalogue medicine to the list (no stock, no missed sale), after a read-back. */
function offerAddOnly(p: Product, heardName: string): Reply {
  const pack = p.unit === 'strip' ? L(`, ${p.packSize} का पत्ता`, `, ${p.packSize} per strip`) : '';
  return confirm(
    () => L(`${p.label} (${p.salt}${pack}, ₹${p.mrp}) लिस्ट में जोड़ दूँ?`, `Add ${p.label} (${p.salt}${pack}, ₹${p.mrp}) to the list?`),
    () => { const m = addFromCatalogue(p, heardName); return reply(`${m.nameHi} लिस्ट में जोड़ दी। माल आए तो बोलिए, जैसे "${m.nameHi} के 10 पत्ते आए"।`, `Added ${m.name}. When stock comes, say "10 strips of ${m.name} arrived".`); },
    () => reply('ठीक है, नहीं जोड़ी।', 'OK, not added.'),
  );
}

const compact = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The shop's own medicine for a catalogue product, by name ignoring spaces and dashes, or a sure match. */
function onListAs(p: Product): Medicine | null {
  const meds = store.getState().meds;
  return meds.find((x) => compact(x.name) === compact(p.label)) ?? onList(p.label);
}
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

function addFromCatalogue(p: Product, heardName: string): Medicine {
  // The Hindi name is what was heard ("मेफ्टाल स्पास", "ऑगमेंटिन 625") plus the product's other words ("Duo").
  const heardWords = heardName.split(' ');
  const brandWords = heardWords.filter((w) => !/^\d+$/.test(w)).length;
  const extra = p.label.split(/[\s-]+/).slice(brandWords).filter((w) => !heardWords.includes(w));
  const nameHi = /[ऀ-ॿ]/.test(heardWords[0]) ? [...heardWords, ...extra].join(' ') : p.label;
  return onListAs(p)
    ?? store.addMedicine({ name: p.label, nameHi, salt: p.salt, unit: p.unit, packSize: p.unit === 'strip' ? p.packSize : 1, mrp: p.mrp, reorderLevel: 5, defaultSupplierId: null });
}

/** Adds the catalogue medicine (no stock) once, notes the missed sale, and offers to order it. */
function addAndMiss(p: Product, heardAs: string): Reply {
  const m = addFromCatalogue(p, heardAs);
  store.recordDemand(m.id, m.packSize, 'counter');
  return confirm(
    () => L(`${m.nameHi} लिस्ट में जोड़ दी और मिस नोट किया। ऑर्डर में डालूँ?`, `Added ${m.name} to the list and noted the missed sale. Put it on the order?`),
    () => orderFlow(m, null),
    () => reply('ठीक है।', 'OK.'),
  );
}

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

function swap(i: Intent, from: Medicine, to: Medicine): Intent {
  if (i.type === 'bill.add') return { ...i, items: i.items.map((x) => (x.medicine.id === from.id ? { ...x, medicine: to, sure: true } : x)) };
  if (i.type === 'many') return { ...i, intents: i.intents.map((x) => swap(x, from, to)) };
  if (i.type === 'ambiguous') return { ...i, then: swap(i.then, from, to) };
  if ('medicine' in i && i.medicine && i.medicine.id === from.id) return { ...i, medicine: to, ...('sure' in i ? { sure: true } : {}) } as Intent;
  return i;
}

// ---------- billing ----------
const available = (medId: string) => {
  const s = store.getState();
  return Math.max(0, stockOf(medId, s.batches) - s.openBill.filter((l) => l.medicineId === medId).reduce((n, l) => n + l.qty, 0));
};
const unitFor = (m: Medicine, qtyBase: number): SaleUnit => (m.unit !== 'strip' ? 'piece' : qtyBase % m.packSize === 0 ? 'strip' : 'tablet');

/** Big numbers are where speech goes wrong most (पांच vs पचास), so they are read back first. */
const isBig = (qty: number, unit: SaleUnit) => (unit === 'tablet' ? qty >= 50 : qty >= 20);

function addItems(items: BillItem[], k: number, bigOk = false): Reply {
  if (k >= items.length) return billSummary(true);
  const item = items[k];
  const m = item.medicine;
  const next = () => addItems(items, k + 1);
  if (!bigOk && isBig(item.qty, item.unit)) {
    return confirm(
      () => L(`${m.nameHi}, ${qtyLabel(m, toBase(m, item.qty, item.unit))}? सही है?`, `${m.name}, ${qtyLabel(m, toBase(m, item.qty, item.unit))}? Is that right?`),
      () => addItems(items, k, true),
      () => prefix(L(`ठीक है, ${m.nameHi} नहीं जोड़ी।`, `OK, ${m.name} not added.`), next()),
    );
  }
  return ifSure(m, item.sure, () => {
    const want = toBase(m, item.qty, item.unit);
    const avail = available(m.id);
    if (avail >= want) { store.addToBill(m.id, want, item.unit); const r = next(); return { ...r, spot: r.spot ?? { kind: 'bill', id: m.id } }; }
    if (avail > 0) {
      return confirm(
        () => L(`${m.nameHi} सिर्फ ${qtyLabel(m, avail)} है, ${qtyLabel(m, avail)} दे दूं?`, `Only ${qtyLabel(m, avail)} of ${m.name} left. Give ${qtyLabel(m, avail)}?`),
        () => { store.addToBill(m.id, avail, unitFor(m, avail)); store.recordDemand(m.id, want - avail, 'bill'); return afterShort(m, want - avail, next); },
        () => { store.recordDemand(m.id, want, 'bill'); return afterShort(m, want, next); },
      );
    }
    store.recordDemand(m.id, want, 'bill');
    return prefix(L(`${m.nameHi} नहीं है, मिस नोट किया।`, `${m.name} is out of stock, noted as missed.`), afterShort(m, want, next));
  });
}

/** After a shortfall: offer a same-salt substitute that is in stock, then offer to add the medicine to the order book. */
function afterShort(m: Medicine, missing: number, next: () => Reply): Reply {
  const s = store.getState();
  const sub = substitutes(m, s.meds, s.batches).find((x) => available(x.id) > 0);
  if (sub) {
    return confirm(
      () => L(`${sub.nameHi} है, वो दे दूं?`, `${sub.name} is in stock. Give that instead?`),
      () => { const give = Math.min(missing, available(sub.id)); store.addToBill(sub.id, give, unitFor(sub, give)); return offerOrder(m, next); },
      () => offerOrder(m, next),
    );
  }
  return offerOrder(m, next);
}
function offerOrder(m: Medicine, next: () => Reply): Reply {
  if (store.getState().orders.some((o) => o.medicineId === m.id && o.status === 'open')) return next();
  return confirm(
    () => L(`${m.nameHi} ऑर्डर में डालूं?`, `Add ${m.name} to the order book?`),
    () => { store.addOrder(m.id, m.reorderLevel); return prefix(L('ऑर्डर में डाला।', 'Added to orders.'), next()); },
    next,
  );
}

/** added: the reply to adding something, which says so and asks how it was paid (founder, 29 Nov). */
function billSummary(added = false): Reply {
  const s = store.getState();
  if (!s.openBill.length) return reply('बिल खाली है।', 'The bill is empty.', { nav: 'bill' });
  const lines = s.openBill.map((l) => { const m = s.meds.find((x) => x.id === l.medicineId)!; return `${name(m)} ${qtyLabel(m, l.qty)}`; }).join(', ');
  const total = store.openBillTotal();
  return {
    text: added
      ? L(`बिल में जोड़ा: ${lines}। कुल ${money(total)}। पैसे नकद, UPI या उधार?`, `Added to the bill: ${lines}. Total ${money(total)}. Paid by cash, UPI or credit?`)
      : L(`बिल: ${lines}। कुल ${money(total)}।`, `Bill: ${lines}. Total ${money(total)}.`),
    buttons: [
      { label: L('नकद', 'Cash'), intent: { type: 'bill.pay', payment: 'cash', customerName: null } },
      { label: 'UPI', intent: { type: 'bill.pay', payment: 'upi', customerName: null } },
      { label: L('उधार', 'Credit'), intent: { type: 'bill.pay', payment: 'udhaar', customerName: null } },
    ],
    nav: 'bill',
    card: billCard(s.openBill.length ? priceRows() : [], total),
  };
}

/** The open bill as table rows (medicine, quantity, amount). */
function priceRows(): Extract<Card, { kind: 'bill' }>['rows'] {
  const s = store.getState();
  return store.priceOpenBill().lines.map((l) => { const m = s.meds.find((x) => x.id === l.medicineId)!; return { name: name(m), qty: qtyLabel(m, l.qty), amount: l.amount }; });
}
const billCard = (rows: Extract<Card, { kind: 'bill' }>['rows'], total: number, payment?: Payment): Card => ({ kind: 'bill', rows, total, ...(payment ? { payment } : {}) });

function withCustomer(spoken: string, then: (customerId: string, who: string) => Reply): Reply {
  const s = store.getState();
  const found = matchName(spoken, s.customers);
  if (found) return then(found.id, s.customers.find((c) => c.id === found.id)!.name);
  return confirm(
    () => L(`नया ग्राहक ${spoken}, जोड़ दूं?`, `New customer ${spoken}. Add them?`),
    () => { const c = store.addCustomer(spoken); return then(c.id, c.name); },
    () => reply('ठीक है, नहीं जोड़ा।', 'OK, not added.'),
  );
}

/** Who the open bill is for, as on the customer list when they are on it. */
function setBillFor(said: string | null) {
  const s = store.getState();
  const c = said ? matchName(said, s.customers) : null;
  store.setBillFor(c ? s.customers.find((x) => x.id === c.id)!.name : said);
}

function pay(payment: Payment, customerName: string | null): Reply {
  const s = store.getState();
  if (!s.openBill.length) { store.setBillFor(null); return reply('बिल खाली है।', 'The bill is empty.'); }
  const billFor = s.billFor ?? null;
  // A cash or UPI bill made for a customer is saved under their name too.
  if (payment !== 'udhaar') {
    const c = billFor ? matchName(billFor, s.customers) : null;
    return confirmSave(payment, c?.id ?? null, billFor);
  }
  customerName ??= billFor;
  if (!customerName) {
    return askText(() => L('किसके खाते में?', 'Whose account?'), (who) => pay('udhaar', who),
      () => store.getState().customers.slice(0, 4).map((c) => ({ label: c.name, intent: { type: 'name', name: c.name } as Intent })));
  }
  return withCustomer(customerName, (cid, who) => confirmSave('udhaar', cid, who));
}

/** Cuts the open bill to what stock can still fill; the cut part is a missed sale. Returns what to tell the helper, or null. */
function fixShort(): string | null {
  const cut = store.trimOpenBill();
  if (!cut.length) return null;
  const s = store.getState();
  for (const c of cut) store.recordDemand(c.medicineId, c.missing, 'bill');
  const names = cut.map((c) => name(s.meds.find((m) => m.id === c.medicineId)!)).join(', ');
  return L(`${names} का स्टॉक कम है, बिल उतना कर दिया।`, `Not enough ${names} in stock, so the bill was reduced.`);
}

/** The bill as a WhatsApp message (the owner picks the customer's chat and sends it). */
function billLink(bill: { at: number; lines: { medicineId: string; qty: number; amount: number }[]; total: number; payment: Payment }): string {
  const s = store.getState();
  const lines = bill.lines.map((l) => { const m = s.meds.find((x) => x.id === l.medicineId); return m ? `${m.name} x ${qtyLabel(m, l.qty)}: ${money(l.amount)}` : ''; }).filter(Boolean);
  const text = `${s.shopName}\n${new Date(bill.at).toLocaleString('en-IN')}\n${lines.join('\n')}\nTotal: ${money(bill.total)} (${bill.payment})`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** "बिल भेज दो": the last saved bill, to send on WhatsApp. An open bill is finished first. */
function sendLastBill(): Reply {
  const s = store.getState();
  if (s.openBill.length) return prefix(L('पहले बिल पूरा करें: नकद, UPI या उधार?', 'Finish the bill first: cash, UPI or credit?'), billSummary());
  const last = [...s.bills].sort((a, b) => b.at - a.at)[0];
  if (!last) return reply('अभी कोई बिल नहीं बना है।', 'No bill has been made yet.');
  return reply(`पिछला बिल, ${money(last.total)}। व्हाट्सएप बटन दबाइए और ग्राहक की चैट चुनिए।`, `The last bill, ${money(last.total)}. Tap the WhatsApp button and pick the customer's chat.`, { share: billLink(last), nav: 'bill' });
}

function confirmSave(payment: Payment, customerId: string | null, who: string | null): Reply {
  const note = fixShort();
  if (note && !store.getState().openBill.length) return reply(`${note} बिल खाली है।`, `${note} The bill is empty.`, { nav: 'bill' });
  if (note) return prefix(note, confirmSave(payment, customerId, who));
  const total = store.openBillTotal();
  const how = payment === 'cash' ? L('नकद', 'cash') : payment === 'upi' ? 'UPI' : L(`${who} के खाते में`, `on ${who}'s account`);
  return confirm(
    () => L(`कुल ${money(total)}, ${how}। बिल सेव कर दूं?`, `Total ${money(total)}, ${how}. Save the bill?`),
    () => {
      // The bill may have changed by tap since the total was read back: never save an amount that was not confirmed.
      if (store.priceOpenBill().short > 0 || store.openBillTotal() !== total) return prefix(L('बिल बदल गया है।', 'The bill has changed.'), confirmSave(payment, customerId, who));
      const bill = store.finishBill(payment, customerId, voiceOpen);
      if (!bill) return reply('बिल सेव नहीं हो सका, स्टॉक देखिए।', 'The bill could not be saved. Please check the stock.', { nav: 'bill' });
      const meds = store.getState().meds;
      const rows = bill.lines.map((l) => { const m = meds.find((x) => x.id === l.medicineId)!; return { name: name(m), qty: qtyLabel(m, l.qty), amount: l.amount }; });
      return reply(`बिल सेव हुआ, ${money(bill.total)}।`, `Bill saved, ${money(bill.total)}.`, { share: billLink(bill), nav: 'bill', card: billCard(rows, bill.total, payment) });
    },
    () => reply('ठीक है, बिल अभी खुला है।', 'OK, the bill is still open.'),
    () => billCard(priceRows(), total, payment),
  );
}

// ---------- stock ----------
function stockAnswer(m: Medicine): Reply {
  const s = store.getState();
  const q = stockOf(m.id, s.batches);
  const soonest = s.batches.filter((b) => b.medicineId === m.id && b.qty > 0).map((b) => b.expiry).sort()[0];
  const exp = soonest ? L(`, सबसे पास एक्सपायरी ${monthText(soonest)}`, `, earliest expiry ${monthText(soonest)}`) : '';
  const st = stockSummary(s.meds, s.batches).each.get(m.id)?.status;
  const card: Card = { kind: 'stock', name: name(m), qty: qtyLabel(m, q), expiry: soonest ? monthText(soonest) : null, status: q <= 0 ? 'out' : st === 'low' ? 'low' : 'ok' };
  return q > 0 ? reply(`${m.nameHi}: ${qtyLabel(m, q)}${exp}।`, `${m.name}: ${qtyLabel(m, q)}${exp}.`, { card, nav: 'stock', spot: { kind: 'medicine', id: m.id } }) : reply(`${m.nameHi} स्टॉक में नहीं है।`, `${m.name} is out of stock.`, { card, nav: 'stock', spot: { kind: 'medicine', id: m.id } });
}

function stockout(m: Medicine): Reply {
  const q = stockOf(m.id, store.getState().batches);
  const done = () => reply(`${m.nameHi} का स्टॉक खत्म नोट किया।`, `Noted: ${m.name} is out of stock.`);
  if (q === 0) { store.recordStockout(m.id, false); return done(); }
  return confirm(
    () => L(`स्टॉक में ${qtyLabel(m, q)} दिख रहे हैं, शून्य कर दूं?`, `Stock shows ${qtyLabel(m, q)}. Set it to zero?`),
    () => { store.recordStockout(m.id, true); return done(); },
    () => { store.recordStockout(m.id, false); return done(); },
  );
}

type StockInDraft = { medicine: Medicine; qtyBase: number | null; supplierId: string | null; supplierName: string | null; batchNo: string | null; expiry: string | null; mrp: number; noSupplier?: boolean };

function stockInFlow(i: Extract<Intent, { type: 'stockin' }>): Reply {
  if (!i.medicine) {
    return reply(`${i.spokenName ?? 'यह दवा'} लिस्ट में नहीं है। फॉर्म में जोड़िए।`, `${i.spokenName ?? 'This medicine'} is not in the list. Please add it with the form.`,
      { nav: 'stock', openForm: { kind: 'medicine', prefill: { name: i.spokenName ?? '' } } });
  }
  const m = i.medicine;
  const draft: StockInDraft = { medicine: m, qtyBase: i.qty === null ? null : toBase(m, i.qty, i.unit ?? (m.unit === 'strip' ? 'strip' : 'piece')), supplierId: null, supplierName: null, batchNo: i.batchNo, expiry: i.expiry, mrp: i.mrp ?? m.mrp };
  if (i.supplierName) {
    const s = store.getState();
    const found = matchName(i.supplierName, s.suppliers);
    if (found) { draft.supplierId = found.id; draft.supplierName = s.suppliers.find((x) => x.id === found.id)!.name; return stockInSteps(draft); }
    const spoken = i.supplierName;
    return confirm(
      () => L(`नया सप्लायर ${spoken}, जोड़ दूं?`, `New supplier ${spoken}. Add them?`),
      () => { const x = store.addSupplier(spoken); draft.supplierId = x.id; draft.supplierName = x.name; return stockInSteps(draft); },
      () => stockInSteps(draft),
    );
  }
  return stockInSteps(draft);
}

function stockInSteps(d: StockInDraft): Reply {
  const m = d.medicine;
  if (d.qtyBase === null) return askQty(m, (qty, unit) => { d.qtyBase = toBase(m, qty, unit); return stockInSteps(d); });
  if (!d.supplierId && m.defaultSupplierId) {
    const sup = store.getState().suppliers.find((x) => x.id === m.defaultSupplierId);
    if (sup) { d.supplierId = sup.id; d.supplierName = sup.name; }
  }
  if (!d.supplierId && !d.noSupplier) {
    const skip = () => { d.noSupplier = true; return stockInSteps(d); };
    return askText(() => L('किस सप्लायर से आया?', 'Which supplier is it from?'), (spoken) => {
      const s = store.getState();
      const found = matchName(spoken, s.suppliers);
      if (found) { d.supplierId = found.id; d.supplierName = s.suppliers.find((x) => x.id === found.id)!.name; return stockInSteps(d); }
      return confirm(
        () => L(`नया सप्लायर ${spoken}, जोड़ दूं?`, `New supplier ${spoken}. Add them?`),
        () => { const x = store.addSupplier(spoken); d.supplierId = x.id; d.supplierName = x.name; return stockInSteps(d); },
        skip,
      );
    }, () => store.getState().suppliers.slice(0, 4).map((x) => ({ label: x.name, intent: { type: 'name', name: x.name } as Intent })), skip);
  }
  if (!d.expiry) {
    return askText(() => L('एक्सपायरी कब की है? जैसे मार्च 2027', 'What is the expiry? For example March 2027'), (spoken) => {
      const exp = parseExpiry(normalize(spoken).split(' '));
      if (!exp) return null;
      d.expiry = exp;
      return stockInSteps(d);
    });
  }
  const problem = expiryProblem(d.expiry);
  if (problem === 'expired') {
    return reply(`यह माल ${monthText(d.expiry)} में एक्सपायर हो चुका है, स्टॉक में नहीं जोड़ा। सप्लायर को वापस कीजिए।`,
      `This stock expired in ${monthText(d.expiry)}, so it was not added. Please return it to the supplier.`);
  }
  const qty = qtyLabel(m, d.qtyBase);
  const batch = d.batchNo ?? '-';
  const from = d.supplierName ?? '-';
  const soon = problem === 'soon' ? L(' ध्यान दें: एक्सपायरी में 3 महीने से कम बचे हैं।', ' Note: less than 3 months to expiry.') : '';
  const mrpJump = m.mrp > 0 && Math.abs(d.mrp - m.mrp) / m.mrp > 0.25 ? L(` पहले MRP ${money(m.mrp)} था।`, ` The MRP was ${money(m.mrp)} before.`) : '';
  return confirm(
    () => L(`${m.nameHi}, ${qty}, बैच ${batch}, एक्सपायरी ${monthText(d.expiry!)}, MRP ${money(d.mrp)}, ${from} से।${soon}${mrpJump} सही है?`,
      `${m.name}, ${qty}, batch ${batch}, expiry ${monthText(d.expiry!)}, MRP ${money(d.mrp)}, from ${from}.${soon}${mrpJump} Correct?`),
    () => {
      store.stockIn({ medicineId: m.id, qtyBase: d.qtyBase!, batchNo: d.batchNo, expiry: d.expiry!, mrp: d.mrp, supplierId: d.supplierId });
      const total = stockOf(m.id, store.getState().batches);
      return reply(`स्टॉक में जोड़ा। अब ${qtyLabel(m, total)}।`, `Added to stock. Now ${qtyLabel(m, total)}.`, { nav: 'stock' });
    },
    () => reply('ठीक है, नहीं जोड़ा।', 'OK, not added.'),
  );
}

// ---------- orders ----------
function orderFlow(m: Medicine, qty: number | null): Reply {
  if (qty === null) return askQty(m, (q) => orderFlow(m, q));
  const existing = store.getState().orders.find((o) => o.medicineId === m.id && o.status === 'open');
  if (existing) {
    if (existing.qty === qty) return reply(`${m.nameHi} पहले से ऑर्डर में है।`, `${m.name} is already on the order list.`, { nav: 'orders', spot: { kind: 'order', id: m.id } });
    return confirm(
      () => L(`${m.nameHi} पहले ${orderQtyLabel(m, existing.qty)}, अब ${orderQtyLabel(m, qty)} कर दूं?`, `${m.name} is ${orderQtyLabel(m, existing.qty)}. Change it to ${orderQtyLabel(m, qty)}?`),
      () => { store.setOrderQty(existing.id, qty); return reply('बदल दिया।', 'Changed.', { nav: 'orders', spot: { kind: 'order', id: m.id } }); },
      () => reply('ठीक है, पुरानी मात्रा रखी।', 'OK, kept the old quantity.'),
    );
  }
  const add = () => { store.addOrder(m.id, qty); return reply(`${m.nameHi}, ${orderQtyLabel(m, qty)} ऑर्डर में डाले।`, `Added ${orderQtyLabel(m, qty)} of ${m.name} to orders.`, { nav: 'orders', spot: { kind: 'order', id: m.id } }); };
  if (qty >= 50) return confirm(() => L(`${m.nameHi}, ${orderQtyLabel(m, qty)} ऑर्डर करूं? सही है?`, `Order ${orderQtyLabel(m, qty)} of ${m.name}? Is that right?`), add, () => reply('ठीक है, ऑर्डर नहीं डाला।', 'OK, not ordered.'));
  return add();
}

/** "DawaDaar speaks first": the day in one breath, from the shop's own records, ending with the order list. */
function brief(): Reply {
  // Said like a person, one thing per sentence (founder, 29 Nov): the screen and the voice share this text.
  const s = store.getState();
  const lg = lang();
  const from = startOfDay();
  const bills = s.bills.filter((b) => b.at >= from);
  const sales = bills.reduce((n, b) => n + b.total, 0);
  const parts: string[] = [bills.length
    ? L(`आज ${bills.length} बिल बने, कुल ${money(sales)} की सेल हुई।`, `You made ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'} today, ${money(sales)} in sales.`)
    : L('आज अभी तक कोई बिक्री नहीं हुई।', 'No sales yet today.')];
  const missed = mostMissed(s.demand.filter((d) => d.at >= from), s.meds, 3);
  // The count is every medicine missed today; only the top three are named.
  const missedCount = new Set(s.demand.filter((d) => d.at >= from).map((d) => d.medicineId)).size;
  if (missed.length) {
    const rest = missedCount - missed.length;
    const names = rest > 0 ? `${missed.map((x) => name(x.medicine)).join(', ')} ${L(`और ${rest} और`, `and ${rest} more`)}` : list(missed.map((x) => name(x.medicine)), lg);
    parts.push(missedCount === 1
      ? L(`एक दवा ग्राहक ने माँगी जो हमारे पास नहीं थी: ${names}।`, `One medicine a customer asked for was not in stock: ${names}.`)
      : L(`${missedCount} दवाएं ग्राहकों ने माँगीं जो हमारे पास नहीं थीं: ${names}।`, `${missedCount} medicines customers asked for were not in stock: ${names}.`));
  }
  const expiring = nearExpiry(s.batches).sort((a, b) => a.expiry.localeCompare(b.expiry));
  if (expiring.length) {
    const first = s.meds.find((m) => m.id === expiring[0].medicineId);
    const when = monthWords(expiring[0].expiry, lg);
    parts.push(first
      ? L(`${name(first)} का एक बैच ${when} में एक्सपायर होगा।`, `A batch of ${name(first)} expires in ${when}.`)
      : L(`एक बैच ${when} में एक्सपायर होगा।`, `A batch expires in ${when}.`));
    if (expiring.length > 1) parts.push(L(`कुल ${expiring.length} बैच जल्दी एक्सपायर होने वाले हैं।`, `${expiring.length} batches are expiring soon in all.`));
  }
  const owed = s.customers.map((c) => ({ c, due: balance(c.id, s.ledger) })).filter((x) => x.due > 0).sort((a, b) => b.due - a.due);
  if (owed.length) {
    const total = owed.reduce((n, x) => n + x.due, 0);
    parts.push(L(`उधार में ${money(total)} बाकी है, सबसे ज़्यादा ${owed[0].c.name} का।`, `${money(total)} of credit is due, the most from ${owed[0].c.name}.`));
  }
  const text = parts.join(' ');
  const toOrder = missed.length > 0 || s.orders.some((o) => o.status === 'open');
  if (!toOrder) return { text, buttons: [] };
  return confirm(() => `${text} ${L('ऑर्डर लिस्ट सप्लायर को भेज दूँ?', 'Shall I send the order list to the supplier?')}`, () => orderList(), () => reply('ठीक है।', 'OK.'));
}

function orderList(): Reply {
  const s = store.getState();
  const open = s.orders.filter((o) => o.status === 'open');
  const ordered = new Set(open.map((o) => o.medicineId));
  const suggested = [...new Set(s.demand.filter((d) => d.at >= startOfDay() && !ordered.has(d.medicineId)).map((d) => d.medicineId))].map((id) => s.meds.find((m) => m.id === id)!).filter(Boolean);
  if (!open.length && !suggested.length) return reply('ऑर्डर लिस्ट खाली है।', 'The order list is empty.', { nav: 'orders' });
  if (!open.length) {
    const names = list(suggested.map(name), lang());
    return reply(`कोई खुला ऑर्डर नहीं है। आज ये माँगी गईं पर नहीं थीं: ${names}। मंगवानी हों तो बोलिए, जैसे "${suggested[0].nameHi} दस पत्ते मंगवाने हैं"।`,
      `There are no open orders. Asked for today but not in stock: ${names}. To order one, say for example "order ten strips of ${suggested[0].name}".`, { nav: 'orders' });
  }
  const groups = new Map<string, string[]>();
  for (const o of open) {
    const m = s.meds.find((x) => x.id === o.medicineId)!;
    const sup = s.suppliers.find((x) => x.id === o.supplierId)?.name ?? L('बिना सप्लायर', 'No supplier');
    groups.set(sup, [...(groups.get(sup) ?? []), `${name(m)} ${orderQtyLabel(m, o.qty)}`]);
  }
  const lg = lang();
  const said = [...groups.entries()].map(([sup, items]) => L(`${sup} से: ${list(items, lg)}।`, `From ${sup}: ${list(items, lg)}.`)).join(' ');
  const sugg = suggested.length ? L(` आज इनकी भी माँग थी: ${list(suggested.map(name), lg)}।`, ` Also asked for today: ${list(suggested.map(name), lg)}.`) : '';
  const ids = open.map((o) => o.id);
  const message = `${s.shopName} order\n${[...groups.entries()].map(([sup, items]) => `${sup}:\n${items.map((x) => `- ${x}`).join('\n')}`).join('\n')}${suggested.length ? `\nSuggested: ${suggested.map((m) => m.name).join(', ')}` : ''}`;
  return confirm(
    () => L(`${said}${sugg} भेज दूँ?`, `${said}${sugg} Shall I send it?`),
    () => {
      const r = confirm(
        () => L('व्हाट्सऐप वाला बटन दबाकर भेजिए। भेज दी?', 'Tap the WhatsApp button to send it. Sent?'),
        () => { if (ids.length) store.markSent(ids); return reply('भेजी हुई मार्क कर दी।', 'Marked as sent.', { nav: 'orders' }); },
        () => reply('ठीक है, लिस्ट खुली है।', 'OK, the list stays open.'),
      );
      return { ...r, share: `https://wa.me/?text=${encodeURIComponent(message)}` };
    },
    () => reply('ठीक है।', 'OK.', { nav: 'orders' }),
    () => ({ kind: 'list', title: L('ऑर्डर बुक', 'Order book'), rows: open.map((o) => { const m = s.meds.find((x) => x.id === o.medicineId)!; return { name: name(m), detail: `${orderQtyLabel(m, o.qty)}, ${s.suppliers.find((x) => x.id === o.supplierId)?.name ?? L('बिना सप्लायर', 'No supplier')}` }; }) }),
  );
}

// ---------- customer refill requests ----------
/** Reads the oldest unanswered request aloud and waits for है or नहीं. */
export function startRequests(): Reply {
  const s = store.getState();
  for (const req of s.requests) {
    const index = req.items.findIndex((x) => x.status === 'pending');
    if (index < 0) continue;
    const item = req.items[index];
    const m = item.medicineId ? s.meds.find((x) => x.id === item.medicineId) : null;
    return ask({
      parse: { kind: 'reply' },
      ask: () => ({
        text: m ? L(`ग्राहक पूछ रहे हैं: ${m.nameHi}। है या नहीं?`, `A customer asks for ${m.name}. In stock?`) : L(`ग्राहक का संदेश: "${req.transcript || 'आवाज़ सुनिए'}"। है या नहीं?`, `Customer message: "${req.transcript || 'listen to the voice note'}". In stock?`),
        buttons: [{ label: L('है', 'Yes, in stock'), intent: { type: 'reply', inStock: true } }, { label: L('नहीं है', 'Not in stock'), intent: { type: 'reply', inStock: false } }],
        nav: 'customer',
      }),
      on: (a) => {
        if (a.type === 'no') { pending = null; return reply('ठीक है, बाद में।', 'OK, later.'); }
        if (a.type !== 'reply') return null;
        pending = null;
        store.answerRequest(req.id, index, a.inStock);
        return prefix(L('ग्राहक को बता दिया।', 'Customer informed.'), startRequests());
      },
    });
  }
  return reply('कोई नया सवाल नहीं है।', 'No new customer requests.');
}
