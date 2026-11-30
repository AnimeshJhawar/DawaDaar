// Replies, cards and the language helpers every part of the conversation uses.

import { type Intent, type Payment } from '../domain/intents';
import type { Medicine, Screen } from '../domain/types';
import * as store from '../store/store';
import type { Period } from '../domain/periods';

export type Button = { label: string; intent: Intent };
/** Detail shown under the app's line in the chat (spec Part C). The voice says only the reply's text. */
export type Card =
  | { kind: 'bill'; rows: { name: string; qty: string; amount: number }[]; total: number; payment?: Payment; for?: string }
  | { kind: 'list'; title: string; rows: { name: string; detail: string; group?: string }[] }
  | { kind: 'stock'; name: string; qty: string; expiry: string | null; status: 'ok' | 'low' | 'out' }
  | { kind: 'udhaar'; name: string; balance: number }
  | { kind: 'chart'; title: string; bars: { label: string; value: number }[] };
export type Reply = {
  text: string;
  buttons: Button[];
  nav?: Screen;
  openForm?: { kind: 'medicine' | 'stockin'; prefill: Record<string, string | number> };
  /** A link the UI opens (WhatsApp share). */
  share?: string;
  /** Keep listening although a share link is offered (a saved bill: the next customer comes next). */
  listen?: boolean;
  /** Ask the UI to open the tap list of medicines. */
  tapList?: boolean;
  /** The person should simply say it again (the voice session keeps listening). */
  again?: boolean;
  /** An AI answer that arrived after the conversation moved on: show and say nothing. */
  stale?: boolean;
  card?: Card;
  /** The record this reply touched, highlighted on the screen it opens. */
  spot?: Spot;
  /** The period the Reports screen should show. */
  period?: Period;
};
/** What a voice action just touched: a row, or (kind 'screen') a whole screen it opened. */
export type Spot = { kind: 'bill' | 'order' | 'customer' | 'medicine' | 'screen'; id: string };

// ---------- language helpers ----------
export const lang = () => store.getState().lang;
export const L = (hi: string, en: string) => (lang() === 'hi' ? hi : en);
export const reply = (hi: string, en: string, extra: Partial<Reply> = {}): Reply => ({ text: L(hi, en), buttons: [], ...extra });
export const name = (m: Medicine) => (lang() === 'hi' ? m.nameHi : m.name);
export const money = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)}`;
/** The WhatsApp reminder of what a customer owes: their own chat when the number is known. Used by voice and the Credit screen. */
export const reminderLink = (c: { name: string; phone?: string | null }, due: number, shopName: string) =>
  waLink(c.phone, `Namaste ${c.name}, ${shopName} par aapka ${money(due)} baaki hai. Dhanyavaad.`);
/** A WhatsApp message to a saved number's own chat, or one the person picks when there is no number. */
const waLink = (phone: string | null | undefined, text: string) => `https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(text)}`;
/** One supplier's order, to their own chat: only what to order from them. Used by voice and the Orders screen. */
export const supplierOrderLink = (sup: { name: string; phone?: string | null }, items: { m: Medicine; qty: number }[], shopName: string) =>
  waLink(sup.phone, `Namaste ${sup.name},\n${shopName} ka order:\n${items.map(({ m, qty }) => `- ${m.name} ${qtyLabelIn(m, m.unit === 'strip' ? qty * m.packSize : qty, false)}`).join('\n')}\nDhanyavaad.${MADE_WITH}`);
export const monthText = (expiry: string) => { const [y, m] = expiry.split('-'); return `${m}/${y}`; };

/** "2 पत्ते", "1 पत्ता 5 गोली", "3 बोतल" in the current language. */
export const qtyLabel = (m: Medicine, qtyBase: number) => qtyLabelIn(m, qtyBase, lang() === 'hi');
/** The same in a given language (a supplier's message is always in English words). */
export function qtyLabelIn(m: Medicine, qtyBase: number, hi: boolean): string {
  const L = (h: string, e: string) => (hi ? h : e);
  if (m.unit !== 'strip') {
    const word = m.unit === 'bottle' ? L('बोतल', qtyBase === 1 ? 'bottle' : 'bottles') : L('ट्यूब', qtyBase === 1 ? 'tube' : 'tubes');
    return `${qtyBase} ${word}`;
  }
  const strips = Math.floor(qtyBase / m.packSize);
  const tabs = qtyBase % m.packSize;
  const parts: string[] = [];
  if (strips) parts.push(`${strips} ${L(strips === 1 ? 'पत्ता' : 'पत्ते', strips === 1 ? 'strip' : 'strips')}`);
  if (tabs || !strips) parts.push(`${tabs} ${L('गोली', tabs === 1 ? 'tablet' : 'tablets')}`);
  return parts.join(' ');
}
export const orderQtyLabel = (m: Medicine, qty: number) => qtyLabel(m, m.unit === 'strip' ? qty * m.packSize : qty);

export const cancelButton = (): Button => ({ label: L('रद्द', 'Cancel'), intent: { type: 'no' } });
export const yesNo = (): Button[] => [{ label: L('हाँ', 'Yes'), intent: { type: 'yes' } }, { label: L('नहीं', 'No'), intent: { type: 'no' } }];
/** The last line of an order sent on WhatsApp: the supplier sees where it was made. */
export const MADE_WITH = '\n\nMade by voice with DawaDaar: dawadaar.up.railway.app';
export const prefix = (text: string, r: Reply): Reply => ({ ...r, text: `${text} ${r.text}`.trim() });
export function merge(a: Reply, b: Reply): Reply {
  return { ...a, ...b, text: `${a.text} ${b.text}`.trim(), buttons: b.buttons.length ? b.buttons : a.buttons, nav: b.nav ?? a.nav, share: b.share ?? a.share, openForm: b.openForm ?? a.openForm, card: b.card ?? a.card, spot: b.spot ?? a.spot };
}

/** A spoken example built from a medicine this shop actually has. */
export function example(l: 'hi' | 'en'): string {
  const meds = store.getState().meds;
  const m = meds.find((x) => x.unit === 'strip') ?? meds[0];
  const nm = m ? (l === 'hi' ? m.nameHi : m.name) : (l === 'hi' ? 'डोलो' : 'Dolo');
  if (!m || m.unit === 'strip') return l === 'hi' ? `"दो पत्ते ${nm}"` : `"two strips ${nm}"`;
  return l === 'hi' ? `"एक ${nm}"` : `"one ${nm}"`;
}
export const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
