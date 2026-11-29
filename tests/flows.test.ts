// Whole conversations, start to saved record, in Hindi, English and Hinglish: what the shop ends up with.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
});
const run = async (lang: 'hi' | 'en', lines: string[]) => { store.setLang(lang); let r; for (const l of lines) r = await conv.handleAsync(l); return r!; };
const s = () => store.getState();

type Flow = [string, 'hi' | 'en', string[]];
const cases = (name: string, flows: Flow[], check: (before: ReturnType<typeof s>) => void) =>
  describe(name, () => { for (const [label, lang, lines] of flows) it(label, async () => { const before = structuredClone(s()); await run(lang, lines); check(before); }); });

cases('a sale, paid in cash (saved after the yes)', [
  ['Hindi', 'hi', ['दो पत्ते डोलो', 'नकद', 'हाँ']],
  ['English', 'en', ['two strips of dolo', 'cash', 'yes']],
  ['Hinglish', 'hi', ['do patte dolo de do', 'cash mein', 'haan']],
], (b) => { expect(s().bills.length).toBe(b.bills.length + 1); expect(s().bills.at(-1)!.payment).toBe('cash'); expect(s().openBill).toHaveLength(0); });

cases('a bill in a customer\'s name, on credit', [
  ['Hindi', 'hi', ['रमेश वर्मा के नाम बिल, दो पत्ते डोलो', 'उधार', 'हाँ']],
  ['English', 'en', ['make a bill for Ramesh Verma, two strips of dolo', 'credit', 'yes']],
  ['Hinglish', 'hi', ['ramesh verma ka bill, do patte dolo', 'udhaar mein', 'haan']],
], (b) => { expect(s().ledger.length).toBeGreaterThan(b.ledger.length); expect(s().bills.at(-1)!.payment).toBe('udhaar'); });

cases('a missed sale', [
  ['Hindi', 'hi', ['ज़िंकोविट नहीं है']],
  ['English', 'en', ['no zincovit']],
  ['Hinglish', 'hi', ['zincovit nahi hai']],
], (b) => expect(s().demand.length).toBe(b.demand.length + 1));

cases('an order with a quantity', [
  ['Hindi', 'hi', ['कॉम्बिफ्लेम के पांच पत्ते मंगवाओ']],
  ['English', 'en', ['order five strips of combiflam']],
  ['Hinglish', 'hi', ['combiflam ke paanch patte mangwa lo']],
], (b) => { expect(s().orders.length).toBe(b.orders.length + 1); expect(s().orders.at(-1)!.qty).toBe(5); });

cases('stock coming in, with its expiry', [
  ['Hindi', 'hi', ['डोलो के 10 पत्ते आए', 'मार्च 2028', 'हाँ']],
  ['English', 'en', ['10 strips of dolo came in', 'march 2028', 'yes']],
  ['Hinglish', 'hi', ['dolo ke 10 patte aaye', 'march 2028', 'haan']],
], (b) => expect(s().batches.length).toBe(b.batches.length + 1));

cases('credit given and paid', [
  ['Hindi', 'hi', ['शर्मा जी का दो सौ उधार', 'हाँ', 'शर्मा जी ने सौ दिए', 'हाँ']],
  ['English', 'en', ['sharma owes two hundred', 'yes', 'sharma paid one hundred', 'yes']],
  ['Hinglish', 'hi', ['sharma ji ka do sau udhaar', 'haan', 'sharma ji ne sau diye', 'haan']],
], (b) => expect(s().ledger.length).toBe(b.ledger.length + 2));

describe('questions answer and open the right screen, saving nothing', () => {
  const q: [string, 'hi' | 'en', string, string][] = [
    ['पिछले 7 दिन में कितना धंधा हुआ?', 'hi', 'insights', 'week'], ['how much did we sell yesterday', 'en', 'insights', 'yesterday'], ['aaj kitna dhandha hua', 'hi', 'insights', 'today'],
    ['डोलो कितना बचा है', 'hi', 'stock', ''], ['how much dolo is left', 'en', 'stock', ''], ['dolo kitna bacha hai', 'hi', 'stock', ''],
    ['सबसे ज्यादा क्या बिकता है', 'hi', 'insights', ''], ['what sells the most', 'en', 'insights', ''],
    ['कुल कितना उधार है', 'hi', 'udhaar', ''], ['how much credit is due', 'en', 'udhaar', ''],
  ];
  for (const [line, lang, nav, period] of q) {
    it(line, async () => {
      const before = JSON.stringify([s().bills.length, s().ledger.length, s().orders.length, s().demand.length, s().openBill.length]);
      const r = await run(lang, [line]);
      expect(r.nav).toBe(nav);
      if (period) expect(r.period).toBe(period);
      expect(JSON.stringify([s().bills.length, s().ledger.length, s().orders.length, s().demand.length, s().openBill.length])).toBe(before);
    });
  }
});
