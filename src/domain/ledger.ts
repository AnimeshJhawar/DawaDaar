import type { LedgerEntry } from './types';

export function balance(customerId: string, ledger: LedgerEntry[]): number {
  return ledger.filter((e) => e.customerId === customerId).reduce((n, e) => n + e.amount, 0);
}
