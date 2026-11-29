// How malformed medicine names fare (founder, 29 Nov: "how will we know?"). Every medicine in the demo shop is said
// with the damage a speech recognizer does (glued or dropped strength, swapped letters, wrong matra, a doubled or lost
// vowel), inside a real sale line. Each outcome is one of:
//   right:  billed as the right medicine          asked: the app asks ("X?" or "X or Y?") naming the right one
//   none:   not understood (it asks what it is about; safe)
//   WRONG:  a different medicine, billed without asking. This must never happen.
// NAMES_REPORT=1 prints the table and every miss.
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';
import type { Medicine } from '../src/domain/types';

const s = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

const LATIN_SWAPS: [RegExp, string][] = [[/z/, 'j'], [/ph/, 'f'], [/f/, 'ph'], [/c(?=[aou])/, 'k'], [/k/, 'c'], [/v/, 'w'], [/ee/, 'i'], [/i(?=[^aeiou])/, 'ee'], [/o/, 'u'], [/a(?=[^aeiou]|$)/, 'e']];
const HINDI_SWAPS: [RegExp, string][] = [[/ि/, 'ी'], [/ी/, 'ि'], [/ु/, 'ू'], [/ू/, 'ु'], [/े/, 'ै'], [/ो/, 'ौ'], [/ं/, ''], [/्र/, 'र']];

/** The damaged forms of one medicine's name, each tagged with what was done to it. */
function variants(m: Medicine): [string, string][] {
  const out: [string, string][] = [];
  const en = m.name.toLowerCase();
  const hi = m.nameHi;
  const brandEn = en.replace(/\s*\d.*$/, '').trim();
  const brandHi = hi.replace(/\s*\d.*$/, '').trim();
  out.push(['as is (Latin)', en], ['as is (Devanagari)', hi]);
  if (/\d/.test(en)) out.push(['digits glued', en.replace(/\s+(\d)/, '$1')], ['strength dropped (Latin)', brandEn], ['strength dropped (Devanagari)', brandHi]);
  if (en.includes(' ')) out.push(['words joined', en.replace(/\s+/g, '')]);
  for (const [re, to] of LATIN_SWAPS) if (re.test(brandEn)) { out.push([`Latin ${re.source}->${to}`, en.replace(re, to)]); }
  for (const [re, to] of HINDI_SWAPS) if (re.test(brandHi)) { out.push([`matra ${re.source}->${to || 'none'}`, hi.replace(re, to)]); }
  // A doubled and a dropped vowel, as fast speech gives.
  const v = brandEn.search(/[aeiou]/);
  if (v > 0) { out.push(['vowel doubled', en.slice(0, v) + en[v] + en.slice(v)], ['vowel dropped', en.slice(0, v) + en.slice(v + 1)]); }
  return [...new Map(out.filter(([, x]) => x && x !== en || out[0][1] === x).map(([k, x]) => [x, [k, x] as [string, string]])).values()];
}

type Outcome = 'right' | 'asked' | 'none' | 'WRONG';
function judge(got: Intent, m: Medicine): Outcome {
  const all = got.type === 'many' ? got.intents : [got];
  for (const i of all) {
    if (i.type === 'bill.add') {
      const it = i.items[0];
      if (it.medicine.id === m.id) return it.sure ? 'right' : 'asked';
      return it.sure ? 'WRONG' : 'asked';
    }
    if (i.type === 'ambiguous') return i.candidates.some((c) => c.id === m.id) ? 'asked' : 'none';
  }
  return 'none';
}

describe('malformed medicine names in a sale line', () => {
  it('never bills a different medicine without asking, and gets most of them right or asks', () => {
    const rows: { med: string; kind: string; said: string; line: string; outcome: Outcome; got: string }[] = [];
    for (const m of s.meds) {
      for (const [kind, said] of variants(m)) {
        for (const line of [`दो पत्ते ${said} दे दो`, `two strips ${said}`]) {
          const got = interpret(line, ctx);
          const outcome = judge(got, m);
          const gotName = got.type === 'bill.add' ? got.items[0].medicine.id : got.type;
          rows.push({ med: m.id, kind, said, line, outcome, got: gotName });
        }
      }
    }
    const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
    const wrong = rows.filter((r) => r.outcome === 'WRONG');
    const misses = rows.filter((r) => r.outcome === 'none');
    if (env.NAMES_REPORT) {
      const out: string[] = [];
      const console = { log: (x: string) => out.push(x) };
      console.log(`\nNAMES ${rows.length} lines: right ${count('right')}, asked ${count('asked')}, not understood ${count('none')}, WRONG ${count('WRONG')}`);
      const byKind = new Map<string, Record<Outcome, number>>();
      for (const r of rows) { const k = byKind.get(r.kind.replace(/ \(.*\)$/, '').replace(/^(Latin|matra) .*/, '$1 swap')) ?? { right: 0, asked: 0, none: 0, WRONG: 0 }; k[r.outcome]++; byKind.set(r.kind.replace(/ \(.*\)$/, '').replace(/^(Latin|matra) .*/, '$1 swap'), k); }
      for (const [k, v] of byKind) console.log(`  ${k.padEnd(22)} right ${v.right}  asked ${v.asked}  none ${v.none}  WRONG ${v.WRONG}`);
      console.log('WRONG:\n' + wrong.map((r) => `  ${r.line}  (${r.med} -> ${r.got})`).join('\n'));
      console.log('NOT UNDERSTOOD:\n' + misses.map((r) => `  ${r.line}  (${r.med}, ${r.kind})`).join('\n'));
      (fs as unknown as { writeFileSync(p: string, d: string): void }).writeFileSync(env.NAMES_REPORT, out.join('\n'));
    }
    expect(wrong.map((r) => `${r.line} -> ${r.got}`)).toEqual([]);
    expect((count('right') + count('asked')) / rows.length).toBeGreaterThanOrEqual(Number(env.NAMES_MIN ?? 0.99));
  }, 30_000);
});
