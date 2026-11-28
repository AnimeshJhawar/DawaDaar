import { describe, expect, it } from 'vitest';
import { balance } from '../src/domain/ledger';
import { mostMissed, salesByDay, topSellers } from '../src/domain/insights';
import type { Bill } from '../src/domain/types';
import { MEDS } from './fixtures';

const TODAY = new Date(2026, 10, 28, 15);
const bill = (daysAgo: number, total: number, medicineId = 'dolo650', qty = 15): Bill => ({
  id: `b${daysAgo}${total}`, at: new Date(2026, 10, 28 - daysAgo, 11).getTime(), total, payment: 'cash', customerId: null,
  lines: [{ medicineId, batchId: 'x', qty, saleUnit: 'strip', amount: total }],
});

describe('udhaar balance', () => {
  it('adds what is owed and subtracts what is paid', () => {
    expect(balance('c1', [
      { id: '1', customerId: 'c1', at: 0, amount: 200, billId: null },
      { id: '2', customerId: 'c1', at: 0, amount: -150, billId: null },
      { id: '3', customerId: 'c2', at: 0, amount: 999, billId: null },
    ])).toBe(50);
  });
});

describe('insights', () => {
  it('returns seven days with empty days filled', () => {
    const rows = salesByDay([bill(0, 100), bill(0, 50), bill(2, 70)], TODAY);
    expect(rows).toHaveLength(7);
    expect(rows[6]).toEqual({ date: '2026-11-28', total: 150, count: 2 });
    expect(rows[4]).toEqual({ date: '2026-11-26', total: 70, count: 1 });
    expect(rows[5]).toEqual({ date: '2026-11-27', total: 0, count: 0 });
  });
  it('ranks top sellers by amount', () => {
    const top = topSellers([bill(0, 100, 'dolo650'), bill(1, 300, 'telma40'), bill(1, 50, 'dolo650')], MEDS, 2);
    expect(top.map((t) => t.medicine.id)).toEqual(['telma40', 'dolo650']);
    expect(top[1].amount).toBe(150);
  });
  it('ranks the most missed medicines', () => {
    const d = (medicineId: string) => ({ id: medicineId + Math.random(), medicineId, at: 0, qty: 1, source: 'counter' as const });
    const top = mostMissed([d('telma40'), d('dolo650'), d('dolo650')], MEDS);
    expect(top[0]).toEqual({ medicine: MEDS.find((m) => m.id === 'dolo650'), count: 2 });
  });
});
