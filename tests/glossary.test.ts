// One word per thing, one case style, and no browser translation (spec Part D). The glossary is docs/glossary.md.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

const files = (dir: string, ext: RegExp): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const p = `${dir}/${e.name}`; return e.isDirectory() ? files(p, ext) : ext.test(p) ? [p] : []; });
// What a person sees: the strings, the screens, the replies and the activity log. Not the parser's word lists.
const VISIBLE = [...files('src/ui', /\.tsx?$/), 'src/i18n/strings.ts', 'src/voice/conversation.ts', 'src/store/store.ts'];
const code = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

describe('no browser translation', () => {
  it('the page says it must not be translated (Chrome turned उधार into "Loan" and "Borrow")', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toMatch(/<html[^>]*translate="no"/);
    expect(html).toMatch(/<meta name="google" content="notranslate"/);
  });
});

describe('one word per thing', () => {
  it.each([
    ['Credit (उधार)', /\b(loan|loans|borrow|borrowed|borrowings)\b/i],
    ['Order book', /\bpurchase orders?\b/i],
    ['Supplier', /['`"][^'`"]*\b(distributors?|vendors?)\b/i],
  ])('%s is never called by another name', (_term, other) => {
    const bad = VISIBLE.flatMap((f) => code(f).split('\n').filter((l) => other.test(l)).map((l) => `${f}: ${l.trim().slice(0, 120)}`));
    expect(bad).toEqual([]);
  });
  it('DawaDaar speaks as a man in Hindi (the voice is male)', () => {
    const female = /(चलाती|संभालती|करती|सकती|देती|बताती|रखती|रही) हूँ|दवादार \S+ रही है|नहीं करती[:\s।,]|(ूँ|ऊँ)गी[।?!,\s'"]|दुकान की सहायक/;
    const bad = VISIBLE.flatMap((f) => code(f).split('\n').filter((l) => female.test(l)).map((l) => `${f}: ${l.trim().slice(0, 120)}`));
    expect(bad).toEqual([]);
  });
});

describe('English says Credit for उधार', () => {
  it('no English half of a Hindi/English pair says "udhaar"', () => {
    const pair = /(['"`])((?:\\.|(?!\1).)*?)\1\s*,\s*(['"`])((?:\\.|(?!\3).)*?)\3/gs;
    const bad: string[] = [];
    for (const f of VISIBLE) for (const m of code(f).matchAll(pair)) if (/[ऀ-ॿ]/.test(m[2]) && !/[ऀ-ॿ]/.test(m[4]) && /\budhaar\b/i.test(m[4])) bad.push(`${f}: ${m[4].slice(0, 80)}`);
    expect(bad).toEqual([]);
  });
});

describe('sentence case in English labels', () => {
  // Names that keep their capitals.
  const PROPER = new Set(['DawaDaar', 'UPI', 'WhatsApp', 'Hindi', 'English', 'OK', 'MRP', 'GST', 'AI', 'Credit', 'Space', 'Dolo', 'Crocin', 'Help', 'Stock', 'New', 'Esc', 'I', 'ID', 'PIN', 'SMS', 'Settings']);
  it('short English labels in strings.ts capitalise only the first word and names', () => {
    const src = readFileSync('src/i18n/strings.ts', 'utf8');
    const bad: string[] = [];
    for (const m of src.matchAll(/(\w+): \['[^']*', '([^']+)'\]/g)) {
      const en = m[2];
      if (en.split(/\s+/).length > 4) continue;
      // Each phrase ("Saved · Undo", "Done? Tap") starts with a capital; the words after its first stay small.
      const loud = en.split(/[.?!·:]\s*/).flatMap((p) => p.trim().split(/\s+/).slice(1)).filter((w) => /^[A-Z][a-z]/.test(w) && !PROPER.has(w.replace(/[^A-Za-z]/g, '')));
      if (loud.length) bad.push(`${m[1]}: ${en}`);
    }
    expect(bad).toEqual([]);
  });
});
