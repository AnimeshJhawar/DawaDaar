import { describe, expect, it } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';
import { HOME_EXAMPLES } from '../src/ui/examples';

const s = demoState(new Date());
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };

describe('every example on Home does what it shows, in both languages', () => {
  for (const e of HOME_EXAMPLES) {
    for (const lang of ['hi', 'en'] as const) {
      it(`${e[lang]} -> ${e.does}`, () => expect(interpret(e[lang], ctx).type).toBe(e.does));
    }
  }
  it('selling and stock coming in are both shown', () => {
    expect(HOME_EXAMPLES.map((e) => e.does)).toEqual(expect.arrayContaining(['bill.add', 'stockin']));
  });
});
