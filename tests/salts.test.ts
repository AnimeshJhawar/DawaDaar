// A salt said at the counter ("paracetamol", "levocetirizine") is answered from the shop's own stock: every salt of a
// medicine is known, a combination is said to be one, a short list is asked, and nothing is billed on a guess.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { composition, saltParts, sameComposition } from '../src/domain/salts';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;

describe('reading a salt line', () => {
  it('reads each salt and its strength', () => {
    expect(saltParts('paracetamol 650mg')).toEqual([{ name: 'paracetamol', key: 'paracetamol', strength: 650 }]);
    expect(saltParts('ibuprofen 400mg paracetamol 325mg').map((p) => [p.key, p.strength])).toEqual([['ibuprofen', 400], ['paracetamol', 325]]);
    expect(saltParts('amoxicillin 500mg clavulanic acid 125mg').map((p) => [p.name, p.strength])).toEqual([['amoxicillin', 500], ['clavulanic acid', 125]]);
    expect(saltParts('paracetamol phenylephrine chlorpheniramine').map((p) => p.key)).toEqual(['paracetamol', 'phenylephrine', 'chlorpheniramine']);
  });
  it('reads the catalogue\'s way of writing them', () => {
    expect(saltParts('Atorvastatin (10mg) + Aspirin (75mg)').map((p) => [p.key, p.strength])).toEqual([['atorvastatin', 10], ['aspirin', 75]]);
  });
  it('keeps a salt of several words as one', () => {
    expect(saltParts('povidone iodine')).toHaveLength(1);
    expect(saltParts('diclofenac gel')).toHaveLength(1);
    expect(saltParts('oral rehydration salts')).toHaveLength(1);
    expect(saltParts('menthol camphor')).toHaveLength(2);
  });
  it('a catalogue salt of two words is one salt, known by the word said at the counter', () => {
    expect(saltParts('Sodium Valproate (500mg)')).toEqual([{ name: 'sodium valproate', key: 'valproate', strength: 500 }]);
    expect(saltParts('Cefpodoxime Proxetil (200mg) + Clavulanic Acid (125mg)').map((p) => [p.key, p.strength])).toEqual([['cefpodoxime', 200], ['clavulanic', 125]]);
    expect(saltParts('Olmesartan Medoxomil (20mg)')).toHaveLength(1);
    expect(saltParts('metoprolol succinate 50mg')).toHaveLength(1);
  });
  it('a syrup strength ("50mg/5ml") and a missing one ("NA") do not make a second salt', () => {
    expect(saltParts('Ofloxacin (50mg/5ml)')).toEqual([{ name: 'ofloxacin', key: 'ofloxacin', strength: 50 }]);
    expect(saltParts('Mometasone (NA)')).toEqual([{ name: 'mometasone', key: 'mometasone', strength: null }]);
  });
  it('says what a combination is made of', () => {
    expect(composition('ibuprofen 400mg paracetamol 325mg')).toBe('ibuprofen 400 + paracetamol 325');
  });
  it('same composition: same salts at the same strengths, however written', () => {
    expect(sameComposition('paracetamol 650mg', 'Paracetamol (650mg)')).toBe(true);
    expect(sameComposition('ibuprofen 400mg paracetamol 325mg', 'Paracetamol (325mg) + Ibuprofen (400mg)')).toBe(true);
    expect(sameComposition('paracetamol 650mg', 'paracetamol 500mg')).toBe(false);
    expect(sameComposition('metformin 500mg', 'metformin 500mg glimepiride 1mg')).toBe(false);
    expect(sameComposition('', '')).toBe(false);
  });
});

describe('a salt said at the counter (demo shop)', () => {
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
    store.setLang('hi');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
  });
  const say = (text: string) => conv.handleAsync(text);
  const labels = (r: { buttons: { label: string }[] }) => r.buttons.map((b) => b.label);
  const onBill = () => store.getState().openBill.map((l) => store.getState().meds.find((m) => m.id === l.medicineId)!.name);

  it('a salt with several brands: only the ones in stock are offered, single-salt ones, at most three', async () => {
    const r = await say('पेरासिटामोल एक पत्ता');
    // Crocin 650 is out of stock in the demo shop; Sinarest, Combiflam and Cheston Cold are combinations.
    expect(labels(r).slice(0, 3)).toEqual(['डोलो 650', 'क्रोसिन एडवांस', 'कैलपोल 500']);
    expect(r.text).not.toContain('क्रोसिन 650');
    expect(r.text).not.toContain('साइनारेस्ट');
    expect(onBill()).toEqual([]);
  });
  it('the choice is taken by position', async () => {
    await say('पेरासिटामोल एक पत्ता');
    await say('तीसरा वाला');
    expect(onBill()).toEqual(['Calpol 500']);
  });
  it('a strength narrows the list and is not billed on a guess', async () => {
    const r = await say('paracetamol 500 ek patta');
    expect(labels(r).slice(0, 2)).toEqual(['क्रोसिन एडवांस', 'कैलपोल 500']);
    expect(onBill()).toEqual([]);
  });
  it('a strength with one brand in stock asks about that one', async () => {
    const r = await say('पेरासिटामोल 650 एक पत्ता');
    expect(r.text).toContain('डोलो 650');
    expect(r.text).not.toContain('क्रोसिन 650');
    expect(onBill()).toEqual([]);
    await say('हाँ');
    expect(onBill()).toEqual(['Dolo 650']);
  });
  it('asking whether the shop has a salt, with one brand on the shelf, answers about that one', async () => {
    const r = await say('पेरासिटामोल 650 है क्या');
    expect(r.text).toContain('डोलो 650');
    expect(r.text).toContain('पत्ते');
    expect(r.text).not.toContain('क्रोसिन 650');
  });
  it('the second salt of a combination finds it, and the combination is said', async () => {
    const r = await say('levocetirizine ek patta');
    expect(r.text).toContain('मोंटेयर एलसी');
    expect(r.text).toContain('montelukast 10 + levocetirizine 5');
    expect(onBill()).toEqual([]);
    await say('हाँ');
    expect(onBill()).toEqual(['Montair LC']);
  });
  it('a salt stocked only inside a combination is never billed as the plain salt', async () => {
    const r = await say('ibuprofen ek patta');
    expect(r.text).toContain('कॉम्बिफ्लेम');
    expect(r.text).toContain('ibuprofen 400 + paracetamol 325');
    expect(onBill()).toEqual([]);
  });
  it('plain and combination both stocked: only the plain one is offered', async () => {
    const r = await say('metformin ek patta');
    expect(onBill()).toEqual(['Glycomet 500']);
    expect(r.text).not.toContain('जीपी');
  });
  it('a salt the shop has nothing with gets a plain answer, not sound-alike names', async () => {
    const r = await say('domperidone hai kya');
    expect(r.text).toContain('domperidone वाली कोई दवा दुकान की लिस्ट में नहीं है');
    expect(labels(r)).not.toContain('डिस्प्रिन');
    expect(labels(r)).not.toContain('बीटाडीन ऑइंटमेंट');
  });
  it('one brand of a single salt is billed as before', async () => {
    await say('azithromycin ek patta');
    expect(onBill()).toEqual(['Azithral 500']);
  });
  it('a brand name is read as before', async () => {
    await say('डोलो 650 एक पत्ता');
    expect(onBill()).toEqual(['Dolo 650']);
  });
  it('a miss on a salt asks among every single-salt brand, in stock or not', async () => {
    const r = await say('पेरासिटामोल 650 नहीं है');
    expect(labels(r).slice(0, 2)).toEqual(['डोलो 650', 'क्रोसिन 650']);
  });
});

describe('a salt said in a line with another medicine (demo shop)', () => {
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
    store.setLang('hi');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
  });
  const say = (text: string) => conv.handleAsync(text);
  const labels = (r: { buttons: { label: string }[] }) => r.buttons.map((b) => b.label);
  const onBill = () => store.getState().openBill.map((l) => store.getState().meds.find((m) => m.id === l.medicineId)!.name);

  it('the combination is asked about, and nothing is billed until the answer', async () => {
    const r = await say('dolo 650 ek patta aur levocetirizine ek patta');
    expect(r.text).toContain('montelukast 10 + levocetirizine 5');
    expect(onBill()).not.toContain('Montair LC');
    await say('हाँ');
    expect(onBill().sort()).toEqual(['Dolo 650', 'Montair LC']);
  });
  it('a salt only in a combination, said first, is asked about too', async () => {
    const r = await say('ibuprofen aur dolo 650 ek ek patta');
    expect(r.text).toContain('ibuprofen 400 + paracetamol 325');
    expect(onBill()).not.toContain('Combiflam');
  });
  it('a salt with several brands still offers only the shelf\'s single-salt brands, three at most', async () => {
    const r = await say('paracetamol aur cetzine ek ek patta');
    expect(labels(r).slice(0, 3)).toEqual(['डोलो 650', 'क्रोसिन एडवांस', 'कैलपोल 500']);
    expect(labels(r)).toHaveLength(4);
  });
  it('a count after the salt is a count, not the "1" of another brand\'s name', async () => {
    await say('metformin ek de do');
    expect(onBill()).toEqual(['Glycomet 500']);
  });
  it('a salt nobody stocks, in an order line, is not cut short: the catalogue may still be asked', async () => {
    const { interpret } = await import('../src/domain/intents');
    const st = store.getState();
    const ctx = { meds: st.meds, customers: st.customers, suppliers: st.suppliers, pending: null };
    expect((interpret('domperidone 10 patte order karo', ctx) as { salt?: unknown }).salt).toBeUndefined();
    expect((interpret('domperidone hai kya', ctx) as { salt?: { key: string } }).salt?.key).toBe('domperidone');
  });
  it('a salt nobody stocks costs no catalogue lookup and no AI call', async () => {
    const ask = vi.fn(async () => { throw new Error('not expected'); });
    const find = vi.fn(async () => null);
    const r = await conv.handleAsync('domperidone hai kya', ask as never, find as never);
    expect(r.text).toContain('domperidone वाली कोई दवा दुकान की लिस्ट में नहीं है');
    expect(ask).not.toHaveBeenCalled();
    expect(find).not.toHaveBeenCalled();
  });
  it('a name that is no medicine gets no guess from a salt word', async () => {
    const { findMedicine, normalize } = await import('../src/domain/match');
    const r = findMedicine(normalize('suresh kumar').split(' '), store.getState().meds);
    expect(r.status).toBe('none');
    expect(r.status === 'none' ? r.guesses.map((m) => m.name) : []).not.toContain('Vicks Vaporub');
  });
});

describe('a salt said at the counter (a small shop)', () => {
  const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const add = (name: string, nameHi: string, salt: string, stock: number) => {
    const m = store.addMedicine({ name, nameHi, salt, unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 2, defaultSupplierId: null });
    if (stock) store.stockIn({ medicineId: m.id, qtyBase: stock, batchNo: null, expiry: month(9), mrp: 30, supplierId: null });
    return m;
  };
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
    store.startEmpty();
    store.setLang('hi');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
  });
  const say = (text: string) => conv.handleAsync(text);
  const onBill = () => store.getState().openBill.map((l) => store.getState().meds.find((m) => m.id === l.medicineId)!.name);

  it('the plain brand is out and a combination is on the shelf: the combination is offered, by what it is made of', async () => {
    add('Montair 10', 'मोंटेयर 10', 'montelukast 10mg', 0);
    add('Montair LC', 'मोंटेयर एलसी', 'montelukast 10mg levocetirizine 5mg', 100);
    const r = await say('montelukast ek patta');
    expect(r.text).toContain('मोंटेयर 10 खत्म है');
    expect(r.text).toContain('मोंटेयर एलसी (montelukast 10 + levocetirizine 5)');
    expect(onBill()).toEqual([]);
    await say('हाँ');
    expect(onBill()).toEqual(['Montair LC']);
  });
  it('four brands on the shelf: three are offered', async () => {
    add('Dolo 650', 'डोलो 650', 'paracetamol 650mg', 100);
    add('Calpol 500', 'कैलपोल 500', 'paracetamol 500mg', 100);
    add('Paracip 500', 'पैरासिप 500', 'paracetamol 500mg', 100);
    add('Pacimol 650', 'पैसिमोल 650', 'paracetamol 650mg', 100);
    const r = await say('paracetamol ek patta');
    expect(r.buttons.map((b) => b.label)).toEqual(['डोलो 650', 'कैलपोल 500', 'पैरासिप 500', 'रद्द']);
  });
  it('a syrup and a tablet of one salt, both on the shelf, are asked between', async () => {
    add('Oflox 200', 'ओफ्लॉक्स 200', 'Ofloxacin (200mg)', 100);
    add('Oflox Syrup', 'ओफ्लॉक्स सिरप', 'Ofloxacin (50mg/5ml)', 100);
    const r = await say('ofloxacin ek');
    expect(r.buttons.map((b) => b.label).slice(0, 2)).toEqual(['ओफ्लॉक्स 200', 'ओफ्लॉक्स सिरप']);
    expect(onBill()).toEqual([]);
  });
});

describe('substitutes', () => {
  it('are medicines of the same composition, however the salt is written', async () => {
    const { substitutes } = await import('../src/domain/inventory');
    const m = (id: string, salt: string) => ({ id, name: id, nameHi: id, salt, unit: 'strip' as const, packSize: 10, mrp: 10, reorderLevel: 1, defaultSupplierId: null, variant: [], base: [id] });
    const meds = [m('a', 'paracetamol 650mg'), m('b', 'Paracetamol (650mg)'), m('c', 'paracetamol 500mg'), m('d', 'ibuprofen 400mg paracetamol 325mg')];
    const batches = meds.map((x) => ({ id: `b-${x.id}`, medicineId: x.id, batchNo: null, expiry: '2099-01', qty: 50, mrp: 10, supplierId: null, receivedAt: 0 }));
    expect(substitutes(meds[0], meds, batches as never).map((x) => x.id)).toEqual(['b']);
  });
});
