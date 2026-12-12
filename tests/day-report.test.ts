// Reports by calendar day: a day said in any of the ways a shopkeeper says it, the day's fuller report, and the voice
// line "5 December ki report dikhao" opening that day with a table in the chat.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayIn, dayReport } from '../src/domain/days';
import type { AppState } from '../src/domain/types';

// Saturday 12 December 2026, 3 pm.
const NOW = new Date(2026, 11, 12, 15, 0);

describe('a day said', () => {
  const cases: [string, string | null][] = [
    ['5 december', '2026-12-05'], ['december 5', '2026-12-05'], ['5 दिसंबर', '2026-12-05'], ['5th december', '2026-12-05'],
    ['5 tarikh', '2026-12-05'], ['5 तारीख', '2026-12-05'], ['paanch tarikh', '2026-12-05'],
    ['20 tarikh', '2026-11-20'], ['25 december', '2025-12-25'], ['30 november', '2026-11-30'],
    ['pichhle somvar', '2026-12-07'], ['somvar', '2026-12-07'], ['last monday', '2026-12-07'], ['सोमवार', '2026-12-07'],
    ['shanivar', '2026-12-12'], ['pichhle shanivar', '2026-12-05'],
    ['parso', '2026-12-10'], ['परसों', '2026-12-10'], ['3 din pehle', '2026-12-09'], ['3 days ago', '2026-12-09'],
    ['kal', '2026-12-11'], ['aaj', '2026-12-12'],
    ['32 december', null], ['31 november', null], ['dolo 650', null], ['', null],
  ];
  for (const [said, day] of cases) it(`"${said}" is ${day}`, () => expect(dayIn(said, NOW)).toBe(day));
});

describe('the day report', () => {
  const at = (h: number) => new Date(2026, 11, 5, h).getTime();
  const s = {
    meds: [{ id: 'dolo', name: 'Dolo 650', nameHi: 'डोलो 650', packSize: 15, mrp: 30 }],
    bills: [
      { id: 'b1', at: at(9), total: 300, payment: 'cash', customerId: null, lines: [{ medicineId: 'dolo', batchId: 'x', qty: 150, saleUnit: 'strip', amount: 300 }] },
      { id: 'b2', at: at(18), total: 120, payment: 'upi', customerId: null, lines: [{ medicineId: 'dolo', batchId: 'x', qty: 60, saleUnit: 'strip', amount: 120 }] },
      { id: 'b3', at: at(19), total: 90, payment: 'udhaar', customerId: 'c1', lines: [{ medicineId: 'dolo', batchId: 'x', qty: 45, saleUnit: 'strip', amount: 90 }] },
      { id: 'b4', at: new Date(2026, 11, 6, 10).getTime(), total: 999, payment: 'cash', customerId: null, lines: [] },
    ],
    ledger: [{ id: 'l1', customerId: 'c1', at: at(19), amount: 90, billId: 'b3' }, { id: 'l2', customerId: 'c1', at: at(12), amount: -200, billId: null }],
    demand: [{ id: 'd1', medicineId: 'dolo', at: at(11), qty: 15, source: 'counter' }],
    batches: [{ id: 'k1', medicineId: 'dolo', batchNo: null, expiry: '2027-12', qty: 300, mrp: 30, supplierId: 's1', receivedAt: at(10) }],
    supplierLedger: [{ id: 'e1', supplierId: 's1', at: at(10), amount: 4000 }, { id: 'e2', supplierId: 's1', at: at(16), amount: -1500 }],
    customers: [{ id: 'c1', name: 'Sharma ji', phone: null }],
    suppliers: [{ id: 's1', name: 'Lakshmi Traders', phone: null }],
  } as unknown as AppState;
  const r = dayReport(s, '2026-12-05');
  it('has the day\'s sales, bills and average', () => expect(r).toMatchObject({ total: 510, count: 3, average: 170 }));
  it('splits how people paid', () => expect(r.byPay).toEqual({ cash: 300, upi: 120, udhaar: 90 }));
  it('has credit paid back and credit given', () => expect(r).toMatchObject({ creditBack: 200, creditGiven: 90 }));
  it('has missed sales', () => expect(r.missed.count).toBe(1));
  it('has stock received and supplier money', () => expect(r).toMatchObject({ received: 1, supplierBilled: 4000, supplierPaid: 1500 }));
  it('has the bills of the day, in order', () => expect(r.bills.map((b) => b.id)).toEqual(['b1', 'b2', 'b3']));
  it('has the top medicines', () => expect(r.top[0].medicine.id).toBe('dolo'));
  it('has sales by hour', () => expect(r.byHour.find((h) => h.hour === 9)?.total).toBe(300));
});

describe('by voice', () => {
  let store: typeof import('../src/store/store');
  let conv: typeof import('../src/voice/conversation');
  let ui: typeof import('../src/ui/ui');
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    ui = await import('../src/ui/ui');
    await store.init();
    store.setLang('hi');
  });
  afterEach(() => vi.useRealTimers());
  const say = (t: string) => conv.handleAsync(t);

  for (const [line, day] of [['5 december ki report dikhao', '2026-12-05'], ['show me the report for 5 december', '2026-12-05'], ['pichhle somvar ki sale kitni thi', '2026-12-07'],
    ['3 din pehle ka hisaab', '2026-12-09'], ['parso kitni bikri hui', '2026-12-10'], ['8 tarikh ki report', '2026-12-08']] as const) {
    it(`"${line}" opens Reports on ${day} with a table in the chat`, async () => {
      const r = await say(line);
      expect(r.nav).toBe('insights');
      expect(r.day).toBe(day);
      expect(r.card?.kind).toBe('list');
      expect(r.text).toMatch(/₹/);
    });
  }
  it('a day with no bills says so', async () => {
    const r = await say('25 december ki report');
    expect(r.day).toBe('2025-12-25');
    expect(r.text).toMatch(/कोई बिल नहीं/);
  });
  it('"kal ki report" is yesterday\'s sales', async () => {
    const r = await say('kal ki report');
    expect(r.nav).toBe('insights');
    expect(r.period).toBe('yesterday');
  });
  it('a credit line with a date is still credit', async () => {
    const r = await say('5 tarikh ko sharma ji ko 500 udhaar');
    expect(r.day).toBeUndefined();
  });
  it('the reply opens that day on Reports, and a period tab closes it', () => {
    ui.showReply({ text: 'x', buttons: [], nav: 'insights', day: '2026-12-05' });
    expect(ui.getUI().screen).toBe('insights');
    expect(ui.getUI().reportDay).toBe('2026-12-05');
    ui.setReportPeriod('week');
    expect(ui.getUI().reportDay).toBeNull();
  });
});
