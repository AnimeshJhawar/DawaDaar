// How malformed medicine names fare (founder, 29 Nov: "how will we know?"). Every medicine in the demo shop is said
// with the damage a speech recognizer does (glued or dropped strength, swapped letters, wrong matra, a doubled or lost
// vowel), inside a real sale line. Each outcome is one of:
//   right:  billed as the right medicine          asked: the app asks ("X?" or "X or Y?") naming the right one
//   none:   not understood (it asks what it is about; safe)
//   WRONG:  a different medicine, billed without asking. This must never happen.
// NAMES_REPORT=1 prints the table and every miss.
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { kindGroup, sweep, type Outcome } from './name-sweep';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

describe('malformed medicine names in a sale line', () => {
  it('never bills a different medicine without asking, and gets most of them right or asks', () => {
    const rows = sweep();
    const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
    const wrong = rows.filter((r) => r.outcome === 'WRONG');
    if (env.NAMES_REPORT) {
      const out = [`NAMES ${rows.length} lines: right ${count('right')}, asked ${count('asked')}, not understood ${count('none')}, WRONG ${count('WRONG')}`];
      const byKind = new Map<string, Record<Outcome, number>>();
      for (const r of rows) { const k = byKind.get(kindGroup(r.kind)) ?? { right: 0, asked: 0, none: 0, WRONG: 0 }; k[r.outcome]++; byKind.set(kindGroup(r.kind), k); }
      for (const [k, v] of byKind) out.push(`  ${k.padEnd(22)} right ${v.right}  asked ${v.asked}  none ${v.none}  WRONG ${v.WRONG}`);
      out.push('WRONG:', ...wrong.map((r) => `  ${r.line}  (${r.med} -> ${r.got})`), 'NOT UNDERSTOOD:', ...rows.filter((r) => r.outcome === 'none').map((r) => `  ${r.line}  (${r.med}, ${r.kind})`));
      (fs as unknown as { writeFileSync(p: string, d: string): void }).writeFileSync(env.NAMES_REPORT, out.join('\n'));
    }
    expect(wrong.map((r) => `${r.line} -> ${r.got}`)).toEqual([]);
    expect((count('right') + count('asked')) / rows.length).toBeGreaterThanOrEqual(Number(env.NAMES_MIN ?? 0.99));
  }, 30_000);
});
