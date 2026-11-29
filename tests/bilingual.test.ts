// Hindi, English, Hinglish and counter slang, in both Hindi and English mode: the words are just text, whatever the
// screen language. Each line has the intent it must give (29 Nov).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';

const s = demoState(new Date(2026, 10, 29, 12));
const say = (text: string): Intent => interpret(text, { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers });
const types = (i: Intent): string[] => (i.type === 'many' ? i.intents.flatMap(types) : i.type === 'ambiguous' ? ['ambiguous', ...types(i.then)] : [i.type]);

const CASES: [string, string][] = [
  ['two strips dolo', 'bill.add'], ['2 strip dolo 650 de do', 'bill.add'], ['dolo ke do patte', 'bill.add'], ['दो पत्ते डोलो', 'bill.add'],
  ['arre yaar do strip pan 40 de do jaldi', 'bill.add'], ['boss paanch goli dolo', 'bill.add'], ['give me five tablets of dolo', 'bill.add'],
  ['ek bottle benadryl syrup', 'bill.add'], ['bhaiya ek patta crocin dena', 'ambiguous'],
  ['dolo kitne hain stock mein', 'ask.stock'], ['how much dolo is left', 'ask.stock'], ['डोलो कितना बचा है', 'ask.stock'],
  ['is zincovit available', 'ask.stock'], ['zincovit hai kya', 'ask.stock'], ['do you have zincovit', 'ask.stock'],
  ['zincovit khatam', 'stockout'], ['we are out of zincovit', 'stockout'], ['zincovit finish ho gaya', 'stockout'], ['zincovit is over', 'stockout'],
  ['zincovit नहीं है', 'demand'], ['customer wanted zincovit but we dont have', 'demand'],
  ['order 10 strips of allegra', 'order.add'], ['allegra ke das patte mangwa do', 'order.add'],
  ['stock dikhao', 'nav'], ['take me to udhaar', 'nav'], ['report dikhao', 'nav'], ['orders kholo', 'nav'],
  ['aaj ki sale kitni hui', 'ask.sales'], ['kya expire hone wala hai', 'ask.expiry'], ['aaj ka hisab', 'brief'], ["today's summary", 'brief'],
  ['sharma ji ka kitna baki hai', 'ask.udhaar'], ['sharma ji ka 200 udhaar likho', 'udhaar.give'], ['sharma ji ne sau rupaye diye', 'udhaar.pay'],
  ['new customer Rahul Sharma', 'customer.add'], ['naya customer add karo rahul', 'customer.add'], ['नया कस्टमर जोड़ो राहुल', 'customer.add'],
  ['add supplier Medplus', 'supplier.add'], ['naya supplier add karo medplus', 'supplier.add'],
  ['new medicine zerodol sp', 'medicine.add'], ['nayi dawa add karo zerodol', 'medicine.add'],
  ['kaise use karte hain', 'nav'], ['how does this work', 'nav'], ['help', 'nav'],
  ['thank you', 'chat'], ['dhanyawad', 'chat'], ['namaste', 'chat'], ['tum kaun ho', 'chat'],
];

describe('the same intent whatever the language mix', () => {
  it.each(CASES)('"%s" is %s', (line, want) => {
    expect(types(say(line))).toContain(want);
  });
  it('"nayi dawa add karo zerodol" names only zerodol', () => {
    expect(say('nayi dawa add karo zerodol')).toEqual({ type: 'medicine.add', spokenName: 'zerodol' });
  });
  it('"naya customer add karo rahul" names rahul', () => {
    expect(say('naya customer add karo rahul')).toEqual({ type: 'customer.add', name: 'rahul' });
  });
});

describe('both screen languages answer every line (no "didn\'t understand")', () => {
  for (const lang of ['hi', 'en'] as const) {
    it(`${lang} mode`, async () => {
      const misses: string[] = [];
      for (const [line] of CASES) {
        globalThis.indexedDB = new IDBFactory();
        vi.resetModules();
        const store = await import('../src/store/store');
        const conv = await import('../src/voice/conversation');
        await store.init();
        store.setLang(lang);
        const r = await conv.handleAsync(line, async () => ({ kind: 'unsure' as const }));
        if (/समझ नहीं आया|didn't (understand|get)/i.test(r.text)) misses.push(line);
      }
      expect(misses).toEqual([]);
    }, 60000);
  }
});

describe('answers to questions in either language', () => {
  for (const lang of ['hi', 'en'] as const) {
    it.each(['yes', 'haan', 'हाँ', 'ha', 'ok', 'theek hai', 'ठीक है', 'sahi hai', 'kar do'])(`${lang}: "%s" says yes to saving a bill`, async (yes) => {
      globalThis.indexedDB = new IDBFactory();
      vi.resetModules();
      const store = await import('../src/store/store');
      const conv = await import('../src/voice/conversation');
      await store.init();
      store.setLang(lang);
      conv.handle('two strips dolo');
      conv.handle('cash');
      conv.handle(yes);
      expect(store.getState().openBill).toEqual([]);
    });
  }
});
