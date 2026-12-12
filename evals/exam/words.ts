// The words the exam builds lines from: numbers, units, names and fillers, in the three ways people write them.
// Each list is [Devanagari, Roman Hindi, English].
import { demoState } from '../../src/data/seed';
import { stockOf } from '../../src/domain/inventory';
import type { Medicine } from '../../src/domain/types';
import { NOW } from './shop';

export type Reg = 'hi' | 'ro' | 'en';
export const at = (reg: Reg) => (reg === 'hi' ? 0 : reg === 'ro' ? 1 : 2);
export const SHOP = demoState(NOW);
export const MEDS = SHOP.meds;
/** What the shop holds of a medicine, in tablets or pieces. A line that asks for more gets an offer of less, so the
 *  exam keeps its quantities within stock: otherwise the quantity said would never be judged. */
export const left = (m: Medicine) => stockOf(m.id, SHOP.batches, NOW);

export const NUM: Record<number, [string, string, string]> = {
  1: ['एक', 'ek', 'one'], 2: ['दो', 'do', 'two'], 3: ['तीन', 'teen', 'three'], 4: ['चार', 'char', 'four'], 5: ['पाँच', 'paanch', 'five'],
  6: ['छह', 'chhah', 'six'], 7: ['सात', 'saat', 'seven'], 8: ['आठ', 'aath', 'eight'], 10: ['दस', 'das', 'ten'], 12: ['बारह', 'barah', 'twelve'],
  15: ['पंद्रह', 'pandrah', 'fifteen'], 20: ['बीस', 'bees', 'twenty'], 30: ['तीस', 'tees', 'thirty'],
};
export const AMOUNT: Record<number, [string, string, string]> = {
  50: ['पचास', 'pachaas', 'fifty'], 100: ['सौ', 'sau', 'one hundred'], 150: ['डेढ़ सौ', 'dedh sau', 'one hundred fifty'], 200: ['दो सौ', 'do sau', 'two hundred'],
  250: ['ढाई सौ', 'dhai sau', 'two hundred fifty'], 300: ['तीन सौ', 'teen sau', 'three hundred'], 500: ['पाँच सौ', 'paanch sau', 'five hundred'], 1000: ['एक हज़ार', 'ek hazaar', 'one thousand'],
};
/** A count the way it is said, or as digits. */
export const count = (n: number, reg: Reg, digits: boolean, table = NUM) => (digits || !table[n] ? String(n) : table[n][at(reg)]);

const UNIT = {
  strip: [['पत्ता', 'पत्ते'], ['patta', 'patte'], ['strip', 'strips']],
  tablet: [['गोली', 'गोली'], ['goli', 'goli'], ['tablet', 'tablets']],
  bottle: [['बोतल', 'बोतल'], ['bottle', 'bottle'], ['bottle', 'bottles']],
  tube: [['ट्यूब', 'ट्यूब'], ['tube', 'tube'], ['tube', 'tubes']],
} as const;
export const unitWord = (u: keyof typeof UNIT, n: number, reg: Reg) => UNIT[u][at(reg)][n === 1 ? 0 : 1];

export const PEOPLE: { label: string; say: [string, string, string] }[] = [
  { label: 'शर्मा जी', say: ['शर्मा जी', 'sharma ji', 'Sharma ji'] },
  { label: 'गुप्ता जी', say: ['गुप्ता जी', 'gupta ji', 'Gupta ji'] },
  { label: 'रमेश वर्मा', say: ['रमेश वर्मा', 'ramesh verma', 'Ramesh Verma'] },
  { label: 'सुनीता दीदी', say: ['सुनीता दीदी', 'sunita didi', 'Sunita didi'] },
];

/** Medicines whose brand word is shared in this shop: the brand alone could mean either. */
export const FAMILY = new Map<string, Medicine[]>();
for (const m of MEDS) { const b = m.name.toLowerCase().split(' ')[0]; FAMILY.set(b, [...(FAMILY.get(b) ?? []), m]); }
export const family = (m: Medicine) => FAMILY.get(m.name.toLowerCase().split(' ')[0])!;

export const FILLER: Record<Reg, { before: string[]; after: string[] }> = {
  hi: { before: ['भैया', 'अरे', 'ज़रा', 'सुनो', 'अच्छा', 'हाँ तो'], after: ['प्लीज़', 'जल्दी', 'ना', 'भाई'] },
  ro: { before: ['bhaiya', 'arre', 'zara', 'suno', 'accha', 'haan to'], after: ['please', 'jaldi', 'na', 'bhai'] },
  en: { before: ['hey', 'please', 'okay so', 'quickly'], after: ['please', 'right now', 'thanks'] },
};

/** How Roman Hindi gets typed and heard: the same word, spelt another way. */
export const SPELL: Record<string, string[]> = {
  kitna: ['kitnaa', 'ktna', 'kitana'], hai: ['h', 'he'], karo: ['kro', 'kar do'], mein: ['me', 'mai'], batao: ['btao', 'bataao'], dikhao: ['dikhaao', 'dikha do'],
  udhaar: ['udhar', 'udhaari'], khatam: ['khatm', 'khtm'], patte: ['pate', 'patey'], nahi: ['nhi', 'nahin'], khate: ['khaate', 'khata'], rupaye: ['rupay', 'rs', 'rupees'],
  order: ['ordar', 'oder'], bill: ['bil'], kholo: ['khol do', 'open karo'], hisaab: ['hisab'], bacha: ['bachaa', 'bcha'],
};

/** Real brands this shop does not keep. */
export const NOT_KEPT: [string, string, string][] = [
  ['सैरिडॉन', 'saridon', 'Saridon'], ['रैनटैक 150', 'rantac 150', 'Rantac 150'], ['मेफ्टाल स्पास', 'meftal spas', 'Meftal Spas'], ['ज़ीरोडोल एसपी', 'zerodol sp', 'Zerodol SP'],
  ['लिव 52', 'liv 52', 'Liv 52'], ['साइक्लोपाम', 'cyclopam', 'Cyclopam'], ['एविल 25', 'avil 25', 'Avil 25'], ['मूव', 'moov', 'Moov'], ['ईनो', 'eno', 'Eno'], ['नाइस', 'nise', 'Nise'],
];
/** A strength the shop does not keep, of a brand it does: [medicine id, Devanagari, Latin]. */
export const OTHER_STRENGTH: [string, string, string][] = [
  ['telma40', 'टेल्मा 80', 'telma 80'], ['allegra120', 'एलेग्रा 180', 'allegra 180'], ['losar50', 'लोसार 25', 'losar 25'], ['atorva10', 'एटोर्वा 20', 'atorva 20'],
  ['ecosprin75', 'इकोस्प्रिन 150', 'ecosprin 150'], ['thyronorm50', 'थायरोनॉर्म 100', 'thyronorm 100'], ['azithral500', 'एजिथ्राल 250', 'azithral 250'], ['augmentin625', 'ऑगमेंटिन 375', 'augmentin 375'],
];
export const MONTHS: [string, string, string, string][] = [
  ['01', 'जनवरी', 'january', 'January'], ['03', 'मार्च', 'march', 'March'], ['06', 'जून', 'june', 'June'], ['08', 'अगस्त', 'august', 'August'], ['10', 'अक्टूबर', 'october', 'October'], ['12', 'दिसंबर', 'december', 'December'],
];
