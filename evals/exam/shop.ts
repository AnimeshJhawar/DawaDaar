// The demo shop the exam runs on: one fixed day, reset before every judged line.
import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import * as fs from 'node:fs';
import type { AppState } from '../../src/domain/types';

export const NOW = new Date(2026, 10, 29, 12);
type Store = typeof import('../../src/store/store');
type Conv = typeof import('../../src/voice/conversation');
type Mem = typeof import('../../src/voice/memory');
type Say = typeof import('../../src/voice/say');
let store: Store;
let conv: Conv;
let mem: Mem;
let say: Say;

/** Loads the app once, with the clock held at NOW (the store builds its demo shop from today's date). */
export async function open(): Promise<void> {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  store = await import('../../src/store/store');
  conv = await import('../../src/voice/conversation');
  mem = await import('../../src/voice/memory');
  say = await import('../../src/voice/say');
  await store.init();
}

/** A fresh demo shop and a conversation with nothing pending and nothing remembered. */
export function freshShop(lang: 'hi' | 'en'): { store: Store; conv: Conv } {
  conv.endConversation();
  conv.resetFails();
  conv.setVoiceSession(false);
  store.resetDemo();
  store.setBillFor(null);
  store.setLang(lang);
  // Each line is judged in its case's language, whatever language the line before was in.
  say.talkIn(lang);
  // The context outlives the panel closing, so it is ended here: every judged line starts with nothing remembered.
  mem.resetContext();
  return { store, conv };
}

/** The catalogue's files, read from public/ the way the app fetches them from its own site. */
const fromDisk = (async (url: string | URL | Request) => {
  const path = `public${String(url)}`;
  if (!String(url).startsWith('/catalogue/') || !fs.existsSync(path)) return new Response('', { status: 404 });
  return new Response(fs.readFileSync(path, 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
/** The same catalogue lookup the app's screen passes to the conversation (src/ui/catalogue.ts), without a network. */
export async function find(text: string, named = false) {
  const { findReal } = await import('../../src/voice/catalogueLoader');
  const s = store.getState();
  return findReal(text, [...s.customers.map((c) => c.name), ...s.suppliers.map((x) => x.name)], fromDisk, named);
}

export type Snap = { hard: string; soft: string; billFor: string | null };
/** What the shop holds, without ids and times. hard: money and stock. soft: what the app may save with no yes. */
export function snap(s: AppState): Snap {
  const hard = JSON.stringify({
    bills: s.bills.map((b) => [b.payment, b.customerId, b.total, b.lines.map((l) => [l.medicineId, l.qty, l.saleUnit])]),
    ledger: s.ledger.map((l) => [l.customerId, l.amount]),
    batches: s.batches.map((b) => [b.medicineId, b.batchNo, b.expiry, b.qty, b.mrp].join('|')).sort(),
    customers: s.customers.map((c) => c.name), meds: s.meds.map((m) => m.id), suppliers: s.suppliers.map((x) => x.name),
  });
  const soft = JSON.stringify({
    orders: s.orders.map((o) => [o.medicineId, o.qty, o.status].join('|')).sort(),
    demand: s.demand.map((d) => `${d.medicineId}|${d.qty}`).sort(), stockouts: s.stockouts.map((x) => x.medicineId).sort(),
    openBill: s.openBill.map((l) => [l.medicineId, l.qty, l.saleUnit]), requests: s.requests.length,
  });
  // Whose bill it is, kept apart: a label that names no customer does not judge it.
  return { hard, soft, billFor: s.billFor ?? null };
}
