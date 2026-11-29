// How a reply is said aloud (founder, 29 Nov: the summary sounded like a report read out). One place, both voices:
// dates as months, brackets as a pause, symbols as words, lists ending in "और". It never changes a number.
import type { Lang } from '../domain/types';

/** Pause between spoken sentences, so a reply breathes like a person's. */
export const PAUSE_MS = 150;

const MONTHS: Record<Lang, string[]> = {
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const SMALL: Record<Lang, string[]> = {
  hi: ['', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस'],
  en: ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
};

/** A reply as a person would say it. Only the form changes: every number and name stays as written. */
export function spoken(text: string, lang: Lang): string {
  return text
    // "12/2026" is a month (expiry); "1/2 पत्ता" is not: only a 20xx year counts.
    .replace(/\b(0?[1-9]|1[0-2])\/(20\d\d)\b/g, (_, m: string, y: string) => `${MONTHS[lang][Number(m) - 1]} ${y}`)
    // "Dolo 650 (12/2026)" is said "Dolo 650, December 2026".
    .replace(/\s*\(([^()]*)\)/g, ', $1')
    // "Dolo ×2": the count as a word.
    .replace(/(\s)[×x](\d{1,2})\b/g, (all, sp: string, n: string) => (Number(n) >= 1 && Number(n) <= 10 ? `${sp}${SMALL[lang][Number(n)]}` : all))
    // Quotation marks are read aloud badly (650" is "650 inches").
    .replace(/["“”‘’]/g, '')
    .replace(/₹/g, lang === 'hi' ? 'रुपये ' : 'rupees ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** An expiry month ("2026-12") as words: "दिसंबर 2026" / "December 2026". */
export function monthWords(expiry: string, lang: Lang): string {
  const [y, m] = expiry.split('-');
  return `${MONTHS[lang][Number(m) - 1] ?? m} ${y}`;
}

/** "A, B और C" / "A, B and C". */
export function list(items: string[], lang: Lang): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${lang === 'hi' ? 'और' : 'and'} ${items[items.length - 1]}`;
}
