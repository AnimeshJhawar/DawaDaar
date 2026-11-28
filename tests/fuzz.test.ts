// Safety fuzz: thousands of random counter-like lines. Whatever is said, money and stock never change
// without a "yes", nothing throws, and the open bill only ever holds the shop's own medicines.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeAll, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;

beforeAll(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.resetDemo();
});

const WORDS = [
  'दो', 'पाँच', 'पचास', 'सौ', 'डेढ़', 'ढाई', 'हज़ार', '2', '10', '500', '0', '-3', 'do', 'two', 'fifty', 'lakh',
  'पत्ते', 'पत्ता', 'गोली', 'बोतल', 'strip', 'tablets', 'tube',
  'डोलो', 'dolo', 'क्रोसिन', 'crocin', 'एडवांस', '650', 'पैन', 'pan', 'मोंटेयर', 'एलसी', 'zincovit', 'जिंकोविट', 'saridon', 'rantac', 'बेनाड्रिल',
  'शर्मा', 'जी', 'गुप्ता', 'रमेश', 'sharma', 'का', 'ने', 'की', 'को', 'से',
  'उधार', 'जमा', 'दिए', 'दे', 'दो', 'दे दो', 'paid', 'owes', 'नकद', 'cash', 'upi', 'खाते', 'में',
  'नहीं', 'है', 'हाँ', 'yes', 'no', 'खत्म', 'मंगवाने', 'हैं', 'order', 'आए', 'बैच', 'AB12', 'एक्सपायरी', 'मार्च', '2027', '2020',
  'कितना', 'बचा', 'कुल', 'हिसाब', 'रिपोर्ट', 'दिखाओ', 'रद्द', 'हटाओ', 'बिल', 'भैया', 'please', 'और', ',', 'बुखार', 'दवा',
];

function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }
const snapshot = () => {
  const s = store.getState();
  return JSON.stringify({ bills: s.bills.length, ledger: s.ledger.map((l) => [l.id, l.amount]), batches: s.batches.map((b) => [b.id, b.qty]), customers: s.customers.length, suppliers: s.suppliers.length, meds: s.meds.length });
};

describe('safety fuzz', () => {
  it('no single line changes money or stock, or throws', () => {
    const r = rng(42);
    const ids = new Set(store.getState().meds.map((m) => m.id));
    const failures: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const n = 1 + Math.floor(r() * 8);
      const line = Array.from({ length: n }, () => WORDS[Math.floor(r() * WORDS.length)]).join(' ');
      conv.cancelPending();
      const before = snapshot();
      try {
        conv.handle(line);
      } catch (e) {
        failures.push(`THROW ${line}: ${(e as Error).message}`);
        continue;
      }
      if (snapshot() !== before) failures.push(`CHANGED ${line}`);
      if (store.getState().openBill.some((l) => !ids.has(l.medicineId))) failures.push(`FOREIGN ${line}`);
      if (store.getState().openBill.some((l) => !(l.qty > 0) || !Number.isFinite(l.qty))) failures.push(`BADQTY ${line}`);
      if (i % 50 === 0) store.cancelBill();
    }
    expect(failures.slice(0, 15)).toEqual([]);
  }, 120_000);

  it('a stray "yes" with no question saves nothing', () => {
    conv.cancelPending();
    const before = snapshot();
    for (const w of ['हाँ', 'yes', 'ठीक है', 'ok', 'हाँ हाँ कर दो']) conv.handle(w);
    expect(snapshot()).toBe(before);
  });
});
