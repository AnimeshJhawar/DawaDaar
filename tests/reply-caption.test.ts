// Under a reply in the chat: only 👍 / 👎. How the line was read (rules, AI, catalogue) is kept for the usage log and
// the settings table, and is not shown to the person at the counter.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReadBy } from '../src/ui/Assistant';
import { VIA_TEXT, type Via } from '../src/voice/say';

describe('under a reply in the chat', () => {
  for (const lang of ['hi', 'en'] as const) {
    it(`shows no "how it was read" line (${lang})`, () => {
      for (const via of Object.keys(VIA_TEXT) as Via[]) {
        const html = renderToStaticMarkup(createElement(ReadBy, { via, id: 't1', lang }));
        expect(html).not.toContain(VIA_TEXT[via][lang]);
      }
    });
  }
  it('keeps the two thumbs', () => {
    const html = renderToStaticMarkup(createElement(ReadBy, { via: 'reader', id: 't1', lang: 'en' }));
    expect(html).toContain('aria-label="Read right"');
    expect(html).toContain('aria-label="Read wrong"');
  });
});
