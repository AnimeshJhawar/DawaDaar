import { useSyncExternalStore } from 'react';
import { loadState, saveState } from '../data/db';
import { getOwner, getRole } from '../data/profile';
import { DEMO_VERSION, dayKey, demoState, emptyState } from '../data/seed';
import { allocateFEFO, expiryProblem, lineAmount, stockOf } from '../domain/inventory';
import { findMedicine, normalize } from '../domain/match';
import { medicineWords } from '../domain/words';
import { MISS_TEXT, REASON_TEXT, UNDO_SIGNAL_MS } from '../domain/feedback';
import type { Activity, AppState, Batch, Bill, Chat, ChatTurn, Customer, Demand, Lang, LedgerEntry, Medicine, Miss, OrderLine, Reason, RefillRequest, SaleUnit, Supplier, SupplierEntry, UndoOp } from '../domain/types';

let state: AppState = emptyState();
let persistent = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const id = () => crypto.randomUUID();
const now = () => Date.now();
const round = (n: number) => Math.round(n * 100) / 100;

export const getState = () => state;
/** How many times the open bill was thrown away or the shop itself replaced: what was said before one does not apply after it. */
let breaks = 0;
export const breakCount = () => breaks;
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function useAppState<T>(select: (s: AppState) => T): T {
  return select(useSyncExternalStore(subscribe, getState, getState));
}

/** Runs a change on a copy of the state, then publishes and schedules a save. */
function update<T>(fn: (s: AppState) => T): T {
  const next = structuredClone(state);
  const result = fn(next);
  state = next;
  listeners.forEach((l) => l());
  scheduleSave();
  return result;
}
/** Changes are written at most 300 ms after the first unsaved one, however often they come. A failed write is
 * tried again three times, a second apart; only then is the shop marked as not saved (the app says so). */
let failures = 0;
function scheduleSave() {
  if (!persistent || timer) return;
  timer = setTimeout(write, 300);
}
function write() {
  timer = null;
  void saveState(state).then(() => { failures = 0; }).catch(() => {
    failures++;
    if (failures <= 3) { timer = setTimeout(write, 1000); return; }
    persistent = false;
    listeners.forEach((l) => l());
  });
}
/** Writes any pending change now. */
export async function flush(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  if (persistent) await saveState(state);
}

// The same shop open in another tab: each tab writes the whole shop, so one would write over the other. Both are
// told, and the app says so (see App.tsx); nothing is merged or reloaded behind the owner's back.
const tabs = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('dawadar-shop') : null;
let twoTabs = false;
export const otherTabOpen = () => twoTabs;
if (tabs) {
  tabs.onmessage = (e: MessageEvent) => {
    const kind = (e.data as { kind?: string })?.kind;
    if (kind === 'hello') tabs.postMessage({ kind: 'here' });
    if ((kind === 'hello' || kind === 'here') && !twoTabs) { twoTabs = true; listeners.forEach((l) => l()); }
  };
  tabs.postMessage({ kind: 'hello' });
}
// The tab is hidden or closed: what is not yet written is written now.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush().catch(() => {}); });
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { void flush().catch(() => {}); });

function log(s: AppState, textHi: string, textEn: string, undo: UndoOp | null): Activity {
  const a: Activity = { id: id(), at: now(), textHi, textEn, undo, undone: false, by: { name: getOwner()?.name ?? '', role: getRole() } };
  s.activity.push(a);
  return a;
}
const medOf = (s: AppState, medId: string) => s.meds.find((m) => m.id === medId)!;
const qtyText = (m: Medicine, qtyBase: number) => {
  if (m.unit !== 'strip') return { hi: `${qtyBase} पीस`, en: `${qtyBase} pc` };
  if (qtyBase % m.packSize === 0) return { hi: `${qtyBase / m.packSize} पत्ते`, en: `${qtyBase / m.packSize} strip${qtyBase === m.packSize ? '' : 's'}` };
  return { hi: `${qtyBase} गोली`, en: `${qtyBase} tab` };
};

/** An older demo shop, or one built on an earlier day (a real shop never has the demo mark or the demo's suppliers). */
function staleDemo(s: AppState): boolean {
  if (s.demo === DEMO_VERSION) return s.demoDay !== dayKey(new Date());
  return s.demo !== undefined || s.suppliers.some((x) => x.id === 's-lakshmi');
}

export async function init(): Promise<{ persistent: boolean }> {
  const loaded = await loadState();
  persistent = loaded.persistent;
  const saved = loaded.state;
  state = saved && !staleDemo(saved) ? saved : { ...demoState(new Date()), ...(saved ? { lang: saved.lang } : {}) };
  breaks++;
  listeners.forEach((l) => l());
  if (state !== saved) scheduleSave();
  return { persistent };
}
export const isPersistent = () => persistent;

export function setLang(lang: Lang) { update((s) => { s.lang = lang; }); }
/** Whether the owner's recording of each spoken line is kept on the device (src/data/audio.ts). */
export function setKeepAudio(on: boolean) { update((s) => { s.keepAudio = on; }); }
export function setShareLog(on: boolean) { update((s) => { s.shareLog = on; }); }
export function setBackup(on: boolean) { update((s) => { s.backup = on; }); }
export function setKeepAwake(on: boolean) { update((s) => { s.keepAwake = on; }); }

// ---------- the assistant's conversations ----------
const KEEP_CHATS = 200;
/** Tables and charts are kept only in the newest conversations; older ones keep their lines. */
const KEEP_CARDS = 10;
const KEEP_TURNS = 100;
export function startChat(turns: ChatTurn[], startedAt = now()): void {
  update((s) => {
    const chats = [...(s.chats ?? []), { id: id(), startedAt, turns, saved: [] }].slice(-KEEP_CHATS);
    for (const c of chats.slice(0, -KEEP_CARDS)) for (const t of c.turns) delete t.card;
    s.chats = chats;
  });
}
/** Adds a line to the newest conversation, with the activity entries that line saved. */
export function addToChat(turn: ChatTurn, saved: string[] = []): void {
  update((s) => {
    const c = s.chats?.at(-1);
    if (!c) return;
    c.turns = [...c.turns, saved.length ? { ...turn, made: saved } : turn].slice(-KEEP_TURNS);
    c.saved.push(...saved.filter((x) => !c.saved.includes(x)));
  });
}
/** 👍 (good) or 👎 on a reply. One rating per reply: a second tap changes it. */
export function rateTurn(turnId: string, good: boolean): void {
  update((s) => {
    const found = turnIn(s, turnId);
    if (!found) return;
    const { turn, said } = found;
    turn.rated = good ? 'up' : 'down';
    if (good) delete turn.reason;
    const list = (s.feedback ??= []);
    const had = list.find((f) => f.turnId === turnId);
    // The owner's own tap replaces anything noted from what they did.
    if (had) { had.good = good; had.at = now(); delete had.auto; if (good) delete had.reason; } else list.push({ id: id(), at: now(), turnId, said, reply: turn.text, via: turn.via ?? null, good });
  });
}
/** A reply, the chat it is in, and the owner's line it answered. */
function turnIn(s: AppState, turnId: string): { chat: Chat; turn: ChatTurn; said: string } | null {
  for (const c of s.chats ?? []) {
    const i = c.turns.findIndex((t) => t.id === turnId);
    if (i < 0) continue;
    return { chat: c, turn: c.turns[i], said: [...c.turns.slice(0, i)].reverse().find((t) => t.who === 'me')?.text ?? '' };
  }
  return null;
}
/** The reply where the line behind turns[i] was read: the reply itself, or (when it answered a question, "yes") the
 * nearest reply before it that says how its line was read. */
export function readingOf(turns: ChatTurn[], i: number): string | null {
  for (let k = i; k >= 0; k--) if (turns[k].who === 'app' && turns[k].via && turns[k].id) return turns[k].id!;
  return turns[i]?.id ?? null;
}
/** A 👎 noted from what the owner did (see Miss), with no question. Never over a rating the owner gave, never twice. */
export function noteMiss(turnId: string, kind: Miss): void {
  if ((state.feedback ?? []).some((f) => f.turnId === turnId)) return;
  update((s) => {
    const found = turnIn(s, turnId);
    if (!found || found.turn.who !== 'app') return;
    (s.feedback ??= []).push({ id: id(), at: now(), turnId, said: found.said, reply: found.turn.text, via: found.turn.via ?? null, good: false, auto: kind });
  });
}
/** The one reason tapped on a 👎. */
export function setReason(turnId: string, reason: Reason): void {
  update((s) => {
    const f = (s.feedback ?? []).find((x) => x.turnId === turnId && !x.good);
    const found = turnIn(s, turnId);
    if (!f || !found) return;
    f.reason = reason;
    found.turn.reason = reason;
  });
}
/** The owner's answer to "did I understand everything right?" about a whole conversation. */
export function rateChat(chatId: string, good: boolean): void {
  update((s) => {
    const c = (s.chats ?? []).find((x) => x.id === chatId);
    if (!c) return;
    const list = (s.feedback ??= []);
    const turnId = `chat:${chatId}`;
    const had = list.find((f) => f.turnId === turnId);
    const first = c.turns.find((t) => t.who === 'me')?.text ?? '';
    if (had) { had.good = good; had.at = now(); } else list.push({ id: id(), at: now(), turnId, said: first, reply: '', via: null, good });
  });
}
/** The question about a conversation was shown now. */
export function markAsked(at: number): void { update((s) => { s.feedbackAskedAt = at; }); }
/** The ratings as plain text, for the owner to copy and share if they choose. */
export function feedbackText(l: Lang): string {
  const hi = l === 'hi';
  return (state.feedback ?? []).map((f) => {
    const what = f.turnId.startsWith('chat:') ? (hi ? `पूरी बातचीत, "${f.said}" से` : `whole conversation from "${f.said}"`) : `"${f.said}" → "${f.reply}"`;
    const why = [f.via ? `(${f.via})` : '', f.reason ? REASON_TEXT[f.reason][l] : '', f.auto ? `${hi ? 'नोट' : 'noted'}: ${MISS_TEXT[f.auto][l]}` : ''].filter(Boolean).join(', ');
    return `${f.good ? '👍' : '👎'} ${what}${why ? ` ${why}` : ''}, ${new Date(f.at).toLocaleString(hi ? 'hi-IN' : 'en-IN')}`;
  }).join('\n');
}
export function clearChats(): void { update((s) => { s.chats = []; delete s.feedback; }); }
export function resetDemo() { breaks++; update((s) => { Object.assign(s, demoState(new Date()), { lang: s.lang }); delete s.feedback; }); }
export function startEmpty() { breaks++; update((s) => { Object.assign(s, emptyState(), { lang: s.lang }); delete s.demo; delete s.demoDay; delete s.feedback; }); }

// ---------- open bill ----------
const inBill = (s: AppState, medId: string) => s.openBill.filter((l) => l.medicineId === medId).reduce((n, l) => n + l.qty, 0);

/** Adds up to what is in stock; returns what was added and what was short. */
export function addToBill(medId: string, qtyBase: number, saleUnit: SaleUnit): { added: number; short: number } {
  return update((s) => {
    const available = Math.max(0, stockOf(medId, s.batches) - inBill(s, medId));
    const added = Math.min(qtyBase, available);
    if (added > 0) {
      const line = s.openBill.find((l) => l.medicineId === medId);
      const m = medOf(s, medId);
      if (line) {
        line.qty += added;
        line.saleUnit = m.unit !== 'strip' ? 'piece' : line.qty % m.packSize === 0 ? 'strip' : 'tablet';
      } else s.openBill.push({ medicineId: medId, qty: added, saleUnit });
    }
    return { added, short: qtyBase - added };
  });
}
/** Sets a bill line's quantity by tap, capped at stock; 0 removes it. */
export function setBillQty(medId: string, qtyBase: number) {
  update((s) => {
    const line = s.openBill.find((l) => l.medicineId === medId);
    if (!line) return;
    line.qty = Math.max(0, Math.min(qtyBase, stockOf(medId, s.batches)));
    const m = medOf(s, medId);
    line.saleUnit = m.unit !== 'strip' ? 'piece' : line.qty % m.packSize === 0 ? 'strip' : 'tablet';
    if (line.qty === 0) s.openBill = s.openBill.filter((l) => l !== line);
  });
}
export function removeFromBill(medId: string) { update((s) => { s.openBill = s.openBill.filter((l) => l.medicineId !== medId); }); }
export function cancelBill() { breaks++; update((s) => { s.openBill = []; s.billFor = null; }); }
/** Names who the open bill is for: the customer's name as on the list, or as said for someone new. */
export function setBillFor(name: string | null) { update((s) => { s.billFor = name; }); }
export type PricedLine = { medicineId: string; qty: number; amount: number; short: number; parts: { batchId: string; qty: number; amount: number }[] };
/** Prices the open bill exactly as it would be saved: each line from the batches that expire first, at those batches' MRP. */
export function priceOpenBill(s: AppState = state): { lines: PricedLine[]; total: number; short: number } {
  const work = s.batches.map((b) => ({ ...b }));
  const lines = s.openBill.map((open): PricedLine => {
    const m = medOf(s, open.medicineId);
    const { allocations, short } = allocateFEFO(open.medicineId, open.qty, work);
    const parts = allocations.map((a) => {
      const b = work.find((x) => x.id === a.batchId)!;
      b.qty -= a.qty;
      return { batchId: b.id, qty: a.qty, amount: lineAmount(m, b, a.qty) };
    });
    return { medicineId: open.medicineId, qty: open.qty, amount: round(parts.reduce((n, p) => n + p.amount, 0)), short, parts };
  });
  return { lines, total: round(lines.reduce((n, l) => n + l.amount, 0)), short: lines.reduce((n, l) => n + l.short, 0) };
}
export function openBillTotal(s: AppState = state): number {
  return priceOpenBill(s).total;
}
/** Cuts open-bill lines down to what is still in stock; returns what was cut per medicine. */
export function trimOpenBill(): { medicineId: string; missing: number }[] {
  const cut = priceOpenBill().lines.filter((l) => l.short > 0).map((l) => ({ medicineId: l.medicineId, missing: l.short }));
  if (!cut.length) return cut;
  update((s) => {
    for (const c of cut) {
      const line = s.openBill.find((l) => l.medicineId === c.medicineId);
      if (line) line.qty -= c.missing;
    }
    s.openBill = s.openBill.filter((l) => l.qty > 0);
  });
  return cut;
}

/** Saves the open bill: stock is taken earliest expiry first and udhaar goes to the customer's ledger. Returns null when stock can no longer fill it. */
export function finishBill(payment: Bill['payment'], customerId: string | null, byVoice = false): Bill | null {
  const priced = priceOpenBill();
  if (!priced.lines.length || priced.short > 0) return null;
  return update((s) => {
    s.billFor = null;
    const lines: Bill['lines'] = [];
    for (const p of priced.lines) {
      const open = s.openBill.find((l) => l.medicineId === p.medicineId)!;
      for (const part of p.parts) {
        s.batches.find((x) => x.id === part.batchId)!.qty -= part.qty;
        lines.push({ medicineId: p.medicineId, batchId: part.batchId, qty: part.qty, saleUnit: open.saleUnit, amount: part.amount });
      }
    }
    const bill: Bill = { id: id(), at: now(), lines, total: round(lines.reduce((n, l) => n + l.amount, 0)), payment, customerId, byVoice };
    s.bills.push(bill);
    if (payment === 'udhaar' && customerId) s.ledger.push({ id: id(), customerId, at: bill.at, amount: bill.total, billId: bill.id });
    s.openBill = [];
    const who = customerId ? s.customers.find((c) => c.id === customerId)?.name ?? '' : '';
    const pay = { cash: ['नकद', 'cash'], upi: ['UPI', 'UPI'], udhaar: [`उधार ${who}`, `credit ${who}`] }[payment];
    log(s, `बिल ₹${bill.total} (${pay[0].trim()})`, `Bill ₹${bill.total} (${pay[1].trim()})`, { kind: 'bill', billId: bill.id });
    return bill;
  });
}

// ---------- demand, stock-out, stock-in ----------
export function recordDemand(medId: string, qtyBase: number, source: Demand['source']): Demand {
  return update((s) => {
    const d: Demand = { id: id(), medicineId: medId, at: now(), qty: qtyBase, source };
    s.demand.push(d);
    const m = medOf(s, medId);
    log(s, `${m.nameHi}: ग्राहक को नहीं मिली`, `${m.name}: missed sale`, { kind: 'remove', coll: 'demand', id: d.id });
    return d;
  });
}

/** Keeps, on a missed sale, the same-salt medicine offered in its place and whether it was taken. Not logged: it changes nothing to undo. */
export function noteSubstitute(demandId: string, medicineId: string, taken: boolean) {
  update((s) => { const d = s.demand.find((x) => x.id === demandId); if (d) d.sub = { medicineId, taken }; });
}

/** Notes that a medicine ran out; with zeroStock, sets its remaining recorded stock to zero. */
export function recordStockout(medId: string, zeroStock: boolean) {
  return update((s) => {
    const zeroed: { batchId: string; qty: number }[] = [];
    if (zeroStock) for (const b of s.batches) if (b.medicineId === medId && b.qty > 0) { zeroed.push({ batchId: b.id, qty: b.qty }); b.qty = 0; }
    const rec = { id: id(), medicineId: medId, at: now() };
    s.stockouts.push(rec);
    const m = medOf(s, medId);
    log(s, `${m.nameHi}: स्टॉक खत्म`, `${m.name}: out of stock`, { kind: 'stockout', id: rec.id, zeroed });
    return rec;
  });
}

export function stockIn(input: { medicineId: string; qtyBase: number; batchNo: string | null; expiry: string; mrp: number; supplierId: string | null }): Batch {
  if (expiryProblem(input.expiry) === 'expired') throw new Error('Stock that has already expired cannot be added.');
  return update((s) => {
    const m = medOf(s, input.medicineId);
    const batch: Batch = { id: id(), medicineId: m.id, batchNo: input.batchNo, expiry: input.expiry, qty: input.qtyBase, mrp: input.mrp, supplierId: input.supplierId, receivedAt: now() };
    s.batches.push(batch);
    const reopened: string[] = [];
    const trimmed: { id: string; qty: number; left: number }[] = [];
    // What came in fills the order; a part delivery leaves the rest on order.
    let came = m.unit === 'strip' ? input.qtyBase / m.packSize : input.qtyBase;
    for (const o of s.orders) {
      if (o.medicineId !== m.id || o.status === 'received') continue;
      if (came >= o.qty) { came -= o.qty; reopened.push(o.id); o.status = 'received'; continue; }
      if (came > 0) { const left = Math.ceil(o.qty - came); trimmed.push({ id: o.id, qty: o.qty, left }); o.qty = left; came = 0; }
    }
    const prevMrp = m.mrp;
    m.mrp = input.mrp;
    const q = qtyText(m, input.qtyBase);
    log(s, `${m.nameHi}: ${q.hi} आए`, `${m.name}: ${q.en} received`, { kind: 'stockin', batchId: batch.id, qty: input.qtyBase, reopened, prevMrp, trimmed });
    return batch;
  });
}

// ---------- orders ----------
export function addOrder(medId: string, qty: number, supplierId: string | null = null): { replaced: OrderLine | null; line: OrderLine } {
  return update((s) => {
    const existing = s.orders.find((o) => o.medicineId === medId && o.status === 'open');
    if (existing) return { replaced: existing, line: existing };
    const m = medOf(s, medId);
    const line: OrderLine = { id: id(), medicineId: medId, qty, supplierId: supplierId ?? m.defaultSupplierId, status: 'open', at: now() };
    s.orders.push(line);
    log(s, `${m.nameHi}: ${qty} ऑर्डर में`, `${m.name}: ${qty} added to orders`, { kind: 'remove', coll: 'orders', id: line.id });
    return { replaced: null, line };
  });
}
export function setOrderQty(orderId: string, qty: number) {
  update((s) => {
    const o = s.orders.find((x) => x.id === orderId);
    if (!o) return;
    const prevQty = o.qty;
    o.qty = qty;
    const m = medOf(s, o.medicineId);
    log(s, `${m.nameHi}: ऑर्डर ${prevQty} से ${qty}`, `${m.name}: order ${prevQty} to ${qty}`, { kind: 'orderQty', id: o.id, prevQty });
  });
}
export function removeOrder(orderId: string) {
  update((s) => {
    const line = s.orders.find((o) => o.id === orderId);
    if (!line) return;
    s.orders = s.orders.filter((o) => o.id !== orderId);
    const m = medOf(s, line.medicineId);
    log(s, `${m.nameHi}: ऑर्डर से हटाया`, `${m.name}: removed from orders`, { kind: 'restoreOrder', line });
  });
}
export function markSent(orderIds: string[]) {
  update((s) => {
    for (const o of s.orders) if (orderIds.includes(o.id)) o.status = 'sent';
    log(s, 'ऑर्डर लिस्ट भेजी', 'Order list sent', { kind: 'sent', ids: orderIds });
  });
}

// ---------- people and money ----------
export function addCustomer(name: string, phone: string | null = null): Customer {
  return update((s) => {
    const digits = phone?.replace(/\D/g, '').slice(-10) ?? '';
    const c: Customer = { id: id(), name: name.trim(), phone: digits.length === 10 ? digits : null };
    s.customers.push(c);
    log(s, `नया ग्राहक: ${c.name}`, `New customer: ${c.name}`, { kind: 'remove', coll: 'customers', id: c.id });
    return c;
  });
}
export function addSupplier(name: string): Supplier {
  return update((s) => {
    const x: Supplier = { id: id(), name: name.trim(), phone: null };
    s.suppliers.push(x);
    log(s, `नया सप्लायर: ${x.name}`, `New supplier: ${x.name}`, { kind: 'remove', coll: 'suppliers', id: x.id });
    return x;
  });
}
/** A bill from a supplier (positive) or a payment to one (negative). */
export function addSupplierEntry(supplierId: string, amount: number): SupplierEntry {
  return update((s) => {
    const e: SupplierEntry = { id: id(), supplierId, at: now(), amount };
    (s.supplierLedger ??= []).push(e);
    const n = s.suppliers.find((x) => x.id === supplierId)?.name ?? '';
    log(s, amount >= 0 ? `${n}: ₹${amount} का बिल` : `${n} को ₹${-amount} दिए`, amount >= 0 ? `${n}: bill of ₹${amount}` : `Paid ${n} ₹${-amount}`, { kind: 'remove', coll: 'supplierLedger', id: e.id });
    return e;
  });
}
export function addLedger(customerId: string, amount: number, billId: string | null): LedgerEntry {
  return update((s) => {
    const e: LedgerEntry = { id: id(), customerId, at: now(), amount, billId };
    s.ledger.push(e);
    const c = s.customers.find((x) => x.id === customerId);
    const n = c?.name ?? '';
    log(s, amount >= 0 ? `${n}: ₹${amount} उधार` : `${n}: ₹${-amount} जमा`, amount >= 0 ? `${n}: ₹${amount} on credit` : `${n}: paid ₹${-amount}`, { kind: 'remove', coll: 'ledger', id: e.id });
    return e;
  });
}

export function addMedicine(input: Omit<Medicine, 'id' | 'base' | 'variant'> & { saltHi?: string }): Medicine {
  return update((s) => {
    const { saltHi, ...rest } = input;
    const m: Medicine = { ...rest, id: id(), ...medicineWords(input.name, input.nameHi, input.salt, saltHi) };
    s.meds.push(m);
    log(s, `नई दवा: ${m.nameHi}`, `New medicine: ${m.name}`, { kind: 'remove', coll: 'meds', id: m.id });
    return m;
  });
}

// ---------- customer refill requests ----------
/** Medicines customers are still waiting to hear about. */
export const requestsWaiting = (s: AppState = state): number => s.requests.reduce((n, r) => n + r.items.filter((i) => i.status === 'pending').length, 0);
export function addRequest(transcript: string, audio: Blob | null): RefillRequest {
  return update((s) => {
    const match = transcript ? findMedicine(normalize(transcript).split(' '), s.meds) : { status: 'none' as const };
    const meds = match.status === 'one' ? [match.medicine] : match.status === 'many' ? match.medicines : [];
    const req: RefillRequest = {
      id: id(), at: now(), transcript, audio,
      items: meds.length ? meds.map((m) => ({ medicineId: m.id, status: 'pending' as const, demandId: null })) : [{ medicineId: null, status: 'pending', demandId: null }],
    };
    s.requests.push(req);
    log(s, `ग्राहक का सवाल: ${transcript || 'आवाज़ संदेश'}`, `Customer request: ${transcript || 'voice note'}`, { kind: 'remove', coll: 'requests', id: req.id });
    return req;
  });
}
/** Answers one medicine in a request; a "no" is a missed sale. */
export function answerRequest(reqId: string, index: number, inStock: boolean) {
  update((s) => {
    const req = s.requests.find((r) => r.id === reqId);
    if (!req || !req.items[index]) return;
    const item = req.items[index];
    item.status = inStock ? 'hai' : 'nahi';
    let demandId: string | null = null;
    if (!inStock && item.medicineId) {
      const m = medOf(s, item.medicineId);
      const d: Demand = { id: id(), medicineId: m.id, at: now(), qty: m.packSize, source: 'customer' };
      s.demand.push(d);
      demandId = d.id;
    }
    item.demandId = demandId;
    const name = item.medicineId ? medOf(s, item.medicineId) : null;
    log(s, `ग्राहक को जवाब: ${name?.nameHi ?? 'दवा'} ${inStock ? 'है' : 'नहीं है'}`, `Told customer: ${name?.name ?? 'medicine'} ${inStock ? 'in stock' : 'not in stock'}`, { kind: 'answer', reqId, index, demandId });
  });
}

// ---------- undo ----------
/** True when other records still point at the medicine, customer or supplier, so removing it would orphan them. */
function inUse(s: AppState, coll: string, recId: string): boolean {
  if (coll === 'meds') {
    return s.batches.some((b) => b.medicineId === recId) || s.openBill.some((l) => l.medicineId === recId)
      || s.bills.some((b) => b.lines.some((l) => l.medicineId === recId)) || s.orders.some((o) => o.medicineId === recId)
      || s.demand.some((d) => d.medicineId === recId) || s.stockouts.some((x) => x.medicineId === recId)
      || s.requests.some((r) => r.items.some((i) => i.medicineId === recId));
  }
  if (coll === 'customers') return s.ledger.some((e) => e.customerId === recId) || s.bills.some((b) => b.customerId === recId);
  if (coll === 'suppliers') return s.batches.some((b) => b.supplierId === recId) || s.orders.some((o) => o.supplierId === recId) || s.meds.some((m) => m.defaultSupplierId === recId)
    || (s.supplierLedger ?? []).some((e) => e.supplierId === recId);
  return false;
}
export function undo(activityId: string): { ok: boolean; reasonKey?: string } {
  const a = state.activity.find((x) => x.id === activityId);
  if (!a || a.undone || !a.undo) return { ok: false, reasonKey: 'undoNotPossible' };
  // Staff cannot take back what the Owner wrote; the Owner can take back anyone's.
  // An entry from before roles has no stamp: it was the Owner's, as every device was.
  if ((a.by?.role ?? 'owner') === 'owner' && getRole() === 'staff') return { ok: false, reasonKey: 'undoOwnerOnly' };
  const op = a.undo;
  if (op.kind === 'stockin') {
    const b = state.batches.find((x) => x.id === op.batchId);
    if (!b || b.qty < op.qty) return { ok: false, reasonKey: 'undoStockUsed' };
  }
  if (op.kind === 'remove' && inUse(state, op.coll, op.id)) return { ok: false, reasonKey: 'undoInUse' };
  update((s) => {
    switch (op.kind) {
      case 'remove':
        (s[op.coll] as { id: string }[]) = ((s[op.coll] ?? []) as { id: string }[]).filter((x) => x.id !== op.id);
        break;
      case 'bill': {
        const bill = s.bills.find((b) => b.id === op.billId);
        if (bill) for (const l of bill.lines) { const b = s.batches.find((x) => x.id === l.batchId); if (b) b.qty += l.qty; }
        s.bills = s.bills.filter((b) => b.id !== op.billId);
        s.ledger = s.ledger.filter((e) => e.billId !== op.billId);
        break;
      }
      case 'stockout':
        for (const z of op.zeroed) { const b = s.batches.find((x) => x.id === z.batchId); if (b) b.qty += z.qty; }
        s.stockouts = s.stockouts.filter((x) => x.id !== op.id);
        break;
      case 'stockin': {
        const b = s.batches.find((x) => x.id === op.batchId)!;
        s.batches = s.batches.filter((x) => x.id !== op.batchId);
        for (const o of s.orders) if (op.reopened.includes(o.id)) o.status = 'open';
        for (const t of op.trimmed ?? []) { const o = s.orders.find((x) => x.id === t.id); if (o && (t.left === undefined || o.qty === t.left)) o.qty = t.qty; }
        const m = s.meds.find((x) => x.id === b.medicineId);
        if (m) m.mrp = op.prevMrp;
        break;
      }
      case 'orderQty': {
        const o = s.orders.find((x) => x.id === op.id);
        if (o) o.qty = op.prevQty;
        break;
      }
      case 'restoreOrder':
        s.orders.push(op.line);
        break;
      case 'sent':
        for (const o of s.orders) if (op.ids.includes(o.id) && o.status === 'sent') o.status = 'open';
        break;
      case 'answer': {
        const r = s.requests.find((x) => x.id === op.reqId);
        if (r?.items[op.index]) { r.items[op.index].status = 'pending'; r.items[op.index].demandId = null; }
        if (op.demandId) s.demand = s.demand.filter((d) => d.id !== op.demandId);
        break;
      }
    }
    const act = s.activity.find((x) => x.id === activityId);
    if (act) act.undone = true;
  });
  // Undone soon after a spoken line saved it: that line was most likely read wrong.
  if (now() - a.at <= UNDO_SIGNAL_MS) {
    const chat = (state.chats ?? []).find((c) => c.turns.some((t) => t.made?.includes(activityId)));
    const by = chat ? readingOf(chat.turns, chat.turns.findIndex((t) => t.made?.includes(activityId))) : null;
    if (by) noteMiss(by, 'undone');
  }
  return { ok: true };
}
