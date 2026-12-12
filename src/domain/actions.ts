// One list of what the app can do. Each action is declared once: what it means, which
// details it needs, whether its handler already asks before saving, and a few phrases people say for it. The rules
// stay the fast lane; these phrases catch close variants the rules call unclear, and the same list is what the AI
// chooses from. A new action is one more entry here, not another word list in the parser.
import { canon } from './intents';

export type Detail = 'medicine' | 'customer' | 'qty' | 'amount' | 'screen' | 'payment';
export type Action = {
  id: string;
  /** One line, in English, for the AI's prompt. */
  means: string;
  needs: Detail[];
  optional: Detail[];
  /** The handler always asks a yes before it saves (that question is the one yes). */
  asks: boolean;
  /** Its name on a button ("ऑर्डर बुक या बिल?"). */
  label: { hi: string; en: string };
  /** It saves or changes something (false: it only shows or tells). */
  changes: boolean;
  /** How the app asks "shall I?" for this action with the medicine or customer filled in. */
  ask?: { hi: (name: string) => string; en: (name: string) => string };
  /** How the app asks which medicine, when none was said and none was just discussed. */
  which?: { hi: string; en: string };
  examples: string[];
};

export const ACTIONS: Action[] = [
  { id: 'help.can', label: { hi: 'मैं क्या कर सकता हूँ', en: 'What I can do' }, means: 'say what the app can do', needs: [], optional: [], asks: false, changes: false,
    examples: ['क्या क्या can do', 'what can you do', 'क्या क्या कर सकती हो', 'तुम्हारे features क्या हैं', 'क्या क्या करती हो'] },
  { id: 'order.add', label: { hi: 'ऑर्डर बुक', en: 'Order book' }, means: 'add a medicine to the order book (the list to buy from the supplier)', needs: ['medicine'], optional: ['qty'], asks: false, changes: true,
    ask: { hi: (n) => `${n} ऑर्डर बुक में डालूँ?`, en: (n) => `Add ${n} to the order book?` },
    which: { hi: 'किस दवा को ऑर्डर बुक में डालूँ? नाम बोलिए।', en: 'Which medicine should I add to the order book? Say its name.' },
    examples: ['order book में add करो', 'order book में डाल दो', 'ऑर्डर में डाल दो', 'मंगवाने की लिस्ट में डालो', 'add to order book', 'मंगवा लेना'] },
  { id: 'requests', label: { hi: 'ग्राहक के सवाल', en: 'Customer requests' }, means: "answer customers' messages asking whether a medicine is in stock (the requests the greeting said are waiting)", needs: [], optional: [], asks: false, changes: false,
    examples: ['ग्राहक के सवाल', 'which customer request', 'customer request kya hai', 'कौन सा ग्राहक इंतज़ार कर रहा है'] },
  { id: 'order.list', label: { hi: 'ऑर्डर बुक देखें', en: 'See order book' }, means: 'show the order book', needs: [], optional: [], asks: false, changes: false,
    examples: ['order book दिखाओ', 'क्या क्या मंगवाना है', 'show the order book', 'ऑर्डर बुक में क्या है'] },
  { id: 'bill.add', label: { hi: 'बिल', en: 'Bill' }, means: 'add one medicine to the open bill', needs: ['medicine'], optional: ['qty'], asks: false, changes: true,
    ask: { hi: (n) => `${n} बिल में डालूँ?`, en: (n) => `Add ${n} to the bill?` },
    which: { hi: 'किस दवा को बिल में डालूँ? नाम बोलिए।', en: 'Which medicine should I add to the bill? Say its name.' },
    examples: ['बिल में डाल दो', 'bill में add करो', 'बिल में जोड़ दो', 'add to the bill'] },
  { id: 'bill.total', label: { hi: 'बिल का कुल', en: 'Bill total' }, means: 'say the total of the open bill', needs: [], optional: [], asks: false, changes: false,
    examples: ['बिल कितना हुआ', 'total कितना हुआ', 'what is the total', 'कुल कितना हुआ'] },
  { id: 'ask.stock', label: { hi: 'स्टॉक', en: 'Stock' }, means: 'say how much of one medicine is in stock', needs: ['medicine'], optional: [], asks: false, changes: false,
    which: { hi: 'किस दवा का स्टॉक? नाम बोलिए।', en: 'Stock of which medicine? Say its name.' },
    ask: { hi: (n) => `${n} का स्टॉक बताऊँ?`, en: (n) => `Tell you the stock of ${n}?` },
    examples: ['कितना बचा है', 'stock कितना है', 'how much is left', 'कितने पत्ते बचे हैं'] },
  { id: 'stockout', label: { hi: 'स्टॉक खत्म', en: 'Out of stock' }, means: 'note that one medicine has run out', needs: ['medicine'], optional: [], asks: false, changes: true,
    ask: { hi: (n) => `${n} का स्टॉक खत्म नोट करूँ?`, en: (n) => `Note ${n} as out of stock?` },
    which: { hi: 'किस दवा का स्टॉक खत्म हुआ? नाम बोलिए।', en: 'Which medicine ran out? Say its name.' },
    examples: ['खत्म हो गया', 'खत्म हो गई', 'out of stock हो गया', 'stock खत्म हो गया'] },
  { id: 'demand', label: { hi: 'छूटी बिक्री', en: 'Missed sale' }, means: 'note a missed sale: a customer asked for a medicine the shop did not have', needs: ['medicine'], optional: [], asks: false, changes: true,
    ask: { hi: (n) => `${n} मिस नोट करूँ?`, en: (n) => `Note ${n} as a missed sale?` },
    which: { hi: 'किस दवा की बिक्री छूटी? नाम बोलिए।', en: 'Which medicine was missed? Say its name.' },
    examples: ['मिस नोट करो', 'missed sale लिखो', 'note as missed', 'छूटी बिक्री लिखो'] },
  { id: 'ask.udhaar', label: { hi: 'उधार बाकी', en: 'Credit due' }, means: "say how much a customer owes (udhaar)", needs: ['customer'], optional: [], asks: false, changes: false,
    examples: ['कितना बाकी है', 'how much do they owe', 'उधार कितना है', 'कितना उधार है'] },
  { id: 'ask.udhaarAll', label: { hi: 'कुल उधार', en: 'Total credit' }, means: "say the whole shop's credit (udhaar): total money customers owe, money stuck in the market, who owes the most", needs: [], optional: [], asks: false, changes: false,
    examples: ['सबका उधार बताओ', 'total udhaar batao', 'कुल उधार बताओ', 'how much udhaar is due in all'] },
  { id: 'udhaar.give', label: { hi: 'उधार लिखें', en: 'Add credit' }, means: "add an amount to a customer's udhaar", needs: ['customer', 'amount'], optional: [], asks: true, changes: true,
    examples: ['उधार लिख दो', 'खाते में लिख दो', 'add to udhaar'] },
  { id: 'udhaar.remind', label: { hi: 'याद दिलाएं', en: 'Remind' }, means: "send a customer a WhatsApp reminder of the credit (udhaar) they owe", needs: ['customer'], optional: [], asks: false, changes: false,
    examples: ['रमेश वर्मा को याद दिलाओ', 'sharma ji ko reminder bhejo', 'remind sunita didi to pay'] },
  { id: 'udhaar.pay', label: { hi: 'जमा लिखें', en: 'Record payment' }, means: 'record money a customer paid back', needs: ['customer', 'amount'], optional: [], asks: true, changes: true,
    examples: ['पैसे जमा कर दो', 'उधार चुका दिया', 'record a payment'] },
  { id: 'brief', label: { hi: 'आज का हिसाब', en: "Today's summary" }, means: "read out today's summary", needs: [], optional: [], asks: false, changes: false,
    examples: ['आज का हिसाब', "today's summary", 'दिन कैसा रहा', 'आज कैसा रहा'] },
  { id: 'ask.sales', label: { hi: 'आज की सेल', en: "Today's sales" }, means: "say today's sales", needs: [], optional: [], asks: false, changes: false,
    examples: ['आज कितनी सेल हुई', 'आज की बिक्री', "today's sales"] },
  { id: 'ask.expiry', label: { hi: 'एक्सपायरी', en: 'Expiry' }, means: 'say which medicines expire soon (date nikalne wali, expiry aane wali)', needs: [], optional: [], asks: false, changes: false,
    examples: ['क्या एक्सपायर हो रहा है', 'expiry कब है', 'what is expiring', 'कौन सी दवा एक्सपायर होगी'] },
  { id: 'ask.low', label: { hi: 'कम स्टॉक', en: 'Low stock' }, means: 'say which medicines are running low or already out of stock (khatam, zero pe)', needs: [], optional: [], asks: false, changes: false,
    examples: ['कौन सी दवा कम है', 'क्या कम है', 'what is running low', 'क्या क्या खत्म होने वाला है'] },
  { id: 'nav', label: { hi: 'स्क्रीन खोलें', en: 'Open a screen' }, means: 'open a screen (home, bill, stock, orders, udhaar, reports, settings, help)', needs: ['screen'], optional: [], asks: false, changes: false,
    examples: ['वो पेज खोलो', 'screen खोलो', 'open the page'] },
];

/** The action list as the AI sees it: one short line each. */
export const ACTION_LINES = ACTIONS.map((a) => `${a.id}: ${a.means}${a.needs.length || a.optional.length ? ` (${[...a.needs, ...a.optional.map((o) => `${o}?`)].join(', ')})` : ''}`);

/** Places that could be the order book or the bill ("register में डाल दो"): never decided by a guess. */
export const AMBIGUOUS_PLACE = new Set(['register', 'रजिस्टर', 'रेजिस्टर', 'copy', 'कॉपी', 'diary', 'डायरी', 'khata book'].map((w) => canon(w)));
/** "add" / "जोड़ो" alone says neither the bill nor the order book: asked, never guessed. */
export const ADD_WORDS = new Set(['add', 'जोड़ो', 'जोड़ना', 'jodo', 'जोड़ो'].map((w) => canon(w)));
/** Words that say which one it is. */
export const CLEAR_PLACE = new Set(['order', 'ऑर्डर', 'orders', 'मंगवा', 'मंगवाना', 'मंगवाने', 'bill', 'बिल', 'bil'].map((w) => canon(w)));

export const actionById = (id: string) => ACTIONS.find((a) => a.id === id) ?? null;

// Words that carry no meaning of their own here: fillers, politeness, pronouns. A line matches an example when the
// two are the same once these are left out (an exact match, never a fuzzy one).
const FILLER = new Set(['और', 'aur', 'भी', 'bhi', 'तुम', 'tum', 'आप', 'aap', 'जी', 'ji', 'please', 'प्लीज', 'ज़रा', 'जरा', 'zara',
  'दो', 'do', 'करो', 'karo', 'कर', 'kar', 'दीजिए', 'dijiye', 'देना', 'ना', 'na', 'तो', 'to', 'यार', 'yaar', 'भैया', 'bhaiya', 'है', 'hai', 'हैं',
  'इसे', 'इसको', 'उसे', 'उसको', 'इन्हें', 'इनको', 'उनको', 'this', 'it', 'same', 'वही', 'यही', 'मैडम', 'madam', 'sir',
  'ise', 'isko', 'usko', 'inko', 'unko', 'wahi', 'yahi']
  .map((w) => canon(w)));
const core = (text: string) => canon(text).split(' ').filter((w) => w && !FILLER.has(w)).join(' ');
/** The same phrases as a recogniser writes Hinglish in Latin letters. Matched exactly, like the examples; kept apart from
 * them so the examples stay a short list. */
const SPOKEN: Record<string, string[]> = {
  'order.add': ['order book me daal do', 'order book mein daal do', 'order me daal do', 'order mein daal do', 'order book me add karo', 'order book mein add karo', 'order book me likh do', 'order book mein likh do', 'order list me daal do', 'mangwa lena'],
};
const INDEX: [string, string][] = ACTIONS.flatMap((a) => [...a.examples, ...(SPOKEN[a.id] ?? [])].map((e) => [core(e), a.id] as [string, string])).filter(([c]) => c.split(' ').length >= 2);

/** The action whose example phrase this line is, once fillers and pronouns are left out; null if none. */
export function matchExample(text: string): string | null {
  const c = core(text);
  if (!c) return null;
  return INDEX.find(([e]) => e === c)?.[1] ?? null;
}
