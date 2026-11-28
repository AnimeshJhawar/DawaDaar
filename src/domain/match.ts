import type { Medicine } from './types';

export const ACCEPT = 0.72;
export const SURE = 0.9;
const TIE = 0.08;

const DEV_DIGITS = '०१२३४५६७८९';

/** Lowercases, maps Devanagari digits, drops nukta, splits glued letters and digits, removes punctuation. */
export function normalize(text: string): string {
  let t = (text || '').toLowerCase();
  t = t.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
  t = t.replace(/़/g, '').replace(/ॉ/g, 'ो').replace(/ॅ/g, 'े').replace(/ँ/g, 'ं');
  t = t.replace(/([a-zऀ-ॿ])(\d)/g, '$1 $2').replace(/(\d)([a-zऀ-ॿ])/g, '$1 $2');
  t = t.replace(/[.,!?।"'()\-_/:;]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

const CONS: Record<string, string> = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h' };
const VOW: Record<string, string> = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri' };
const MATRA: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri' };

/** Rough Devanagari to Latin, only so a Hindi transcript can be compared with Latin names. */
export function toLatin(word: string): string {
  let out = '';
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1];
    if (CONS[c]) {
      out += CONS[c];
      if (next && MATRA[next]) { out += MATRA[next]; i++; }
      else if (next === '्') { i++; }
      else if (next && (CONS[next] || next === 'ं')) { out += 'a'; }
    } else if (VOW[c]) out += VOW[c];
    else if (MATRA[c]) out += MATRA[c];
    else if (c === 'ं') out += 'n';
    else if (c === 'ः') out += 'h';
    else if (/[a-z0-9]/.test(c)) out += c;
  }
  return out;
}

/** Consonant skeleton: survives spelling and script differences (montair, monteyar -> mntr). */
export function skeleton(latin: string): string {
  let s = latin.toLowerCase().replace(/[^a-z0-9]/g, '');
  s = s.replace(/ph/g, 'f').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k')
    .replace(/z/g, 'j').replace(/w/g, 'v').replace(/x/g, 'ks');
  s = s.replace(/[aeiouyh]/g, '');
  return s.replace(/(.)\1+/g, '$1');
}

function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const sim = (a: string, b: string) => (a.length || b.length ? 1 - lev(a, b) / Math.max(a.length, b.length) : 0);
const latin = (w: string) => (/[a-z]/.test(w) ? w : toLatin(w));

export function wordScore(token: string, baseWord: string): number {
  const b = normalize(baseWord).replace(/ /g, '');
  if (token === b) return 1;
  const tl = latin(token);
  const bl = latin(b);
  return 0.6 * sim(skeleton(tl), skeleton(bl)) + 0.4 * sim(tl, bl);
}

export type MedMatch =
  | { status: 'none'; guesses: Medicine[] }
  | { status: 'one'; medicine: Medicine; score: number; at: number[]; used: Set<number> }
  | { status: 'ambiguous'; candidates: Medicine[]; at: number[]; used: Set<number> }
  /** choices[i] lists look-alikes when group i matched more than one medicine and no variant word told them apart. */
  | { status: 'many'; medicines: Medicine[]; positions: number[][]; used: Set<number>; choices: (Medicine[] | null)[] };

const isVariantToken = (v: string, t: string) => normalize(v) === t || (/[a-z]/.test(v) && toLatin(t) === v);

/** Finds which medicine (or medicines) a line of speech names, matching only against the shop's list. */
export function findMedicine(tokens: string[], meds: Medicine[]): MedMatch {
  const scored = meds.map((m) => {
    let best = 0;
    let at: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      for (const span of [1, 2]) {
        if (i + span > tokens.length) continue;
        const joined = tokens.slice(i, i + span).join('');
        if (/^\d+$/.test(joined)) continue;
        for (const b of m.base) {
          const s = wordScore(joined, b);
          if (s > best) { best = s; at = Array.from({ length: span }, (_, k) => i + k); }
        }
      }
    }
    return { m, score: best, at };
  });
  scored.sort((a, b) => b.score - a.score);
  const guesses = scored.filter((s) => s.score >= 0.5).slice(0, 3).map((s) => s.m);
  const top = scored[0];
  if (!top || top.score < ACCEPT) return { status: 'none', guesses };

  const variantAt = (m: Medicine) => tokens.findIndex((t) => m.variant.some((v) => isVariantToken(v, t)));
  const strong = scored.filter((s) => s.score >= ACCEPT);
  const overlaps = (a: number[], b: number[]) => a.some((i) => b.includes(i));
  const others = strong.filter((s) => !overlaps(s.at, top.at));
  if (others.length) {
    // Two strong matches on different words: two medicines were said. Look-alikes on the same word keep the one whose variant was said.
    const groups: { at: number[]; items: typeof strong }[] = [];
    for (const s of strong) {
      const g = groups.find((x) => overlaps(x.at, s.at));
      if (g) g.items.push(s); else groups.push({ at: s.at, items: [s] });
    }
    groups.sort((a, b) => a.at[0] - b.at[0]);
    const used = new Set<number>();
    const medicines: Medicine[] = [];
    const positions: number[][] = [];
    const choices: (Medicine[] | null)[] = [];
    for (const g of groups) {
      const withVariant = g.items.filter((s) => variantAt(s.m) >= 0);
      const pick = withVariant.length === 1 ? withVariant[0] : g.items[0];
      const alike = g.items.filter((s) => pick.score - s.score < TIE);
      choices.push(withVariant.length !== 1 && alike.length > 1 ? alike.map((s) => s.m) : null);
      medicines.push(pick.m);
      const pos = [...pick.at];
      const v = variantAt(pick.m);
      if (v >= 0) pos.push(v);
      positions.push(pos);
      pos.forEach((i) => used.add(i));
    }
    return { status: 'many', medicines, positions, used, choices };
  }

  const close = scored.filter((s) => s.score >= ACCEPT && top.score - s.score < TIE && overlaps(s.at, top.at));
  const used = new Set(top.at);
  const withVariant = close.filter((s) => variantAt(s.m) >= 0);
  if (close.length > 1) {
    if (withVariant.length === 1) {
      const pick = withVariant[0];
      used.add(variantAt(pick.m));
      return { status: 'one', medicine: pick.m, score: pick.score, at: pick.at, used };
    }
    return { status: 'ambiguous', candidates: close.slice(0, 2).map((s) => s.m), at: top.at, used };
  }
  const v = variantAt(top.m);
  if (v >= 0) used.add(v);
  return { status: 'one', medicine: top.m, score: top.score, at: top.at, used };
}

const HONORIFICS = new Set(['ji', 'जी', 'sahab', 'साहब', 'bhai', 'भाई', 'bhaiya', 'भैया', 'ben', 'बेन', 'didi', 'दीदी', 'aunty', 'uncle', 'mr', 'mrs', 'shri', 'श्री', 'sir', 'madam']);
const nameTokens = (s: string) => normalize(s).split(' ').filter((t) => t && !HONORIFICS.has(t));

/** Matches a spoken person or supplier name against known names, across scripts. */
export function matchName(spoken: string, names: { id: string; name: string }[]): { id: string; score: number } | null {
  const said = nameTokens(spoken);
  if (!said.length) return null;
  let best: { id: string; score: number } | null = null;
  for (const n of names) {
    const own = nameTokens(n.name);
    let score = 0;
    for (const s of said) for (const o of own) score = Math.max(score, wordScore(s, o));
    if (score >= ACCEPT && (!best || score > best.score)) best = { id: n.id, score };
  }
  return best;
}
