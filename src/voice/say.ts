// Replies, cards and the language helpers every part of the conversation uses.

import { type Intent, type Payment } from '../domain/intents';
import type { Lang, Medicine, Miss, Screen } from '../domain/types';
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
  /** Reports opened on one day (YYYY-MM-DD). */
  day?: string;
  /** Which step read the owner's line (shown under the reply); none for an answer to a question or a tap. */
  via?: Via;
  /** What the owner's line says about an earlier reply, or this one: noted as a quiet 👎 (src/domain/feedback.ts). */
  miss?: Miss;
  /** For a take-back: what was taken back (the conversation's lastDone), so the 👎 goes on the reply that did it. */
  about?: object;
};
/** Which step read a line: the rules on the phone, the AI's agreeing second look, an example phrase, the catalogue,
 * the AI (its names and numbers checked here), or the AI reading it differently from the rules. */
export type Via = 'rules' | 'asked' | 'agreed' | 'example' | 'catalogue' | 'ai' | 'reader' | 'notShop';
export const VIA_TEXT: Record<Via, { hi: string; en: string }> = {
  rules: { hi: 'फ़ोन पर नियमों से समझा, बिना AI', en: 'Read on this phone by its rules, no AI' },
  asked: { hi: 'नियमों से समझा; AI से भी पूछा, उसने कुछ नहीं बदला', en: 'Read by the rules; the AI was also asked and changed nothing' },
  agreed: { hi: 'नियमों से समझा, AI ने भी यही समझा', en: 'Read by the rules; the AI read it the same way' },
  example: { hi: 'ऐप के उदाहरण वाक्यों से मिलाया', en: "Matched one of the app's example phrases" },
  catalogue: { hi: 'दवाओं की सूची (1.3 लाख ब्रांड) में मिला', en: 'Found in the medicine catalogue (1.3 lakh brands)' },
  ai: { hi: 'AI ने समझा; नाम आपकी लिस्ट से और संख्या आपके बोले से जाँची', en: 'Read by the AI; names checked against your list, numbers against what you said' },
  reader: { hi: 'AI ने नियमों से अलग समझा, इसलिए पहले पूछा', en: 'The AI read it differently from the rules, so it asks first' },
  notShop: { hi: 'AI ने समझा कि यह दुकान का काम नहीं', en: 'The AI judged this is not shop work' },
};
/** What a voice action just touched: a row, or (kind 'screen') a whole screen it opened. */
export type Spot = { kind: 'bill' | 'order' | 'customer' | 'supplier' | 'medicine' | 'screen'; id: string };

// ---------- language helpers ----------
// ---------- the language the assistant talks in ----------
// The screen's language is for the screen. The assistant answers in the language it was last spoken to in, as a
// helper at the counter would: Hindi or Hinglish gets Hindi (which keeps the shop's English words: बिल, स्टॉक, UPI),
// English gets English. A line asking for one ("Hindi mein baat kijiye") holds until another is asked for.
let askedFor: Lang | null = null;
let heardIn: Lang | null = null;
/** The screen's language when the two above were set: changing it is a fresh choice, and both start again from it. */
let screenWas: Lang | null = null;
function sameScreen() {
  const screen = store.getState().lang;
  if (screenWas !== screen) { askedFor = null; heardIn = null; screenWas = screen; }
}
export const lang = (): Lang => { sameScreen(); return askedFor ?? heardIn ?? store.getState().lang; };
/** "Hindi mein baat kijiye", "please speak in English": the replies stay in it, whatever the lines are in. */
export function talkIn(l: Lang) { sameScreen(); askedFor = l; }
/** A line said or typed to the assistant: its language, when it has one, is the next reply's. */
export function heard(text: string) { sameScreen(); const l = lineLang(text); if (l) heardIn = l; }

// Romanised Hindi words that English never uses. The shop's own nouns ("udhaar", "patte", "dawa", "goli") are said
// in English sentences too ("take me to udhaar"), so only the small words and verbs count. "do", "me", "the" (थे), "he" (है) and "mile" (मिले) are English too, so
// they are left out: they tell nothing.
const HINDI_WORDS = new Set(['hai', 'hain', 'h', 'kya', 'kyaa', 'kitna', 'kitne', 'kitni', 'de', 'dedo', 'dena', 'dijiye', 'diya', 'diye', 'nahi', 'nahin', 'nhi', 'mein', 'ka', 'ki', 'ke', 'ko', 'se', 'aur', 'bhi', 'wala', 'wali', 'wale', 'chahiye', 'karo', 'kar', 'kardo', 'likh', 'likho', 'lo', 'haan', 'han', 'ji', 'bhaiya', 'bhai', 'tha', 'thi', 'raha', 'rahi', 'rahe', 'abhi', 'kal', 'aaj', 'kaun', 'kaunsa', 'konsa', 'kab', 'kahan', 'bolo', 'boliye', 'batao', 'bataiye', 'dikhao', 'daal', 'dal', 'daalo', 'wapas', 'hatao', 'hata', 'accha', 'acha', 'theek', 'thik', 'yeh', 'ye', 'woh', 'wo', 'isko', 'usko', 'iska', 'uska', 'iske', 'uske', 'sab', 'kuch', 'baat', 'kijiye', 'lijiye', 'mangwana', 'mangwa', 'bacha', 'bache', 'bachi', 'gaya', 'gayi', 'hua', 'hui', 'lekin', 'par', 'pe', 'jo', 'koi', 'kuchh', 'zara', 'na', 'mat', 'naam', 'bol', 'samjha', 'pucha', 'poocha', 'pooch', 'mila']);
// English words that a Hindi line does not use on its own ("bill", "stock", "order", "ok" and "yes" are said in both).
const ENGLISH_WORDS = new Set(['the', 'is', 'are', 'was', 'were', 'of', 'for', 'how', 'what', 'which', 'who', 'when', 'many', 'much', 'please', 'give', 'add', 'show', 'tell', 'put', 'remove', 'any', 'have', 'has', 'you', 'we', 'i', 'it', 'this', 'that', 'with', 'and', 'in', 'left', 'strips', 'tablets', 'customer', 'want', 'wants', 'need', 'needs', 'did', 'does', 'can', 'could', 'should', 'there', 'some', 'all', 'from', 'to', 'out', 'not', 'today', 'yesterday', 'paid', 'owes', 'speak', 'say', 'said', 'reply', 'talk', 'english', 'new', 'my', 'me', 'our', 'your', 'one', 'two', 'three']);
/** The language a line is in: 'hi' for Hindi in any script or Hinglish, 'en' for English, null for a line with no
 * telling word (a name, a number, "ok", "yes"). */
export function lineLang(text: string): Lang | null {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (words.some((w) => HINDI_WORDS.has(w))) return 'hi';
  // "one" and "two" alone are a quantity in either; with another English word they are English.
  const english = words.filter((w) => ENGLISH_WORDS.has(w));
  return english.length && english.some((w) => !['one', 'two', 'three', 'me', 'to', 'in'].includes(w)) ? 'en' : null;
}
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
