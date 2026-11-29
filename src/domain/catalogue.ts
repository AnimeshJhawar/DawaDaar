// Real Indian medicines (A-Z Medicine Dataset of India, CC BY-SA 4.0; prices as of Nov 2022), split into files by
// the first two letters of each brand's sound skeleton (scripts/catalogue.py). Used to tell a real medicine the shop
// does not stock from a word that is not a medicine, and to check names typed into the new-medicine form.
import { COMMON_BRANDS } from './commonBrands';
import { ENGLISH_NEAR_BRANDS } from './englishNearBrands';
import { isKnownWord, medicineTalk } from './intents';
import { asLatin, isNeverMedicine, isPersonWord, normalize, skeleton, wordScore } from './match';

export type Row = [label: string, form: string, unit: string, packSize: number, salt: string, mrp: number, maker: number];
export type Shard = Record<string, Row[]>;
export type Product = { label: string; form: string; unit: 'strip' | 'bottle' | 'tube'; packSize: number; salt: string; mrp: number; maker: string };
export type CatalogueHit = { brand: string; products: Product[]; picked: Product | null; said: string };
type Get = (key: string) => Shard | undefined;

/** A brand word must sound the same (equal skeleton) and score this high: the catalogue has 132,361 brands. */
const MIN_SCORE = 0.85;
const FORM_WORDS = new Set(['tablet', 'tablets', 'tab', 'capsule', 'capsules', 'cap', 'syrup', 'injection', 'suspension', 'cream', 'gel', 'ointment', 'drop', 'drops', 'solution', 'powder', 'lotion', 'spray', 'sachet']);

/** Everyday words that are also brand names somewhere in the catalogue ("देंगे" is Deng, "सकते" is Sukate): never a medicine. */
const NOT_BRANDS = new Set(['देंगे', 'देगा', 'देगी', 'लेंगे', 'करेंगे', 'सकते', 'सकता', 'सकती', 'चलता', 'चलती', 'चलाते', 'चलाना', 'बोलना', 'बोलो', 'बोला', 'बताना', 'बताओ',
  'जाएगा', 'जाएगी', 'रहा', 'रही', 'रहे', 'वापस', 'पूछ', 'बच्चे', 'बच्चा', 'आदमी', 'ग्राहक', 'कस्टमर', 'पर्ची', 'बिना', 'साथ', 'प्लीज़', 'यार', 'भैया', 'भइया', 'दीदी',
  'दर्द', 'dard', 'बुखार', 'bukhar', 'खांसी', 'खाँसी', 'khansi', 'सर्दी', 'sardi', 'जुकाम', 'zukam', 'सिर', 'पेट', 'गैस', 'gas', 'एसिडिटी', 'acidity', 'उल्टी', 'दस्त', 'चक्कर',
  'दवा', 'dawa', 'दवाई', 'dawai', 'गोली', 'goli', 'headache', 'fever', 'cough', 'pain', 'medicine', 'tablet',
  // Everyday goods a pharmacy is asked for that share names with obscure brands ("बिस्किट" is Biskit, "डायपर" is Diapar).
  'बिस्किट', 'biscuit', 'biskit', 'चॉकलेट', 'चोकलेट', 'chocolate', 'डायपर', 'diaper', 'शैम्पू', 'shampoo', 'कंडोम', 'condom', 'मोबाइल', 'mobile', 'रिचार्ज', 'recharge',
  'band', 'बैंड', 'साबुन', 'soap', 'टूथपेस्ट', 'toothpaste', 'मास्क', 'mask', 'सैनिटाइज़र', 'sanitizer', 'पैड', 'pad', 'pads', 'रुई', 'cotton', 'बैंडेज', 'bandage',
  'थर्मामीटर', 'thermometer', 'दूध', 'milk', 'पानी', 'चाय', 'tea', 'ब्रेड', 'bread', 'ग्लूकोज़', 'glucose', 'हॉर्लिक्स', 'horlicks', 'बोर्नविटा', 'bournvita', 'तेल', 'oil',
  'minus', 'माइनस', 'screen', 'स्क्रीन', 'सिरप', 'syrup', 'जेल', 'gel', 'क्रीम', 'cream', 'ट्यूब', 'tube', 'टैबलेट', 'tablet', 'कैप्सूल', 'capsule', 'ड्रॉप', 'drop', 'drops', 'इंजेक्शन', 'injection', 'account', 'kindly', 'please', 'customer', 'advance', 'एडवांस', 'ऐडवांस', 'cold', 'कोल्ड', 'water', 'match', 'thank', 'thanks', 'weather', 'cricket']
  .map((w) => asLatin(normalize(w))));

const sk = (w: string) => skeleton(asLatin(w));
/** The file a word's brand would be in, or null when the word has too few consonants to say. */
export function catalogueKey(word: string): string | null {
  const s = sk(normalize(word).replace(/ /g, ''));
  // Brands with a one-letter skeleton ("Azee" is j) have a one-letter file.
  return s ? s.slice(0, 2) : null;
}

const product = (r: Row, makers: string[]): Product => ({ label: r[0], form: r[1], unit: (['strip', 'bottle', 'tube'].includes(r[2]) ? r[2] : 'bottle') as Product['unit'], packSize: r[3], salt: r[4], mrp: r[5], maker: makers[r[6]] ?? '' });
const words = (label: string) => normalize(label).split(' ');

/** A word that could be a brand: 4+ Latin letters, not a number, not a common word. */
const candidate = (t: string) => !/^\d+$/.test(t) && !isNeverMedicine(t) && !isKnownWord(t) && !NOT_BRANDS.has(asLatin(t)) && asLatin(t).replace(/[^a-z]/g, '').length >= 4 && sk(t).length >= 3;

export function bestBrand(token: string, get: Get): { brand: string; score: number } | null {
  const key = catalogueKey(token);
  const shard = key ? get(key) : undefined;
  if (!shard) return null;
  const s = sk(token);
  let best: { brand: string; score: number; rank: number } | null = null;
  for (const brand of Object.keys(shard)) {
    if (sk(brand) !== s) continue;
    const score = asLatin(token) === brand ? 1 : wordScore(token, brand);
    // A brand with one or two products is usually obscure: only a near-exact word counts ("vepas" is not वापस,
    // "cholat" is not चॉकलेट). Well-known brands have many products (Augmentin 8, Calpol 8).
    if (score < (shard[brand].length > 2 ? MIN_SCORE : 0.95)) continue;
    // Brands that sound alike score close; a one-product brand ranks lower than a known one ("ऑगमेंटिन" is Augmentin, not Gomentin).
    const rank = score - (shard[brand].length === 1 ? 0.1 : 0);
    if (!best || rank > best.rank) best = { brand, score, rank };
  }
  return best ? { brand: best.brand, score: best.score } : null;
}

/** The real medicine a spoken line names, if any. A number after the brand ("augmentin 625") picks the product. */
/** The words of a product's name after its brand ("Augmentin 625 Duo" -> 625, duo; "Meftal-Spas DS" -> ds). */
function extras(p: Product, brand: string): string[] {
  const w = words(p.label).map((x) => asLatin(x));
  let joined = '';
  let k = 0;
  while (k < w.length && joined !== brand) joined += w[k++];
  return joined === brand ? w.slice(k) : w.slice(1);
}

const UNIT_WORDS = new Set(['mg', 'ml', 'mcg', 'gm', 'g', 'iu']);

/**
 * The product the words after the brand name: every number in its name was said, ranked by its words that were said
 * minus those that were not ("Azithral 500" over "Azithral Pulse 500mg"). With only the brand said, the plain-named
 * product ("Meftal-Spas"). Several rows with one name (tablets, syrup, injection) are one choice: the strip form wins.
 */
function pick(products: Product[], brand: string, after: string[]): Product | null {
  const said = new Set(after.map((t) => asLatin(t)));
  const saidNum = after.find((t) => /^\d+$/.test(t));
  const ranked = products.map((p) => {
    const ex = extras(p, brand).filter((x) => !UNIT_WORDS.has(x));
    if (ex.some((x) => /^\d+$/.test(x) && !said.has(x))) return null;
    if (saidNum && !ex.includes(saidNum)) return null;
    const hit = ex.filter((x) => said.has(x)).length;
    return { p, rank: hit - 0.1 * (ex.length - hit), plain: ex.length === 0 };
  }).filter((x): x is { p: Product; rank: number; plain: boolean } => !!x);
  if (!ranked.length) return null;
  const top = Math.max(...ranked.map((x) => x.rank));
  if (top < 0 || (top === 0 && !ranked.some((x) => x.rank === 0 && x.plain))) return null;
  let pool = ranked.filter((x) => x.rank === top).map((x) => x.p);
  if (pool.some((p) => p.label !== pool[0].label)) pool = pool.filter((p) => p.unit === 'strip');
  if (!pool.length || pool.some((p) => p.label !== pool[0].label)) return null;
  return pool.find((p) => p.unit === 'strip') ?? pool[0];
}

/** One button per product name. */
export const distinct = (products: Product[]) => products.filter((p, i) => products.findIndex((q) => q.label === p.label) === i);

/** skip: the shop's own words that are not medicines (customer and supplier names: "रमेश" sounds like a brand). */
/** named: the tokens are a medicine's name ("नई दवा जोड़ो <name>"), so the medicine-talk check does not apply. */
export function findInCatalogue(tokens: string[], get: Get, makers: string[] = [], skip: Set<string> = new Set(), named = false): CatalogueHit | null {
  if (!named && !medicineTalk(tokens.join(' '))) return null;
  let hit: { brand: string; score: number; at: number[] } | null = null;
  const consider = (word: string, at: number[], bonus: number) => {
    const b = bestBrand(word, get);
    if (b && (!hit || b.score + bonus > hit.score)) hit = { brand: b.brand, score: b.score + bonus, at };
  };
  // The shop's people by sound, in either script: "Sunita" is सुनीता दीदी, not the medicine Senita.
  const people = [...skip].map((w) => asLatin(w)).filter((w) => sk(w).length >= 2);
  const isPerson = (t: string) => skip.has(t) || people.some((p) => sk(p) === sk(t) && wordScore(asLatin(t), p) >= 0.85);
  tokens.forEach((t, i) => {
    if (!candidate(t) || isPerson(t) || isPersonWord(tokens[i + 1] ?? '')) return;
    consider(t, [i], 0);
    // Two spoken words can be one brand ("meftal spas" is Meftal-Spas); the longer match wins a tie.
    const next = tokens[i + 1];
    // A real two-word brand is more specific than its first word ("मेफ्टाल स्पास" is Meftal-Spas, not Meftal).
    if (next && !/^\d+$/.test(next) && !isKnownWord(next) && !isNeverMedicine(next) && !isPerson(next)) consider(asLatin(t) + asLatin(next), [i, i + 1], 0.2);
  });
  if (!hit) return null;
  const { brand, at } = hit as { brand: string; score: number; at: number[] };
  if (!plausible(tokens, brand, at, named, get)) return null;
  const products = get(catalogueKey(brand)!)![brand].map((r) => product(r, makers));
  const end = Math.max(...at);
  const after = tokens.slice(end + 1, end + 4);
  const picked = pick(products, brand, after);
  const num = after.find((t) => /^\d+$/.test(t));
  return { brand, products, picked, said: [...at.map((i) => tokens[i]), ...(num ? [num] : [])].join(' ') };
}

// Words that may stand beside a medicine's name in a line that is only the name ("Meftal Spas ji", "Calpol 500 tablet").
const NAME_EXTRA = new Set(['ji', 'जी', 'bhaiya', 'भैया', 'please', 'प्लीज़', 'प्लीज', 'wala', 'wali', 'वाला', 'वाली'].map(normalize));
// "दो" / "do" / "de do" ask for something, but alone they are not enough to make an everyday word a medicine ("change do").
const GIVE = new Set(['do', 'दो', 'de', 'दे', 'dena', 'देना', 'dijiye', 'दीजिए'].map(normalize));
// Everyday English heard at a counter or in an app: never fuzzy-matched to a brand.
const EVERYDAY = new Set(['profile', 'delivery', 'settings', 'setting', 'menu', 'home', 'back', 'next', 'logout', 'login', 'password', 'payment', 'receipt',
  'charger', 'mobile', 'phone', 'battery', 'online', 'offline', 'discount', 'offer', 'price', 'total', 'counter', 'customer', 'shutter', 'light',
  'power', 'scan', 'card', 'change', 'lunch', 'dinner', 'breakfast', 'morning', 'evening', 'night', 'time', 'sugar', 'check', 'courier', 'parcel']);

/**
 * Whether a catalogue hit is believable, given the line around it (measured: 21 of 136 short everyday phrases matched a
 * brand, e.g. "light chali gayi" was Alight).
 * - A line taken as a name with no medicine talk must be only that name, plus a number, form or polite word.
 * - A brand that is an ordinary English word (Card, Change, Sugar) needs real medicine talk, not just "दो".
 * - A fuzzy match keeps the first letter ("रसीद" is not Arasid), and an everyday English word is never fuzzy-matched.
 */
function plausible(tokens: string[], brand: string, at: number[], named: boolean, get: Get): boolean {
  const said = at.map((i) => tokens[i]);
  // Each word in Latin before joining: speech mixes scripts inside one name ("मेफ्टल spas").
  const spoken = said.map((w) => asLatin(w)).join('');
  // The first sound, not the first letter: Hindi spelling writes Augmentin as "ogamentin" and Crocin as "krosin".
  const vowel = (w: string) => /^[aeiou]/.test(w);
  const sameStart = vowel(spoken) === vowel(brand) && skeleton(spoken)[0] === skeleton(brand)[0];
  if (spoken !== brand && (!sameStart || said.some((w) => EVERYDAY.has(asLatin(w))))) return false;
  // The brand's own product words count as part of the name ("augmentin duo", "pantocid dsr", "crocin advance").
  const own = new Set((get(catalogueKey(brand)!)?.[brand] ?? []).flatMap((r) => words(r[0]).map(asLatin)));
  // An English word that only sounds like a brand is that word: "amount" is not Amonit, "minute" is not Monte.
  if (spoken !== brand && said.some((w) => ENGLISH_NEAR_BRANDS.has(asLatin(w)) && !own.has(asLatin(w)))) return false;
  const rest = tokens.filter((_, i) => !at.includes(i));
  const talk = medicineTalk(tokens.join(' '));
  const onlyName = rest.every((t) => /^\d+$/.test(t) || FORM_WORDS.has(t) || NAME_EXTRA.has(t) || GIVE.has(t) || own.has(asLatin(t)));
  if (named && !talk && !onlyName) return false;
  // "change nahi hai" is about coins: an everyday word is a brand only with a strength, unit or form ("Change 500 tablet").
  if (EVERYDAY.has(brand)) return rest.some((t) => /^\d+$/.test(t) || FORM_WORDS.has(t) || ['strip', 'strips', 'पत्ते', 'पत्ता', 'goli', 'गोली'].map(normalize).includes(t));
  // A dictionary-word brand said on its own ("crocin", "crocin de do") is a name; inside other talk it needs medicine talk.
  // A bare number is not medicine talk for such a brand ("come after 10 minutes" is not Af-ter): only a strength it
  // comes in, a unit or form, or words about stock, orders or a missed sale.
  if (COMMON_BRANDS.has(brand) && !(named && onlyName)) {
    const strengths = strengthsOf((get(catalogueKey(brand)!)?.[brand] ?? []).map((r) => product(r, [])));
    const numbers = rest.filter((t) => /^\d+$/.test(t)).map(Number);
    return medicineTalk(tokens.filter((t) => !GIVE.has(t) && !/^\d+$/.test(t)).join(' ')) || numbers.some((n) => strengths.includes(n)) || rest.some((t) => FORM_WORDS.has(t) || UNIT_TALK.has(t));
  }
  return true;
}

const UNIT_TALK = new Set(['strip', 'strips', 'पत्ते', 'पत्ता', 'goli', 'गोली', 'patta', 'patte'].map(normalize));

/** Strengths the brand comes in: numbers in its names, or the one salt's strength when the name has none. */
export function strengthsOf(products: Product[]): number[] {
  const out = new Set<number>();
  for (const p of products) {
    const inName = words(p.label).slice(1).filter((w) => /^\d+$/.test(w)).map(Number);
    if (inName.length) inName.forEach((n) => out.add(n));
    else if (!p.salt.includes('+')) { const m = p.salt.match(/\((\d+(?:\.\d+)?)\s*mg\)/i); if (m) out.add(Number(m[1])); }
  }
  return [...out].sort((a, b) => a - b);
}

/** Checks a typed medicine name: the products it names, or up to 3 close real names. */
export function lookupName(name: string, get: Get, makers: string[] = []): { found: Product[]; close: string[] } {
  let typed = normalize(name).split(' ').filter((w) => w && !FORM_WORDS.has(w));
  if (!typed.length) return { found: [], close: [] };
  // "Meftal-Spas" is typed as two words but is one brand.
  if (typed.length > 1) {
    const two = asLatin(typed[0] + typed[1]);
    const k2 = catalogueKey(two);
    const s2 = k2 ? get(k2) : undefined;
    if (s2 && Object.hasOwn(s2, two)) typed = [typed[0] + typed[1], ...typed.slice(2)];
  }
  const exact = asLatin(typed[0]);
  const key = catalogueKey(typed[0]);
  const shard = key ? get(key) : undefined;
  if (!shard) return { found: [], close: [] };
  // hasOwn: a typed "constructor" must not find Object.prototype.constructor.
  const brand = Object.hasOwn(shard, exact) ? exact : null;
  if (brand) {
    const products = shard[brand].map((r) => product(r, makers));
    // Compared without spaces: "Meftal-Spas" is stored as meftal spas, typed as meftalspas.
    const found = products.filter((p) => words(p.label).map(asLatin).join('') === [brand, ...typed.slice(1).map(asLatin)].join(''));
    // The brand is real but not that strength or variant: list the numbered ones first ("Pantocid 20", "Pantocid 80").
    const num = (p: Product) => Number(words(p.label).slice(1).find((w) => /^\d+$/.test(w)) ?? Infinity);
    return { found, close: found.length ? [] : [...products].sort((a, c) => num(a) - num(c)).slice(0, 4).map((p) => p.label) };
  }
  // A near miss: brands whose skeleton is one edit away, best scored first.
  const s = sk(typed[0]);
  const near = Object.keys(shard).filter((b) => editsAtMostOne(sk(b), s)).map((b) => ({ b, score: wordScore(typed[0], b) })).filter((x) => x.score >= 0.7)
    .sort((a, c) => c.score - a.score).slice(0, 3);
  return { found: [], close: near.map((x) => shard[x.b][0][0].split(' ')[0]) };
}

function editsAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
