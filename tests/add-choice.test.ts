// "Add <medicine> <quantity>" says neither bill nor order book: it is asked, with the quantity kept, and a new bill
// asks whose name it is in.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
const say = (t: string) => conv.handleAsync(t);
const labels = (r: { buttons: { label: string }[] }) => r.buttons.map((b) => b.label);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('en');
});

const electral = () => store.getState().meds.find((m) => m.name === 'Electral Powder')!;
const openOrder = (id: string) => store.getState().orders.find((o) => o.medicineId === id && o.status === 'open');

describe('add without saying where', () => {
  it('"Add Electral Powder quantity 50" asks bill, order book or both, keeping 50', async () => {
    const r = await say('Add Electral Powder quantity 50.');
    expect(r.text).toContain('50');
    expect(r.text).toContain('bill, the order book, or both');
    expect(labels(r)).toEqual(['Bill', 'Order book', 'Both', 'Cancel']);
    expect(store.getState().openBill.length).toBe(0);
  });

  it('"bill" then asks whose name, and the bill is made in that name with 50', async () => {
    await say('Add Electral Powder quantity 50.');
    const q = await say('bill');
    expect(q.text).toContain('Whose name');
    expect(labels(q)[0]).toBe('No name');
    const r = await say('Ramesh Verma');
    // The demo shop has 7 tubes: it offers those.
    expect(r.text).toContain('Only 7 tubes of Electral Powder left');
    await say('yes');
    const s = store.getState();
    expect(s.openBill[0].medicineId).toBe(electral().id);
    expect(s.billFor).toContain('रमेश');
  });

  it('"both to the order book and the bill" puts 50 in the order book and then asks for the bill\'s name', async () => {
    await say('I want to add 50 units of Electral Powder');
    const q = await say('Both to the order book and the bill.');
    expect(q.text).toContain('Whose name');
    expect(openOrder(electral().id)?.qty).toBe(50);
    const r = await say('no name');
    expect(r.text).toContain('Only 7 tubes of Electral Powder left');
    await say('yes');
    expect(store.getState().openBill.length).toBe(1);
    expect(store.getState().billFor).toBeNull();
  });

  it('"add 2 dolo" then "order book" puts 2 strips in the order book', async () => {
    await say('add 2 dolo');
    await say('order book');
    const dolo = store.getState().meds.find((m) => m.name === 'Dolo 650')!;
    expect(openOrder(dolo.id)?.qty).toBe(2);
    expect(store.getState().openBill.length).toBe(0);
  });

  it('a sale line still goes straight to the bill', async () => {
    store.setLang('hi');
    const r = await say('दो पत्ते डोलो दे दो');
    expect(r.text).toContain('बिल में जोड़ा');
  });
});

describe('add with a quantity while the medicine\'s options wait', () => {
  it('"I said I want to add 50 units of that" asks bill or order book with 50, not one unit on the bill', async () => {
    await say('Electral Powder');
    const r = await say('I said I want to add 50 units of that.');
    expect(r.text).toContain('50');
    expect(r.text).toContain('bill, the order book, or both');
    expect(store.getState().openBill.length).toBe(0);
  });
});

it('"Add Dolo 5 items and Pantocid 10" asks once for both medicines, quantities kept', async () => {
  const r = await say('Add Dolo 5 items and Pantocid 40 10');
  expect(r.text).toMatch(/Dolo 650 5 strips and Pantocid 40 10 strips: add to the bill, the order book, or both\?/);
});

it('"रमेश वर्मा के नाम दो पत्ते डोलो" is Ramesh Verma\'s bill, so "उधार में" needs no name', async () => {
  store.setLang('hi');
  await say('रमेश वर्मा के नाम दो पत्ते डोलो');
  const r = await say('उधार में');
  expect(r.text).toContain('रमेश वर्मा के खाते में');
});

it('a bill in a customer\'s name says whose bill it is, in the reply and on its card', async () => {
  await say('Add Electral Powder quantity 5');
  await say('bill');
  const r = await say('Ramesh Verma');
  expect(r.text).toMatch(/^Added to रमेश वर्मा's bill: Electral Powder 5 tubes/);
  expect(r.card).toMatchObject({ kind: 'bill', for: 'रमेश वर्मा' });
});
