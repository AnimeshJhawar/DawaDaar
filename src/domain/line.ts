// A spoken line as the rules read it: normalised words, and the numbers and units in it.

import { normalize, wordScore, type MedMatch } from './match';
import { readNumber } from './numbers';
import type { Medicine, SaleUnit } from './types';
import { canon, DALO, DALO_CONTEXT, english, ENGLISH_I, LEAD_IN, LEAD_IN_PAIR, LEAD_IN_PHRASE, NEAR_UNITS, NOT_A_UNIT, VERB_BEFORE_DO, W } from './vocabulary';

const EN_ONES: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const LOOSE = ['loose', 'खुली', 'खुला', 'खुले', 'khuli', 'khula', 'khule'].map(normalize);

export class Line {
  readonly tokens: string[];
  private readonly text: string;
  constructor(raw: string) {
    // "और कुछ नहीं" / "aur kuch nahi" is "nothing else", not "we don't have it".
    const clean = english(normalize(raw)).replace(/(^| )((aur|और) )?(kuch|कुछ) (nahi|nahin|नहीं)( (chahiye|चाहिए))?(?= |$)/g, ' ');
    // "half a dozen strips", "a couple of strips": counts said in words. "एक साथ", "ek baar": the एक counts nothing.
    const said = clean.replace(/(^| )half a dozen(?= |$)/g, '$16').replace(/(^| )a dozen(?= |$)/g, '$112').replace(/(^| )a couple( of)?(?= |$)/g, '$12')
      .replace(/(^| )(एक साथ|एक बार|ek saath|ek sath|ek baar)(?= |$)/g, ' ').replace(/(^| )nhi(?= |$)/g, '$1nahi');
    this.tokens = said.split(' ').filter(Boolean);
    // "six fifty" is 650 and "two fifty" is 250, in a name ("Dolo six fifty") as well as in an amount. ("forty two
    // strips" is left alone: that is a strength and then a count.)
    for (let i = 0; i + 1 < this.tokens.length; i++) {
      const [a, b] = [this.tokens[i], this.tokens[i + 1]];
      // Not inside a longer number ("one twenty five", "two hundred fifty"): that is read as it is.
      const longer = (this.tokens[i + 2] ?? '') in EN_ONES || (this.tokens[i - 1] ?? '') in EN_ONES || (this.tokens[i - 1] ?? '') in EN_TENS || this.tokens[i - 1] === 'hundred';
      if (a in EN_ONES && b in EN_TENS && !longer) this.tokens.splice(i, 2, String(EN_ONES[a] * 100 + EN_TENS[b]));
    }
    // "ten loose tablets", "छह गोली खुली": loose is how tablets are sold, not a word of its own.
    if (this.tokens.some((t) => W.unitTablet.includes(t))) this.tokens = this.tokens.filter((t) => !LOOSE.includes(t));
    // A line that opens with "आई" is English "I" ("आई एम ..."); Hindi says "आई" (arrived) after the thing.
    if (this.tokens.length > 1 && ENGLISH_I.has(this.tokens[0])) this.tokens.shift();
    // "das patey", "2 bottel": a word right after a number that is nearly a unit word is that unit.
    for (let i = 1; i < this.tokens.length; i++) {
      const t = this.tokens[i];
      if (t.length < 4 || !/^[a-z]+$/.test(t) || unitOf(t) || NOT_A_UNIT.has(t) || ['ke', 'ka', 'ki', 'ko', 'ne', 'se'].includes(this.tokens[i + 1] ?? '')) continue;
      if (!/^\d+$/.test(this.tokens[i - 1]) && readNumber(this.tokens, i - 1)?.len !== 1) continue;
      const near = NEAR_UNITS.find((u) => Math.abs(u.length - t.length) <= 2 && wordScore(t, u) >= 0.84);
      if (near) this.tokens[i] = near;
    }
    // "डालो" first is Dolo misheard only when medicine words follow ("डालो खत्म", "डालो दो पत्ते"); "डालो इसको थैली में" is "put".
    if (this.tokens[0] === DALO && !this.tokens.slice(1).some((t, i, rest) => /^\d+$/.test(t) || !!readNumber(rest, i) || DALO_CONTEXT.has(t))) this.tokens[0] = normalize('डाल');
    this.text = ` ${this.tokens.join(' ')} `;
  }
  has(list: string[]) { return list.some((w) => this.text.includes(` ${w} `)); }
  hasPrefix(list: string[]) { return this.tokens.some((t) => list.some((p) => t.startsWith(p))); }
  indexOf(list: string[], from = 0) { return this.tokens.findIndex((t, i) => i >= from && list.includes(t)); }
  get size() { return this.tokens.length; }
}
/** "सुनो सुनीता दीदी के खाते में ...", "okay so two strips ...": the line without the word that only opens it.
 *  Never the whole line, and never used on an answer to a question ("हाँ तो लिख दो" is a yes). */
export function withoutLeadIn(text: string): string {
  const words = text.trim().split(/\s+/);
  const is = (w: string | undefined, set: Set<string>) => !!w && set.has(canon(w));
  while (words.length > 2 && is(words[0], LEAD_IN_PAIR[0]) && is(words[1], LEAD_IN_PAIR[1])) words.splice(0, 2);
  while (words.length > 1 && is(words[0], LEAD_IN)) words.shift();
  if (words.length > 3 && LEAD_IN_PHRASE.every((set, i) => is(words[i], set))) words.splice(0, 3);
  while (words.length > 1 && is(words[0], LEAD_IN)) words.shift();
  return words.join(' ');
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
// "bol do patte dolo": after "बोल" a दो right before a unit is the number.
export const verbDo = (line: Line, i: number) => (line.tokens[i] === normalize('दो') || line.tokens[i] === 'do') && VERB_BEFORE_DO.has(line.tokens[i - 1] ?? '')
  && !(['बोल', 'bol'].includes(line.tokens[i - 1]) && !!unitOf(line.tokens[i + 1]));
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
