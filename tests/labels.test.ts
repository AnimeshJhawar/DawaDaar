// Every icon has a name (founder, 29 Nov: "Every icon should have a small description or at least the name"): a
// button or link that shows an icon also shows text, or at least carries a tooltip (title) and an accessible name.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const p = `${dir}/${e.name}`; return e.isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : []; });
const ICON = /<([A-Z][A-Za-z0-9]+) [^>]*size=\{/;

/** Each <button>...</button> or <a ...>...</a> block that contains a lucide icon. */
function iconControls(src: string): string[] {
  const out: string[] = [];
  for (const tag of ['button', 'a']) {
    const re = new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, 'g');
    for (const m of src.matchAll(re)) if (ICON.test(m[0])) out.push(m[0]);
  }
  return out;
}
/** Where a JSX tag's opening part ends ("=>" inside {...} is not its end). */
function openEnd(block: string, from = 0): number {
  let depth = 0;
  for (let i = from; i < block.length; i++) {
    const c = block[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i + 1;
  }
  return block.length;
}
/** Text a sighted person sees: words outside tags, or a {t(...)}/{L(...)}/{label} expression. */
function hasVisibleText(block: string): boolean {
  let inner = block.slice(openEnd(block)).replace(/<\/[a-z]+>$/, '');
  // Drop every inner tag (icons, spans' own attributes), keeping the text and {expressions} between them.
  for (let at = inner.indexOf('<'); at >= 0; at = inner.indexOf('<')) inner = inner.slice(0, at) + ' ' + inner.slice(openEnd(inner, at));
  const noTags = inner;
  return /[A-Za-zऀ-ॿ]{2,}/.test(noTags.replace(/\{[^}]*\}/g, '')) || /\{[^}]*(\bt\(|\bL\(|label|lang ===|\bchip\b|\bname\b|\.title\b)/.test(noTags);
}

describe('no icon-only controls', () => {
  it('every icon button or link shows a name, or has a tooltip and an accessible name', () => {
    const bad: string[] = [];
    for (const f of files('src/ui')) {
      for (const block of iconControls(readFileSync(f, 'utf8'))) {
        const open = block.slice(0, openEnd(block));
        const tooltip = /\btitle=/.test(open) && /aria-label=/.test(open);
        if (!hasVisibleText(block) && !tooltip) bad.push(`${f}: ${open.slice(0, 110)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
