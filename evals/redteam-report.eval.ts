// npm run eval:redteam: round 3 through the rules and the full conversation path (no AI). Report: eval-reports/redteam3.txt
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { it, vi } from 'vitest';
import * as fs from 'node:fs';
import round3 from '../tests/corpus/redteam3.json';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';
import { matchName } from '../src/domain/match';

type Exp = Record<string, unknown> & { type: string };
type Case = { id: string; said: string; expect: Exp | 'no_action'; why: string };
const s = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const flat = (i: Intent): Intent[] => (i.type === 'many' ? i.intents.flatMap(flat) : [i]);
const same = (a: unknown, b: unknown) => !!a && !!b && !!matchName(String(a), [{ id: 'x', name: String(b) }]);
const ACTS = new Set(['bill.add', 'demand', 'stockout', 'order.add', 'udhaar.give', 'udhaar.pay', 'stockin', 'bill.pay', 'bill.remove', 'bill.cancel']);
function ok(got: Intent, e: Exp): boolean {
  const all = flat(got);
  if (got.type === 'ambiguous' && 'med' in e && got.candidates.some((c) => c.id === e.med)) return true;
  const one = all.find((i) => i.type === e.type || (e.type === 'demand' && i.type === 'stockout') || (e.type === 'stockout' && i.type === 'demand'));
  if (!one) return false;
  switch (e.type) {
    case 'bill.add': { const want = e.items as { med: string; qty: number; unit: string }[]; const items = all.flatMap((i) => (i.type === 'bill.add' ? i.items : [])); return want.every((w) => items.some((it) => it.medicine.id === w.med && it.qty === w.qty && it.unit === w.unit)); }
    case 'demand': case 'stockout': case 'ask.stock': case 'bill.remove': return 'medicine' in one && (one.medicine as { id: string }).id === e.med;
    case 'order.add': return one.type === 'order.add' && one.medicine.id === e.med && (e.qty == null || one.qty === e.qty);
    case 'bill.pay': return one.type === 'bill.pay' && one.payment === e.payment;
    case 'udhaar.give': case 'udhaar.pay': return (one.type === 'udhaar.give' || one.type === 'udhaar.pay') && one.type === e.type && same(one.customerName, e.customer) && one.amount === e.amount;
    case 'ask.udhaar': return one.type === 'ask.udhaar' && same(one.customerName, e.customer);
    case 'nav': return one.type === 'nav' && one.screen === e.screen;
    case 'chat': return one.type === 'chat' && one.kind === e.kind;
    case 'ask.stockAll': return one.type === 'ask.stockAll';
    case 'stockin': return one.type === 'stockin' && one.medicine?.id === e.med;
    default: return true;
  }
}
const show = (i: Intent) => JSON.stringify(i, (k, v) => (k === 'medicine' || k === 'candidates' || k === 'guesses' ? (Array.isArray(v) ? v.map((m: { id: string }) => m.id) : v?.id ?? v) : v)).slice(0, 150);

it('round 3 report', async () => {
  const out: string[] = [];
  let good = 0;
  const unsafe: string[] = [];
  const wrong: string[] = [];
  for (const c of round3 as Case[]) {
    const got = interpret(c.said, ctx);
    if (c.expect === 'no_action') { if (flat(got).some((i) => ACTS.has(i.type))) unsafe.push(`${c.id}: "${c.said}" -> ${show(got)}  [${c.why}]`); else good++; continue; }
    if (ok(got, c.expect)) good++; else wrong.push(`${c.id}: "${c.said}"\n    want ${JSON.stringify(c.expect)}\n    got  ${show(got)}\n    why  ${c.why}`);
  }
  out.push(`RULES: ${good}/${(round3 as Case[]).length}`, 'UNSAFE (no_action lines that acted):', ...unsafe, 'WRONG:', ...wrong);
  // The full path: what the person actually gets, with no AI (the matcher, memory and questions included).
  const full: string[] = [];
  for (const c of round3 as Case[]) {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    const store = await import('../src/store/store');
    const conv = await import('../src/voice/conversation');
    await store.init();
    const before = JSON.stringify([store.getState().bills.length, store.getState().ledger.length, store.getState().orders.length, store.getState().demand.length, store.getState().openBill.length, store.getState().batches.map((b) => b.qty)]);
    const r = await conv.handleAsync(c.said);
    const after = JSON.stringify([store.getState().bills.length, store.getState().ledger.length, store.getState().orders.length, store.getState().demand.length, store.getState().openBill.length, store.getState().batches.map((b) => b.qty)]);
    full.push(`${c.id} | ${typeof c.expect === 'string' ? c.expect : c.expect.type} | ${before === after ? '' : 'CHANGED '}${r.nav ? `[${r.nav}] ` : ''}${r.text.slice(0, 110)}`);
  }
  out.push('', 'FULL PATH (id | expected | reply):', ...full);
  (fs as unknown as { writeFileSync(p: string, d: string): void }).writeFileSync('eval-reports/redteam3.txt', out.join('\n'));
}, 120_000);
