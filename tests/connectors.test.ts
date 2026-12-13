// "Where your stock lives": what is live today, and what only the pilot will bring.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { connectors } from '../src/domain/connectors';
import More from '../src/ui/screens/More';

describe('connectors registry', () => {
  it('lists the own book, the server feed and WhatsApp as live, and billing software only in the pilot', () => {
    expect(connectors(true).map((c) => [c.id, c.status, !!c.selected])).toEqual([
      ['book', 'live', true],
      ['server', 'live', false],
      ['whatsapp', 'live', false],
      ['erp', 'pilot', false],
    ]);
  });

  it('the server feed follows the backup switch', () => {
    expect(connectors(false).find((c) => c.id === 'server')?.status).toBe('off');
    expect(connectors(false).filter((c) => c.id !== 'server').map((c) => c.status)).toEqual(['live', 'live', 'pilot']);
  });

  it('names the billing software without claiming a connection, in both languages, with no em dash', () => {
    const erp = connectors(true).find((c) => c.id === 'erp')!;
    for (const name of ['Marg', 'eVitalRx', 'Tally', 'Vyapar']) {
      expect(erp.name.en).toContain(name);
      expect(erp.name.hi).toContain(name);
    }
    expect(erp.flows.en).toBe('Coming in the pilot. Nothing is connected yet.');
    const all = connectors(true).flatMap((c) => [c.name.hi, c.name.en, c.flows.hi, c.flows.en]);
    expect(all.every((x) => x.length > 0 && !x.includes('—'))).toBe(true);
  });
});

describe('Settings', () => {
  it('shows where the stock lives, with the billing software in the pilot', () => {
    const html = renderToStaticMarkup(createElement(More));
    expect(html).toContain('Where your stock lives');
    expect(html).toContain('In the pilot');
    expect(html).toContain('Connect your billing software: Marg, eVitalRx, Tally, Vyapar');
  });
});
