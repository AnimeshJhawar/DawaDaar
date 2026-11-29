// A spoken name must not land on a different person who shares one word of it (voice stress test, 29 Nov).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { matchName } from '../src/domain/match';
import { demoState } from '../src/data/seed';

const customers = demoState(new Date()).customers;
const who = (spoken: string) => customers.find((c) => c.id === matchName(spoken, customers)?.id)?.name ?? null;

describe('matching a spoken name to a customer', () => {
  it.each([['राहुल शर्मा'], ['रमेश गुप्ता'], ['Rahul Verma'], ['सुनीता शर्मा']])('"%s" is nobody in the shop', (spoken) => {
    expect(who(spoken)).toBeNull();
  });
  it.each([['शर्मा जी', 'शर्मा जी'], ['शर्मा', 'शर्मा जी'], ['sharma ji', 'शर्मा जी'], ['रमेश', 'रमेश वर्मा'], ['रमेश वर्मा', 'रमेश वर्मा'], ['सुनीता', 'सुनीता दीदी'], ['गुप्ता जी', 'गुप्ता जी']])('"%s" is %s', (spoken, name) => {
    expect(who(spoken)).toBe(name);
  });
});

describe('credit to a new person', () => {
  type Store = typeof import('../src/store/store');
  type Conv = typeof import('../src/voice/conversation');
  let store: Store;
  let conv: Conv;
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
    store.setLang('hi');
  });
  it('"राहुल शर्मा को तीन सौ उधार" asks to add Rahul Sharma, and never touches Sharma ji', () => {
    const sharma = store.getState().customers.find((c) => c.name === 'शर्मा जी')!;
    const before = store.getState().ledger.filter((l) => l.customerId === sharma.id).length;
    const r = conv.handle('राहुल शर्मा को तीन सौ उधार');
    expect(r.text).toContain('राहुल शर्मा');
    expect(r.text).not.toContain('शर्मा जी');
    conv.handle('हाँ');
    conv.handle('हाँ');
    expect(store.getState().ledger.filter((l) => l.customerId === sharma.id)).toHaveLength(before);
  });
});
