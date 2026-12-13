import type { Batch, Medicine, SaleUnit } from './types';
import { sameComposition } from './salts';

export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** A batch is unsellable once its expiry month is before the current month. */
export const isExpired = (b: Batch, today: Date = new Date()) => b.expiry < monthKey(today);

/** For stock arriving: 'expired' when the expiry month is this month or earlier, 'soon' when under 3 months away. */
export function expiryProblem(expiry: string, today: Date = new Date()): 'expired' | 'soon' | null {
  if (expiry <= monthKey(today)) return 'expired';
  const soon = new Date(today.getFullYear(), today.getMonth() + 3, 1);
  return expiry < monthKey(soon) ? 'soon' : null;
}

export function toBase(med: Medicine, qty: number, unit: SaleUnit): number {
  // "ढाई पत्ते", "आधा पत्ता": whole tablets, never 7.5 of one.
  return unit === 'strip' ? Math.round(qty * med.packSize) : Math.round(qty);
}

export function stockOf(medId: string, batches: Batch[], today: Date = new Date()): number {
  return batches.filter((b) => b.medicineId === medId && !isExpired(b, today)).reduce((n, b) => n + b.qty, 0);
}

/** Takes stock earliest expiry first, skipping expired and empty batches. */
export function allocateFEFO(medId: string, qtyBase: number, batches: Batch[], today: Date = new Date()): { allocations: { batchId: string; qty: number }[]; short: number } {
  const usable = batches
    .filter((b) => b.medicineId === medId && b.qty > 0 && !isExpired(b, today))
    .sort((a, b) => a.expiry.localeCompare(b.expiry) || a.receivedAt - b.receivedAt);
  let need = qtyBase;
  const allocations: { batchId: string; qty: number }[] = [];
  for (const b of usable) {
    if (need <= 0) break;
    const take = Math.min(b.qty, need);
    allocations.push({ batchId: b.id, qty: take });
    need -= take;
  }
  return { allocations, short: need };
}

export function lineAmount(med: Medicine, batch: Batch, qtyBase: number): number {
  return Math.round((batch.mrp / med.packSize) * qtyBase * 100) / 100;
}

export function lowStock(meds: Medicine[], batches: Batch[], today: Date = new Date()): Medicine[] {
  return meds.filter((m) => stockOf(m.id, batches, today) < m.reorderLevel * m.packSize);
}

export type StockStatus = 'out' | 'low' | 'expiring' | 'ok';
/** Each medicine's stock, status and value at MRP, and the totals the Stock screen and the voice reply both show. */
export function stockSummary(meds: Medicine[], batches: Batch[], today: Date = new Date()) {
  const low = new Set(lowStock(meds, batches, today).map((m) => m.id));
  const soon = new Set(nearExpiry(batches, today).map((b) => b.medicineId));
  const each = new Map(meds.map((m) => {
    const qty = stockOf(m.id, batches, today);
    const status: StockStatus = qty === 0 ? 'out' : low.has(m.id) ? 'low' : soon.has(m.id) ? 'expiring' : 'ok';
    const value = m.unit === 'strip' ? (qty / m.packSize) * m.mrp : qty * m.mrp;
    return [m.id, { qty, status, value }] as const;
  }));
  const withStatus = (st: StockStatus) => meds.filter((m) => each.get(m.id)!.status === st);
  return { each, soon, all: meds.length, low: withStatus('low'), out: withStatus('out'), expiring: soon.size, value: [...each.values()].reduce((n, x) => n + x.value, 0) };
}

/** Batches with stock whose expiry month starts within `days` days. */
export function nearExpiry(batches: Batch[], today: Date = new Date(), days = 60): Batch[] {
  const limit = today.getTime() + days * 86400000;
  return batches
    .filter((b) => b.qty > 0 && !isExpired(b, today))
    .filter((b) => {
      const [y, m] = b.expiry.split('-').map(Number);
      return new Date(y, m - 1, 1).getTime() <= limit;
    })
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
}

export function substitutes(med: Medicine, meds: Medicine[], batches: Batch[], today: Date = new Date()): Medicine[] {
  return meds.filter((m) => m.id !== med.id && sameComposition(m.salt, med.salt) && stockOf(m.id, batches, today) > 0);
}
