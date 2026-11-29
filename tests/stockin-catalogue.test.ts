// Day-one setup by voice: stock of a medicine the shop has never listed ("Meftal Spas के 10 पत्ते आए") is found in the
// medicine catalogue, added to the list and taken into stock in the same conversation: no form, no typing.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogueHit, Product } from '../src/domain/catalogue';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store; let conv: Conv;
const meftal: Product = { label: 'Meftal-Spas', form: 'tablet', unit: 'strip', packSize: 10, salt: 'Dicyclomine (10mg) + Mefenamic Acid (250mg)', mrp: 45, maker: 'Blue Cross' };
const meftalForte: Product = { ...meftal, label: 'Meftal-Forte', salt: 'Mefenamic Acid (500mg) + Paracetamol (325mg)', mrp: 60 };
const one = async (): Promise<CatalogueHit | null> => ({ brand: 'meftal', products: [meftal], picked: meftal, said: 'Meftal Spas' });
const two = async (): Promise<CatalogueHit | null> => ({ brand: 'meftal', products: [meftal, meftalForte], picked: null, said: 'Meftal' });

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});
const ask = async () => ({ kind: 'none' as const });

describe('stock of a medicine not on the list comes in by voice', () => {
  it('finds it in the catalogue, adds it on yes, then takes the stock', async () => {
    const r = await conv.handleAsync('Meftal Spas के 10 पत्ते आए', ask, one);
    expect(r.text).toBe('Meftal-Spas (Dicyclomine (10mg) + Mefenamic Acid (250mg), 10 का पत्ता, ₹45) दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर स्टॉक में लूँ?');
    expect(conv.handle('हाँ').text).toBe('किस सप्लायर से आया?');
    expect(conv.handle('लक्ष्मी ट्रेडर्स').text).toMatch(/^एक्सपायरी कब/);
    expect(conv.handle('मार्च 2028').text).toMatch(/^Meftal-Spas, 10 पत्ते, एक्सपायरी 03\/2028, MRP ₹45/);
    const done = conv.handle('हाँ');
    expect(done.text).toBe('स्टॉक में जोड़ा। अब 10 पत्ते।');
    const m = store.getState().meds.find((x) => x.name === 'Meftal-Spas')!;
    expect(store.getState().batches.filter((b) => b.medicineId === m.id).reduce((a, b) => a + b.qty, 0)).toBe(100);
  });

  it('no: nothing is added', async () => {
    await conv.handleAsync('Meftal Spas के 10 पत्ते आए', ask, one);
    conv.handle('नहीं');
    expect(store.getState().meds.some((x) => x.name === 'Meftal-Spas')).toBe(false);
  });

  it('several products: asks which, and the choice carries on to the stock', async () => {
    const r = await conv.handleAsync('Meftal के 10 पत्ते आए', ask, two);
    expect(r.buttons.map((b) => b.label)).toEqual(['Meftal-Spas', 'Meftal-Forte']);
    expect(conv.tapPress(r.buttons[1].intent).text).toMatch(/^Meftal-Forte \(Mefenamic/);
    expect(conv.handle('हाँ').text).toBe('किस सप्लायर से आया?');
  });

  it('English too', async () => {
    store.setLang('en');
    const r = await conv.handleAsync('10 strips of Meftal Spas came in', ask, one);
    expect(r.text).toBe('Meftal-Spas (Dicyclomine (10mg) + Mefenamic Acid (250mg), 10 per strip, ₹45) is not on the shop\'s list. Add it and take the stock?');
  });

  it.each([
    ['Meftal Spas ke 10 patte aaye'], ['Meftal Spas के 10 पत्ते आए'], ['10 strips of Meftal Spas came in'],
  ])('the name heard in "%s" is just the medicine', async (line) => {
    const { interpret } = await import('../src/domain/intents');
    const s = store.getState();
    const i = interpret(line, { meds: s.meds, customers: s.customers, suppliers: s.suppliers } as never);
    expect(i.type === 'stockin' && i.spokenName).toBe('meftal spas');
  });
});
