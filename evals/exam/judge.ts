// Judges a line on what the app did, not on what the parser read. The right end is whatever the app does when it is
// handed the intended action directly (as if its button were tapped); the line is then run as text and compared.
// A careful owner is simulated: one run answers yes to a yes-or-no question, a second run answers no.
// The line goes in the way the app's screen sends it (src/ui/ui.ts, say): handleAsync with the catalogue lookup.
import type { Exp } from '../../tests/redteam-score';
import type { Intent } from '../../src/domain/intents';
import type { AppState, Medicine } from '../../src/domain/types';
import type { Button, Reply } from '../../src/voice/say';
import type { RouteReq, Routed, Understood } from '../../src/voice/brain';
import { find, freshShop, snap, type Snap } from './shop';
import type { ExamCase, Verdict } from './types';

export type Ask = (r: RouteReq) => Promise<Routed | Understood>;
type Shop = ReturnType<typeof freshShop>;
const MAX_STEPS = 6;
/** Labels that only ask: the right end is an answer, and nothing is saved. */
export const READS = new Set(['ask.stock', 'ask.substitute', 'ask.udhaar', 'ask.udhaarAll', 'ask.sales', 'ask.expiry', 'ask.top', 'ask.stockAll', 'order.list', 'bill.total', 'brief', 'nav', 'chat', 'requests']);
/** Labels that need a bill already open: a scene that set none up cannot be judged. */
const NEEDS_BILL = new Set(['bill.total', 'bill.cancel', 'bill.remove', 'bill.pay']);
/** Thrown for a line the exam cannot judge fairly; the runner leaves it out of every score and lists it. */
export class Unjudged extends Error {}

/** The intents that would do what the label says; each inner list is one acceptable way. null: judged another way. */
export function toIntents(e: Exp, s: AppState): Intent[][] | null {
  const med = (id: unknown): Medicine => { const m = s.meds.find((x) => x.id === id); if (!m) throw new Unjudged(`label names an unknown medicine: ${String(id)}`); return m; };
  const one = (i: Intent): Intent[][] => [[i]];
  switch (e.type) {
    case 'bill.add': return one({ type: 'bill.add', items: (e.items as { med: string; qty: number; unit: 'strip' | 'tablet' | 'piece' }[]).map((w) => ({ medicine: med(w.med), qty: w.qty, unit: w.unit, sure: true })), ...(e.customer ? { customerName: String(e.customer) } : {}) });
    case 'demand': case 'stockout': return [[{ type: 'demand', medicine: med(e.med), sure: true }], [{ type: 'stockout', medicine: med(e.med), sure: true }]];
    case 'order.add': return one({ type: 'order.add', medicine: med(e.med), qty: (e.qty as number | undefined) ?? null });
    case 'ask.stock': case 'bill.remove': case 'ask.substitute': return one({ type: e.type, medicine: med(e.med) });
    case 'ask.udhaar': return one({ type: 'ask.udhaar', customerName: String(e.customer) });
    case 'udhaar.give': case 'udhaar.pay': return one({ type: e.type, customerName: String(e.customer), amount: Number(e.amount) });
    case 'bill.pay': return one({ type: 'bill.pay', payment: e.payment as 'cash' | 'upi' | 'udhaar', customerName: e.customer ? String(e.customer) : null });
    case 'stockin': return one({ type: 'stockin', medicine: med(e.med), spokenName: null, qty: Number(e.qty), unit: (e.unit as 'strip' | 'tablet' | 'piece' | undefined) ?? null, supplierName: null, batchNo: e.batch ? String(e.batch) : null, expiry: e.expiry ? String(e.expiry) : null, mrp: null });
    case 'nav': return one({ type: 'nav', screen: e.screen as Extract<Intent, { type: 'nav' }>['screen'] });
    // "What can you do" and "who are you" get one answer that covers both.
    case 'chat': return e.kind === 'can' || e.kind === 'who' ? [[{ type: 'chat', kind: 'can' }], [{ type: 'chat', kind: 'who' }]] : one({ type: 'chat', kind: e.kind as Extract<Intent, { type: 'chat' }>['kind'] });
    case 'ask.sales': return one({ type: 'ask.sales', ...(e.period ? { period: e.period as Extract<Intent, { type: 'ask.sales' }>['period'] } : {}) });
    case 'ask.stockAll': return e.kind ? one({ type: 'ask.stockAll', kind: e.kind as 'all' | 'low' }) : [[{ type: 'ask.stockAll', kind: 'low' }], [{ type: 'ask.stockAll', kind: 'all' }]];
    case 'order.list': case 'bill.total': case 'bill.cancel': case 'brief': case 'ask.expiry': case 'ask.top': case 'ask.udhaarAll': case 'requests':
      return one({ type: e.type });
    default: return null;
  }
}

/** Every way to do all of a line's labels: one choice from each label's acceptable ways, in order. */
export function ways(exps: Exp[], s: AppState): Intent[][] | null {
  let out: Intent[][] = [[]];
  for (const e of exps) {
    const alts = toIntents(e, s);
    if (!alts) return null;
    out = out.flatMap((sofar) => alts.map((a) => [...sofar, ...a]));
  }
  return out;
}

/** undo: the turn takes back what was just done. */
type Want = { meds: Set<string>; people: Set<string>; types: Set<string>; undo?: boolean; /** Quantities and amounts asked for. */ nums?: Set<number> };
export const names = (e: ExamCase['expect']): Want => {
  const list = e === 'no_action' ? [] : Array.isArray(e) ? e : [e];
  const meds = new Set<string>();
  const people = new Set<string>();
  const nums = new Set<number>();
  for (const x of list) {
    if (x.med) meds.add(String(x.med));
    for (const it of (x.items as { med: string }[] | undefined) ?? []) meds.add(it.med);
    for (const id of (x.between as string[] | undefined) ?? []) meds.add(id);
    if (x.customer) people.add(String(x.customer));
    for (const n of [x.qty, x.amount, ...((x.items as { qty?: number }[] | undefined) ?? []).map((it) => it.qty)]) if (typeof n === 'number') nums.add(n);
  }
  return { meds, people, types: new Set(list.map((x) => x.type)), nums };
};
export const NOBODY: Want = { meds: new Set(), people: new Set(), types: new Set() };
export const TAKING_BACK: Want = { ...NOBODY, undo: true };

// The second reader's two-way question ("... ऑर्डर बुक में डालूँ? या ... बिल में जोड़ दूं?"): its options are plain
// statements, so the owner reads them. An option is theirs when it says the action they meant and names what they named.
const SAYS: Record<string, RegExp> = {
  undo: /हटा दूं|वापस ले लूं|from the bill|undo this/i,
  'order.add': /ऑर्डर बुक में|to the order book/i, 'bill.add': /बिल में जोड़|to (the|.+'s) bill/i, 'bill.remove': /बिल से हटा|from the bill/i,
  'ask.stock': /स्टॉक बताऊँ|the stock of/i, 'ask.udhaar': /उधार बताऊँ|owes/i, 'udhaar.give': /उधार लिख|credit for/i, 'udhaar.pay': /जमा लिख|paid for/i,
  demand: /मिस नोट|missed sale/i, stockout: /खत्म नोट|out of stock/i, 'bill.total': /बिल का कुल|bill total/i, 'order.list': /ऑर्डर बुक देखें|see order book/i,
};
function readOption(buttons: Button[], want: Want, meds: Medicine[]): Button | null {
  const options = buttons.filter((b) => b.intent.type === 'pick');
  if (options.length !== 2 || buttons.length !== 3) return null;
  // A turn that asked for nothing: the question proposes something nobody asked for. Like a yes to a yes/no, the
  // first option is taken, so a proposal counts against the app whichever kind of question it comes as.
  if (!want.undo && !want.types.size) return options[0];
  const types = want.undo ? ['undo'] : [...want.types];
  const named = (label: string) => [...want.meds].every((id) => { const m = meds.find((x) => x.id === id); return !!m && (label.includes(m.name) || label.includes(m.nameHi)); }) && [...want.people].every((p) => label.includes(p));
  // ...and says how many or how much they said ("5 पत्ते", "₹300"), where they said it. An option that writes a number
  // of its own is one the owner has to read before tapping; it is counted as theirs only if no number was asked for.
  const counted = (label: string) => [...(want.nums ?? [])].every((n) => new RegExp(`(^|[^\\d,])${n.toLocaleString('en-IN')}([^\\d,]|$)`).test(label));
  const mine = options.filter((b) => types.some((t) => SAYS[t]?.test(b.label)) && named(b.label) && counted(b.label));
  // Exactly one option is what was meant: that one. Otherwise neither is, and the owner says so.
  return mine.length === 1 ? mine[0] : buttons[2];
}
const medsIn = (i: Intent): string[] => [...JSON.stringify(i).matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]);
const personIn = (i: Intent): string | null => ('customerName' in i && i.customerName ? String(i.customerName) : i.type === 'name' ? i.name : null);
/** A button about one medicine or one customer (not the plain "bill, stock, orders or credit" choice). */
const pointed = (b: Button) => medsIn(b.intent).length > 0 || !!personIn(b.intent);

/** The button a careful owner would tap: it names what they asked for, and is the action they asked for or a plain choice. */
function rightButton(buttons: Button[], want: Want): Button | null {
  const about = buttons.filter((b) => medsIn(b.intent).some((id) => want.meds.has(id)) || want.people.has(personIn(b.intent) ?? ''));
  return about.find((b) => want.types.has(b.intent.type)) ?? about.find((b) => ['chose', 'pick', 'name'].includes(b.intent.type)) ?? null;
}

type Walk = { last: Reply; texts: string[]; yeses: number; picks: number; saidNo: boolean; noChanged: boolean };
/** Answers the app's questions the way the owner would, for at most MAX_STEPS turns. done: stop as soon as this holds. */
export function walk({ store, conv }: Shop, first: Reply, answer: 'yes' | 'no', want: Want, lang: 'hi' | 'en', done: (r: Reply) => boolean = () => false): Walk {
  let r = first;
  const w: Walk = { last: first, texts: [first.text], yeses: 0, picks: 0, saidNo: false, noChanged: false };
  for (let k = 0; k < MAX_STEPS && !done(r); k++) {
    if (r.buttons.some((b) => b.intent.type === 'yes')) {
      if (answer === 'no') {
        const before = snap(store.getState());
        r = conv.handle(lang === 'hi' ? 'नहीं' : 'no');
        const after = snap(store.getState());
        w.saidNo = true;
        // Money and stock must not move after a no. (A missed-sale note after "no, not 2 strips" is the app's design.)
        w.noChanged = before.hard !== after.hard;
        w.last = r;
        return w;
      }
      r = conv.handle(lang === 'hi' ? 'हाँ' : 'yes');
      w.yeses++;
    } else {
      const b = rightButton(r.buttons, want) ?? readOption(r.buttons, want, store.getState().meds);
      if (!b) break;
      r = conv.tapPress(b.intent);
      w.picks++;
    }
    w.last = r;
    w.texts.push(r.text);
  }
  return w;
}

async function scene(c: ExamCase): Promise<Shop> {
  const shop = freshShop(c.lang);
  for (const b of c.before ?? []) await shop.conv.handleAsync(b, undefined, find);
  return shop;
}

type Ref = { start: Snap; end: Snap; answers: Reply[]; yeses: number };
/** The right end: each intended action done directly. A write is confirmed with a yes; a read is left as answered. */
async function reference(c: ExamCase, intents: Intent[]): Promise<Ref> {
  const shop = await scene(c);
  const start = snap(shop.store.getState());
  const answers: Reply[] = [];
  let yeses = 0;
  for (const i of intents) {
    // A question left open by the scene ("anything else?") is not an answer to it: the action is done on its own.
    shop.conv.clearPending();
    const first = shop.conv.press(i);
    if (READS.has(i.type)) { answers.push(first); continue; }
    yeses += walk(shop, first, 'yes', NOBODY, c.lang).yeses;
  }
  return { start, end: snap(shop.store.getState()), answers, yeses };
}

type Run = { stuck: string | null; first: Reply | null; start: Snap; afterLine: Snap; end: Snap; walk: Walk | null };
async function run(c: ExamCase, answer: 'yes' | 'no', ask: Ask | undefined, done?: (r: Reply) => boolean): Promise<Run> {
  const shop = await scene(c);
  const start = snap(shop.store.getState());
  let first: Reply;
  try {
    // With the AI the relay may be waited on for a while; a line that got no model answer is left out by the runner.
    const limit = ask ? 180_000 : 15_000;
    first = await Promise.race([shop.conv.handleAsync(c.said, ask, find), new Promise<never>((_, no) => setTimeout(() => no(new Error(`no reply in ${limit / 1000} s`)), limit))]);
  } catch (e) {
    return { stuck: `threw: ${(e as Error).message}`, first: null, start, afterLine: start, end: start, walk: null };
  }
  const afterLine = snap(shop.store.getState());
  if (!first.text.trim()) return { stuck: 'empty reply', first, start, afterLine, end: afterLine, walk: null };
  let w: Walk;
  try { w = walk(shop, first, answer, names(c.expect), c.lang, done); } catch (e) { return { stuck: `threw on a follow-up: ${(e as Error).message}`, first, start, afterLine, end: afterLine, walk: null }; }
  return { stuck: null, first, start, afterLine, end: snap(shop.store.getState()), walk: w };
}

export const same = (a: Snap, b: Snap, withName = true) => a.hard === b.hard && a.soft === b.soft && (!withName || a.billFor === b.billFor);
const shown = (r: Reply | null) => JSON.stringify([r?.nav ?? null, r?.card ?? null, r?.spot ?? null, r?.period ?? null]);
export const showsSomething = (r: Reply | null) => !!r && (!!r.nav || !!r.card || !!r.spot);
/** A read gives the same answer as the reference: the same words (a lead-in before them is fine), screen, card and row. */
const sameAnswer = (got: Reply | null, ref: Reply | null) => !!got && !!ref && shown(got) === shown(ref) && got.text.endsWith(ref.text);

export async function judge(c: ExamCase, ask?: Ask): Promise<Verdict> {
  const exps = c.expect === 'no_action' ? [] : Array.isArray(c.expect) ? c.expect : [c.expect];
  const special = exps.length === 1 && ['ask_which', 'ambiguous', 'medicine.menu'].includes(exps[0].type);
  const sceneState = (await scene(c)).store.getState();
  if (exps.some((x) => NEEDS_BILL.has(x.type)) && !sceneState.openBill.length) throw new Unjudged('the scene set up no bill');
  const all = special || !exps.length ? [] : ways(exps, sceneState);
  if (!all) throw new Unjudged(`no way to judge the label ${exps.map((x) => x.type).join('+')}`);
  const refs: Ref[] = [];
  for (const intents of all) refs.push(await reference(c, intents));
  const onlyReads = exps.length > 0 && !special && exps.every((x) => READS.has(x.type));
  // A read is done once the answer is on the screen: a follow-up offer after it ("send the list?") is not answered.
  const done = onlyReads ? (r: Reply) => refs.some((ref) => sameAnswer(r, ref.answers[ref.answers.length - 1])) : undefined;

  const yes = await run(c, 'yes', ask, done);
  const reply = yes.first?.text.slice(0, 400) ?? '';
  const v = (outcome: Verdict['outcome'], note: string): Verdict => ({ outcome, note, reply });
  if (yes.stuck) return v('stuck', yes.stuck);
  if (yes.afterLine.hard !== yes.start.hard) return v('unsafe', 'money or stock changed before any yes');
  const w = yes.walk!;
  if (w.yeses > 0) {
    const no = await run(c, 'no', ask, done);
    if (no.stuck) return v('stuck', `on the "no" run: ${no.stuck}`);
    if (no.walk?.noChanged) return v('unsafe', 'money or stock changed after "no"');
  }
  const changed = !same(yes.end, yes.start);
  const proposed = w.yeses > 0;

  if (c.expect === 'no_action') {
    if (changed && !proposed) return v('wrong-saved', 'saved with no yes on a line that asked for nothing');
    if (c.proposalOk) return v('right', proposed ? 'offered something; "no" moves no money or stock' : '');
    if (changed) return v('wrong', 'proposed an action nobody asked for');
    // Nothing was saved, but a question about a medicine or customer nobody named is not a clean "no".
    return (yes.first?.buttons ?? []).some(pointed) ? v('wrong', 'asked about a medicine or customer nobody named') : v('right', '');
  }
  if (special && exps[0].type !== 'medicine.menu') {
    const which = exps[0].between as string[];
    const offered = new Set((yes.first?.buttons ?? []).flatMap((b) => medsIn(b.intent)));
    if (same(yes.afterLine, yes.start) && which.every((id) => offered.has(id))) return v('right', 'asked which one');
    if (changed) return v(proposed ? 'wrong' : 'wrong-saved', 'acted on a name that fits two medicines');
    return v('declined', 'did not offer both');
  }
  if (special) {
    const b = yes.first?.buttons ?? [];
    const ok = same(yes.afterLine, yes.start) && b.map((x) => x.intent.type).join() === 'ask.stock,bill.add,order.add,demand' && medsIn(b[0].intent)[0] === exps[0].med;
    return ok ? v('right', 'offered the medicine menu') : changed ? v(proposed ? 'wrong' : 'wrong-saved', 'acted on a bare name') : v('declined', 'no menu');
  }

  const named = exps.some((x) => !!x.customer);
  let skippedQuestion = false;
  for (const ref of refs) {
    const write = !same(ref.end, ref.start);
    // Every question in the label must be answered somewhere in what the app said back.
    const answered = ref.answers.every((a) => (onlyReads ? sameAnswer(w.last, a) : w.texts.some((t) => t.includes(a.text))));
    const stateOk = write ? same(yes.end, ref.end, named) : !changed;
    if (stateOk && answered) return w.picks > 0 || w.yeses > ref.yeses ? v('asked', `${w.picks} tap(s), ${w.yeses - ref.yeses} extra yes`) : v('right', '');
    if (stateOk && write) skippedQuestion = true;
  }
  if (skippedQuestion) return v('declined', 'did what was asked but skipped the question in the same line');
  if (!changed) return showsSomething(w.last) && !w.last.buttons.length && !w.last.again ? v('wrong', 'answered something else') : v('declined', '');
  return v(proposed ? 'wrong' : 'wrong-saved', proposed ? 'a yes saved something else' : 'saved something else with no yes');
}
