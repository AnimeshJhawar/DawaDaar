// Mixed Hindi-English lines as Chrome's recognizer and Sarvam write them (29 Nov diagnosis): Hindi mode writes English
// words in Devanagari ("टू स्ट्रिप्स", "ऐड करो"), Sarvam's codemix writes them in English ("Dolo के two strips").
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';
import { findInCatalogue, type Shard } from '../src/domain/catalogue';
import { normalize } from '../src/domain/match';

const s = demoState(new Date());
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const read = (t: string) => interpret(t, ctx);
const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
const items = (i: Intent) => (i.type === 'bill.add' ? i.items.map((x) => [x.medicine.id, x.qty]) : []);

describe('English words written in Devanagari are read as English', () => {
  it.each([
    ['डोलो के टू स्ट्रिप्स बिल में ऐड करो', [['dolo650', 2]]],
    ['क्रोसिन एडवांस वन स्ट्रिप दे दो', [['crocinadv', 1]]],
    ['dolo ke two strips bill mein add karo', [['dolo650', 2]]],
    ['Dolo के two strips bill में add करो', [['dolo650', 2]]],
  ])('"%s" bills the right quantity', (line, want) => {
    expect(items(read(line))).toEqual(want);
  });
  it('"डोलो बिल से रिमूव करो" removes Dolo', () => expect(read('डोलो बिल से रिमूव करो')).toMatchObject({ type: 'bill.remove', medicine: { id: 'dolo650' } }));
  it('"पेमेंट यूपीआई से हुआ" pays by UPI', () => expect(read('पेमेंट यूपीआई से हुआ')).toMatchObject({ type: 'bill.pay', payment: 'upi' }));
  it('"शर्मा जी का टू हंड्रेड उधार लिख दो" is ₹200 udhaar', () => expect(read('शर्मा जी का टू हंड्रेड उधार लिख दो')).toMatchObject({ type: 'udhaar.give', amount: 200 }));
  it('"Sharma ji का 200 rupees udhaar लिख दो" is ₹200 udhaar', () => expect(read('Sharma ji का 200 rupees udhaar लिख दो')).toMatchObject({ type: 'udhaar.give', amount: 200 }));
  it('"गुप्ता जी ने हंड्रेड रुपीस रिटर्न कर दिए" is ₹100 paid back', () => expect(read('गुप्ता जी ने हंड्रेड रुपीस रिटर्न कर दिए')).toMatchObject({ type: 'udhaar.pay', amount: 100 }));
  it('"लक्ष्मी ट्रेडर्स से डोलो के टेन स्ट्रिप्स ऑर्डर करो" orders 10', () => expect(read('लक्ष्मी ट्रेडर्स से डोलो के टेन स्ट्रिप्स ऑर्डर करो')).toMatchObject({ type: 'order.add', qty: 10 }));
  it('"न्यू कस्टमर ऐड करो रमेश वर्मा" names Ramesh Verma only', () => expect(read('न्यू कस्टमर ऐड करो रमेश वर्मा')).toEqual({ type: 'customer.add', name: normalize('रमेश वर्मा') }));
  it('"न्यू सप्लायर ऐड करो श्री फार्मा" adds a supplier', () => expect(read('न्यू सप्लायर ऐड करो श्री फार्मा').type).toBe('supplier.add'));
  it('"न्यू मेडिसिन ऐड करो" adds a medicine', () => expect(read('न्यू मेडिसिन ऐड करो').type).toBe('medicine.add'));
  it.each(['आज की सेल्स कितनी हुई', 'aaj ki sales kitni hui'])('"%s" asks today\'s sales', (l) => expect(read(l).type).toBe('ask.sales'));
  it.each(['आज का समरी सुनाओ', 'aaj ka summary sunao', 'summary batao'])('"%s" is the day summary', (l) => expect(read(l).type).toBe('brief'));
  it('Hindi lines keep their meaning: "दो पत्ते डोलो", "डोलो लो"', () => {
    expect(items(read('दो पत्ते डोलो'))).toEqual([['dolo650', 2]]);
    expect(read('Pantocid 40 का stock कितना बचा है')).toMatchObject({ type: 'ask.stock', medicine: { id: 'pantocid40' } });
  });
});

describe('stock coming in is never a sale', () => {
  it.each(['dolo ka maal aa gaya 50 strips', 'डोलो का स्टॉक आ गया फिफ्टी स्ट्रिप्स', 'डोलो का माल आ गया पचास पत्ते'])('"%s" is 50 strips of Dolo in', (l) => {
    expect(read(l)).toMatchObject({ type: 'stockin', medicine: { id: 'dolo650' }, qty: 50 });
  });
});

describe('the whole stock and what is low', () => {
  it.each([
    'what all stock is lying in the medical store', 'व्हाट ऑल स्टॉक इज लाइंग इन द मेडिकल स्टोर', 'मेडिकल स्टोर में क्या क्या स्टॉक पड़ा है',
    'medical store mein kya kya stock pada hai', 'Medical Store में क्या-क्या stock पड़ा है', 'कितना माल पड़ा है', 'kitna maal pada hai',
    'poora stock dikhao', 'सारा स्टॉक बताओ', 'full stock', 'show the full stock', 'what medicines do we have', 'sab dawaiyan dikhao',
    'दुकान में क्या क्या है', 'stock check karo', 'what all stock do we have', 'स्टॉक में क्या क्या है',
  ])('"%s" is the whole stock', (l) => expect(read(l)).toEqual({ type: 'ask.stockAll', kind: 'all' }));
  it.each(['kaun si medicines low stock mein hain', 'कौन सी मेडिसिन्स लो स्टॉक में हैं', 'कौन सी दवा कम है', 'low stock dikhao', 'kya kya khatam hone wala hai'])('"%s" asks what is low', (l) => {
    expect(read(l)).toEqual({ type: 'ask.stockAll', kind: 'low' });
  });
  it('one medicine\'s stock is still that medicine', () => expect(read('dolo ka stock kitna hai')).toMatchObject({ type: 'ask.stock', medicine: { id: 'dolo650' } }));
  it('"stock dikhao" still just opens Stock', () => expect(read('stock dikhao')).toEqual({ type: 'nav', screen: 'stock' }));
});

describe('the medicine-name check leaves everyday words alone', () => {
  const short = (JSON.parse(readFileSync('tests/corpus/everyday-short.json', 'utf8')) as { phrases: string[] }).phrases;
  it(`none of ${short.length} short everyday phrases is taken for a brand`, () => {
    const hits = short.map((l) => [l, findInCatalogue(normalize(l).split(' '), get, [], new Set(), true)?.brand]).filter(([, b]) => b);
    expect(hits).toEqual([]);
  });
  it.each([['meftal', 'meftal'], ['Meftal Spas', 'meftalspas'], ['augmentin 625', 'augmentin'], ['Pantocid', 'pantocid'], ['Calpol', 'calpol']])('"%s" is still found', (l, brand) => {
    expect(findInCatalogue(normalize(l).split(' '), get, [], new Set(), true)?.brand).toBe(brand);
  });
});

describe('everyday counter talk never bills and never names a catalogue medicine', () => {
  let store: typeof import('../src/store/store');
  let conv: typeof import('../src/voice/conversation');
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
  });
  const lines = (JSON.parse(readFileSync('tests/corpus/everyday-lines.json', 'utf8')) as { lines: string[] }).lines;
  it(`${lines.length} lines, both screen languages`, async () => {
    const find = async (t: string, named?: boolean) => findInCatalogue(normalize(t).split(' '), get, [], new Set(), named);
    const bad: string[] = [];
    for (const lang of ['hi', 'en'] as const) for (const l of lines) {
      store.setLang(lang);
      conv.cancelPending();
      const r = await conv.handleAsync(l, async () => ({ kind: 'unsure' as const }), find);
      if (store.getState().openBill.length || /लिस्ट में नहीं|not on the shop|फॉर्म में जोड़|add it in the form/i.test(r.text)) bad.push(`[${lang}] ${l} => ${r.text.slice(0, 80)}`);
      store.cancelBill();
    }
    expect(bad).toEqual([]);
  }, 120_000);
  it('"कितना माल पड़ा है" opens Stock and says the count', async () => {
    store.setLang('hi');
    const r = await conv.handleAsync('कितना माल पड़ा है', async () => ({ kind: 'unsure' as const }));
    expect(r.nav).toBe('stock');
    expect(r.text).toMatch(/दवाएं/);
  });
});

describe('an AI reading that only shows or answers runs at once; one that saves still asks', () => {
  let store: typeof import('../src/store/store');
  let conv: typeof import('../src/voice/conversation');
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    await store.init();
    store.setLang('hi');
  });
  it('"स्टॉक दिखाओ" from the AI opens Stock with no question', async () => {
    let asked = false;
    const r = await conv.handleAsync('यार ज़रा वो पन्ना जहाँ गिनती होती है', async () => { asked = true; return { kind: 'command' as const, text: 'स्टॉक दिखाओ' }; });
    expect(asked).toBe(true);
    expect(r.nav).toBe('stock');
    expect(r.text).not.toMatch(/सही है/);
    expect(conv.getPending()).toBeNull();
  });
  it('"क्या एक्सपायर होने वाला है" from the AI answers at once', async () => {
    const r = await conv.handleAsync('कौन कौन सी चीज़ जल्दी खराब हो जाएगी', async () => ({ kind: 'command' as const, text: 'क्या एक्सपायर होने वाला है' }));
    expect(r.text).toMatch(/एक्सपायर/);
    expect(r.text).not.toMatch(/सही है/);
  });
  it('a sale from the AI still asks "सही है?" and bills nothing yet', async () => {
    const r = await conv.handleAsync('वो बुखार वाली गोली के दो पत्ते', async () => ({ kind: 'command' as const, text: 'दो पत्ते डोलो 650' }));
    expect(r.text).toMatch(/सही है/);
    expect(store.getState().openBill).toEqual([]);
  });
});
