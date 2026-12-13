import type { Medicine } from './types';
import { isCombination, saltParts } from './salts';
import { SALT_NAMES } from './saltNames';

export const ACCEPT = 0.72;
export const SURE = 0.9;
const TIE = 0.08;

const DEV_DIGITS = '०१२३४५६७८९';

/** Lowercases, maps Devanagari digits, drops nukta, splits glued letters and digits, removes punctuation. */
export function normalize(text: string): string {
  let t = (text || '').toLowerCase();
  t = t.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
  t = t.replace(/़/g, '').replace(/ॉ/g, 'ो').replace(/ॅ/g, 'े').replace(/ँ/g, 'ं');
  // "₹500", "₹ 1,500": speech-to-text writes the rupee sign before the number; it is said "500 rupees".
  t = t.replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, ' $1 rupees ').replace(/₹/g, ' rupees ');
  t = t.replace(/([a-zऀ-ॿ])(\d)/g, '$1 $2').replace(/(\d)([a-zऀ-ॿ])/g, '$1 $2');
  // "this week's sales", "Ramesh's bill": the possessive is not a word of its own.
  t = t.replace(/['’]s\b/g, '');
  // "1.5 पत्ते": a decimal stays one number (an expiry like "3.28" is split again where it is read).
  t = t.replace(/(\d)\.(\d)/g, '$1\u0001$2');
  // "1,200", "1,00,000": speech writes thousands with commas; the number stays one number.
  t = t.replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1');
  t = t.replace(/[.,!?।"'()\-_/:;]/g, ' ');
  return t.replace(/\u0001/g, '.').replace(/\s+/g, ' ').trim();
}

const CONS: Record<string, string> = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h' };
const VOW: Record<string, string> = { 'ऑ': 'o', 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri' };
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

/** A salt said at the counter: key is its name in the shop's salt lines, said the word as it was heard. */
export type SaidSalt = { key: string; said: string; /** Combinations with the salt, when the candidates are the plain brands. */ also?: Medicine[] };
export type MedMatch =
  /** other: a stocked brand said with a strength or suffix the shop does not have ("पैंटोसिड 50" with Pantocid 40). */
  | { status: 'none'; guesses: Medicine[]; other?: { medicine: Medicine; said: string } }
  | { status: 'one'; medicine: Medicine; score: number; at: number[]; used: Set<number> }
  /** salt: the candidates were found by a salt said ("paracetamol"), not by a brand; one candidate is then a combination. */
  | { status: 'ambiguous'; candidates: Medicine[]; at: number[]; used: Set<number>; salt?: SaidSalt }
  /** choices[i] lists look-alikes when group i matched more than one medicine and no variant word told them apart. */
  /** salts: for a choice found by a salt said, that salt (the choice may then be one combination, still to be asked about). */
  | { status: 'many'; medicines: Medicine[]; positions: number[][]; used: Set<number>; choices: (Medicine[] | null)[]; salts?: (SaidSalt | null)[] };

/** Words that are never a medicine's name (number words, common verbs). Filled in by numbers.ts and intents.ts. */
const SKIP = new Set<string>();
export function neverMedicine(words: Iterable<string>) { for (const w of words) SKIP.add(normalize(w)); }
/** True for a word that is never a medicine's name (a number word, a common verb). */
export const isNeverMedicine = (normalizedWord: string) => SKIP.has(normalizedWord);
/** A word in Latin letters, transliterating Devanagari. */
export const asLatin = (w: string) => latin(w);
/** Reads a single spoken number ("10", "ten", "टेन", "दस"). Supplied by numbers.ts. */
let numberOf: (t: string) => number | null = (t) => (/^\d+$/.test(t) ? Number(t) : null);
export function useNumberReader(fn: (t: string) => number | null) { numberOf = fn; }
/** Reads a spoken number over several tokens ("पांच सौ" is 500). Supplied by numbers.ts. */
let numbersAt: (tokens: string[], i: number) => { value: number; len: number } | null = () => null;
export function useNumbersReader(fn: typeof numbersAt) { numbersAt = fn; }
const UNIT_WORDS = new Set(['पत्ते', 'पत्ता', 'पत्ती', 'पत्तें', 'patte', 'patta', 'strip', 'strips', 'गोली', 'गोलियां', 'goli', 'tablet', 'tablets', 'बोतल', 'बॉटल', 'बोटल', 'bottle', 'bottles', 'piece', 'pieces', 'ट्यूब', 'tube', 'tubes'].map(normalize));
const spokenNumber = (t: string | undefined) => (t === undefined ? null : numberOf(t) ?? numberOf(toLatin(t)));

/** Is the token (or the token joined with the next one) this variant? Lenient: ऐडवांस is एडवांस, टेन is 10, "एल सी" is एलसी. */
/** How many tokens from k say this variant (0 when they do not). */
function variantLen(v: string, tokens: string[], k: number): number {
  const nv = normalize(v);
  if (/^\d+$/.test(nv)) {
    for (let n = 3; n >= 1; n--) {
      const value = n === 1 ? spokenNumber(tokens[k]) : numbersAt(tokens.slice(k, k + n), 0)?.len === n ? numbersAt(tokens.slice(k, k + n), 0)!.value : null;
      if (value === Number(nv) && !UNIT_WORDS.has(tokens[k + n] ?? '')) return n;
    }
    // "six fifty", "छह पचास": hundreds then the rest, as strengths are said aloud (650).
    const a = spokenNumber(tokens[k]);
    const b = spokenNumber(tokens[k + 1]);
    if (a !== null && b !== null && a < 10 && b < 100 && a * 100 + b === Number(nv) && !UNIT_WORDS.has(tokens[k + 2] ?? '')) return 2;
    return 0;
  }
  return variantHere(v, tokens, k) ? 1 : 0;
}

function variantHere(v: string, tokens: string[], k: number): boolean {
  if (/^\d+$/.test(normalize(v))) return variantLen(v, tokens, k) > 0;
  const nv = normalize(v);
  const t = tokens[k];
  if (!t || SKIP.has(t) && !/^\d+$/.test(nv)) return false;
  if (t === nv || (/[a-z]/.test(nv) && toLatin(t) === nv)) return true;
  const pair = tokens[k + 1] ? t + tokens[k + 1] : null;
  if (pair && (pair === nv.replace(/ /g, '') || toLatin(pair) === nv.replace(/ /g, ''))) return true;
  return nv.length >= 3 && wordScore(t, nv) >= 0.8;
}

// Brand suffixes for a different product ("Pan D", "Montair FX", "Crocin Cold"), unless the shop's medicine has that suffix.
// "Telma H", "Okacet L", "Allegra M", "Ecosprin AV" are other medicines too (12 Dec: billed as the plain brand without
// asking). ("Augmentin Duo" is how the 625 is sold, so "duo" is not one.)
const SUFFIXES = new Set(['action', 'एक्शन', 'z', 'ज़ेड', 'जेड', 'd', 'डी', 'dsr', 'डीएसआर', 'sr', 'एसआर', 'xr', 'एक्सआर', 'cr', 'सीआर', 'plus', 'प्लस', 'fx', 'एफएक्स', 'mr', 'एमआर', 'ds', 'डीएस', 'cv', 'सीवी', 'cold', 'कोल्ड', 'syrup', 'सिरप', 'forte', 'फोर्ट', 'kid', 'kids', 'किड',
  'h', 'एच', 'l', 'एल', 'm', 'एम', 'av', 'एवी', 'hd', 'एचडी', 'dg', 'डीजी', 'dr', 'डीआर', 'am', 'एएम', 'xl', 'एक्सएल', 'trio', 'ट्रायो'].map(normalize));
// Typed "h" is often "है" ("dolo h kya"): it is the H variant only with more said after it that is not a question.
const ASKING = new Set(['kya', 'क्या', 'na', 'ना', 'nahi', 'नहीं', 'kitna', 'kitni', 'kitne', 'कितना', 'कितनी', 'कितने'].map(normalize));
// A medicine's form, in both scripts: "Digene tablet" is not Digene Syrup, "Volini spray" is not Volini Gel.
const FORM_GROUPS = [['tablet', 'tablets', 'टैबलेट', 'टेबलेट'], ['capsule', 'capsules', 'कैप्सूल'], ['gel', 'जेल'], ['spray', 'स्प्रे'], ['gargle', 'गार्गल'],
  ['ointment', 'ऑइंटमेंट', 'मलहम'], ['cream', 'क्रीम'], ['drops', 'ड्रॉप्स', 'ड्रॉप'], ['lotion', 'लोशन'], ['powder', 'पाउडर'], ['injection', 'इंजेक्शन'], ['syrup', 'सिरप'], ['vaporub', 'वेपोरब']];
const FORM_OF = new Map(FORM_GROUPS.flatMap((g) => g.map((w) => [normalize(w), normalize(g[0])] as const)));
/** A form said that differs from the one the shop's medicine names. A name with no form ("Thyronorm 50", "Dolo 650") has none to differ from. */
function otherForm(m: Medicine, w: string): boolean {
  const said = FORM_OF.get(w);
  const own = new Set(m.variant.map((v) => FORM_OF.get(normalize(v))).filter(Boolean));
  return !!said && own.size > 0 && !own.has(said);
}
// "Digene ki tablet", "Volini wala spray": a form may follow a particle.
const WALA = new Set(['wala', 'wali', 'wale', 'वाला', 'वाली', 'वाले'].map(normalize));
/** "एटोर्वा 20 का एक पत्ता": the count of strips said right after a number (a particle between). */
function countAfter(tokens: string[], j: number): number | null {
  const k = PARTICLE.has(tokens[j] ?? '') ? j + 1 : j;
  return UNIT_WORDS.has(tokens[k + 1] ?? '') ? spokenNumber(tokens[k]) : null;
}

/**
 * "टेल्मा 80" when the shop has Telma 40, or "पैन डी" when it has Pan 40: a different product was said. The position of
 * the last word that says so ("Telma 40 H" ends at the H), or -1.
 */
function otherStrength(m: Medicine, tokens: string[], at: number[], meds: Medicine[]): number {
  const end = differs(m, tokens, at, meds);
  if (end === false) return -1;
  return end === true ? Math.max(...at) + 1 : end;
}
function differs(m: Medicine, tokens: string[], at: number[], meds: Medicine[]): boolean | number {
  if (!at.length) return false;
  const k = Math.max(...at) + 1;
  const next = tokens[k];
  // "Montair L" with Montair LC stocked: the L may be LC with the C lost, so it is no variant of its own (still asked).
  const startsSibling = (w: string) => meds.some((o) => o.base.some((b) => m.base.includes(b)) && o.variant.some((v) => { const nv = normalize(v).replace(/ /g, ''); return !/^\d+$/.test(nv) && nv.length > w.length && nv.startsWith(w); }));
  const suffixAt = (p: number) => {
    const w = tokens[p];
    if (!w || !SUFFIXES.has(w) || m.variant.some((v) => normalize(v) === w || variantHere(v, tokens, p)) || normalize(m.name).split(' ').includes(w)) return false;
    if (w === 'h' && (p + 1 >= tokens.length || ASKING.has(tokens[p + 1]))) return false;
    return !startsSibling(w);
  };
  // Right after the name, or after its own strength ("Telma 40 H", "Glycomet 500 SR").
  const own = Math.max(0, ...m.variant.filter((v) => /^\d+$/.test(normalize(v))).map((v) => variantLen(v, tokens, k)));
  if (suffixAt(k)) return k;
  if (own > 0 && suffixAt(k + own)) return k + own;
  if (tokens[k] && otherForm(m, tokens[k])) return k;
  if (tokens[k] && (PARTICLE.has(tokens[k]) || WALA.has(tokens[k])) && tokens[k + 1] && otherForm(m, tokens[k + 1])) return k + 1;
  const strengths = m.variant.map(normalize).filter((v) => /^\d+$/.test(v)).map(Number);
  if (!strengths.length) return false;
  // A number with a smaller count said after it is the strength ("एटोर्वा 20 का एक पत्ता"), below 25 too. Counts that go
  // up ("डोलो एक, दो पत्ते", "paanch chhe patte") are two counts or a range, and under 5 is a count. Only for a name with a
  // strength in it: "Cetzine 10" is its salt's strength, "Combiflam 20" a pack size.
  const said = spokenNumber(next);
  const count = said !== null && said >= 5 ? countAfter(tokens, k + 1) : null;
  if (said !== null && count !== null && count < said && !strengths.includes(said)) return true;
  // After a lettered variant (GP, LC) the number is part of the name: it must be this medicine's own.
  if (next && m.variant.some((v) => !/^\d+$/.test(normalize(v)) && variantHere(v, tokens, k))) {
    const after = spokenNumber(tokens[k + 1]) ?? spokenNumber(tokens[k + 2] && tokens[k + 1] + tokens[k + 2]);
    if (after !== null && !strengths.includes(after) && !UNIT_WORDS.has(tokens[k + 2] ?? '')) return true;
  }
  const n = spokenNumber(tokens[k]);
  if (n === null || n < 25 || strengths.includes(n)) return false;
  return !UNIT_WORDS.has(tokens[k + 1] ?? '');
}

/** "डालो" opening a line is Dolo misheard: Hindi puts the verb "put" at the end ("खाते में डालो"), not first. */
const START_OK = new Set(['डालो', 'dalo', 'daalo'].map((w) => normalize(w)));
const PARTICLE = new Set(['को', 'ko', 'का', 'ka', 'की', 'ki', 'के', 'ke', 'ने', 'ne', 'से', 'se', 'में', 'me', 'mein', 'पे', 'pe', 'पर', 'par'].map((w) => normalize(w)));

/** A form of address after a word makes it a person ("Thelma aunty", "Sharma ji"). */
export const isPersonWord = (normalizedWord: string) => PERSON_AFTER.has(normalizedWord);
const PERSON_AFTER = new Set(['aunty', 'auntie', 'aunti', 'uncle', 'आंटी', 'अंकल', 'भाभी', 'bhabhi', 'ji', 'जी', 'didi', 'दीदी', 'bhaiya', 'भैया', 'sir', 'सर', 'madam', 'मैडम', 'sahab', 'साहब'].map((w) => normalize(w)));

const MG = new Set(['mg', 'एमजी', 'मिलीग्राम', 'milligram'].map(normalize));
/** Salt names too wide to mean one thing at the counter: read as before, as a name of the medicine. */
const WIDE_SALT = new Set(['vitamin', 'multivitamin', 'multimineral', 'calcium', 'antacid', 'oral', 'mineral', 'protein']);
const sameSalt = (a: string, b: string) => a === b || wordScore(a, b) >= 0.9;
const saltWordsMemo = new WeakMap<Medicine, Map<string, string>>();
/** The medicine's spoken words that are a salt's, each with the salt it means. */
function saltWords(m: Medicine): Map<string, string> {
  const known = saltWordsMemo.get(m);
  if (known) return known;
  const out = new Map<string, string>();
  const parts = saltParts(m.salt);
  const brand = new Set([normalize(m.name).split(' ')[0], normalize(m.nameHi).split(' ')[0]]);
  const first = parts[0]?.key;
  // The stored words: the first salt's name in either script (an alias of the brand is not one).
  if (first && !WIDE_SALT.has(first)) for (const b of m.base) if (!brand.has(normalize(b)) && wordScore(normalize(b).replace(/ /g, ''), first) >= ACCEPT) out.set(b, first);
  for (const p of parts) if (p.key.length >= 6 && !WIDE_SALT.has(p.key) && ![...out.values()].includes(p.key)) out.set(p.key, p.key);
  saltWordsMemo.set(m, out);
  return out;
}
/** A salt of the catalogue said in a line ("domperidone hai kya"), for a line that names no medicine of the shop. */
const saltOfWord = new Map<string, string | null>();
export function saltNamed(tokens: string[]): SaidSalt | null {
  for (const t of tokens) {
    if (SKIP.has(t) || /\d/.test(t)) continue;
    let key = saltOfWord.get(t);
    if (key === undefined) {
      const l = latin(t);
      key = l.length < 7 ? null : SALT_NAMES.find((s) => Math.abs(s.length - l.length) <= 2 && wordScore(l, s) >= 0.88) ?? null;
      saltOfWord.set(t, key);
    }
    if (key) return { key, said: t };
  }
  return null;
}
/** Whether any medicine of the shop has this salt in it. */
export const shopHasSalt = (key: string, meds: Medicine[]) => meds.some((m) => saltParts(m.salt).some((p) => sameSalt(p.key, key)));

/** Finds which medicine (or medicines) a line of speech names, matching only against the shop's list. */
export function findMedicine(tokens: string[], meds: Medicine[]): MedMatch {
  const scored = meds.map((m) => {
    let best = 0;
    let at: number[] = [];
    // Which of the medicine's words are a salt's: its stored salt word, and every other salt of a combination.
    const saltOf = saltWords(m);
    const extra = new Map([...saltOf.keys()].filter((w) => !m.base.includes(w)).map((w) => [w, latin(w).length]));
    const words = [...m.base, ...extra.keys()];
    let salt: string | null = null;
    for (let i = 0; i < tokens.length; i++) {
      for (const span of [1, 2, 3]) {
        if (i + span > tokens.length) continue;
        const joined = tokens.slice(i, i + span).join('');
        if (/^\d+$/.test(joined)) continue;
        if (tokens.slice(i, i + span).some((t, j) => SKIP.has(t) && !(i + j === 0 && START_OK.has(t)))) continue;
        // "आंटी को सर दर्द": a particle after a word ("को", "ke", "में") is grammar, never the first piece of a name.
        if (span > 1 && i > 0 && PARTICLE.has(tokens[i])) continue;
        // "Sir, in case...": a form of address is never a piece of a name ("sir in" joined read as aspirin).
        if (span > 1 && tokens.slice(i, i + span).some((t) => HONORIFICS.has(t))) continue;
        if (latin(joined).length <= 2 && !m.base.some((b) => normalize(b) === joined)) continue;
        const lj = latin(joined);
        for (const b of words) {
          // A salt the stored words do not have is a long word: a spoken word of another length is not it.
          const extraLen = extra.get(b);
          if (extraLen !== undefined && Math.abs(lj.length - extraLen) > 4) continue;
          const nb = latin(normalize(b).replace(/ /g, ''));
          let s = span === 2 && lj.length >= 4 && nb.startsWith(lj) && nb.length - lj.length <= 2 ? Math.max(0.8, wordScore(joined, b)) : wordScore(joined, b);
          // A brand and its form said as one word ("digenesyrup", "crocinadvance"): sure when the rest is this
          // medicine's own form or strength word, otherwise only good enough to ask "X?".
          if (span === 1 && nb.length >= 4 && lj.length > nb.length + 1 && lj.startsWith(nb)) {
            const rest = lj.slice(nb.length);
            const own = m.variant.some((v) => latin(normalize(v).replace(/ /g, '')) === rest);
            s = Math.max(s, own ? 0.95 : 0.75);
          }
          // Recognizers swap ो/ौ and े/ै ("डौलो" for डोलो): read the spoken word with them folded, but only well enough
          // to ask "डोलो 650?", never to bill without asking.
          if (/[ौै]/.test(joined)) s = Math.max(s, Math.min(wordScore(joined.replace(/ौ/g, 'ो').replace(/ै/g, 'े'), b), 0.85));
          // Two consonants say little ("rahul" and "oral" are both r-l): such a word must be close to count.
          if (s < 0.85 && skeleton(lj).length <= 2) s = 0;
          // Three spoken pieces ("zinc o vit") count only when they join into the name almost exactly.
          if (span === 3 && s < 0.9) s = 0;
          // A salt the stored words do not have (the second salt of a combination) counts only when heard well: it is
          // never a sound-alike guess.
          if (s < ACCEPT && extraLen !== undefined) s = 0;
          // A brand word heard as well as a salt word is the brand.
          if (s > best || (s === best && s > 0 && salt !== null && !saltOf.has(b))) { best = s; at = Array.from({ length: span }, (_, k) => i + k); salt = saltOf.get(b) ?? null; }
        }
      }
    }
    // "Thelma aunty", "Sharma ji": a word followed by a form of address is a person, not this medicine.
    if (at.length && PERSON_AFTER.has(tokens[Math.max(...at) + 1] ?? '')) best = 0;
    let other: string | null = null;
    const raw = best;
    const differsTo = otherStrength(m, tokens, at, meds);
    if (differsTo >= 0) { if (best >= ACCEPT) other = tokens.slice(Math.min(...at), differsTo + 1).join(' '); best = 0; }
    return { m, score: best, raw, at, other, salt };
  });
  // "ग्लाइकोमेट जीपी 2" when GP 2 is not stocked: the जीपी belongs to a sibling, so plain Glycomet 500 is not it either.
  for (const x of scored) {
    if (!x.at.length || x.score < ACCEPT) continue;
    const end = Math.max(...x.at);
    const sibling = meds.some((o) => o.id !== x.m.id && o.base.some((b) => x.m.base.includes(b)) &&
      o.variant.some((v) => !/^\d+$/.test(normalize(v)) && !x.m.variant.includes(v) && [end + 1, end + 2].some((k) => variantHere(v, tokens, k))));
    if (sibling && !x.m.variant.some((v) => [end + 1, end + 2].some((k) => variantHere(v, tokens, k)))) x.score = 0;
  }
  scored.sort((a, b) => b.score - a.score);
  const guesses = scored.filter((s) => s.score >= 0.5).slice(0, 3).map((s) => s.m);
  const top = scored[0];
  // A stocked brand heard better than anything else, at a strength the shop lacks ("pantocid 50"), is that brand not
  // stocked: a weaker match on the same word (Digene's "antacid") must not take its place.
  const said = scored.filter((s) => s.other).sort((a, b) => b.raw - a.raw)[0];
  const stolen = !!said && !!top && top.score >= ACCEPT && said.raw > top.score && top.at.some((i) => said.at.includes(i));
  if (!top || top.score < ACCEPT || stolen) {
    const near = stolen ? said : scored.find((s) => s.other);
    if (near?.other) return { status: 'none', guesses: [near.m, ...guesses.filter((g) => g.id !== near.m.id)].slice(0, 3), other: { medicine: near.m, said: near.other } };
    return { status: 'none', guesses };
  }

  // The variant (650, LC, Advance) counts only right after the medicine's own name, so the "650" of
  // "डोलो 650" does not pick Crocin 650 later in the same line.
  const atOf = new Map(scored.map((s) => [s.m.id, s.at]));
  const variantAt = (m: Medicine) => {
    const at = atOf.get(m.id) ?? [];
    if (!at.length) return -1;
    const end = Math.max(...at);
    for (let k = end + 1; k <= end + 3 && k < tokens.length; k++) if (m.variant.some((v) => variantHere(v, tokens, k))) return k;
    return -1;
  };
  // Every word of the variant is the medicine's ("पांच सौ" is two words; the "सौ" is not a quantity).
  const variantSpan = (m: Medicine): number[] => {
    const k = variantAt(m);
    if (k < 0) return [];
    const n = Math.max(1, ...m.variant.map((v) => variantLen(v, tokens, k)));
    return Array.from({ length: n }, (_, i) => k + i);
  };
  const addVariant = (m: Medicine) => variantSpan(m).forEach((i) => used.add(i));
  const strong = scored.filter((s) => s.score >= ACCEPT);
  const overlaps = (a: number[], b: number[]) => a.some((i) => b.includes(i));
  // A salt was said, not a brand ("paracetamol", "levocetirizine 5"): the medicines of the shop with that salt, at the
  // strength said. The plain ones are the candidates; combinations come with them (also), for when no plain one is on
  // the shelf. A combination is asked about, never given as the salt.
  type Scored = (typeof scored)[number];
  const saltLed = (lead: Scored, among: Scored[]) => !!lead.salt && !among.some((s) => !s.salt && s.score >= lead.score && overlaps(s.at, lead.at));
  const saltSaid = (lead: Scored) => {
    const key = lead.salt!;
    const part = (m: Medicine) => saltParts(m.salt).find((p) => sameSalt(p.key, key));
    const fits = meds.filter((m) => !!part(m));
    // The salt's own strength; a number in the brand name counts only when it can be no count ("Augmentin 625").
    const has = (m: Medicine, n: number) => part(m)?.strength === n || (n >= 100 && (m.name.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).includes(n));
    const end = Math.max(...lead.at);
    const one = spokenNumber(tokens[end + 1]);
    const num = numbersAt(tokens, end + 1) ?? (one === null ? null : { value: one, len: 1 });
    // "cetirizine 10 patte" is ten strips; "paracetamol 500 ek patta" and "paracetamol 650" are a strength.
    const strength = num && fits.some((m) => has(m, num.value)) && !UNIT_WORDS.has(tokens[end + 1 + num.len] ?? '') ? num : null;
    const pool = strength ? fits.filter((m) => has(m, strength.value)) : fits;
    const plain = pool.filter((m) => !isCombination(m.salt));
    const at = [...lead.at];
    if (strength) {
      for (let k = 0; k < strength.len; k++) at.push(end + 1 + k);
      if (MG.has(tokens[end + 1 + strength.len] ?? '')) at.push(end + 1 + strength.len);
    }
    const list = (plain.length ? plain : pool).slice(0, 6);
    const said: SaidSalt = { key, said: tokens.slice(Math.min(...lead.at), end + 1).join(' '), also: plain.length ? pool.filter((m) => isCombination(m.salt)).slice(0, 3) : [] };
    // One plain brand and no combination: that brand, as a brand name would be.
    const ask = list.length > 1 || (list.length === 1 && (isCombination(list[0].salt) || !!said.also?.length));
    return { list, said, at, ask };
  };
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
    const salts: (SaidSalt | null)[] = [];
    for (const g of groups) {
      if (saltLed(g.items[0], g.items)) {
        const sg = saltSaid(g.items[0]);
        if (sg.list.length) {
          choices.push(sg.ask ? sg.list : null);
          salts.push(sg.ask ? sg.said : null);
          medicines.push(sg.list[0]);
          positions.push(sg.at);
          sg.at.forEach((i) => used.add(i));
          continue;
        }
      }
      salts.push(null);
      const withVariant = g.items.filter((s) => variantAt(s.m) >= 0);
      const pick = withVariant.length === 1 ? withVariant[0] : g.items[0];
      const alike = g.items.filter((s) => pick.score - s.score < TIE);
      choices.push(withVariant.length !== 1 && alike.length > 1 ? alike.map((s) => s.m) : null);
      medicines.push(pick.m);
      const pos = [...pick.at];
      pos.push(...variantSpan(pick.m));
      positions.push(pos);
      pos.forEach((i) => used.add(i));
    }
    return { status: 'many', medicines, positions, used, choices, salts };
  }

  if (saltLed(top, scored)) {
    const sg = saltSaid(top);
    if (sg.ask) return { status: 'ambiguous', candidates: sg.list, at: top.at, used: new Set(sg.at), salt: sg.said };
    if (sg.list.length === 1) return { status: 'one', medicine: sg.list[0], score: top.score, at: top.at, used: new Set(sg.at) };
  }
  const close = scored.filter((s) => s.score >= ACCEPT && top.score - s.score < TIE && overlaps(s.at, top.at));
  const used = new Set(top.at);
  const withVariant = close.filter((s) => variantAt(s.m) >= 0);
  if (close.length > 1) {
    if (withVariant.length === 1) {
      const pick = withVariant[0];
      addVariant(pick.m);
      return { status: 'one', medicine: pick.m, score: pick.score, at: pick.at, used };
    }
    return { status: 'ambiguous', candidates: close.slice(0, 2).map((s) => s.m), at: top.at, used };
  }
  const v = variantAt(top.m);
  if (v >= 0) addVariant(top.m);
  return { status: 'one', medicine: top.m, score: top.score, at: top.at, used };
}

export const HONORIFICS = new Set(['ji', 'जी', 'sahab', 'साहब', 'bhai', 'भाई', 'bhaiya', 'भैया', 'ben', 'बेन', 'didi', 'दीदी', 'aunty', 'uncle', 'mr', 'mrs', 'shri', 'श्री', 'sir', 'madam']);
/** Words around a name that are not part of it ("शर्मा जी वाले", "gupta ji ka"). */
const NAME_FILLER = new Set(['वाले', 'वाला', 'वाली', 'wale', 'wala', 'के', 'का', 'की', 'को', 'से', 'ने', 'ke', 'ka', 'ki', 'ko', 'se', 'ne'].map((w) => normalize(w)));
const nameTokens = (s: string) => normalize(s).split(' ').filter((t) => t && !HONORIFICS.has(t) && !NAME_FILLER.has(t));

/** Whether a sentence mentions a known name by any of its words ("बोल देना लक्ष्मी को" mentions Lakshmi Traders). */
export function nameInText(text: string, names: { id: string; name: string }[]): { id: string; score: number } | null {
  const said = nameTokens(text);
  let best: { id: string; score: number } | null = null;
  for (const n of names) {
    let score = 0;
    for (const s of said) for (const o of nameTokens(n.name)) score = Math.max(score, wordScore(s, o));
    if (score >= ACCEPT && (!best || score > best.score)) best = { id: n.id, score };
  }
  return best;
}

/** Matches a spoken person or supplier name against known names, across scripts. */
export function matchName(spoken: string, names: { id: string; name: string }[]): { id: string; score: number } | null {
  const said = nameTokens(spoken);
  if (!said.length) return null;
  let best: { id: string; score: number } | null = null;
  // Every spoken word must be part of the name: "राहुल शर्मा" is not "शर्मा जी", though "शर्मा" alone is.
  for (const n of names) {
    const own = nameTokens(n.name);
    let score = 1;
    for (const s of said) score = Math.min(score, Math.max(0, ...own.map((o) => wordScore(s, o))));
    if (score >= ACCEPT && (!best || score > best.score)) best = { id: n.id, score };
  }
  return best;
}
