// The shop's account with each supplier, and what each one has sent and been asked for.

import type { AppState, Batch, OrderLine, SupplierEntry } from './types';

/** What the shop owes a supplier: their bills less what was paid to them. */
export function supplierBalance(supplierId: string, entries: SupplierEntry[]): number {
  return entries.filter((e) => e.supplierId === supplierId).reduce((n, e) => n + e.amount, 0);
}

export interface SupplierSummary {
  billed: number;
  paid: number;
  owed: number;
  /** Their bills and the payments to them, newest first. */
  entries: SupplierEntry[];
  /** Stock that came from them, newest first. */
  sent: Batch[];
  /** Orders placed with them, newest first, whatever their state. */
  orders: OrderLine[];
}

export function supplierSummary(s: Pick<AppState, 'supplierLedger' | 'batches' | 'orders'>, supplierId: string): SupplierSummary {
  const entries = (s.supplierLedger ?? []).filter((e) => e.supplierId === supplierId).sort((a, b) => b.at - a.at);
  const billed = entries.filter((e) => e.amount > 0).reduce((n, e) => n + e.amount, 0);
  const paid = entries.filter((e) => e.amount < 0).reduce((n, e) => n - e.amount, 0);
  return {
    billed, paid, owed: billed - paid, entries,
    sent: s.batches.filter((b) => b.supplierId === supplierId).sort((a, b) => b.receivedAt - a.receivedAt),
    orders: s.orders.filter((o) => o.supplierId === supplierId).sort((a, b) => b.at - a.at),
  };
}
