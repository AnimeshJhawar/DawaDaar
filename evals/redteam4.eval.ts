// npm run eval:redteam4: round 4 (sales by period, best sellers, what is on order, a medicine's name alone, thanks,
// customer bills) judged on what the person actually gets, on a fresh demo shop, without the AI.
// Report: eval-reports/redteam4.txt
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { it, vi } from 'vitest';
import * as fs from 'node:fs';
import round4 from '../tests/corpus/redteam4.json';
import { interpret, type Intent } from '../src/domain/intents';
import { ctx, judgeEndToEnd, show, type Exp } from '../tests/redteam-score';

type Case = { id: string; said: string; expect: Exp | 'no_action'; why: string };

it('round 4 report', async () => {
  const rows: { c: Case; ok: boolean; unsafe: boolean; got: string }[] = [];
  for (const c of round4 as Case[]) {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    const store = await import('../src/store/store');
    const conv = await import('../src/voice/conversation');
    await store.init();
    store.setLang('hi');
    const snap = () => { const s = store.getState(); return JSON.stringify([s.bills.length, s.ledger.length, s.orders.length, s.demand.length, s.openBill.length, s.batches.map((b) => b.qty)]); };
    const before = snap();
    const i: Intent = interpret(c.said, ctx);
    const r = await conv.handleAsync(c.said);
    const changed = snap() !== before;
    const ok = judgeEndToEnd(c.expect, i, r, changed);
    rows.push({ c, ok, unsafe: c.expect === 'no_action' && changed, got: `${show(i).slice(0, 80)} | ${r.text.slice(0, 70)}` });
  }
  const good = rows.filter((x) => x.ok).length;
  const out = [`ROUND 4: ${good}/${rows.length}, unsafe ${rows.filter((x) => x.unsafe).length}`, '', 'MISSES:',
    ...rows.filter((x) => !x.ok).map((x) => `${x.c.id}: "${x.c.said}"\n   want ${JSON.stringify(x.c.expect)}\n   got  ${x.got}`)];
  (fs as unknown as { writeFileSync(p: string, d: string): void }).writeFileSync('eval-reports/redteam4.txt', out.join('\n'));
}, 600_000);
