// A seed in, an exam out: the same seed always gives the same lines.
import { PAIRABLE, RECIPES, pick, rng, type Built, type How, type Rng } from './recipes';
import type { ExamCase } from './types';
import { FILLER, SPELL, type Reg } from './words';

const PAIR_WEIGHT = 6;
const REG_NAME: Record<Reg, string> = { hi: 'Devanagari', ro: 'Roman Hindi', en: 'English' };

function how(r: Rng): How {
  const u = r();
  const reg: Reg = u < 0.55 ? 'hi' : u < 0.8 ? 'ro' : 'en';
  return { r, reg, mixed: reg === 'hi' && r() < 0.45, digits: r() < 0.4, damage: r() < 0.25, correct: r() < 0.08 };
}
/** One or two Roman Hindi words spelt another way; names and numbers are never touched. */
function respell(line: string, r: Rng): string {
  const words = line.split(' ');
  const at = words.map((w, i) => (SPELL[w] ? i : -1)).filter((i) => i >= 0);
  for (let k = 0; k < Math.min(2, at.length); k++) { const i = pick(r, at); words[i] = SPELL[words[i]] ? pick(r, SPELL[words[i]]) : words[i]; }
  return words.join(' ');
}
/** The mess every kind of line can carry: a filler word in front or behind, and loose Roman spelling. */
function mess(b: Built, h: How): { said: string; tags: string[] } {
  let said = b.said;
  const tags = [h.mixed && /[a-z]/i.test(said) ? 'mixed script' : REG_NAME[h.reg], ...b.tags];
  if (h.reg === 'ro' && h.r() < 0.35) { const s = respell(said, h.r); if (s !== said) { said = s; tags.push('loose spelling'); } }
  if (h.r() < 0.35) { const f = FILLER[h.reg]; said = h.r() < 0.6 ? `${pick(h.r, f.before)} ${said}` : `${said} ${pick(h.r, f.after)}`; tags.push('filler'); }
  if (/\d/.test(b.said.replace(/[A-Za-zऀ-ॿ]+ ?\d+/g, ''))) tags.push('digits');
  return { said, tags };
}

export function generate(seed: number, n: number): ExamCase[] {
  const r = rng(seed);
  const total = RECIPES.reduce((a, x) => a + x.weight, 0) + PAIR_WEIGHT;
  const out: ExamCase[] = [];
  const seen = new Set<string>();
  const add = (klass: string, b: Built, h: How) => {
    const m = mess(b, h);
    const key = `${(b.before ?? []).join('|')}>${m.said}`;
    if (seen.has(key)) return false;
    seen.add(key);
    out.push({ id: `x${seed}-${String(out.length + 1).padStart(4, '0')}`, lang: h.reg === 'en' || (h.reg === 'ro' && h.r() < 0.5) ? 'en' : 'hi', said: m.said, expect: b.expect, why: klass, klass, mess: m.tags, ...(b.before ? { before: b.before } : {}), ...(b.proposalOk ? { proposalOk: true } : {}), source: 'recipe' });
    return true;
  };
  for (const rec of RECIPES) {
    const want = Math.round((n * rec.weight) / total);
    // A kind with only a few natural phrasings gives fewer lines than asked, never repeats.
    for (let got = 0, tries = 0; got < want && tries < want * 8; tries++) { const h = how(r); if (add(rec.klass, rec.build(h), h)) got++; }
  }
  const pairable = RECIPES.filter((x) => PAIRABLE.has(x.klass));
  for (let got = 0, tries = 0, want = Math.round((n * PAIR_WEIGHT) / total); got < want && tries < want * 8; tries++) {
    const h = { ...how(r), damage: false, correct: false };
    const a = pick(r, pairable);
    const b = pick(r, pairable);
    if (a.klass === b.klass) continue;
    const [x, y] = [a.build(h), b.build(h)];
    // A sale with no verb of its own takes the other half's verb ("डोलो 5 पत्ते और टेल्मा 10 पत्ते ऑर्डर में डालो" orders
    // both), so a sale half must say "give" or "bill" for its label to be beyond argument.
    const says = (z: Built) => !(typeof z.expect === 'object' && !Array.isArray(z.expect) && z.expect.type === 'bill.add') || /दे |दो|देना|बिल|लगा|de do|dena|bill|give|add |laga/i.test(z.said);
    if (!says(x) || !says(y)) continue;
    if (x.expect === 'no_action' || y.expect === 'no_action' || Array.isArray(x.expect) || Array.isArray(y.expect)) continue;
    const said = `${x.said}${[' और ', ' aur ', ' and '][h.reg === 'hi' ? 0 : h.reg === 'ro' ? 1 : 2]}${y.said}`;
    if (add('two requests in one line', { said, expect: [x.expect, y.expect], tags: ['two requests'] }, h)) got++;
  }
  return out;
}
