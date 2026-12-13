import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Routed } from '../src/voice/brain';

// Live on 13 Dec: after "Montair LC है क्या", a Crocin line the rules could not read was answered with Montair LC.
// The AI is told to use the medicine in memory when a line "names nothing", and a misheard name looks like nothing to
// it. The app now reuses an earlier medicine only when no word of the line could be another medicine's name.
type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Reader = typeof import('../src/voice/reader');
let store: Store;
let conv: Conv;
let reader: Reader;
const answer = (u: Routed) => async () => u;
const montairStock: Routed = { kind: 'action', action: 'ask.stock', details: { medicine: 'Montair LC' }, sure: true };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  reader = await import('../src/voice/reader');
  await store.init();
  store.startEmpty();
  store.setLang('hi');
  reader.setSecondReader(true, 2500, true);
  const m = store.addMedicine({ name: 'Montair LC', nameHi: 'मोंटेयर एलसी', salt: 'montelukast levocetirizine', unit: 'strip', packSize: 10, mrp: 200, reorderLevel: 2, defaultSupplierId: null });
  store.stockIn({ medicineId: m.id, qtyBase: 50, batchNo: 'M1', expiry: '2028-01', mrp: 200, supplierId: null });
  await conv.handleAsync('Montair LC है क्या', answer(montairStock));
});

describe('a line naming another medicine never gets the one talked about before', () => {
  it.each(['करोसिन', 'क्रोसीन वाली है क्या', 'भैया वो करोसिन दे दो'])('"%s" with the AI answering Montair LC: asks which medicine', async (t) => {
    const r = await conv.handleAsync(t, answer(montairStock));
    expect(r.text).not.toMatch(/मोंटेयर/);
  });
  it('the AI naming no medicine at all: asks which, not Montair LC', async () => {
    const r = await conv.handleAsync('करोसिन', answer({ kind: 'action', action: 'order.add', details: {}, sure: false }));
    expect(r.text).not.toMatch(/मोंटेयर/);
  });
  it('the AI unsure between the bill and the order book: not "Montair LC: order book or bill?"', async () => {
    const r = await conv.handleAsync('करोसिन', answer({ kind: 'choices', actions: ['order.add', 'bill.add'] }));
    expect(r.text).not.toMatch(/मोंटेयर/);
  });
  it('the reader\'s own reading of such a line is not about Montair LC', () => {
    expect(reader.readingFromAI('ask.stock', { medicine: 'Montair LC' }, 'क्रोसीन वाली है क्या')?.intent ?? null).toBeNull();
  });
});

describe('a line that points back still means the medicine talked about', () => {
  it('"इसको ऑर्डर बुक में डाल दो" proposes Montair LC', async () => {
    const r = await conv.handleAsync('इसको ऑर्डर बुक में डाल दो', answer({ kind: 'action', action: 'order.add', details: { medicine: 'memory' }, sure: true }));
    expect(r.text).toMatch(/मोंटेयर/);
  });
  it('the reader reads "वही वाला कितना है" as Montair LC', () => {
    const i = reader.readingFromAI('ask.stock', { medicine: 'memory' }, 'वही वाला कितना है')?.intent;
    expect(i && 'medicine' in i ? i.medicine?.name : null).toBe('Montair LC');
  });
});
