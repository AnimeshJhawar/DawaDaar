// The helper (the brand's toon): in the chat and the corner, his apron reads the shop's language.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Helper } from '../src/ui/Helper';

const html = (lang: 'hi' | 'en', face = false) => renderToStaticMarkup(createElement(Helper, { lang, face }));

describe('the helper', () => {
  it('wears "दवादार" in Hindi and "DawaDaar" in English', () => {
    expect(html('hi')).toContain('दवादार');
    expect(html('en')).toContain('DawaDaar');
    expect(html('en')).not.toContain('दवादार');
  });
  it('two on one screen (chat header and a reply) do not share clip ids', () => {
    const two = renderToStaticMarkup(createElement('div', null, createElement(Helper, { lang: 'hi', face: true }), createElement(Helper, { lang: 'hi' })));
    const ids = [...two.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBe(2);
    expect(new Set(ids).size).toBe(2);
  });
  it('is a picture with no text for screen readers to stumble on, unless given a label', () => {
    expect(html('hi')).toContain('aria-hidden="true"');
  });
});
