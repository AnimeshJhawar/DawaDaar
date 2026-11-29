// "कितनी उधारी है" (founder, 29 Nov): it opened the Bill and said "बिल खाली है". The whole shop's udhaar is its own
// question: open Udhaar and say the total, the same number Home shows.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';

const s = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };

describe('the rules', () => {
  it.each(['kitni udhari hai', 'कितनी उधारी है', 'कितना उधार बाकी है', 'उधार कितना है', 'total udhaar kitna hai', 'कुल उधार कितना है', 'sabka udhaar kitna hai', 'how much udhaar is due'])('"%s" is the whole udhaar', (t) => {
    expect(interpret(t, ctx).type).toBe('ask.udhaarAll');
  });
  it('a customer is still a customer', () => {
    expect(interpret('शर्मा जी का कितना बाकी है', ctx)).toEqual({ type: 'ask.udhaar', customerName: 'शर्मा जी' });
    expect(interpret('राहुल का कितना उधार है', ctx).type).toBe('ask.udhaar');
  });
  it('the bill total is still the bill', () => {
    expect(interpret('कुल कितना हुआ', ctx).type).toBe('bill.total');
  });
});

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let today: typeof import('../src/domain/today');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  today = await import('../src/domain/today');
  await store.init();
  store.setLang('hi');
});

describe('the reply', () => {
  it('opens Udhaar and says the same total Home shows, with the biggest first', async () => {
    const r = await conv.handleAsync('कितनी उधारी है');
    const due = today.todayNumbers(store.getState()).udhaarDue;
    expect(r.nav).toBe('udhaar');
    expect(r.text).toContain(`₹${new Intl.NumberFormat('en-IN').format(due)}`);
    expect(r.text).toMatch(/सबसे ज़्यादा/);
    expect(r.card?.kind).toBe('list');
  });
});
