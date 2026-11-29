// Everything shown as a button can be chosen by voice, and shop records (customers, suppliers, medicines) can be
// created by voice, each after a read-back and a yes.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogueHit, Shard } from '../src/domain/catalogue';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
let find: (text: string, named?: boolean) => Promise<CatalogueHit | null>;
const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  const cat = await import('../src/domain/catalogue');
  const { normalize } = await import('../src/domain/match');
  find = async (text: string, named?: boolean) => cat.findInCatalogue(normalize(text).split(' '), get, [], new Set(), named);
  await store.init();
  store.startEmpty();
  store.setLang('hi');
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 15, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  store.stockIn({ medicineId: dolo.id, qtyBase: 150, batchNo: 'D1', expiry: month(9), mrp: 30, supplierId: null });
});
const say = (text: string) => conv.handleAsync(text, undefined, find);

describe('choosing a shown option by voice', () => {
  it('"दूसरा वाला" picks the second variant', async () => {
    const r = await say('meftal hai kya');
    const second = r.buttons[1].label;
    const r2 = await say('दूसरा वाला');
    expect(r2.text).toContain(second);
    expect(r2.text).toContain('लिस्ट में जोड़कर मिस नोट करूँ?');
  });
  it('"पहला option", "third one" and "आखिरी" pick by position', async () => {
    let r = await say('meftal hai kya');
    expect((await say('पहला option')).text).toContain(r.buttons[0].label);
    conv.handle('नहीं');
    r = await say('meftal hai kya');
    expect((await say('the third one')).text).toContain(r.buttons[2].label);
    conv.handle('नहीं');
    r = await say('meftal hai kya');
    expect((await say('आखिरी वाला')).text).toContain(r.buttons[r.buttons.length - 1].label);
  });
  it('"Meftal TX वाला" picks by name', async () => {
    await say('meftal hai kya');
    expect((await say('meftal tx वाला')).text).toContain('Meftal TX');
  });
  it('a new command instead of a choice runs as a new command', async () => {
    await say('meftal hai kya');
    await say('दो पत्ते डोलो');
    expect(store.getState().openBill.map((l) => l.qty)).toEqual([30]);
  });
  it('"दो पत्ते डोलो" is not read as "option 2"', async () => {
    const r = await say('meftal hai kya');
    const r2 = await say('दो पत्ते डोलो');
    expect(r2.text).not.toContain(r.buttons[1].label);
  });
  it('a tap on an option still works', async () => {
    const r = await say('meftal hai kya');
    const r2 = conv.tapPress(r.buttons[0].intent);
    expect(r2.text).toContain(r.buttons[0].label);
  });
  it('the second-miss buttons can be chosen by voice', async () => {
    await say('ज़ज़ब्ब');
    const r = await say('क्ष्ज्ञ');
    expect(r.buttons.length).toBeGreaterThan(0);
    const r2 = await say('पहला');
    expect(r2.nav ?? r2.text).toBeTruthy();
    expect(r2.text).not.toContain('समझ नहीं आया');
  });
});

describe('creating shop records by voice', () => {
  it('"नया ग्राहक जोड़ो राहुल शर्मा" reads back, and adds on yes', async () => {
    const r = await say('नया ग्राहक जोड़ो राहुल शर्मा');
    expect(r.text).toContain('राहुल शर्मा');
    expect(r.text).toContain('जोड़ दूं?');
    expect(store.getState().customers).toHaveLength(0);
    conv.handle('हाँ');
    expect(store.getState().customers.map((c) => c.name)).toEqual(['राहुल शर्मा']);
  });
  it('"add new customer" asks for the name first', async () => {
    store.setLang('en');
    const r = await say('add new customer');
    expect(r.text.toLowerCase()).toContain('name');
    const r2 = await say('Rahul Sharma');
    expect(r2.text).toContain('Rahul Sharma');
    conv.handle('yes');
    expect(store.getState().customers.map((c) => c.name)).toEqual(['Rahul Sharma']);
  });
  it('an existing customer is not added twice', async () => {
    store.addCustomer('राहुल शर्मा');
    const r = await say('नया ग्राहक जोड़ो राहुल शर्मा');
    expect(r.text).toContain('पहले से');
    expect(store.getState().customers).toHaveLength(1);
  });
  it('"नया सप्लायर जोड़ो मेडप्लस डिस्ट्रीब्यूटर्स" adds a supplier on yes', async () => {
    await say('नया सप्लायर जोड़ो मेडप्लस डिस्ट्रीब्यूटर्स');
    conv.handle('हाँ');
    expect(store.getState().suppliers.map((x) => x.name)).toEqual(['मेडप्लस डिस्ट्रीब्यूटर्स']);
  });
  it('"नई दवा जोड़ो meftal spas" finds the real medicine and adds it on yes, with no stock and no missed sale', async () => {
    const r = await say('नई दवा जोड़ो meftal spas');
    expect(r.text).toContain('Meftal-Spas');
    conv.handle('हाँ');
    const m = store.getState().meds.find((x) => x.name === 'Meftal-Spas');
    expect(m).toMatchObject({ unit: 'strip' });
    expect(store.getState().demand).toEqual([]);
  });
  it('"नई दवा जोड़ो डोलो 650" says it is already on the list', async () => {
    const r = await say('नई दवा जोड़ो डोलो 650');
    expect(r.text).toContain('पहले से');
    expect(store.getState().meds).toHaveLength(1);
  });
  it('an unknown new medicine offers the form, filled with the name', async () => {
    const r = await say('नई दवा जोड़ो ज़ुबिलो प्लस');
    expect(r.text).toContain('नहीं मिला');
    const r2 = conv.handle('हाँ');
    expect(r2.openForm).toMatchObject({ kind: 'medicine' });
  });
});
