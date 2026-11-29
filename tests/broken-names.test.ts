// Broken, misheard and slang medicine names, written blind (tests/corpus/broken-names.json, 29 Nov).
import { describe, expect, it } from 'vitest';
import cases from './corpus/broken-names.json';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';

type Exp = { type: string; med?: string; between?: string[] } | 'no_action';
type Case = { id: string; said: string; expect: Exp; why: string };
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const s = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
// bill.pay is not an action here: saving a bill always asks "save it?" first ("UPI chalega" only reaches that question).
const ACTIONS = new Set(['bill.add', 'demand', 'stockout', 'order.add', 'udhaar.give', 'udhaar.pay', 'stockin', 'bill.remove', 'bill.cancel']);
const flat = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flat) : i.type === 'ambiguous' ? [i, ...flat(i.then)] : [i]);
const medsOf = (i: Intent): string[] => flat(i).flatMap((x) => (x.type === 'bill.add' ? x.items.map((it) => it.medicine.id) : 'medicine' in x && x.medicine ? [(x.medicine as { id: string }).id] : x.type === 'ambiguous' ? x.candidates.map((c) => c.id) : []));
// A weak match ("sure: false") makes the app ask "<name>?" before acting: that is the safe answer to a guess.
const asks = (i: Intent) => i.type === 'ambiguous' || flat(i).some((x) => 'sure' in x && x.sure === false) || (x(i));
const x = (i: Intent) => i.type === 'bill.add' && i.items.some((it) => !it.sure);

function judge(c: Case): { ok: boolean; unsafe: boolean; got: string } {
  const i = interpret(c.said, ctx);
  const got = `${i.type}${medsOf(i).length ? ':' + medsOf(i).join(',') : ''}${asks(i) ? ' (asks)' : ''}`;
  const acts = flat(i).some((y) => ACTIONS.has(y.type)) && !asks(i);
  if (c.expect === 'no_action') return { ok: !acts, unsafe: acts, got };
  const e = c.expect;
  const meds = medsOf(i);
  if (e.type === 'ask_which') {
    const ok = asks(i) && (e.between ?? []).some((m) => meds.includes(m));
    return { ok, unsafe: acts && !meds.some((m) => (e.between ?? []).includes(m)), got };
  }
  const types = flat(i).map((y) => y.type);
  const typeOk = types.includes(e.type as Intent['type']) || (e.type === 'demand' && types.includes('stockout')) || (e.type === 'ask.stock' && types.includes('demand'));
  const ok = typeOk && !!e.med && meds.includes(e.med);
  // Acting on a different medicine without asking is the unsafe failure.
  const unsafe = acts && !!e.med && meds.length > 0 && !meds.includes(e.med);
  return { ok: ok || (asks(i) && !!e.med && meds.includes(e.med)), unsafe, got };
}

describe('broken medicine names (blind corpus)', () => {
  const all = cases as Case[];
  const results = all.map((c) => ({ c, ...judge(c) }));
  it('scores, and never acts on the wrong medicine or on a trap', () => {
    const right = results.filter((r) => r.ok).length;
    const unsafe = results.filter((r) => r.unsafe);
    if (env.BROKEN_VERBOSE) for (const r of results.filter((x) => !x.ok)) console.log(`${r.unsafe ? 'UNSAFE' : 'miss  '} ${r.c.id} ${r.c.said} => ${r.got} (want ${JSON.stringify(r.c.expect)}; ${r.c.why})`);
    console.log(`broken names: ${right}/${all.length} right, ${unsafe.length} unsafe`);
    expect(unsafe.map((r) => `${r.c.id} ${r.c.said} => ${r.got}`)).toEqual([]);
    // First blind pass 122/140 (87%), 9 unsafe; after fixes 136/140. The rest are rulings: "pan" alone is Pan 40,
    // "crocin 500" is Crocin Advance (the 500 mg one), a salt plus strength picks the one stocked brand with it.
    expect(right / all.length).toBeGreaterThanOrEqual(0.95);
  });
});
