// npm run eval:ai: the lines the rules leave unclear, through the live brain (real AI, free Groq; no speech credit). Report: eval-reports/redteam3-ai.txt
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { it, vi } from 'vitest';
import * as fs from 'node:fs';
import round3 from '../tests/corpus/redteam3.json';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';

type Case = { id: string; said: string; expect: { type: string } | 'no_action' };
const s = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
it('round 3 with AI', async () => {
  const out: string[] = [];
  for (const c of round3 as Case[]) {
    if (interpret(c.said, ctx).type !== 'unclear') continue;
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    const store = await import('../src/store/store');
    const conv = await import('../src/voice/conversation');
    const brain = await import('../src/voice/brain');
    await store.init();
    let ai = '';
    const ask = async (r: Parameters<typeof brain.route>[0]) => { const u = await brain.route(r, { url: 'https://dawadaar-brain.up.railway.app/api/understand', timeoutMs: 12000 }); ai = JSON.stringify(u); return u; };
    const before = JSON.stringify([store.getState().bills.length, store.getState().ledger.length, store.getState().orders.length, store.getState().demand.length, store.getState().openBill.length]);
    const r = await conv.handleAsync(c.said, ask);
    const after = JSON.stringify([store.getState().bills.length, store.getState().ledger.length, store.getState().orders.length, store.getState().demand.length, store.getState().openBill.length]);
    out.push(`${c.id} | want ${typeof c.expect === 'string' ? c.expect : c.expect.type} | ai ${ai.slice(0, 90)} | ${before === after ? '' : 'CHANGED '}${r.nav ? `[${r.nav}] ` : ''}${r.text.slice(0, 90)}`);
  }
  (fs as unknown as { writeFileSync(p: string, d: string): void }).writeFileSync('eval-reports/redteam3-ai.txt', out.join('\n'));
}, 300_000);
