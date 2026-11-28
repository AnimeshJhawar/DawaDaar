export type Lang = 'hi' | 'en';
export type Unit = 'strip' | 'bottle' | 'tube';
export type SaleUnit = 'strip' | 'tablet' | 'piece';
export type Screen = 'home' | 'bill' | 'stock' | 'orders' | 'udhaar' | 'insights' | 'more' | 'customer';

export interface Medicine {
  id: string;
  name: string;
  nameHi: string;
  salt: string;
  unit: Unit;
  /** Tablets per strip for strip medicines; 1 for bottles and tubes. */
  packSize: number;
  /** MRP per strip or piece, inclusive of taxes. */
  mrp: number;
  /** In strips or pieces. */
  reorderLevel: number;
  defaultSupplierId: string | null;
  /** Words that tell look-alikes apart (650, 10, LC). */
  variant: string[];
  /** Spoken name words in Latin and Devanagari, including the salt. */
  base: string[];
}

export interface Batch {
  id: string;
  medicineId: string;
  batchNo: string | null;
  /** Expiry month, YYYY-MM. */
  expiry: string;
  /** In base units: tablets for strip medicines, pieces otherwise. */
  qty: number;
  mrp: number;
  supplierId: string | null;
  receivedAt: number;
}

export interface BillLine {
  medicineId: string;
  batchId: string;
  /** In base units. */
  qty: number;
  saleUnit: SaleUnit;
  amount: number;
}

export interface Bill {
  id: string;
  at: number;
  lines: BillLine[];
  total: number;
  payment: 'cash' | 'upi' | 'udhaar';
  customerId: string | null;
}

export interface LedgerEntry {
  id: string;
  customerId: string;
  at: number;
  /** Positive when the customer owes more, negative when they pay. */
  amount: number;
  billId: string | null;
}

export interface Demand {
  id: string;
  medicineId: string;
  at: number;
  /** In base units. */
  qty: number;
  source: 'counter' | 'bill' | 'customer';
}
