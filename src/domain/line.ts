// A spoken line as the rules read it: normalised words, and the numbers and units in it.

import { normalize, type MedMatch } from './match';
import { readNumber } from './numbers';
import type { Medicine, SaleUnit } from './types';
import { DALO, DALO_CONTEXT, english, ENGLISH_I, VERB_BEFORE_DO, W } from './vocabulary';

export class Line {
  readonly tokens: string[];
  private readonly text: string;
  constructor(raw: string) {
    // "और कुछ नहीं" / "aur kuch nahi" is "nothing else", not "we don't have it".
    const clean = english(normalize(raw)).replace(/(^| )((aur|और) )?(kuch|कुछ) (nahi|nahin|नहीं)( (chahiye|चाहिए))?(?= |$)/g, ' ');
    this.tokens = clean.split(' ').filter(Boolean);
    // A line that opens with "आई" is English "I" ("आई एम ..."); Hindi says "आई" (arrived) after the thing.
    if (this.tokens.length > 1 && ENGLISH_I.has(this.tokens[0])) this.tokens.shift();
    // "डालो" first is Dolo misheard only when medicine words follow ("डालो खत्म", "डालो दो पत्ते"); "डालो इसको थैली में" is "put".
    if (this.tokens[0] === DALO && !this.tokens.slice(1).some((t, i, rest) => /^\d+$/.test(t) || !!readNumber(rest, i) || DALO_CONTEXT.has(t))) this.tokens[0] = normalize('डाल');
    this.text = ` ${this.tokens.join(' ')} `;
  }
  has(list: string[]) { return list.some((w) => this.text.includes(` ${w} `)); }
  hasPrefix(list: string[]) { return this.tokens.some((t) => list.some((p) => t.startsWith(p))); }
  indexOf(list: string[], from = 0) { return this.tokens.findIndex((t, i) => i >= from && list.includes(t)); }
  get size() { return this.tokens.length; }
}
export const unitOf = (t: string | undefined): SaleUnit | null => {
  if (!t) return null;
  if (W.unitStrip.includes(t)) return 'strip';
  if (W.unitTablet.includes(t)) return 'tablet';
  if (W.unitPiece.includes(t)) return 'piece';
  return null;
};
export const defaultUnit = (m: Medicine): SaleUnit => (m.unit === 'strip' ? 'strip' : 'piece');
export const one = (m: Medicine, score = 1, at: number[] = []): MedMatch => ({ status: 'one', medicine: m, score, at, used: new Set(at) });
/** "डाल दो", "दे दो": दो right after a verb means "give", not 2. */
export const verbDo = (line: Line, i: number) => (line.tokens[i] === normalize('दो') || line.tokens[i] === 'do') && VERB_BEFORE_DO.has(line.tokens[i - 1] ?? '');
/** First number in the line (outside skipped positions), with the unit word after it if any. */
/** Every number said in a line ("दस", "10"), leaving out "दो" as the verb "give" ("मंगवा दो"). */
export function numbersSaid(text: string): number[] {
  const line = new Line(text);
  const out: number[] = [];
  for (let i = 0; i < line.size; i++) {
    if (verbDo(line, i)) continue;
    const r = readNumber(line.tokens, i);
    // A number said in several words counts once: skip the words it used.
    if (r) { out.push(r.value); i += r.len - 1; }
  }
  return out;
}
export function firstNumber(line: Line, skip: Set<number> = new Set()): { value: number; unit: SaleUnit | null; at: number; end: number } | null {
  for (let i = 0; i < line.size; i++) {
    if (skip.has(i) || verbDo(line, i)) continue;
    const r = readNumber(line.tokens, i);
    if (r) {
      const unit = unitOf(line.tokens[i + r.len]);
      return { value: r.value, unit, at: i, end: i + r.len + (unit ? 1 : 0) };
    }
  }
  return null;
}
