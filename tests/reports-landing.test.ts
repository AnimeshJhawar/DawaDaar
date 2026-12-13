import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Insights from '../src/ui/screens/Insights';

describe('Reports landing view', () => {
  it('opens on the day calendar in place of the sales bar chart', () => {
    const html = renderToStaticMarkup(createElement(Insights));
    expect(html).toContain('<section class="rounded-2xl border border-line bg-card p-3" aria-label="Pick a day">');
    expect(html).not.toContain('Sales by day');
    expect(html).not.toContain('Sales by hour');
    // The rest of the report is still there under it.
    expect(html).toContain('How people paid');
    expect(html).toContain('Top sellers');
  });
});
