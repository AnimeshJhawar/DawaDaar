import { normalize } from './match';

/**
 * Spoken words for a medicine. base: the brand's first word in both scripts plus the salt's first word,
 * so "डोलो" or "paracetamol" find it. variant: the rest of the name (650, LC, GP), which tells look-alikes apart.
 */
export function medicineWords(name: string, nameHi: string, salt: string, saltHi = ''): { base: string[]; variant: string[] } {
  const en = normalize(name).split(' ').filter(Boolean);
  const hi = normalize(nameHi).split(' ').filter(Boolean);
  const saltWord = normalize(salt).split(' ').filter(Boolean)[0];
  const saltHiWord = normalize(saltHi).split(' ').filter(Boolean)[0];
  const base = [en[0], hi[0], saltWord, saltHiWord].filter((w): w is string => !!w && !/^\d/.test(w));
  const variant = [...en.slice(1), ...hi.slice(1)].filter((w, i, a) => a.indexOf(w) === i);
  return { base: [...new Set(base)], variant };
}
