// The malformed-name sweep, shared by tests/name-robustness.test.ts and evals/test-doc.eval.ts.
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';
import type { Medicine } from '../src/domain/types';

export const shop = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: shop.meds, customers: shop.customers, suppliers: shop.suppliers };

const LATIN_SWAPS: [RegExp, string][] = [[/z/, 'j'], [/ph/, 'f'], [/f/, 'ph'], [/c(?=[aou])/, 'k'], [/k/, 'c'], [/v/, 'w'], [/ee/, 'i'], [/i(?=[^aeiou])/, 'ee'], [/o/, 'u'], [/a(?=[^aeiou]|$)/, 'e']];
const HINDI_SWAPS: [RegExp, string][] = [[/ि/, 'ी'], [/ी/, 'ि'], [/ु/, 'ू'], [/ू/, 'ु'], [/े/, 'ै'], [/ो/, 'ौ'], [/ं/, ''], [/्र/, 'र']];

/** The damaged forms of one medicine's name, each tagged with what was done to it. */
export function variants(m: Medicine): [string, string][] {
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

export type Outcome = 'right' | 'asked' | 'none' | 'WRONG';
export function judge(got: Intent, m: Medicine): Outcome {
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


export type Row = { med: string; kind: string; said: string; line: string; outcome: Outcome; got: string };
/** Every damaged form of every medicine, in a Hindi and an English sale line, judged. */
export function sweep(): Row[] {
  const rows: Row[] = [];
  for (const m of shop.meds) {
    for (const [kind, said] of variants(m)) {
      for (const line of [`दो पत्ते ${said} दे दो`, `two strips ${said}`]) {
        const got = interpret(line, ctx);
        rows.push({ med: m.id, kind, said, line, outcome: judge(got, m), got: got.type === 'bill.add' ? got.items[0].medicine.id : got.type });
      }
    }
  }
  return rows;
}
/** "Latin z->j" and "matra ि->ी" group as "Latin swap" and "matra swap"; "(Latin)" and "(Devanagari)" fold. */
export const kindGroup = (k: string) => k.replace(/ \(.*\)$/, '').replace(/^(Latin|matra) .*/, '$1 swap');
