// What a medicine is made of, read from its salt line: "ibuprofen 400mg paracetamol 325mg" is two salts, each with a
// strength. The shop's own lines ("paracetamol 650mg") and the catalogue's ("Paracetamol (650mg) + ...") both read.

/** key: the salt's first word, the one said at the counter ("clavulanic" for clavulanic acid). */
export type SaltPart = { name: string; key: string; strength: number | null };

/** Salts whose name is several words: never split into salts of their own. */
const SEVERAL_WORDS = ['oral rehydration salts', 'vitamin b complex', 'vitamin b12', 'vitamin d3', 'vitamin c', 'vitamin e', 'povidone iodine', 'folic acid'];
/** Words that carry on the salt before them ("clavulanic acid", "diclofenac gel", "sodium valproate", "cefpodoxime proxetil"). */
const TAIL = new Set(['acid', 'gel', 'salts', 'complex', 'sodium', 'potassium', 'hydrochloride', 'hcl', 'cream', 'ointment', 'powder', 'syrup', 'drops', 'solution', 'trihydrate', 'maleate', 'besylate',
  'valproate', 'proxetil', 'medoxomil', 'succinate', 'sucrose', 'tartrate', 'fumarate', 'phosphate', 'sulphate', 'sulfate', 'citrate', 'acetate', 'hydrobromide', 'mesylate', 'axetil', 'pivoxil',
  'dipropionate', 'propionate', 'furoate', 'valerate', 'gluconate', 'carbonate', 'bicarbonate', 'chloride', 'nitrate', 'oxide', 'hydroxide']);
/** A leading word that is not the one said at the counter ("sodium valproate" is asked for as valproate). */
const LEAD = new Set(['sodium', 'potassium']);
const AMOUNT = /^(\d+(?:\.\d+)?)(mg|mcg|iu|gm|g|ml|%)?(?:\/.*)?$/;
const UNIT = /^(mg|mcg|iu|gm|g|ml|%|w\/w|w\/v|na)$/;
const keyOf = (name: string) => { const w = name.split(' '); return w.length > 1 && LEAD.has(w[0]) ? w[1] : w[0]; };

const read = new Map<string, readonly SaltPart[]>();
/** The salts of a salt line, in the order written. The same line is read once. */
export function saltParts(salt: string): readonly SaltPart[] {
  const known = read.get(salt);
  if (known) return known;
  const parts = readSalt(salt);
  read.set(salt, parts);
  return parts;
}
function readSalt(salt: string): SaltPart[] {
  const raw = (salt || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const out: SaltPart[] = [];
  const add = (name: string, strength: number | null) => {
    const n = name.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (n && !out.some((p) => p.name === n)) out.push({ name: n, key: keyOf(n), strength });
  };
  // The catalogue's way ("Name (500mg) + Other Name (5mg/5ml)"): each piece is one salt, whatever its words; its
  // strength is the first number in the brackets (or after the name).
  if (/[+,(]/.test(raw)) {
    for (const chunk of raw.replace(/\(([^)]*)\)/g, (_, inside: string) => `(${inside.replace(/,/g, ' ')})`).split(/[+,]/)) {
      const inside = chunk.match(/\(([^)]*)\)/)?.[1] ?? '';
      const words = chunk.replace(/\([^)]*\)/g, ' ').trim().split(' ').filter(Boolean);
      const name = words.filter((w) => !AMOUNT.test(w) && !UNIT.test(w)).join(' ');
      const n = inside.match(/\d+(?:\.\d+)?/) ?? words.find((w) => AMOUNT.test(w))?.match(/\d+(?:\.\d+)?/);
      add(name, n ? Number(n[0]) : null);
    }
    return out;
  }
  // The shop's own way ("ibuprofen 400mg paracetamol 325mg"): a strength or a new word ends the salt before it.
  let text = ` ${raw} `;
  for (const p of SEVERAL_WORDS) text = text.split(` ${p} `).join(` ${p.replace(/ /g, '_')} `);
  let words: string[] = [];
  const close = (strength: number | null) => { if (words.length) add(words.join(' '), strength); words = []; };
  for (const w of text.trim().split(' ').filter(Boolean)) {
    const amount = w.match(AMOUNT);
    if (amount) { close(Number(amount[1])); continue; }
    if (UNIT.test(w)) continue;
    if (words.length && !TAIL.has(w)) close(null);
    words.push(w);
  }
  close(null);
  return out;
}

/** More than one salt: a combination is never the same as one of its salts alone. */
export const isCombination = (salt: string) => saltParts(salt).length > 1;

/** "ibuprofen 400 + paracetamol 325": what a combination is made of, said before it is given for one of its salts. */
export const composition = (salt: string) => saltParts(salt).map((p) => (p.strength === null ? p.name : `${p.name} ${p.strength}`)).join(' + ');

/** The same salts at the same strengths, however the two lines are written or ordered. */
export function sameComposition(a: string, b: string): boolean {
  const key = (s: string) => saltParts(s).map((p) => `${p.name}|${p.strength ?? ''}`).sort().join(';');
  const ka = key(a);
  return ka ? ka === key(b) : !!a.trim() && a.trim() === b.trim();
}
