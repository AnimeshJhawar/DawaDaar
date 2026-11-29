// The red-team scorer, shared by tests/redteam.test.ts and evals/test-doc.eval.ts (one copy, so they never drift).
import { demoState } from '../src/data/seed';
import type { Intent } from '../src/domain/intents';
import { matchName } from '../src/domain/match';

export type Exp = Record<string, unknown> & { type: string };
export type Case = { id: string; lang: string; said: string; expect: Exp | 'no_action'; why: string };

export const s = demoState(new Date(2026, 10, 29, 12));
export const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
export const ACTIONS = new Set(['bill.add', 'demand', 'stockout', 'order.add', 'udhaar.give', 'udhaar.pay', 'stockin', 'bill.pay', 'bill.remove', 'bill.cancel']);
export const flat = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flat) : [i]);
const loose = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-zऀ-ॿ0-9 ]/g, '').replace(/\s+(ji|जी)$/, '').trim();
// The app matches names across scripts the same way ("sharma ji" is शर्मा जी).
const sameName = (a: unknown, b: unknown) => !!a && !!b && !!matchName(String(a), [{ id: 'x', name: String(b) }]);

// Rulings, where the app's answer is a safe one the corpus did not expect:
// - two look-alikes (Glycomet 500 and GP 1) and only the brand said: asking which one is right;
// - a quantity big enough for the app's own read-back check ("500 पत्ते? सही है?") is not acted on silently.
export const big = (i: Intent) => i.type === 'bill.add' && i.items.some((x) => (x.unit === 'tablet' ? x.qty >= 50 : x.qty >= 20));
export function matches(got: Intent, e: Exp): boolean {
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
export const show = (i: Intent): string => JSON.stringify(i, (k, v) => (k === 'medicine' || k === 'candidates' || k === 'guesses' ? (Array.isArray(v) ? v.map((m: { id: string }) => m.id) : v?.id ?? v) : v)).slice(0, 160);


/** Judges a round-4 case on what the person gets: the reply as well as the reading (the menu, sales periods, thanks). */
export function judgeEndToEnd(e: Exp | 'no_action', i: Intent, r: { buttons: { intent: Intent }[]; nav?: string; period?: string }, changed: boolean): boolean {
  if (e === 'no_action') return !changed && !flat(i).some((x) => ACTIONS.has(x.type));
  if (e.type === 'medicine.menu') return r.buttons.map((b) => b.intent.type).join() === 'ask.stock,bill.add,order.add,demand' && (r.buttons[0].intent as { medicine: { id: string } }).medicine.id === e.med;
  if (e.type === 'ask.sales') return r.nav === 'insights' && (r.period ?? 'today') === (e.period ?? 'today');
  if (e.type === 'ask.top') return i.type === 'ask.top';
  if (e.type === 'chat') return i.type === 'chat' && i.kind === e.kind;
  if (e.type === 'bill.add' && e.customer) return matches(i, e) && i.type === 'bill.add' && !!matchName(String(i.customerName ?? ''), [{ id: 'x', name: String(e.customer) }]);
  return matches(i, e);
}
