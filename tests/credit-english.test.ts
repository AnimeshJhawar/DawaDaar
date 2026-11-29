// Credit said in plain English or mixed: who owes, which way the money moved, and never a sentence taken as a name.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let intents: typeof import('../src/domain/intents');
const read = (t: string) => { const s = store.getState(); return intents.interpret(t, { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers }); };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  intents = await import('../src/domain/intents');
  await store.init();
});

describe('credit in English and Hinglish', () => {
  it.each([
    ['Sunita has to pay 500', 'udhaar.give', 'sunita', 500],
    ['Sunita Didi has also amount due of 500.', 'udhaar.give', 'sunita', 500],
    ['add 200 udhaar for Ramesh', 'udhaar.give', 'ramesh', 200],
    ['account me 500 likh do Sunita ke', 'udhaar.give', 'sunita', 500],
    ["write 500 in Sunita's account", 'udhaar.give', 'sunita', 500],
    ['Ramesh paid 300', 'udhaar.pay', 'ramesh', 300],
  ])('"%s" is %s', async (line, type, who, amount) => {
    const i = read(line) as { type: string; customerName?: string; amount?: number };
    expect(i.type).toBe(type);
    const { matchName } = await import('../src/domain/match');
    const s = store.getState();
    const want = s.customers.find((c) => c.name.startsWith(who === 'sunita' ? 'सुनीता' : 'रमेश'))!;
    expect(matchName(i.customerName ?? '', s.customers)?.id).toBe(want.id);
    expect(i.amount).toBe(amount);
  });

  it('a whole sentence is never a new customer\'s name', () => {
    const i = read('account me 500 likh do Sunita ke') as { customerName?: string };
    expect((i.customerName ?? '').split(' ').length).toBeLessThanOrEqual(2);
  });
});
