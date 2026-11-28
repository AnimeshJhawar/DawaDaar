import { describe, expect, it } from 'vitest';
import { allocateFEFO, lineAmount, lowStock, nearExpiry, stockOf, substitutes, toBase } from '../src/domain/inventory';
import type { Batch } from '../src/domain/types';
import { MEDS, med } from './fixtures';

const TODAY = new Date(2026, 10, 28);
const b = (id: string, medicineId: string, expiry: string, qty: number, mrp = 30): Batch => ({ id, medicineId, batchNo: null, expiry, qty, mrp, supplierId: null, receivedAt: 0 });
const DOLO = [b('B1', 'dolo650', '2027-01', 20), b('B2', 'dolo650', '2026-12', 15), b('BX', 'dolo650', '2026-10', 50)];

describe('stock and FEFO', () => {
  it('counts only unexpired stock', () => {
    expect(stockOf('dolo650', DOLO, TODAY)).toBe(35);
  });
  it('takes the earliest expiry first', () => {
    expect(allocateFEFO('dolo650', 25, DOLO, TODAY)).toEqual({ allocations: [{ batchId: 'B2', qty: 15 }, { batchId: 'B1', qty: 10 }], short: 0 });
  });
  it('reports what it could not supply', () => {
    expect(allocateFEFO('dolo650', 40, DOLO, TODAY).short).toBe(5);
  });
  it('never takes from an expired batch', () => {
    const r = allocateFEFO('dolo650', 40, DOLO, TODAY);
    expect(r.allocations.map((a) => a.batchId)).not.toContain('BX');
  });
});

describe('units and prices', () => {
  const dolo = { ...med('dolo650'), packSize: 15, mrp: 33 };
  it('converts strips to tablets', () => expect(toBase(dolo, 2, 'strip')).toBe(30));
  it('keeps loose tablets as they are', () => expect(toBase(dolo, 5, 'tablet')).toBe(5));
  it('treats a bottle as one piece', () => expect(toBase(med('benadryl'), 2, 'piece')).toBe(2));
  it('prices loose tablets from the strip MRP', () => expect(lineAmount(dolo, b('B1', 'dolo650', '2027-01', 30, 33), 5)).toBe(11));
  it('prices whole strips', () => expect(lineAmount(dolo, b('B1', 'dolo650', '2027-01', 30, 33), 30)).toBe(66));
});

describe('lists', () => {
  it('finds batches expiring within 60 days', () => {
    const list = nearExpiry([b('A', 'dolo650', '2027-01', 5), b('C', 'telma40', '2027-06', 5), b('D', 'crocin', '2026-12', 0)], TODAY);
    expect(list.map((x) => x.id)).toEqual(['A']);
  });
  it('flags stock below the reorder level', () => {
    const low = lowStock(MEDS, [b('A', 'dolo650', '2027-05', 30), b('C', 'telma40', '2027-05', 200)], TODAY);
    expect(low.map((m) => m.id)).toContain('dolo650');
    expect(low.map((m) => m.id)).not.toContain('telma40');
  });
  it('suggests a same-salt medicine that is in stock', () => {
    expect(substitutes(med('dolo650'), MEDS, [b('C', 'crocin', '2027-05', 10)], TODAY).map((m) => m.id)).toEqual(['crocin']);
  });
  it('suggests nothing when the same-salt medicine is out of stock', () => {
    expect(substitutes(med('dolo650'), MEDS, [], TODAY)).toEqual([]);
  });
});
