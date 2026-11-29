// Findings from the review of the "add" question, credit in English and the catalogue's people check.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Shard } from '../src/domain/catalogue';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let intents: typeof import('../src/domain/intents');
const say = (t: string) => conv.handleAsync(t);
const read = (t: string) => { const s = store.getState(); return intents.interpret(t, { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers }) as { type: string; customerName?: string; amount?: number }; };
const dolo = () => store.getState().meds.find((m) => m.name === 'Dolo 650')!;
const order = () => store.getState().orders.find((o) => o.medicineId === dolo().id && o.status === 'open');

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  intents = await import('../src/domain/intents');
  await store.init();
  store.setLang('en');
  const existing = order();
  if (existing) store.removeOrder?.(existing.id);
});

describe('the add question', () => {
  it('tablets said for a strip medicine are never saved as that many strips', async () => {
    await say('add dolo 60 pieces');
    const r = await say('order book');
    expect(order()?.qty ?? null).not.toBe(60);
    expect(r.text).not.toMatch(/Added 60 strips/);
  });
  it('a strength is not a quantity: "add dolo 650" then order book asks how many', async () => {
    await say('add dolo 650');
    const r = await say('order book');
    expect(r.text).toMatch(/how many|already has/i);
  });
  it('Cancel at "whose name" adds nothing', async () => {
    await say('add 2 dolo');
    await say('bill');
    const r = await say('cancel');
    expect(store.getState().openBill.length).toBe(0);
    expect(r.text).not.toMatch(/Added to the bill/);
  });
  it('"no name" at "whose name" adds the items with no name', async () => {
    await say('add 2 dolo');
    await say('bill');
    await say('no name');
    expect(store.getState().openBill.length).toBe(1);
    expect(store.getState().billFor).toBeNull();
  });
  it('"Sunita Didi ke naam" names the bill for the customer सुनीता दीदी', async () => {
    await say('add 2 dolo');
    await say('bill');
    await say('Sunita Didi ke naam');
    expect(store.getState().billFor).toBe('सुनीता दीदी');
  });
  it('"not both, just the bill" is not Both', async () => {
    await say('add 30 dolo');
    await say('not both, just the bill');
    expect(order()?.qty ?? null).not.toBe(30);
  });
  it('"डोलो का जोड़ बताओ" is not the add question', async () => {
    store.setLang('hi');
    const r = await say('डोलो का जोड़ बताओ');
    expect(r.text).not.toMatch(/दोनों में\?/);
  });
});

describe('credit in English', () => {
  it.each(['Ramesh paid 300, 200 pending', 'Gupta ji ne pending 300 de diye'])('"%s" is a payment', (line) => expect(read(line).type).toBe('udhaar.pay'));
  it.each(["Sunita's son has to pay 500", 'Ramesh ke bhai ko 500 dena hai'])('"%s" is not put on the existing customer', async (line) => {
    const i = read(line);
    const { matchName } = await import('../src/domain/match');
    const s = store.getState();
    const known = i.customerName ? matchName(i.customerName, s.customers) : null;
    expect(i.type === 'udhaar.give' && known ? 'existing customer' : 'ok').toBe('ok');
  });
});

describe('the shop\'s people do not hide real medicines', () => {
  const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
  it.each([['Ferium XT hai kya', 'ferium'], ['Alloxim hai kya', 'alloxim']])('"%s"', async (line, brand) => {
    const cat = await import('../src/domain/catalogue');
    const { normalize } = await import('../src/domain/match');
    const people = new Set(['shree', 'pharma', 'distributors', 'lakshmi', 'traders', 'aastha', 'medicos', 'रमेश', 'वर्मा', 'सुनीता', 'दीदी']);
    expect(cat.findInCatalogue(normalize(line).split(' '), get, [], people)?.brand).toBe(brand);
  });
});
