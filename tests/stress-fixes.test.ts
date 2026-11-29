// Bugs found by the voice stress test on the live site (29 Nov), each a whole conversation by voice.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';

const s = demoState(new Date(2026, 10, 29, 12));
const say = (text: string) => interpret(text, { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers });

describe('parsing', () => {
  it('"एलेग्रा वाला माल दस पत्ता कम पड़ जाएगा, बोल देना लक्ष्मी को" orders 10 Allegra (a supplier is told)', () => {
    expect(say('एलेग्रा वाला माल दस पत्ता कम पड़ जाएगा, बोल देना लक्ष्मी को')).toMatchObject({ type: 'order.add', qty: 10, medicine: { id: 'allegra120' } });
  });
  it('without a supplier, running short is still not an action', () => {
    expect(['order.add', 'bill.add', 'stockin']).not.toContain(say('एलेग्रा दस पत्ता कम पड़ जाएगा').type);
  });
  it('a spoken batch "डी एक सौ" is D100', () => {
    expect(say('डोलो के बीस पत्ते आए बैच डी एक सौ एक्सपायरी दिसंबर 2027')).toMatchObject({ type: 'stockin', batchNo: 'D100' });
  });
  it('"नई दवा जोड़नी है" has no name yet', () => {
    expect(say('नई दवा जोड़नी है')).toEqual({ type: 'medicine.add', spokenName: null });
  });
  it('"राहुल शर्मा जी को दो पत्ते डोलो" is not Sharma ji\'s bill', () => {
    const i = say('राहुल शर्मा जी को दो पत्ते डोलो');
    expect(i.type === 'bill.add' && i.customerName).toBeFalsy();
  });
  it('"शर्मा जी को दो पत्ते टेल्मा 40" is a bill for Sharma ji', () => {
    expect(say('शर्मा जी को दो पत्ते टेल्मा 40')).toMatchObject({ type: 'bill.add', customerName: 'शर्मा जी' });
  });
});

describe('conversations', () => {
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
  it('the customer named in the bill line is used for udhaar, not asked again', () => {
    conv.handle('शर्मा जी को दो पत्ते टेल्मा 40');
    const r = conv.handle('उधार');
    expect(r.text).toContain('शर्मा जी');
    expect(r.text).not.toContain('किसके खाते में');
  });
  it('the next bill does not inherit the last bill\'s customer', () => {
    conv.handle('शर्मा जी को दो पत्ते टेल्मा 40');
    conv.handle('उधार');
    conv.handle('हाँ');
    conv.handle('दो पत्ते डोलो');
    const r = conv.handle('उधार');
    expect(r.text).toContain('किसके खाते में');
    expect(r.text).not.toContain('शर्मा जी के खाते');
  });
  it('a cancelled bill does not leave its customer behind', () => {
    conv.handle('शर्मा जी को दो पत्ते टेल्मा 40');
    conv.handle('बिल रद्द करो');
    conv.handle('हाँ');
    conv.handle('दो पत्ते डोलो');
    expect(conv.handle('उधार').text).toContain('किसके खाते में');
  });
  it('"हाँ" to "किसके खाते में?" is not a name', () => {
    conv.handle('दो पत्ते डोलो');
    conv.handle('उधार');
    const r = conv.handle('हाँ');
    expect(r.text).not.toContain('नया ग्राहक');
    expect(store.getState().customers.some((c) => c.name === 'हां' || c.name === 'हाँ')).toBe(false);
  });
});

describe('final stress run (29 Nov)', () => {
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
  it('"मेफ्टाल स्पास" is not "Meftal 500" already on the list', async () => {
    store.addMedicine({ name: 'Meftal 500', nameHi: 'मेफ्टाल 500', salt: 'mefenamic acid 500mg', unit: 'strip', packSize: 10, mrp: 40, reorderLevel: 5, defaultSupplierId: null });
    const r = await conv.handleAsync('नई दवा जोड़ो मेफ्टाल स्पास');
    expect(r.text).not.toContain('पहले से लिस्ट में');
  });
  it('a bare "हाँ" with no question says so, and the AI is not asked', async () => {
    const ask = vi.fn(async () => ({ kind: 'not_shop' as const }));
    const r = await conv.handleAsync('हाँ', ask);
    expect(ask).not.toHaveBeenCalled();
    expect(r.text).toContain('सवाल');
  });
  it('"नमस्ते" is greeted back', async () => {
    expect((await conv.handleAsync('नमस्ते')).text).toMatch(/^नमस्ते/);
  });
});

describe('voice run on the live build (29 Nov, third pass)', () => {
  it.each([['dolo six fifty do patta de do', 'dolo650', 2], ['ग्लाइकोमेट पांच सौ एक पत्ता', 'glycomet500', 1], ['डोलो छह सौ पचास दो पत्ते', 'dolo650', 2], ['dolo six fifty two strips', 'dolo650', 2]])(
    'a strength said as words is not the quantity: "%s"', (line, med, qty) => {
      expect(say(line)).toMatchObject({ type: 'bill.add', items: [{ medicine: { id: med }, qty }] });
    });
  it('"customer was asking for allegra but we ran out yesterday" is a missed sale, not a stock-out', () => {
    expect(say('customer was asking for allegra but we ran out yesterday')).toMatchObject({ type: 'demand', medicine: { id: 'allegra120' } });
  });
  it('the catalogue never takes a person ("थेल्मा आंटी") for a brand', async () => {
    const { findInCatalogue } = await import('../src/domain/catalogue');
    const { normalize } = await import('../src/domain/match');
    const { existsSync, readFileSync } = await import('node:fs');
    const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined; };
    expect(findInCatalogue(normalize('थेल्मा आंटी आई थी क्या').split(' '), get, [], new Set(), true)).toBeNull();
  });
});
