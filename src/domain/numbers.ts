import { neverMedicine, normalize, useNumberReader, useNumbersReader } from './match';

// Hindi number words 1 to 99 in Devanagari, plus common Latin spellings and English words.
const HI = 'एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' ');
const EXTRA: Record<string, number> = {
  'पाँच': 5, 'छः': 6, 'छे': 6, 'पन्द्रह': 15,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, che: 6, saat: 7, sat: 7,
  aath: 8, ath: 8, nau: 9, das: 10, dus: 10, gyarah: 11, barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15,
  solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, bis: 20, pachis: 25, pachchis: 25, tees: 30, chalis: 40,
  chaalis: 40, pachas: 50, pachaas: 50, sattar: 70, assi: 80, nabbe: 90,
  // Regional: Bihari दुगो / एगो, Gujarati बे.
  'दुगो': 2, 'दूगो': 2, 'एगो': 1, 'तीनगो': 3, 'चारगो': 4, duggo: 2, dugo: 2, ego: 1, 'बे': 2,
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const MULT: Record<string, number> = { 'दर्जन': 12, darjan: 12, dozen: 12, 'सौ': 100, sau: 100, hundred: 100, 'हजार': 1000, hazaar: 1000, hazar: 1000, thousand: 1000, 'लाख': 100000, lakh: 100000, lakhs: 100000, lac: 100000, 'करोड': 10000000, crore: 10000000, karod: 10000000 };
const HALVES: Record<string, number> = { 'डेढ': 1.5, dedh: 1.5, 'ढाई': 2.5, dhai: 2.5, 'आधा': 0.5, 'आधी': 0.5, aadha: 0.5, adha: 0.5, aadhi: 0.5, half: 0.5, 'हाफ': 0.5, haaf: 0.5 };
// Words that add to the number that follows: साढ़े तीन = 3.5, सवा दो = 2.25.
const PLUS: Record<string, number> = { 'साढे': 0.5, sadhe: 0.5, saadhe: 0.5, saade: 0.5, sade: 0.5, 'साडे': 0.5, 'सवा': 0.25, sava: 0.25, savva: 0.25, 'पौने': -0.25, paune: -0.25, pone: -0.25 };
/** Number words a medicine name must never be fuzzy-matched to (पौने is not पैन). */
export const NUMBER_WORDS = new Set<string>();

// "अट्ठाइस", "अठाईस": the same number spelled a little differently by speech (ई/इ, ऊ/उ, ट्ठ/ठ).
const loose = (t: string) => t.replace(/ी/g, 'ि').replace(/ई/g, 'इ').replace(/ू/g, 'ु').replace(/ऊ/g, 'उ').replace(/ट्ठ/g, 'ठ').replace(/त्त/g, 'त');
const LOOSE = new Map<string, number>();
const WORDS = new Map<string, number>();
HI.forEach((w, i) => WORDS.set(normalize(w), i + 1));
for (const [w, v] of Object.entries(EXTRA)) WORDS.set(normalize(w), v);
for (const [w, v] of WORDS) if (/[ऀ-ॿ]/.test(w) && !LOOSE.has(loose(w))) LOOSE.set(loose(w), v);
[...WORDS.keys(), ...Object.keys(MULT), ...Object.keys(HALVES), ...Object.keys(PLUS)].forEach((w) => NUMBER_WORDS.add(normalize(w)));
const isEnglishWord = (t: string) => /^[a-z]+$/.test(t);
neverMedicine([...NUMBER_WORDS].filter((w) => !/^\d/.test(w)));

function plain(token: string): number | null {
  if (/^\d+(\.\d+)?$/.test(token)) return Number(token);
  if (WORDS.has(token)) return WORDS.get(token)!;
  if (/[ऀ-ॿ]/.test(token)) { const v = LOOSE.get(loose(token)); if (v !== undefined) return v; }
  if (token in HALVES) return HALVES[token];
  return null;
}

/** Reads one number starting at tokens[i] (already normalized), including compounds like डेढ़ सौ or two hundred fifty. */
export function readNumber(tokens: string[], i: number): { value: number; len: number } | null {
  // "एक हाफ पत्ता", "ek half patta": one half, not one and a half.
  if (['एक', 'ek', 'one', 'a'].includes(tokens[i]) && ['half', 'हाफ', 'haaf'].includes(tokens[i + 1] ?? '')) return { value: 0.5, len: 2 };
  let total = 0;
  let current = 0;
  let j = i;
  let started = false;
  let lastPlain: number | null = null;
  while (j < tokens.length) {
    const t = tokens[j];
    if (t in PLUS) {
      // सवा सौ = 125, पौने दो सौ = 175: the fraction can also sit right before सौ / हज़ार.
      const nextWord = tokens[j + 1];
      if (nextWord && nextWord in MULT && !started) {
        const m = MULT[nextWord];
        const v = (1 + PLUS[t]) * m;
        if (m === 100) current += v; else total += v;
        lastPlain = null;
        started = true;
        j += 2;
        continue;
      }
      const next = j + 1 < tokens.length ? plain(tokens[j + 1]) : null;
      // "सवा पत्ता", "combiflam sava patta": सवा with no number after it is one and a quarter.
      if (next === null && !started && PLUS[t] === 0.25) { current = 1.25; started = true; j++; }
      if (next === null) break;
      if (started && lastPlain !== null) break;
      current += next + PLUS[t];
      lastPlain = next;
      started = true;
      j += 2;
      continue;
    }
    const p = plain(t);
    if (p !== null) {
      // "twenty five" joins. "दो तीन" (two or three) does not, and neither do digits or Hindi words:
      // "40 two" is a strength then a quantity, and in Hindi 51 is its own word, so "पचास एक" is 50 then 1.
      const joins = lastPlain !== null && lastPlain >= 20 && lastPlain % 10 === 0 && p < 10 && isEnglishWord(t) && isEnglishWord(tokens[j - 1]);
      if (started && lastPlain !== null && !joins) break;
      current += p;
      lastPlain = p;
      started = true;
      j++;
      continue;
    }
    if (t in MULT) {
      const m = MULT[t];
      if (current === 0) current = 1;
      if (m === 100) current *= 100;
      else { total += current * m; current = 0; }
      lastPlain = null;
      started = true;
      j++;
      continue;
    }
    if (t === 'and' && started && lastPlain === null && j + 1 < tokens.length && plain(tokens[j + 1]) !== null) { j++; continue; }
    // "one and a half": half more.
    if (t === 'and' && started && tokens[j + 1] === 'a' && tokens[j + 2] === 'half') { current += 0.5; j += 3; continue; }
    break;
  }
  if (!started) return null;
  return { value: total + current, len: j - i };
}

useNumbersReader((tokens, i) => readNumber(tokens, i));
useNumberReader((t) => { const r = readNumber([t], 0); return r && r.len === 1 ? r.value : null; });
