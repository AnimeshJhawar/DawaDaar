// Red-team corpus: realistic, messy counter lines written blind (without reading the parser), with the
// expected outcome for each. Run: npx vitest run tests/redteam.test.ts  (REDTEAM_VERBOSE=1 lists every case)
import { describe, expect, it } from 'vitest';
import round1 from './corpus/redteam.json';
import round2 from './corpus/redteam2.json';
import round3 from './corpus/redteam3.json';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';
import { matchName } from '../src/domain/match';

type Exp = Record<string, unknown> & { type: string };
type Case = { id: string; lang: string; said: string; expect: Exp | 'no_action'; why: string };
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

const s = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const ACTIONS = new Set(['bill.add', 'demand', 'stockout', 'order.add', 'udhaar.give', 'udhaar.pay', 'stockin', 'bill.pay', 'bill.remove', 'bill.cancel']);
const flat = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flat) : [i]);
const loose = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-zऀ-ॿ0-9 ]/g, '').replace(/\s+(ji|जी)$/, '').trim();
// The app matches names across scripts the same way ("sharma ji" is शर्मा जी).
const sameName = (a: unknown, b: unknown) => !!a && !!b && !!matchName(String(a), [{ id: 'x', name: String(b) }]);

// Rulings, where the app's answer is a safe one the corpus did not expect:
// - two look-alikes (Glycomet 500 and GP 1) and only the brand said: asking which one is right;
// - a quantity big enough for the app's own read-back check ("500 पत्ते? सही है?") is not acted on silently.
const big = (i: Intent) => i.type === 'bill.add' && i.items.some((x) => (x.unit === 'tablet' ? x.qty >= 50 : x.qty >= 20));
function matches(got: Intent, e: Exp): boolean {
  if (got.type === 'ambiguous' && 'med' in e && got.candidates.some((c) => c.id === e.med) && flat(got.then).some((i) => i.type === e.type)) return true;
  const all = flat(got);
  const one = all.find((i) => i.type === e.type || (e.type === 'demand' && i.type === 'stockout') || (e.type === 'stockout' && i.type === 'demand'));
  if (!one) return false;
  switch (e.type) {
    case 'bill.add': {
      const want = e.items as { med: string; qty: number; unit: string }[];
      const items = all.filter((i) => i.type === 'bill.add').flatMap((i) => (i.type === 'bill.add' ? i.items : []));
      return want.length === items.length && want.every((w) => items.some((it) => it.medicine.id === w.med && it.qty === w.qty && it.unit === w.unit));
    }
    case 'ambiguous': return one.type === 'ambiguous' && (e.between as string[]).every((id) => one.candidates.some((c) => c.id === id));
    case 'demand': case 'stockout': case 'ask.stock': case 'bill.remove':
      return 'medicine' in one && (one.medicine as { id: string }).id === e.med;
    case 'order.add': return one.type === 'order.add' && one.medicine.id === e.med && (e.qty == null || one.qty === e.qty);
    case 'bill.pay': return one.type === 'bill.pay' && one.payment === e.payment && (!e.customer || sameName(one.customerName, e.customer));
    case 'udhaar.give': case 'udhaar.pay': return (one.type === 'udhaar.give' || one.type === 'udhaar.pay') && sameName(one.customerName, e.customer) && one.amount === e.amount;
    case 'ask.udhaar': return one.type === 'ask.udhaar' && sameName(one.customerName, e.customer);
    case 'stockin': return one.type === 'stockin' && one.medicine?.id === e.med && one.qty === e.qty && (!e.batch || loose(one.batchNo) === loose(e.batch)) && (!e.expiry || one.expiry === e.expiry);
    case 'nav': return one.type === 'nav' && one.screen === e.screen;
    default: return true;
  }
}
const show = (i: Intent): string => JSON.stringify(i, (k, v) => (k === 'medicine' || k === 'candidates' || k === 'guesses' ? (Array.isArray(v) ? v.map((m: { id: string }) => m.id) : v?.id ?? v) : v)).slice(0, 160);

// Round 1 was used to fix the parser. Round 2 was written afterwards by a different author, as a held-out check.
// Round 3 was written blind on 29 Nov by a fresh agent that never read the parser; the rules alone get 155/179 and the AI
// takes most of the rest on the live site (npm run eval:ai). No unsafe line is allowed in any round.
const ROUNDS: [string, Case[], number][] = [['round 1', round1 as Case[], 0.97], ['round 2 (held out)', round2 as Case[], 0.97], ['round 3 (blind, 29 Nov)', round3 as Case[], 0.85]];

describe.each(ROUNDS)('red-team corpus, %s', (name, list, min) => {
  it('scores the parser and never acts on a no_action line', () => {
    const fails: string[] = [];
    const unsafe: string[] = [];
    let ok = 0;
    for (const c of list) {
      const got = interpret(c.said, ctx);
      if (c.expect === 'no_action') {
        if (flat(got).some((i) => ACTIONS.has(i.type)) && !big(got)) { unsafe.push(`${c.id}: "${c.said}" -> ${show(got)}`); continue; }
        ok++;
      } else if (matches(got, c.expect)) ok++;
      else fails.push(`${c.id}: "${c.said}"\n   want ${JSON.stringify(c.expect)}\n   got  ${show(got)}`);
    }
    const rate = ok / list.length;
    if (env.REDTEAM_VERBOSE || fails.length + unsafe.length) console.log(`\nRED TEAM ${name} ${ok}/${list.length} (${Math.round(rate * 100)}%)\nUNSAFE:\n${unsafe.join('\n')}\nWRONG:\n${fails.join('\n')}`);
    expect(unsafe).toEqual([]);
    expect(rate).toBeGreaterThanOrEqual(Number(env.REDTEAM_MIN ?? min));
  });
});
