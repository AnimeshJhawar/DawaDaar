export type Lang = 'hi' | 'en';
export type Unit = 'strip' | 'bottle' | 'tube';
export type SaleUnit = 'strip' | 'tablet' | 'piece';
export type Screen = 'home' | 'bill' | 'stock' | 'orders' | 'udhaar' | 'insights' | 'more' | 'customer' | 'help';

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
  /** Saved while a voice session was open. Older bills have none. */
  byVoice?: boolean;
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
  /** A same-salt medicine offered at the bill in its place, and whether the customer took it. */
  sub?: { medicineId: string; taken: boolean };
}

export interface Supplier { id: string; name: string; phone: string | null }
export interface Customer { id: string; name: string; phone: string | null }
export interface Stockout { id: string; medicineId: string; at: number }
export interface OrderLine {
  id: string;
  medicineId: string;
  /** In strips or pieces. */
  qty: number;
  supplierId: string | null;
  status: 'open' | 'sent' | 'received';
  at: number;
}
export interface RefillRequest {
  id: string;
  at: number;
  transcript: string;
  audio: Blob | null;
  items: { medicineId: string | null; status: 'pending' | 'hai' | 'nahi'; demandId: string | null }[];
}
/** A medicine waiting on the open bill; batches are chosen when the bill is saved. */
export interface OpenLine { medicineId: string; qty: number; saleUnit: SaleUnit }

export type UndoOp =
  | { kind: 'remove'; coll: 'demand' | 'orders' | 'ledger' | 'customers' | 'suppliers' | 'meds' | 'requests'; id: string }
  | { kind: 'bill'; billId: string }
  | { kind: 'stockout'; id: string; zeroed: { batchId: string; qty: number }[] }
  | { kind: 'stockin'; batchId: string; qty: number; reopened: string[]; prevMrp: number; trimmed?: { id: string; qty: number; left?: number }[] }
  | { kind: 'orderQty'; id: string; prevQty: number }
  | { kind: 'sent'; ids: string[] }
  | { kind: 'restoreOrder'; line: OrderLine }
  | { kind: 'answer'; reqId: string; index: number; demandId: string | null };

export interface Activity { id: string; at: number; textHi: string; textEn: string; undo: UndoOp | null; undone: boolean }

/** One line of a conversation with the assistant. card: the table or chart the reply showed, kept for the newest few. */
export interface ChatTurn { who: 'me' | 'app'; text: string; card?: unknown }
/** A past conversation, one customer each, kept for looking back. saved: the activity entries its lines made. */
export interface Chat { id: string; startedAt: number; turns: ChatTurn[]; saved: string[] }

export interface AppState {
  version: 1;
  lang: Lang;
  shopName: string;
  /** Set only on the demo shop: its version, so a returning visitor gets the current one. */
  demo?: number;
  /** The day the demo shop was built (YYYY-MM-DD): on a later day it is built again, so "today" has a day's sales. */
  demoDay?: string;
  meds: Medicine[];
  batches: Batch[];
  bills: Bill[];
  demand: Demand[];
  stockouts: Stockout[];
  orders: OrderLine[];
  suppliers: Supplier[];
  customers: Customer[];
  ledger: LedgerEntry[];
  requests: RefillRequest[];
  activity: Activity[];
  /** The assistant's conversations, oldest first. Absent in a shop saved before they were kept. */
  chats?: Chat[];
  openBill: OpenLine[];
  /** Who the open bill is for ("शर्मा जी का बिल बनाओ"); null or absent for a walk-in customer. */
  billFor?: string | null;
}
