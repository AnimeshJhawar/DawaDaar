// Voice with the medicine catalogue: a real medicine the shop does not stock, and a strength that does not exist.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogueHit, Shard } from '../src/domain/catalogue';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Cat = typeof import('../src/domain/catalogue');
let store: Store;
let conv: Conv;
let cat: Cat;
const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
const makers = JSON.parse(readFileSync('public/catalogue/makers.json', 'utf8')) as string[];
const find = async (text: string): Promise<CatalogueHit | null> => cat.findInCatalogue((await import('../src/domain/match')).normalize(text).split(' '), get, makers);
const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  cat = await import('../src/domain/catalogue');
  await store.init();
  store.startEmpty();
  store.setLang('hi');
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 15, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  store.stockIn({ medicineId: dolo.id, qtyBase: 150, batchNo: 'D1', expiry: month(9), mrp: 30, supplierId: null });
  const pan = store.addMedicine({ name: 'Pantocid 40', nameHi: 'पैंटोसिड 40', salt: 'pantoprazole 40mg', unit: 'strip', packSize: 15, mrp: 180, reorderLevel: 5, defaultSupplierId: null });
  store.stockIn({ medicineId: pan.id, qtyBase: 150, batchNo: 'P1', expiry: month(9), mrp: 180, supplierId: null });
});

describe('a real medicine the shop does not stock', () => {
  it('"augmentin 625 hai kya" says it is not on the list and offers to add it and note the miss', async () => {
    const r = await conv.handleAsync('augmentin 625 hai kya', undefined, find);
    expect(r.text).toContain('Augmentin 625 Duo');
    expect(r.text).toContain('लिस्ट में नहीं है');
    expect(r.buttons.length).toBe(2);
  });
  it('yes adds one medicine with the catalogue details, notes one miss, and offers the order', async () => {
    await conv.handleAsync('augmentin 625 hai kya', undefined, find);
    const r = conv.handle('हाँ');
    const s = store.getState();
    const m = s.meds.find((x) => x.name === 'Augmentin 625 Duo');
    expect(m).toMatchObject({ unit: 'strip', packSize: 10, mrp: 223.42 });
    expect(m!.salt).toMatch(/Amoxycillin/);
    expect(s.demand.filter((d) => d.medicineId === m!.id)).toHaveLength(1);
    expect(r.text).toContain('ऑर्डर');
    expect(r.buttons.length).toBe(2);
    conv.handle('हाँ'); // the order asks how many
    conv.handle('दस पत्ते');
    expect(store.getState().orders.find((o) => o.medicineId === m!.id)?.qty).toBe(10);
  });
  it('asking again does not add it twice', async () => {
    await conv.handleAsync('augmentin 625 hai kya', undefined, find);
    conv.handle('हाँ'); conv.handle('नहीं');
    // Now it is on the list (no stock): the rules know it, so the catalogue is not needed.
    await conv.handleAsync('augmentin 625 hai kya', undefined, find);
    expect(store.getState().meds.filter((x) => x.name === 'Augmentin 625 Duo')).toHaveLength(1);
  });
  it('no adds nothing', async () => {
    await conv.handleAsync('augmentin 625 hai kya', undefined, find);
    conv.handle('नहीं');
    expect(store.getState().meds.some((x) => x.name.startsWith('Augmentin'))).toBe(false);
    expect(store.getState().demand).toEqual([]);
  });
  it('a brand said without a strength offers its products as buttons', async () => {
    const r = await conv.handleAsync('ऑगमेंटिन है क्या', undefined, find);
    expect(r.text).toContain('Augmentin');
    expect(r.buttons.length).toBeGreaterThanOrEqual(2);
    expect(r.buttons.some((b) => b.label.includes('Augmentin 625 Duo'))).toBe(true);
    expect(new Set(r.buttons.map((b) => b.label)).size).toBe(r.buttons.length);
  });
  it('the AI is not asked when the catalogue knows the medicine', async () => {
    const ask = vi.fn(async () => ({ kind: 'unsure' as const }));
    await conv.handleAsync('augmentin 625 hai kya', ask, find);
    expect(ask).not.toHaveBeenCalled();
  });
  it('when the catalogue cannot load, the AI is asked as before', async () => {
    const ask = vi.fn(async () => ({ kind: 'not_shop' as const }));
    const r = await conv.handleAsync('augmentin 625 hai kya', ask, async () => null);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(r.text).toContain('दुकान का काम नहीं');
  });
});

describe('a stocked brand at a strength that does not exist', () => {
  it('"पैंटोसिड 50" says it does not come in 50, lists the real strengths, and offers the 40', async () => {
    const r = await conv.handleAsync('पैंटोसिड 50', undefined, find);
    expect(r.text).toContain('आती ही नहीं');
    expect(r.text).toContain('20, 40, 80');
    expect(r.text).toContain('पैंटोसिड 40');
  });
});

describe('catalogue edge cases', () => {
  it('a real variant the shop does not stock is not called non-existent ("montair fx" with Montair 10 stocked)', async () => {
    store.addMedicine({ name: 'Montair 10', nameHi: 'मोंटेयर 10', salt: 'montelukast 10mg', unit: 'strip', packSize: 15, mrp: 250, reorderLevel: 5, defaultSupplierId: null });
    const r = await conv.handleAsync('montair fx hai kya', undefined, find);
    expect(r.text).not.toContain('आती ही नहीं');
  });
  it('a medicine already on the list under another spelling is not added again', async () => {
    const m = store.addMedicine({ name: 'Meftal Spas', nameHi: 'मेफ्टाल स्पास', salt: 'mefenamic acid + dicyclomine', unit: 'strip', packSize: 10, mrp: 50, reorderLevel: 5, defaultSupplierId: null });
    store.stockIn({ medicineId: m.id, qtyBase: 100, batchNo: 'M1', expiry: month(9), mrp: 50, supplierId: null });
    const r = await conv.handleAsync('meftalspas hai kya', undefined, find);
    expect(r.text).not.toContain('लिस्ट में नहीं है');
    conv.handle('हाँ');
    expect(store.getState().meds.filter((x) => x.name.toLowerCase().replace(/[^a-z]/g, '') === 'meftalspas')).toHaveLength(1);
  });
});

describe('the Hindi name of a medicine added by voice', () => {
  it('keeps every brand word heard and the product\'s extra words ("मेफ्टाल स्पास", "ऑगमेंटिन 625 Duo")', async () => {
    await conv.handleAsync('मेफ्टाल स्पास है क्या', undefined, find);
    conv.handle('हाँ');
    expect(store.getState().meds.find((x) => x.name === 'Meftal-Spas')?.nameHi).toBe('मेफ्टाल स्पास');
    conv.handle('नहीं'); // no order
    await conv.handleAsync('ऑगमेंटिन 625 है क्या', undefined, find);
    conv.handle('हाँ');
    expect(store.getState().meds.find((x) => x.name === 'Augmentin 625 Duo')?.nameHi).toBe('ऑगमेंटिन 625 Duo');
  });
});
