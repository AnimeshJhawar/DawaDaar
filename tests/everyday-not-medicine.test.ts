// Lines from real use that are not about a medicine, though a word sounds like one of 1.3 lakh catalogue brands.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findInCatalogue, type Shard } from '../src/domain/catalogue';
import { normalize } from '../src/domain/match';

const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
const people = new Set(['सुनीता', 'दीदी', 'रमेश', 'वर्मा']);
const find = (t: string) => findInCatalogue(normalize(t).split(' '), get, [], people);

describe('never a medicine', () => {
  it.each([
    'Sunita Didi has also amount due of 500.', 'due amount 500', 'how much amount is pending from Sunita', 'amount 500 pending hai Sunita ka',
    'close the shop at 9', 'the rent is 5000', '5 minute ruko', 'I will come after 10 minutes', 'the delivery boy will come at 5',
  ])('"%s"', (line) => expect(find(line)?.brand ?? null).toBeNull());
});

describe('still a medicine', () => {
  it.each([['augmentin 625 hai kya', 'augmentin'], ['meftal spas ke 10 patte aaye', 'meftalspas'], ['calpol 500 hai kya', 'calpol']])('"%s"', (line, brand) => {
    expect(find(line)?.brand).toBe(brand);
  });
});

describe('questions about a medicine on the list', () => {
  let store: typeof import('../src/store/store');
  let conv: typeof import('../src/voice/conversation');
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
    store.setLang('en');
  });
  it('"mrp of dolo" says the MRP', async () => expect((await conv.handleAsync('mrp of dolo')).text).toMatch(/Dolo 650: MRP ₹\d+, a strip/));
  it('"expiry date of dolo" says the stock and earliest expiry', async () => expect((await conv.handleAsync('expiry date of dolo')).text).toMatch(/earliest expiry/));
  it('"Sunita Didi has also amount due of 500" is credit for Sunita Didi', async () => expect((await conv.handleAsync('Sunita Didi has also amount due of 500.')).text).toMatch(/₹500.*credit/));
});
