import type { Product } from './catalogue';
import { findMedicine, isNeverMedicine, matchName, nameInText, neverMedicine, normalize, SURE, wordScore, type MedMatch } from './match';
import { readNumber } from './numbers';
import type { Period } from './periods';
import type { Medicine, SaleUnit, Screen } from './types';

export type Pending =
  | { kind: 'yesno' }
  | { kind: 'choose'; candidates: Medicine[] }
  | { kind: 'qty'; medicine: Medicine }
  | { kind: 'kind'; medicine: Medicine }
  | { kind: 'reply' }
  | { kind: 'name' }
  | { kind: 'payment' }
  /** Options shown as buttons: chosen by position ("दूसरा", "second") or by saying the option. */
  | { kind: 'pick'; labels: string[] };

export interface ParseCtx {
  pending: Pending | null;
  meds: Medicine[];
  customers: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
}

export type Payment = 'cash' | 'upi' | 'udhaar';
export type BillItem = { medicine: Medicine; qty: number; unit: SaleUnit; sure: boolean };

export type Intent =
  | { type: 'bill.add'; items: BillItem[]; customerName?: string; unknown?: string[] }
  | { type: 'bill.remove'; medicine: Medicine }
  | { type: 'bill.total' }
  | { type: 'bill.pay'; payment: Payment; customerName: string | null }
  | { type: 'bill.cancel' }
  | { type: 'demand'; medicine: Medicine; sure: boolean }
  | { type: 'stockout'; medicine: Medicine; sure: boolean }
  | { type: 'stockin'; medicine: Medicine | null; spokenName: string | null; qty: number | null; unit: SaleUnit | null; supplierName: string | null; batchNo: string | null; expiry: string | null; mrp: number | null }
  | { type: 'order.add'; medicine: Medicine; qty: number | null }
  | { type: 'order.list' }
  | { type: 'ask.stock'; medicine: Medicine }
  | { type: 'ask.sales'; period?: Period }
  /** What sells most (top sellers by amount). */
  | { type: 'ask.top' }
  | { type: 'ask.expiry' }
  | { type: 'ask.substitute'; medicine: Medicine }
  | { type: 'ask.udhaar'; customerName: string }
  /** The whole shop's udhaar: "कितनी उधारी है". */
  | { type: 'ask.udhaarAll' }
  | { type: 'udhaar.give' | 'udhaar.pay'; customerName: string; amount: number }
  | { type: 'nav'; screen: Screen }
  | { type: 'ambiguous'; candidates: Medicine[]; then: Intent }
  | { type: 'many'; intents: Intent[] }
  | { type: 'ask.kind'; medicine: Medicine }
  | { type: 'yes' }
  | { type: 'no' }
  | { type: 'chose'; medicine: Medicine }
  | { type: 'qty'; qty: number; unit: SaleUnit }
  | { type: 'reply'; inStock: boolean }
  | { type: 'name'; name: string }
  | { type: 'chat'; kind: 'greet' | 'thanks' | 'who' | 'can' | 'which' }
  /** Send the customer their last bill (WhatsApp). */
  | { type: 'bill.send' }
  | { type: 'brief' }
  /** notStocked.real: the strengths the brand really comes in (from the medicine catalogue), when known. */
  | { type: 'unclear'; guesses: Medicine[]; notStocked?: { medicine: Medicine; said: string; real?: number[] } }
  /** A real medicine from the catalogue that the shop does not stock (chosen from buttons). */
  | { type: 'catalogue.add'; product: Product; heard: string; miss?: boolean }
  /** ordinal: chosen by position ("दूसरा वाला"), not by saying the option's own words. */
  | { type: 'pick'; index: number; ordinal: boolean }
  | { type: 'customer.add' | 'supplier.add'; name: string | null }
  | { type: 'medicine.add'; spokenName: string | null }
  /** The whole stock ("क्या क्या स्टॉक पड़ा है") or what is low or out ("low stock dikhao"). */
  | { type: 'ask.stockAll'; kind: 'all' | 'low' }
  /** "clear all my stock", "सब कुछ मिटा दो": never done by voice; said back with the safe way instead. */
  | { type: 'refuse'; what: 'stock' | 'bills' | 'udhaar' | 'customers' | 'everything' };

// Chrome's Hindi recognizer writes English words in Devanagari ("टू स्ट्रिप्स", "ऐड करो", "आज की सेल्स"): read them as the
// English words the rules know (29 Nov: 8 of 52 mixed lines did the wrong thing without this). Only words that are not
// everyday Hindi: "लो" (take), "इस" (this) and "इन" (these) stay Hindi.
const DEVANAGARI_ENGLISH = new Map<string, string>(([
  ['वन', 'one'], ['टू', 'two'], ['टु', 'two'], ['थ्री', 'three'], ['फोर', 'four'], ['फ़ोर', 'four'], ['फाइव', 'five'], ['फ़ाइव', 'five'], ['सिक्स', 'six'],
  ['एट', 'eight'], ['नाइन', 'nine'], ['टेन', 'ten'], ['इलेवन', 'eleven'], ['ट्वेल्व', 'twelve'], ['फिफ्टीन', 'fifteen'], ['ट्वेंटी', 'twenty'],
  ['ट्वेन्टी', 'twenty'], ['थर्टी', 'thirty'], ['फोर्टी', 'forty'], ['फ़ोर्टी', 'forty'], ['फिफ्टी', 'fifty'], ['फ़िफ़्टी', 'fifty'], ['फिफ़्टी', 'fifty'],
  ['सिक्सटी', 'sixty'], ['सेवेंटी', 'seventy'], ['एटी', 'eighty'], ['नाइंटी', 'ninety'], ['हंड्रेड', 'hundred'], ['हन्ड्रेड', 'hundred'],
  ['थाउजेंड', 'thousand'], ['थाउज़ेंड', 'thousand'], ['ऐड', 'add'], ['एड', 'add'], ['रिमूव', 'remove'], ['डिलीट', 'delete'], ['न्यू', 'new'],
  ['सेल्स', 'sales'], ['समरी', 'summary'], ['पेमेंट', 'payment'], ['कस्टमर', 'customer'], ['मेडिसिन', 'medicine'], ['मेडिसीन', 'medicine'],
  ['मेडिसिन्स', 'medicines'], ['मेडिसिंस', 'medicines'], ['रिटर्न', 'return'], ['रुपीस', 'rupees'], ['रुपीज', 'rupees'], ['रुपीज़', 'rupees'],
  ['बैलेंस', 'balance'], ['ऑल', 'all'], ['शो', 'show'], ['ओपन', 'open'], ['सेंड', 'send'], ['चेक', 'check'], ['फुल', 'full'], ['व्हाट', 'what'],
  ['वॉट', 'what'], ['इन्वेंटरी', 'inventory'], ['अवेलेबल', 'available'], ['स्टोर', 'store'], ['मेडिकल', 'medical'], ['लाइंग', 'lying'],
  ['हाउ', 'how'], ['मच', 'much'], ['सप्लायर', 'supplier'], ['डीलर', 'dealer'],
] as [string, string][]).map(([h, e]) => [normalize(h), e]));
// "सेवन" is left out on purpose: it is Hindi for "intake" ("डोलो का सेवन कैसे करें"), not seven.
const LOW_STOCK_HI = normalize('लो स्टॉक').split(' ');
function english(text: string): string {
  const t = text.split(' ');
  const out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    // Whole words only: "डोलो स्टॉक" must stay Dolo's stock (review, 29 Nov).
    if (t[i] === LOW_STOCK_HI[0] && t[i + 1] === LOW_STOCK_HI[1]) { out.push('low', 'stock'); i++; continue; }
    out.push(DEVANAGARI_ENGLISH.get(t[i]) ?? t[i]);
  }
  return out.join(' ');
}
/** A line as the rules read it: normalised, with Hindi spellings of English words mapped to English. */
export const canon = (text: string) => english(normalize(text));
// Every phrase list goes through the same mapping as the line, so "नया सप्लायर" still matches "नया supplier".
const N = (list: string[]) => list.map((w) => english(normalize(w)));
// Everyday verbs and fillers that must never fuzzy-match a medicine ("डाल" is not डोलो).
neverMedicine(['पान', 'ना', 'ने', 'नी', 'अपन', 'apan', 'आपो', 'aapo', 'दीजिए', 'dijiye', 'डाल', 'डालो', 'दे', 'देना', 'दीजिए', 'दिया', 'दिए', 'कर', 'करो', 'करना', 'निकाल', 'निकालो', 'भेजो', 'रख', 'रखो', 'लिख', 'लिखो', 'लो', 'ले', 'है', 'हैं', 'था', 'जी', 'भैया', 'दीदी', 'वाली', 'वाला', 'खाते', 'में', 'पे', 'pe', 'dal', 'daal', 'karo', 'kar', 'diya', 'de', 'do', 'lo', 'hai',
  // Latin "mein" and "total" joined read like "menthol" (Vicks's salt): everyday words never match a medicine (round 3).
  'mein', 'me', 'total', 'टोटल', 'kitna', 'कितना', 'kitni', 'कितनी']);
const W = {
  yes: N(['haan', 'han', 'haa', 'ha', 'हाँ', 'हां', 'हा', 'sahi', 'सही', 'theek', 'ठीक', 'yes', 'ok', 'okay', 'ओके', 'bilkul', 'बिल्कुल', 'kar do', 'कर दो', 'yeah', 'sure', 'correct', 'right', 'done', 'हो गया', 'ho gaya', 'bhej di', 'भेज दी', 'bhej diya', 'भेज दिया', 'sent']),
  no: N(['nahi', 'nahin', 'nai', 'नहीं', 'नही', 'galat', 'गलत', 'no', 'mat', 'मत', 'rehne do', 'रहने दो', 'not', 'wrong', 'ना']),
  cancel: N(['रद्द', 'radd', 'cancel', 'कैंसल', 'कैंसिल', 'cancil', 'छोड़ो', 'chhodo', 'रहने दो', 'rehne do']),
  send: N(['bhej', 'भेज', 'send']),
  filler: N(['है', 'hai', 'जी', 'ji', 'please', 'भैया', 'bhaiya', 'bhai', 'भाई', 'तो', 'to', 'yaar', 'यार', 'sir', 'madam', 'is', 'it', 'that', 'वाला', 'वाली', 'wala', 'wali']),
  unitStrip: N(['strip', 'strips', 'पत्ता', 'पत्ते', 'पत्ती', 'patta', 'patte', 'स्ट्रिप', 'स्ट्रिप्स', 'पत्तों']),
  unitTablet: N(['गोली', 'गोलियां', 'गोलियाँ', 'goli', 'goliyan', 'tablet', 'tablets', 'tab', 'tabs', 'टेबलेट', 'टैबलेट', 'कैप्सूल', 'capsule', 'capsules', 'kapsul']),
  unitPiece: N(['bottle', 'bottles', 'बोतल', 'botal', 'shishi', 'शीशी', 'piece', 'pieces', 'पीस', 'tube', 'tubes', 'ट्यूब', 'डिब्बा', 'dibba', 'box', 'पैकेट', 'packet', 'packets', 'sachet', 'पाउच', 'pouch']),
  numFiller: N(['of', 'का', 'की', 'के', 'wali', 'वाली', 'wala', 'वाला']),
  navTrigger: N(['दिखाओ', 'dikhao', 'दिखा दो', 'dikha do', 'खोलो', 'kholo', 'खोल दो', 'khol do', 'show', 'open', 'चलो', 'chalo', 'ले चलो', 'le chalo', 'ले जाओ', 'le jao', 'go', 'take me', 'जाओ', 'jao', 'पेज', 'page', 'screen', 'स्क्रीन']),
  cashW: N(['नकद', 'naqad', 'nakad', 'कैश', 'cash', 'kesh']),
  upiW: N(['upi', 'यूपीआई', 'यू पी आई', 'online', 'ऑनलाइन', 'gpay', 'google pay', 'google pe', 'गूगल पे', 'phonepe', 'phone pe', 'फोनपे', 'फोन पे', 'paytm', 'पेटीएम']),
  account: N(['खाते', 'खाता', 'khate', 'khata', 'account', 'उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'credit']),
  owe: N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'owe', 'owes', 'credit', 'लिखो', 'likho', 'लिख लो', 'likh lo', 'बकाया', 'चढ़ा', 'चढा', 'chadha', 'chadhao', 'baki likh', 'बाकी लिख']),
  paid: N(['दिए', 'दिये', 'diye', 'जमा', 'jama', 'paid', 'pays', 'pay', 'चुकाए', 'लौटाए', 'lautaye', 'gave', 'दे गए', 'दे गये', 'de gaye', 'दे दिए', 'दिया', 'returned', 'return कर दिए', 'return kar diye', 'return कर दिया', 'return kiye', 'return किए']),
  howMuch: N(['कितना', 'kitna', 'कितने', 'kitne', 'कितनी', 'kitni', 'how much', 'how many', 'बाकी', 'baki', 'baaki', 'balance']),
  total: N(['कुल', 'kul', 'total', 'टोटल', 'कितना हुआ', 'kitna hua']),
  bill: N(['बिल', 'bill']),
  // गल्ला is the cash box: "आज का गल्ला कितना हुआ" is today's sales.
  sales: N(['सेल', 'sale', 'sales', 'बिक्री', 'bikri', 'कमाई', 'kamai', 'बिका', 'bika', 'गल्ला', 'galla', 'gallа']),
  expiry: N(['एक्सपायर', 'एक्सपायरी', 'expire', 'expiring', 'expiry', 'exp']),
  question: N(['क्या', 'kya', 'what', 'which', 'कौन', 'kaun', 'होने', 'hone', 'soon', 'वाला', 'wala', 'वाली', 'wali']),
  list: N(['लिस्ट', 'list', 'सूची', 'suchi']),
  remove: N(['हटाओ', 'hatao', 'हटा', 'hata', 'remove', 'delete', 'निकालो', 'nikalo', 'बिल में से', 'bill mein se', 'bill me se', 'बिल से', 'bill se']),
  subst: N(['कोई और', 'koi aur', 'substitute', 'alternative', 'दूसरी', 'doosri', 'dusri', 'बदले में', 'badle me', 'generic']),
  // "ka stock", "check stock of", "kitni goli hai", "expiry kab hai": a question about one medicine (round 3).
  stockQ: N(['stock', 'स्टॉक', 'check', 'चेक', 'kitni', 'expiry kab', 'एक्सपायरी कब', 'kab expire', 'कब एक्सपायर', 'कितना', 'kitna', 'कितने', 'kitne', 'कितनी', 'बचा', 'bacha', 'बचे', 'बची', 'how much', 'how many', 'left', 'है क्या', 'hai kya', 'milega', 'मिलेगा', 'in stock', 'available', 'is there', 'do you have', 'have you got', 'hai ki nahi', 'है कि नहीं', 'mil jayega', 'मिल जाएगा']),
  arrived: N(['आए', 'आये', 'aaye', 'aaya', 'आया', 'आई', 'aayi', 'received', 'came', 'arrived', 'मिले', 'mile', 'माल', 'स्टॉक में डालो', 'स्टॉक में डाल', 'स्टॉक में जोड़', 'stock me dalo', 'stock mein dalo', 'add to stock', 'maal', 'स्टॉक आ गया', 'स्टॉक आ गए', 'स्टॉक आया', 'stock aa gaya', 'stock aa gaye', 'stock aaya', 'stock arrived']),
  // Not an arrival: a phone call, or something that will come later.
  notArrived: N(['कम पड़', 'कम पड', 'kam pad', 'जाएगा', 'जाएगी', 'जाएंगे', 'jayega', 'jayegi', 'मांगने', 'माँगने', 'mangne', 'मिला नहीं', 'mila nahi', 'फोन', 'phone', 'call', 'कॉल', 'आएगी', 'आएगा', 'आएंगे', 'aayega', 'aayegi', 'कल', 'kal', 'tomorrow', 'will']),
  batch: N(['बैच', 'batch']),
  mrp: N(['mrp', 'एमआरपी', 'एम आर पी']),
  from: N(['से', 'se', 'from']),
  out: N(['ज़ीरो हो', 'जीरो हो', 'zero ho', 'स्टॉक ज़ीरो', 'स्टॉक जीरो', 'stock zero', 'खत्म', 'khatam', 'khatm', 'खतम', 'finished', 'ran out', 'out of stock', 'we are out', 'out of', 'finish', 'is over', 'are over', 'over ho gaya', 'over ho gayi', 'khatam ho gaya', 'एक भी नहीं', 'ek bhi nahi', 'नहीं बचा', 'nahi bacha', 'नहीं बची', 'none left']),
  // "खत्म तो नहीं हुई ना?" asks; it does not report.
  askTag: N(['तो नहीं', 'to nahi', 'ना', 'na', 'क्या', 'kya', 'is it']),
  missed: N(['मांगने', 'माँगने', 'mangne', 'मिला नहीं', 'mila nahi', 'नहीं है', 'nahi hai', 'नहीं था', 'nahi tha', 'not available', 'unavailable', 'नहीं मिला', 'nahi mila', 'मांगा', 'maanga', 'manga', 'asked', 'नहीं', 'nahi', 'nahin', 'मिस', 'miss', 'missed', 'पूछ', 'पूछा', 'poochh', 'puchh', 'asking', 'माँग रहा', 'मांग रहा', 'don t have', 'dont have', 'do not have', 'not have']),
  orderW: N(['order', 'ऑर्डर', 'आर्डर', 'reorder', 'भेजो', 'bhejo', 'भिजवा', 'bhijwa']),
  orderPrefix: N(['मंगवा', 'मंगा', 'mangwa', 'mangva', 'mangaa', 'लाना', 'lana']),
  sell: N(['बेचना', 'बेचो', 'sell', 'बिल']),
  first: N(['pehla', 'pehli', 'pehle', 'पहला', 'पहली', 'पहले', 'first', '1']),
  second: N(['dusra', 'doosra', 'dusri', 'दूसरा', 'दूसरी', 'second', '2']),
  third: N(['teesra', 'tisra', 'teesri', 'तीसरा', 'तीसरी', 'तीसरे', 'third', '3']),
  fourth: N(['chautha', 'chauthi', 'चौथा', 'चौथी', 'चौथे', 'fourth', '4']),
  last: N(['आखिरी', 'आख़िरी', 'अंतिम', 'aakhri', 'akhri', 'last']),
  nameEnd: N(['का', 'की', 'के', 'ने', 'पर', 'ka', 'ki', 'ke', 'ne', 'par']),
  enNameEnd: N(['owes', 'owe', 'paid', 'pays', 'gave', 'has']),
  // The spoken day summary. Bare "हिसाब" is left alone: "शर्मा जी का हिसाब" is a person's account.
  orderListQ: N(['क्या क्या मंगाना', 'क्या क्या मंगवाना', 'kya kya mangana', 'kya kya mangwana', 'what to order', 'what all to order', 'what have i ordered', 'what did i order']),
  brief: N(['दिन भर का', 'पूरा हिसाब', 'pura hisab', 'poora hisab', 'हिसाब किताब', 'hisab kitab', 'आज का हिसाब', 'हिसाब सुनाओ', 'हिसाब बताओ', 'दिन कैसा रहा', 'आज कैसा रहा', 'aaj ka hisab', 'aaj ka hisaab', 'hisab sunao', 'hisaab sunao', "today's summary", 'todays summary', 'day summary', 'daily summary', 'how was today', 'summary sunao', 'summary batao', 'summary bolo',
    'aaj ka summary', 'aaj ki summary', 'din ka summary', 'समरी सुनाओ', 'समरी बताओ', 'आज का समरी', 'आज की समरी', 'दिन का समरी']),
  hisab: N(['हिसाब', 'hisab', 'hisaab']),
  dayWords: N(['आज', 'aaj', 'today', 'दिन', 'din', 'भर', 'bhar', 'पूरा', 'पूरे', 'pura', 'poora', 'भाई', 'bhai', 'भैया', 'bhaiya', 'यार', 'yaar', 'whole', 'the', 'day']),
  // Small talk: answered politely, never treated as a failed command.
  who: N(['who are you', 'what can you do', 'कौन हो', 'kaun ho', 'कौन हैं', 'kaun hain', 'क्या कर सकते', 'kya kar sakte']),
  thanks: N(['thank you', 'thanks', 'thank', 'धन्यवाद', 'dhanyavaad', 'dhanyawad', 'शुक्रिया', 'shukriya', 'थैंक यू', 'थैंक्स']),
  greet: N(['hi', 'hello', 'hey', 'हेलो', 'हैलो', 'हाय', 'namaste', 'नमस्ते', 'नमस्कार', 'namaskar', 'good morning', 'good evening', 'how are you',
    'कैसे हो', 'kaise ho', 'कैसे हैं', 'kaise hain', 'क्या हाल है', 'kya haal hai', 'हाल चाल', 'haal chaal']),
};
// A line that names a medicine but is not a sale: advice questions, rules, chit-chat, the future.
const NOT_SALE = N(['मत', 'mat', 'सकते', 'सकता', 'sakte', 'sakta', 'बिक रही', 'बिकती', 'बिक रहा', 'bik rahi', 'आएगी', 'आएगा', 'आएंगे', 'कल', 'kal', 'tomorrow', 'खुराक', 'dose', 'dosage', 'साथ ले', 'with', 'can i', 'should', 'चाहिए क्या', 'बहुत']);
const SCREENS: [Screen, string[]][] = [
  ['home', N(['होम', 'home'])], ['bill', N(['बिल', 'bill', 'billing'])], ['stock', N(['स्टॉक', 'stock', 'inventory', 'माल'])],
  ['orders', N(['ऑर्डर', 'order', 'orders'])], ['udhaar', N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'खाता', 'khata', 'credit'])],
  ['insights', N(['रिपोर्ट', 'रिपोर्ट्स', 'report', 'reports', 'insights', 'insight', 'इनसाइट', 'इनसाइट्स', 'trends'])], ['more', N(['more', 'सेटिंग', 'settings'])],
  ['customer', N(['ग्राहक', 'grahak', 'customer', 'customers'])],
  ['help', N(['मदद', 'madad', 'help', 'guide', 'गाइड', 'how to use'])],
];
const MONTHS: Record<string, number> = {};
[['जनवरी', 'jan', 'january'], ['फरवरी', 'feb', 'february'], ['मार्च', 'mar', 'march'], ['अप्रैल', 'apr', 'april'], ['मई', 'may'], ['जून', 'jun', 'june'],
  ['जुलाई', 'jul', 'july'], ['अगस्त', 'aug', 'august'], ['सितंबर', 'सितम्बर', 'sep', 'sept', 'september'], ['अक्टूबर', 'अक्तूबर', 'oct', 'october'],
  ['नवंबर', 'नवम्बर', 'nov', 'november'], ['दिसंबर', 'दिसम्बर', 'dec', 'december']].forEach((names, i) => names.forEach((n) => { MONTHS[normalize(n)] = i + 1; }));

const ENGLISH_I = new Set([normalize('आई')]);
const DALO = normalize('डालो');
const ASKED = N(['was asking', 'were asking', 'asked for', 'asking for', 'wanted', 'customer wanted', 'mang raha', 'maang raha', 'mang rahi', 'मांग रहा', 'माँग रहा', 'मांग रही', 'माँग रही', 'मांगा', 'माँगा', 'पूछ रहा', 'पूछ रही', 'puch raha', 'pooch raha']);
// Words after a leading "डालो" that make it the medicine (a unit, out, missed, how much, have).
const DALO_CONTEXT = new Set(N(['पत्ते', 'पत्ता', 'पत्ती', 'गोली', 'strip', 'strips', 'patte', 'patta', 'goli', 'खत्म', 'khatam', 'नहीं', 'nahi', 'कितना', 'कितने', 'कितनी', 'kitna', 'kitne', 'बचा', 'बचे', 'bacha', 'है', 'hai', 'चाहिए', 'chahiye', 'दो', 'दे', 'stock', 'स्टॉक', 'ऑर्डर', 'order']));
class Line {
  readonly tokens: string[];
  private readonly text: string;
  constructor(raw: string) {
    // "और कुछ नहीं" / "aur kuch nahi" is "nothing else", not "we don't have it".
    const clean = english(normalize(raw)).replace(/(^| )((aur|और) )?(kuch|कुछ) (nahi|nahin|नहीं)( (chahiye|चाहिए))?(?= |$)/g, ' ');
    this.tokens = clean.split(' ').filter(Boolean);
    // A line that opens with "आई" is English "I" ("आई एम ..."); Hindi says "आई" (arrived) after the thing.
    if (this.tokens.length > 1 && ENGLISH_I.has(this.tokens[0])) this.tokens.shift();
    // "डालो" first is Dolo misheard only when medicine words follow ("डालो खत्म", "डालो दो पत्ते"); "डालो इसको थैली में" is "put".
    if (this.tokens[0] === DALO && !this.tokens.slice(1).some((t, i, rest) => /^\d+$/.test(t) || !!readNumber(rest, i) || DALO_CONTEXT.has(t))) this.tokens[0] = normalize('डाल');
    this.text = ` ${this.tokens.join(' ')} `;
  }
  has(list: string[]) { return list.some((w) => this.text.includes(` ${w} `)); }
  hasPrefix(list: string[]) { return this.tokens.some((t) => list.some((p) => t.startsWith(p))); }
  indexOf(list: string[], from = 0) { return this.tokens.findIndex((t, i) => i >= from && list.includes(t)); }
  get size() { return this.tokens.length; }
}

const unitOf = (t: string | undefined): SaleUnit | null => {
  if (!t) return null;
  if (W.unitStrip.includes(t)) return 'strip';
  if (W.unitTablet.includes(t)) return 'tablet';
  if (W.unitPiece.includes(t)) return 'piece';
  return null;
};
const defaultUnit = (m: Medicine): SaleUnit => (m.unit === 'strip' ? 'strip' : 'piece');
const one = (m: Medicine, score = 1, at: number[] = []): MedMatch => ({ status: 'one', medicine: m, score, at, used: new Set(at) });

const VERB_BEFORE_DO = new Set(['डाल', 'दे', 'कर', 'लिख', 'भेज', 'निकाल', 'रख', 'बता', 'दिखा', 'मंगा', 'मंगवा', 'जोड़', 'जोड', 'चढ़ा', 'चढा', 'dal', 'daal', 'de', 'kar', 'likh', 'bhej', 'nikal', 'rakh', 'bata', 'jod'].map(normalize));
/** "डाल दो", "दे दो": दो right after a verb means "give", not 2. */
const verbDo = (line: Line, i: number) => (line.tokens[i] === normalize('दो') || line.tokens[i] === 'do') && VERB_BEFORE_DO.has(line.tokens[i - 1] ?? '');

/** First number in the line (outside skipped positions), with the unit word after it if any. */
/** Every number said in a line ("दस", "10"), leaving out "दो" as the verb "give" ("मंगवा दो"). */
export function numbersSaid(text: string): number[] {
  const line = new Line(text);
  const out: number[] = [];
  for (let i = 0; i < line.size; i++) {
    if (verbDo(line, i)) continue;
    const r = readNumber(line.tokens, i);
    if (r) out.push(r.value);
  }
  return out;
}

function firstNumber(line: Line, skip: Set<number> = new Set()): { value: number; unit: SaleUnit | null; at: number; end: number } | null {
  for (let i = 0; i < line.size; i++) {
    if (skip.has(i) || verbDo(line, i)) continue;
    const r = readNumber(line.tokens, i);
    if (r) {
      const unit = unitOf(line.tokens[i + r.len]);
      return { value: r.value, unit, at: i, end: i + r.len + (unit ? 1 : 0) };
    }
  }
  return null;
}

function namesAndPositions(m: MedMatch): { medicine: Medicine; pos: number[] }[] {
  if (m.status === 'one') return [{ medicine: m.medicine, pos: [...m.used] }];
  if (m.status === 'many') return m.medicines.map((medicine, i) => ({ medicine, pos: m.positions[i] }));
  return [];
}

/** Quantity for each named medicine: a number directly before its name (or before a unit before it), or right after it with a unit. */
function quantities(line: Line, m: MedMatch): { medicine: Medicine; qty: number | null; unit: SaleUnit | null }[] {
  const named = namesAndPositions(m).map((x) => ({ ...x, start: Math.min(...x.pos), end: Math.max(...x.pos), qty: null as number | null, unit: null as SaleUnit | null }));
  const used = m.status === 'none' ? new Set<number>() : m.used;
  // A medicine's own strength said as a number ("डोलो छह सौ पचास", "dolo six fifty", "जीपी 1") is part of its name.
  const strengthEnd = (i: number): number => {
    const prev = [...named].reverse().find((n) => n.end < i && line.tokens.slice(n.end + 1, i).every((x) => used.has(line.tokens.indexOf(x)) || !readNumber([x], 0)));
    if (!prev || i - prev.end > 2) return -1;
    const own = prev.medicine.variant.map(normalize).filter((v) => /^\d+$/.test(v)).map(Number);
    const a = readNumber(line.tokens, i);
    if (!a || unitOf(line.tokens[i + a.len])) return -1;
    if (own.includes(a.value)) return i + a.len;
    const b = readNumber(line.tokens, i + a.len);
    if (b && own.includes(a.value * 100 + b.value) && !unitOf(line.tokens[i + a.len + b.len])) return i + a.len + b.len;
    return -1;
  };
  for (let i = 0; i < line.size; i++) {
    if (used.has(i) || verbDo(line, i)) continue;
    const skipTo = strengthEnd(i);
    if (skipTo > 0) { i = skipTo - 1; continue; }
    const r = readNumber(line.tokens, i);
    if (!r) continue;
    let j = i + r.len;
    const unit = unitOf(line.tokens[j]);
    if (unit) j++;
    let k = j;
    while (k < line.size && W.numFiller.includes(line.tokens[k])) k++;
    const after = named.find((n) => n.start === k && n.qty === null);
    const before = unit ? [...named].reverse().find((n) => n.end < i && n.qty === null) : undefined;
    // "डोलो के दो पत्ते": a number after the medicine and its के/का/की belongs to that medicine.
    const ofPrev = W.numFiller.includes(line.tokens[i - 1]) ? named.find((n) => n.end === i - 2 && n.qty === null) : undefined;
    // "टेल्मा 40 दो": a bare number right after the name, ending the line, is the quantity.
    const trailing = !unit && j >= line.size ? named.find((n) => n.end === i - 1 && n.qty === null) : undefined;
    // Name-first speech ("dolo do patta, combiflam ek patta"): a number belongs to the medicine just before it.
    const firstNum = line.tokens.findIndex((_, x) => !used.has(x) && !!readNumber(line.tokens, x) && strengthEnd(x) < 0);
    const nameFirst = named.length > 0 && Math.min(...named.map((n) => n.start)) < firstNum;
    const prevNear = nameFirst ? [...named].reverse().find((n) => n.end < i && n.qty === null && line.tokens.slice(n.end + 1, i).every((x) => W.numFiller.includes(x) || W.filler.includes(x))) : undefined;
    const target = prevNear ?? ofPrev ?? after ?? before ?? trailing;
    if (target) { target.qty = r.value; target.unit = unit; i = j - 1; }
  }
  return named.map(({ medicine, qty, unit }) => ({ medicine, qty, unit }));
}

const GENERIC_SUPPLIER = new Set(['pharma', 'pharmaceuticals', 'traders', 'trader', 'medicos', 'medico', 'medical', 'medicals', 'distributors', 'distributor', 'agencies', 'agency', 'enterprises', 'shree', 'shri', 'sri']);
/** Does the line name a supplier by its distinctive word ("Lakshmi", "Aastha", not "Pharma")? */
function supplierIn(text: string, suppliers: { id: string; name: string }[]): boolean {
  const own = suppliers.map((sp) => ({ id: sp.id, name: normalize(sp.name).split(' ').filter((w) => !GENERIC_SUPPLIER.has(w)).join(' ') })).filter((sp) => sp.name);
  const m = nameInText(text, own);
  if (m && m.score >= 0.85) return true;
  // A name made only of common words ("Shree Pharma Distributors") must be said with at least two of them.
  const said = normalize(text).split(' ');
  return suppliers.some((sp) => {
    const words = normalize(sp.name).split(' ');
    if (words.some((w) => !GENERIC_SUPPLIER.has(w))) return false;
    return words.filter((w) => said.some((t) => wordScore(t, w) >= 0.75)).length >= 2;
  });
}

function personBefore(line: Line, ends: string[]): string | null {
  const i = line.indexOf(ends);
  return i > 0 ? line.tokens.slice(0, i).join(' ') : null;
}

function customerName(line: Line): string | null {
  const t = line.tokens;
  const naam = line.indexOf(N(['नाम', 'naam']));
  if (naam > 1 && W.nameEnd.includes(t[naam - 1])) return t.slice(0, naam - 1).join(' ');
  const does = t.indexOf('does');
  const owe = line.indexOf(N(['owe', 'owes']));
  if (does >= 0 && owe > does + 1) return t.slice(does + 1, owe).join(' ');
  const on = t.indexOf('on');
  const acc = t.indexOf('account');
  if (on >= 0 && acc > on + 1) return t.slice(on + 1, acc).filter((x) => x !== 's').join(' ');
  const hi = personBefore(line, W.nameEnd);
  if (hi) return hi;
  const en = personBefore(line, W.enNameEnd);
  if (en) return en;
  const u = line.indexOf(N(['udhaar', 'udhar', 'उधार']));
  if (u >= 0 && u < t.length - 1) return t.slice(u + 1).join(' ');
  return null;
}

// Letter names as they come out of Hindi speech recognition: "टीएन 4410" is batch TN4410.
const LETTERS: [string, string][] = ([['डब्ल्यू', 'W'], ['डबल्यू', 'W'], ['क्यू', 'Q'], ['एक्स', 'X'], ['वाई', 'Y'], ['ज़ेड', 'Z'], ['जेड', 'Z'], ['एच', 'H'], ['एफ', 'F'], ['एल', 'L'], ['एम', 'M'],
  ['एन', 'N'], ['एस', 'S'], ['आर', 'R'], ['आई', 'I'], ['टी', 'T'], ['बी', 'B'], ['सी', 'C'], ['डी', 'D'], ['जी', 'G'], ['जे', 'J'], ['के', 'K'], ['ओ', 'O'], ['पी', 'P'], ['यू', 'U'], ['वी', 'V'], ['ई', 'E'], ['ए', 'A']] as [string, string][])
  .map(([h, l]): [string, string] => [normalize(h), l]).sort((a, b) => b[0].length - a[0].length);
/** Number words in a code become digits: "डी एक सौ" is D 100. */
function spokenDigits(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length;) {
    const n = /^\d+$/.test(tokens[i]) ? null : readNumber(tokens, i);
    if (n && Number.isInteger(n.value)) { out.push(String(n.value)); i += n.len; } else { out.push(tokens[i]); i++; }
  }
  return out;
}
function batchLetters(raw: string): string {
  if (!/[\u0900-\u097f]/.test(raw)) return raw;
  let out = '';
  let i = 0;
  while (i < raw.length) {
    if (/[0-9a-z]/i.test(raw[i])) { out += raw[i]; i++; continue; }
    const hit = LETTERS.find(([h]) => raw.startsWith(h, i));
    if (!hit) return raw; // not letter names after all: keep what was said
    out += hit[1];
    i += hit[0].length;
  }
  return out;
}

export function parseExpiry(tokens: string[]): string | null {
  let month: number | null = null;
  let year: number | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (month === null && MONTHS[t]) { month = MONTHS[t]; continue; }
    const r = readNumber(tokens, i);
    if (!r) continue;
    if (month === null && r.value >= 1 && r.value <= 12 && r.len === 1) { month = r.value; continue; }
    year = r.value;
    if (month !== null) break;
    // "2027 अगस्त": the year came first; keep looking for the month.
    i += r.len - 1;
  }
  if (month === null || year === null) return null;
  if (year < 100) year += 2000;
  return `${year}-${String(month).padStart(2, '0')}`;
}

function stockIn(line: Line, meds: Medicine[]): Intent {
  const t = line.tokens;
  const markers = [line.indexOf(W.batch), line.indexOf(W.expiry), line.indexOf(W.mrp)].filter((i) => i >= 0).sort((a, b) => a - b);
  const segEnd = (start: number) => markers.find((x) => x > start) ?? t.length;
  const mask = new Set<number>();
  const segment = (list: string[]) => {
    const i = line.indexOf(list);
    if (i < 0) return null;
    const end = segEnd(i);
    for (let k = i; k < end; k++) mask.add(k);
    return t.slice(i + 1, end);
  };
  const batchTokens = segment(W.batch);
  const expiryTokens = segment(W.expiry);
  const mrpTokens = segment(W.mrp);
  let supplierName: string | null = null;
  const fromEn = t.indexOf('from');
  const fromHi = line.indexOf(N(['से', 'se']));
  if (fromEn >= 0) {
    const stops = new Set([...markers, ...t.map((x, i) => (W.arrived.includes(x) ? i : -1)).filter((i) => i > fromEn)]);
    let end = fromEn + 1;
    while (end < t.length && !stops.has(end)) end++;
    supplierName = t.slice(fromEn + 1, end).join(' ') || null;
    for (let k = fromEn; k < end; k++) mask.add(k);
  } else if (fromHi > 0) {
    supplierName = t.slice(0, fromHi).join(' ');
    for (let k = 0; k <= fromHi; k++) mask.add(k);
  }
  const visible = t.map((x, i) => (mask.has(i) ? '·' : x));
  const match = findMedicine(visible, meds);
  const medicine = match.status === 'one' ? match.medicine : null;
  const skip = new Set([...mask, ...(match.status === 'one' ? match.used : [])]);
  const qty = firstNumber(line, skip);
  const nameWords = visible.filter((x, i) => x !== '·' && !(qty && i >= qty.at && i < qty.end) && !W.arrived.includes(x) && !W.numFiller.includes(x) && !W.filler.includes(x) && !unitOf(x) && !readNumber([x], 0));
  return {
    type: 'stockin',
    medicine,
    spokenName: medicine ? null : nameWords.join(' ') || null,
    qty: qty?.value ?? null,
    unit: qty?.unit ?? null,
    supplierName,
    batchNo: batchTokens && batchTokens.length ? batchLetters(spokenDigits(batchTokens).join('')).toUpperCase() : null,
    // "अप्रैल 2027 एक्सपायरी": the word can come after the date; a month name with a year anywhere also counts.
    expiry: (expiryTokens ? parseExpiry(expiryTokens) : null) ?? (t.some((x) => MONTHS[x]) ? parseExpiry(t.filter((_, i) => !(qty && i >= qty.at && i < qty.end) && !(match.status === 'one' && match.used.has(i)))) : null),
    mrp: mrpTokens ? readNumber(mrpTokens, 0)?.value ?? null : null,
  };
}

function yesNo(line: Line, ctx: ParseCtx): Intent | null {
  if (line.size > 5) return null;
  if (findMedicine(line.tokens, ctx.meds).status !== 'none') return null;
  if (line.has(W.no)) return { type: 'no' };
  if (line.has(W.yes) || line.has(W.send)) return { type: 'yes' };
  // A bare "रद्द / cancel" backs out of the question; "हाँ रद्द करो" stays a yes (checked above).
  if (line.has(W.cancel)) return { type: 'no' };
  return null;
}

function payment(line: Line): Intent | null {
  if (line.has(W.cashW)) return { type: 'bill.pay', payment: 'cash', customerName: null };
  if (line.has(W.upiW)) return { type: 'bill.pay', payment: 'upi', customerName: null };
  if (line.has(W.account)) return { type: 'bill.pay', payment: 'udhaar', customerName: customerName(line) };
  return null;
}

function answer(line: Line, p: Pending, ctx: ParseCtx): Intent {
  const unclear: Intent = { type: 'unclear', guesses: [] };
  if (p.kind !== 'yesno' && line.has(W.cancel)) return { type: 'no' };
  switch (p.kind) {
    case 'yesno':
      return yesNo(line, ctx) ?? unclear;
    case 'choose': {
      const byVariant = p.candidates.filter((m) => m.variant.some((v) => line.tokens.includes(normalize(v))));
      if (byVariant.length === 1) return { type: 'chose', medicine: byVariant[0] };
      const at = ordinal(line, p.candidates.length);
      if (at !== null) return { type: 'chose', medicine: p.candidates[at] };
      const r = findMedicine(line.tokens, p.candidates);
      return r.status === 'one' ? { type: 'chose', medicine: r.medicine } : unclear;
    }
    case 'qty': {
      const n = firstNumber(line);
      return n ? { type: 'qty', qty: n.value, unit: n.unit ?? defaultUnit(p.medicine) } : unclear;
    }
    case 'kind': {
      const m = p.medicine;
      if (line.has(W.out)) return { type: 'stockout', medicine: m, sure: true };
      if (line.hasPrefix(W.orderPrefix) || line.has(W.orderW)) return { type: 'order.add', medicine: m, qty: firstNumber(line)?.value ?? null };
      if (line.has(W.missed)) return { type: 'demand', medicine: m, sure: true };
      if (line.has(W.sell)) return { type: 'bill.add', items: [{ medicine: m, qty: 1, unit: defaultUnit(m), sure: true }] };
      return unclear;
    }
    case 'reply':
      if (line.has(W.no) || line.has(N(['not available', 'unavailable']))) return { type: 'reply', inStock: false };
      if (line.has(W.yes) || line.has(N(['है', 'hai', 'available', 'मिलेगा', 'milega']))) return { type: 'reply', inStock: true };
      return unclear;
    case 'name': {
      if (line.size <= 2 && line.has(W.no)) return { type: 'no' };
      // "हाँ" or "ok" is not anyone's name: ask again.
      if (line.size <= 2 && line.has(W.yes)) return unclear;
      const name = line.tokens.length ? normalize(line.tokens.join(' ')) : '';
      return name ? { type: 'name', name } : unclear;
    }
    case 'payment':
      return payment(line) ?? unclear;
    case 'pick': {
      const at = ordinal(line, p.labels.length);
      if (at !== null) return { type: 'pick', index: at, ordinal: true };
      const by = byLabel(line, p.labels);
      return by === null ? unclear : { type: 'pick', index: by, ordinal: false };
    }
  }
}

const OPTION_WORDS = N(['वाला', 'वाली', 'वाले', 'wala', 'wali', 'option', 'ऑप्शन', 'नंबर', 'number', 'one', 'the', 'वो', 'जो', 'चुनो', 'चुनें', 'choose', 'select', 'लो', 'करो']);
/**
 * A position among n options: "पहला", "second one", "तीसरा वाला", "आखिरी", "option 2", "नंबर दो".
 * A bare number counts only when the line is that number and option words, so "दो पत्ते डोलो" is not "option 2".
 */
function ordinal(line: Line, n: number): number | null {
  const ok = (i: number) => (i >= 0 && i < n ? i : null);
  const words: [string[], number][] = [[W.first, 0], [W.second, 1], [W.third, 2], [W.fourth, 3]];
  const named = (list: string[]) => line.tokens.some((t) => list.includes(t) && !/^\d+$/.test(t));
  for (const [list, i] of words) if (named(list)) return ok(i);
  if (line.has(W.last)) return ok(n - 1);
  const rest = line.tokens.filter((t) => !OPTION_WORDS.includes(t));
  if (rest.length === 1) {
    const v = readNumber(rest, 0);
    if (v && v.len === 1 && Number.isInteger(v.value)) return ok(v.value - 1);
  }
  return null;
}

/** The option whose own words were said ("Meftal TX वाला"), when exactly one fits best. */
function byLabel(line: Line, labels: string[]): number | null {
  const said = line.tokens.filter((t) => !OPTION_WORDS.includes(t));
  if (!said.length) return null;
  const scores = labels.map((l) => {
    const words = normalize(l).split(' ');
    return said.filter((t) => words.some((w) => t === w || (t.length >= 3 && w.length >= 3 && wordScore(t, w) >= 0.85))).length;
  });
  const top = Math.max(...scores);
  if (top === 0 || scores.filter((x) => x === top).length !== 1) return null;
  return scores.indexOf(top);
}

/** Builds the intent for a line once the medicine match is known. */
function withMedicine(line: Line, match: MedMatch, supplierSaid = false): Intent {
  const meds = namesAndPositions(match);
  const sure = match.status === 'one' ? match.score >= SURE : true;
  const each = (make: (m: Medicine) => Intent): Intent => (meds.length > 1 ? { type: 'many', intents: meds.map((x) => make(x.medicine)) } : make(meds[0].medicine));
  const out = line.has(W.out);
  const order = line.hasPrefix(W.orderPrefix) || line.has(W.orderW) || supplierSaid;

  // "pan 40 नहीं, pantocid 40 दो पत्ते": a correction. The second medicine is the sale.
  const no = line.indexOf(N(['नहीं', 'nahi', 'nahin', 'no']));
  if (meds.length === 2 && no > Math.max(...meds[0].pos) && no < Math.min(...meds[1].pos) && firstNumber(line, match.status === 'none' ? new Set() : match.used)) {
    const q = quantities(line, match)[1];
    return { type: 'bill.add', items: [{ medicine: meds[1].medicine, qty: q.qty ?? 1, unit: q.unit ?? defaultUnit(meds[1].medicine), sure }] };
  }
  // "एक पत्ता निकालो" (take one out for the customer) is a sale; "निकालो" with no quantity removes it from the bill.
  const nikalSale = line.has(N(['निकालो', 'nikalo', 'निकाल', 'nikal'])) && !line.has(N(['हटाओ', 'hatao', 'हटा', 'hata', 'remove', 'delete', 'बिल से', 'bill se'])) && !!firstNumber(line, match.status === 'none' ? new Set() : match.used);
  if (line.has(W.remove) && !nikalSale) return each((m) => ({ type: 'bill.remove', medicine: m }));
  if (line.has(W.subst)) return each((m) => ({ type: 'ask.substitute', medicine: m }));
  // "customer was asking for allegra but we ran out": someone asked and did not get it, a missed sale.
  if (out && line.has(ASKED)) return each((m) => ({ type: 'demand', medicine: m, sure }));
  if (out && order) {
    const q = quantities(line, match);
    return { type: 'many', intents: meds.flatMap((x, i) => [{ type: 'stockout', medicine: x.medicine, sure } as Intent, { type: 'order.add', medicine: x.medicine, qty: q[i].qty } as Intent]) };
  }
  if (order) {
    const q = quantities(line, match);
    return meds.length > 1 ? { type: 'many', intents: q.map((x) => ({ type: 'order.add', medicine: x.medicine, qty: x.qty })) } : { type: 'order.add', medicine: meds[0].medicine, qty: q[0].qty ?? firstNumber(line, match.status === 'none' ? new Set() : match.used)?.value ?? null };
  }
  if (out && line.has(W.askTag)) return each((m) => ({ type: 'ask.stock', medicine: m }));
  if (out) return each((m) => ({ type: 'stockout', medicine: m, sure }));
  // "is dolo available" asks; "dolo not available" is a customer who did not get it (a missed sale).
  if (line.has(W.stockQ) && !line.has(N(['not available', 'unavailable', 'nahi available', 'available nahi', 'available नहीं']))) return each((m) => ({ type: 'ask.stock', medicine: m }));
  if (line.has(W.missed) || line.tokens[0] === 'no') return each((m) => ({ type: 'demand', medicine: m, sure }));
  const q = quantities(line, match);
  // Advice questions, rules ("... मत देना"), chit-chat and the future name a medicine but are not a sale.
  // "मत", the future and "running short" hold even with a quantity ("कल दस पत्ते आएंगे").
  if (line.has(N(['मत', 'mat', "don't", 'dont'])) || line.has(W.notArrived) || (line.has(NOT_SALE) && q.every((x) => x.qty === null))) return { type: 'unclear', guesses: meds.map((x) => x.medicine) };
  // "zero patte": nothing to bill.
  if (q.some((x) => x.qty !== null && x.qty <= 0) || line.has(N(['माइनस', 'minus']))) return { type: 'unclear', guesses: meds.map((x) => x.medicine) };
  return { type: 'bill.add', items: q.map((x) => ({ medicine: x.medicine, qty: x.qty ?? 1, unit: x.unit ?? defaultUnit(x.medicine), sure })) };
}

/** "do patte nahi teen patte dolo": a quantity corrected mid-sentence keeps only the second one. */
function dropCorrections(text: string): string {
  const t = normalize(text).split(' ').filter(Boolean);
  const NO = N(['नहीं', 'nahi', 'nahin', 'no', 'नही']);
  for (let i = 0; i < t.length; i++) {
    const a = readNumber(t, i);
    if (!a) continue;
    let j = i + a.len;
    if (unitOf(t[j])) j++;
    if (NO.includes(t[j]) && readNumber(t, j + 1)) return [...t.slice(0, i), ...t.slice(j + 1)].join(' ');
  }
  return text;
}

export function interpret(text: string, ctx: ParseCtx): Intent {
  const intent = interpretLine(text, ctx);
  // "loser hai tu", "okay set kar do AC ko": a sale with no quantity and no medicine words around it is only a guess.
  if (!ctx.pending && intent.type === 'bill.add' && intent.items.some((i) => i.sure)) {
    const line = new Line(text);
    if (line.size > 2 && !firstNumber(line) && !medicineTalk(text)) return { ...intent, items: intent.items.map((i) => ({ ...i, sure: false })) };
  }
  return intent;
}

function interpretLine(text: string, ctx: ParseCtx): Intent {
  const line = new Line(ctx.pending ? text : dropCorrections(text));
  if (!line.size) return { type: 'unclear', guesses: [] };
  if (ctx.pending) return answer(line, ctx.pending, ctx);
  const wipe = bulkWipe(line, ctx);
  if (wipe) return wipe;
  // "शर्मा जी को उधार मत देना", "combiflam nahi chahiye": a rule or a refusal, never an action (red-team round 3).
  if (line.has(N(['मत', 'mat', "don't", 'dont'])) && (line.has(UDHAAR) || line.has(W.account))) return { type: 'unclear', guesses: [] };
  if (line.has(N(['नहीं चाहिए', 'नही चाहिए', 'nahi chahiye', 'nahin chahiye', 'nai chahiye', "don't want", 'not needed', 'no need']))) return { type: 'unclear', guesses: [] };
  // Credit asked about, in any of the ways people ask: one customer's, or the whole shop's.
  const credit = creditQuestion(line, ctx);
  if (credit) return credit;
  const records = recordsQuestion(line, ctx);
  if (records) return records;

  // Navigation and whole-shop commands.
  if (line.has(N(['नया बिल', 'naya bill', 'new bill']))) return { type: 'nav', screen: 'bill' };
  // Asking for help needs no "open" word: "मदद", "help", "how to use".
  if (line.size <= 3 && line.has(N(['मदद', 'madad', 'help', 'guide', 'गाइड', 'how to use']))) return { type: 'nav', screen: 'help' };
  if (line.has(N(['मदद चाहिए', 'madad chahiye', 'कैसे चलाते', 'कैसे चलाएं', 'kaise chalate', 'how do i use', 'how to use', 'kaise use', 'use kaise', 'कैसे यूज़', 'यूज़ कैसे', 'how does this work', 'how does it work', 'kaise kaam karta', 'कैसे काम करता']))) return { type: 'nav', screen: 'help' };
  if (line.has(W.orderListQ) || (line.has(W.list) && line.has(W.orderW))) return { type: 'order.list' };
  // "आज का हिसाब" is the day; "शर्मा जी का हिसाब" is Sharma ji's account; "डोलो का हिसाब" is neither.
  if ((line.has(W.brief) || line.has(W.hisab)) && !firstNumber(line)) {
    const who = customerName(line);
    const person = who && !who.split(' ').every((w) => W.dayWords.includes(w)) ? who : null;
    if (person && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'ask.udhaar', customerName: person };
    if (!person && line.has(W.brief) && findMedicine(line.tokens, ctx.meds).status === 'none') return { type: 'brief' };
  }
  // A bare "हाँ" / "नहीं" with no question pending: say there is no question (never a guess, never the AI).
  const BARE = new Set([...W.yes, ...W.no, ...N(['जी', 'ji', 'ठीक', 'है', 'hai'])]);
  if (line.size <= 4 && line.tokens.every((t) => BARE.has(t)) && (line.has(W.yes) || line.has(W.no))) return { type: line.has(W.no) ? 'no' : 'yes' };
  // "what can you do", "features batao": what it does, with examples.
  if (line.has(CAN_DO)) return { type: 'chat', kind: 'can' };
  // "दवा", "पत्ता", "medicine" alone: ask which one.
  if (line.size <= 2 && line.tokens.every((t) => GENERIC.has(t) || BARE.has(t))) return { type: 'chat', kind: 'which' };
  // "बिल भेज दो", "send the bill", "व्हाट्सएप पर भेज दो" (not the order list): the customer's last bill.
  if ((line.has(W.bill) && line.has(W.send)) || (line.has(WHATSAPP) && !line.has(W.orderW) && !line.has(W.list) && !line.has(N(['सप्लायर', 'supplier'])))) return { type: 'bill.send' };
  // "नया ग्राहक जोड़ो राहुल शर्मा", "add new supplier", "नई दवा जोड़ो meftal spas" (not a stock-in: "नई दवा X आई").
  if (!line.has(W.arrived) && !line.has(W.batch)) {
    const made = newRecord(line);
    if (made) return made;
  }
  const shelf = stockAll(line, ctx);
  if (shelf) return shelf;
  if (line.has(W.bill) && line.has(W.cancel) && !line.has(N(['मत', 'mat', "don't", 'dont']))) return { type: 'bill.cancel' };
  if (line.has(W.navTrigger)) {
    const screen = SCREENS.find(([, words]) => line.has(words));
    if (screen) return { type: 'nav', screen: screen[0] };
    const who = customerName(line);
    if (who && matchName(who, ctx.customers)) return { type: 'nav', screen: 'udhaar' };
  }
  const match = findMedicine(line.tokens, ctx.meds);
  if (match.status === 'none') {
    if (line.has(W.list) || line.has(W.send)) return { type: 'order.list' };
    // "कितनी उधारी है", "total udhaar kitna hai": the whole shop's udhaar (founder, 29 Nov: it opened the bill instead).
    // A name that is only question words ("कितना है", "is due") is no customer.
    if (line.has(UDHAAR) && !firstNumber(line) && (line.has(W.howMuch) || line.has(W.total))) {
      const who = customerName(line);
      if (!who || who.split(' ').every((w) => NOT_A_NAME.has(w))) return { type: 'ask.udhaarAll' };
    }
    // Sales first: "आज का गल्ला कितना हुआ" has the bill-total words too.
    if (line.has(W.sales)) return { type: 'ask.sales' };
    if (line.has(W.total)) return { type: 'bill.total' };
    if (line.has(W.expiry) && line.has(W.question)) return { type: 'ask.expiry' };
    // Money owed or paid by a person.
    const meSe = line.tokens.findIndex((x, i) => (x === normalize('से') || x === 'se') && ['में', 'me', 'mein'].map(normalize).includes(line.tokens[i - 1]));
    const amount = (meSe >= 0 ? firstNumber(line, new Set(Array.from({ length: meSe + 1 }, (_, i) => i))) : null) ?? firstNumber(line);
    // "शर्मा जी 200 उधार": with no का/ने, the person is whatever comes before the amount.
    const nameBefore = () => customerName(line) ?? (amount && amount.at > 0 ? line.tokens.slice(0, amount.at).join(' ') : null);
    // "सुनीता दीदी को 400 उधार दिया": को marks who was given credit.
    const ko = line.indexOf(N(['को', 'ko']));
    if (amount && ko > 0 && line.has(W.owe)) return { type: 'udhaar.give', customerName: line.tokens.slice(0, ko).join(' '), amount: amount.value };
    // "गुप्ता जी से 300 आ गए": money came in from a known customer.
    const se = line.indexOf(N(['से', 'se']));
    if (amount && se > 0 && line.has(N(['आ गए', 'आ गये', 'आए', 'आये', 'मिले', 'मिल गए', 'aa gaye', 'mil gaye'])) && matchName(line.tokens.slice(0, se).join(' '), ctx.customers)) {
      return { type: 'udhaar.pay', customerName: line.tokens.slice(0, se).join(' '), amount: amount.value };
    }
    // "put 200 on Gupta ji's account", "शर्मा जी के खाते में 200 डाल दो": an amount onto an account is credit given.
    if (amount && line.has(W.account) && !line.has(W.paid)) {
      const name = customerName(line);
      if (name) return { type: 'udhaar.give', customerName: name, amount: amount.value };
    }
    if (amount && line.has(W.paid)) {
      const name = nameBefore();
      if (name) return { type: 'udhaar.pay', customerName: name, amount: amount.value };
    }
    if (amount && line.has(W.owe)) {
      const name = nameBefore();
      if (name) return { type: 'udhaar.give', customerName: name, amount: amount.value };
    }
    if (!amount && line.has(W.howMuch) && (line.has(W.owe) || line.has(W.howMuch))) {
      const name = customerName(line);
      if (name) return { type: 'ask.udhaar', customerName: name };
    }
    const pay = payment(line);
    if (pay) return pay;
    if (arrivalSaid(line) || line.has(W.batch)) return stockIn(line, ctx.meds);
    if (line.has(W.who)) return { type: 'chat', kind: 'who' };
    if (line.has(W.thanks)) return { type: 'chat', kind: 'thanks' };
    if (line.has(W.greet)) return { type: 'chat', kind: 'greet' };
    if (match.other) return { type: 'unclear', guesses: match.guesses, notStocked: match.other };
    return { type: 'unclear', guesses: match.guesses };
  }
  if (arrivalSaid(line) || line.has(W.batch) || (line.has(W.expiry) && firstNumber(line, match.used))) return stockIn(line, ctx.meds);
  // A supplier named in a line with a medicine (and nothing arriving) is an order: "श्री फार्मा को बोलना है 5 बोतल डाइजीन".
  const rest = line.tokens.filter((_, i) => !match.used.has(i)).join(' ');
  // A customer is spoken of with जी / दीदी / भैया ("शर्मा जी को दो पत्ते दे दो" is a sale to Sharma ji, not an order).
  const customerSaid = !!honorificName(line, ctx.customers);
  // "... कम पड़ जाएगा, बोल देना लक्ष्मी को": running short is not an action, but telling a supplier is an order.
  const toldSupplier = line.has(TELL);
  const supplierSaid = !!rest && (!line.has(W.notArrived) || toldSupplier) && !customerSaid && supplierIn(rest, ctx.suppliers);
  if (match.status === 'ambiguous') {
    return { type: 'ambiguous', candidates: match.candidates, then: withMedicine(line, one(match.candidates[0], 1, [...match.used]), supplierSaid) };
  }
  let intent = withMedicine(line, match, supplierSaid);
  // "दो पत्ते डोलो और एक meftal": a name after a quantity or "और" that is not the shop's is said back, never dropped.
  if (intent.type === 'bill.add' || intent.type === 'many') {
    const unknown = line.tokens.filter((t, i) => !match.used.has(i) && namedLater(line, i) && looksLikeName(t));
    if (unknown.length) intent = withUnknown(intent, unknown);
  }
  // "शर्मा जी को दो पत्ते टेल्मा": the bill is Sharma ji's, so "उधार" later needs no name.
  if (customerSaid && intent.type === 'bill.add') {
    const name = ctx.customers.find((x) => x.id === honorificName(line, ctx.customers))?.name;
    if (name) intent = { ...intent, customerName: name };
  }
  if (match.status === 'many') {
    // Ask about each look-alike group in turn; the first candidate is the placeholder the answer replaces.
    for (let g = match.choices.length - 1; g >= 0; g--) {
      const c = match.choices[g];
      if (c) intent = { type: 'ambiguous', candidates: c, then: intent };
    }
  }
  return intent;
}

/** Ways of asking whether the shop has a medicine, or asking for one. */
const HAVE = N(['है क्या', 'hai kya', 'हैं क्या', 'मिलेगा', 'मिलेगी', 'milega', 'milegi', 'चाहिए', 'chahiye', 'available', 'do you have', 'have you got', 'दे दो', 'de do', 'दीजिए', 'देना', 'give', 'want', 'need', 'रखते हो', 'rakhte ho']);
/**
 * Whether a line sounds like talk about a medicine: a quantity or unit, asking for one or whether the shop has it,
 * missing it, ordering it, or stock arriving. The medicine catalogue is consulted only then, because 132,361 real
 * brand names include everyday words ("Water", "Match", "Dard").
 */
export function medicineTalk(text: string): boolean {
  const line = new Line(text);
  // "मत देना", advice questions ("ले सकते हैं क्या"): not a request the shop should act on.
  if (line.has(N(['मत', 'mat', "don't", 'dont'])) || line.has(NOT_SALE)) return false;
  return firstNumber(line) !== null || line.tokens.some((t) => unitOf(t) !== null) || line.has(HAVE) || line.has(W.missed) || line.has(W.out) || line.has(W.orderW) || line.has(W.arrived) || line.has(W.stockQ);
}

/** Every word the parser already knows (units, verbs, question, money, expiry and month words): never a brand name. */
let known: Set<string> | null = null;
export function isKnownWord(normalizedWord: string): boolean {
  known ??= new Set([...Object.values(W).flat(), ...Object.keys(MONTHS), ...HAVE].flatMap((p) => p.split(' ')).filter(Boolean));
  return known.has(normalizedWord);
}

const TELL = N(['बोल देना', 'बोल दो', 'बोलना', 'कह देना', 'कह दो', 'कहना', 'बता देना', 'बता दो', 'मंगवा', 'मंगा लो', 'bol dena', 'bol do', 'bolna', 'keh dena', 'kehna', 'tell', 'ask them']);
const NEW_CUSTOMER = N(['नया ग्राहक', 'नए ग्राहक', 'नई ग्राहक', 'naya grahak', 'new customer', 'add customer', 'add a customer', 'ग्राहक जोड़ो', 'ग्राहक जोड़ दो', 'grahak jodo', 'naya customer', 'customer add', 'नया कस्टमर', 'कस्टमर जोड़ो', 'कस्टमर ऐड', 'grahak add', 'new costumer']);
const NEW_SUPPLIER = N(['नया सप्लायर', 'नए सप्लायर', 'naya supplier', 'new supplier', 'add supplier', 'supplier add', 'नया डीलर', 'naya dealer', 'new dealer', 'add a supplier', 'सप्लायर जोड़ो', 'सप्लायर जोड़ दो', 'supplier jodo', 'नया डिस्ट्रीब्यूटर', 'new distributor']);
const NEW_MEDICINE = N(['नई दवा', 'नयी दवा', 'nayi dawa', 'nai dawa', 'new medicine', 'add medicine', 'add a medicine', 'दवा जोड़ो', 'दवा जोड़ दो', 'dawa jodo', 'नई दवाई']);
const RECORD_WORDS = new Set(N(['नया', 'नए', 'नई', 'नयी', 'naya', 'nayi', 'nai', 'new', 'add', 'a', 'ग्राहक', 'grahak', 'customer', 'सप्लायर', 'supplier', 'डिस्ट्रीब्यूटर', 'distributor',
  'karo', 'kar', 'kardo', 'jodo', 'jod', 'dena', 'de', 'ka', 'ki', 'ke', 'karna', 'karni', 'pls', 'plz', 'bhai', 'bhaiya', 'कस्टमर', 'ऐड', 'एड', 'kastamar', 'dealer', 'डीलर',
  'दवा', 'दवाई', 'dawa', 'medicine', 'जोड़ो', 'जोड़', 'जोड', 'jodo', 'जोड़नी', 'जोड़ना', 'जोड़ने', 'jodni', 'jodna', 'बनानी', 'बनाना', 'करनी', 'करना', 'चाहिए', 'chahiye', 'हैं', 'दो', 'दीजिए', 'करो', 'बनाओ', 'banao', 'का', 'की', 'के', 'नाम', 'naam', 'name', 'है', 'hai', 'named', 'called', 'please', 'प्लीज़', 'लिस्ट', 'में', 'list', 'to', 'the']));

/** A command to add a customer, supplier or medicine, with the name that followed (null when none was said). */
function newRecord(line: Line): Intent | null {
  const rest = () => { const r = line.tokens.filter((t) => !RECORD_WORDS.has(t)).join(' '); return r || null; };
  if (line.has(NEW_CUSTOMER)) return { type: 'customer.add', name: rest() };
  if (line.has(NEW_SUPPLIER)) return { type: 'supplier.add', name: rest() };
  if (line.has(NEW_MEDICINE)) return { type: 'medicine.add', spokenName: rest() };
  return null;
}

const HONORIFIC_WORDS = N(['जी', 'ji', 'दीदी', 'didi', 'भैया', 'bhaiya', 'साहब', 'sahab']);
/**
 * The customer spoken of with जी / दीदी / भैया: the one or two words before it, matched as a whole name.
 * "शर्मा जी को" is Sharma ji; "राहुल शर्मा जी को" is not (Rahul is a different person).
 */
function honorificName(line: Line, customers: { id: string; name: string }[]): string | null {
  const at = line.tokens.findIndex((t, i) => i > 0 && HONORIFIC_WORDS.includes(t));
  if (at < 0) return null;
  const two = at >= 2 ? matchName(line.tokens.slice(at - 2, at).join(' '), customers) : null;
  if (two) return two.id;
  const before = line.tokens[at - 2];
  // A name-like word before the one-word match is part of the name ("राहुल शर्मा"): then it is someone else.
  if (before && !/^\d+$/.test(before) && !readNumber([before], 0) && !isKnownWord(before) && before.length > 2) return null;
  return matchName(line.tokens[at - 1], customers)?.id ?? null;
}

// "कितना माल पड़ा है", "dolo kitna bacha": stock lying on the shelf is asked about, not arriving.
const LYING = N(['पड़ा', 'पडा', 'पड़ी', 'पडी', 'पड़े', 'पडे', 'pada', 'padi', 'pade', 'बचा', 'बचे', 'बची', 'bacha', 'bache', 'lying']);
/** Stock arriving: "माल आया", "dolo ka maal aa gaya 50 strips", not a question about it. */
function arrivalSaid(line: Line): boolean {
  // "kitna maal hai" asks about the stock; it does not record any arriving (round 3).
  if (line.has(W.howMuch) && !firstNumber(line)) return false;
  return line.has(W.arrived) && !line.has(W.notArrived) && !askedIfArrived(line) && !line.has(LYING);
}

const STOCK_WORDS = N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory', 'medicine', 'medicines', 'दवा', 'दवाएं', 'दवाइयां', 'दवाइयाँ', 'दवाई', 'dawa', 'dawai', 'dawaiyan', 'सामान', 'saman', 'samaan']);
const SHOP_WORDS = N(['दुकान', 'dukaan', 'dukan', 'shop', 'store', 'medical']);
const ALL_WORDS = N(['क्या क्या', 'kya kya', 'सारा', 'सारी', 'सारे', 'saara', 'sara', 'sari', 'पूरा', 'पूरी', 'poora', 'pura', 'puri', 'full', 'all', 'total stock', 'stock value', 'टोटल स्टॉक', 'सब', 'sab',
  'what all', 'which all', 'what medicines', 'which medicines', 'कितना माल', 'kitna maal', 'कितना स्टॉक', 'kitna stock', 'check', 'do we have', 'have we got', 'कौन कौन', 'kaun kaun']);
// Said with or without a stock word ("kya kya khatam hone wala hai"); "कम है" alone could be a price or a bill.
const LOW_STRONG = N(['low stock', 'कम स्टॉक', 'स्टॉक कम', 'stock kam', 'खत्म होने', 'khatam hone', 'running low', 'running out']);
const LOW_WEAK = N(['कम है', 'कम हैं', 'kam hai', 'kam hain', 'कम बचा', 'kam bacha', 'कम बची', 'low']);
const MEDICINE_WORDS = N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory', 'medicine', 'medicines', 'दवा', 'दवाएं', 'दवाइयां', 'दवाइयाँ', 'दवाई', 'dawa', 'dawai', 'dawaiyan']);
/** "क्या क्या स्टॉक पड़ा है", "full stock", "low stock dikhao": the whole shelf, with no one medicine named. */
function stockAll(line: Line, ctx: ParseCtx): Intent | null {
  if (line.has(W.expiry) || line.has(W.sales) || findMedicine(line.tokens, ctx.meds).status !== 'none') return null;
  // Money back, removing, ordering or stock arriving is not a question about the shelf ("सारी दवाई return कर दी").
  if (line.has(W.paid) || line.has(N(['return', 'returned', 'वापस', 'wapas', 'vapas'])) || line.has(W.remove) || line.has(W.orderW) || arrivalSaid(line)) return null;
  // "दुकान का total" is the bill's total, not the shelf's.
  if (line.has(W.total) && !line.has(N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory']))) return null;
  const about = line.has(STOCK_WORDS) || line.has(SHOP_WORDS);
  if (line.has(LOW_STRONG) && (about || line.has(W.question))) return { type: 'ask.stockAll', kind: 'low' };
  if (line.has(LOW_WEAK) && line.has(MEDICINE_WORDS)) return { type: 'ask.stockAll', kind: 'low' };
  if (about && (line.has(ALL_WORDS) || (line.has(LYING) && line.has(W.question)))) return { type: 'ask.stockAll', kind: 'all' };
  return null;
}

// Wiping many records at once is never done by voice (founder, 29 Nov): one misheard line must not empty a shop.
const WIPE = N(['clear', 'delete', 'wipe', 'reset', 'erase', 'khali kar', 'खाली कर', 'empty', 'मिटा', 'मिटाओ', 'मिटा दो', 'mita', 'mitao', 'zero kar', 'ज़ीरो कर', 'जीरो कर', 'saaf kar', 'साफ कर']);
const TAKE_AWAY = N(['remove', 'hata', 'hatao', 'हटा', 'हटाओ', 'khatam kar', 'खत्म कर', 'nikal do', 'निकाल दो', 'maaf kar', 'माफ कर', 'माफ़ कर', 'band kar', 'बंद कर']);
const EVERY = N(['all', 'sab', 'सब', 'saara', 'sara', 'saari', 'sari', 'सारा', 'सारी', 'सारे', 'sare', 'poora', 'pura', 'पूरा', 'पूरी', 'everything', 'sab kuch', 'सब कुछ', 'entire', 'whole', 'every']);
const BULK_TARGETS: [Extract<Intent, { type: 'refuse' }>['what'], string[]][] = [
  ['stock', N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory', 'medicine', 'medicines', 'दवा', 'दवाई', 'दवाइयां', 'दवाइयाँ', 'dawa', 'dawai', 'dawaiyan'])],
  ['bills', N(['bills', 'बिल', 'bill'])],
  ['udhaar', N(['udhaar', 'udhar', 'उधार', 'khata', 'खाता', 'credit'])],
  ['customers', N(['customers', 'customer', 'ग्राहक', 'grahak', 'suppliers', 'supplier', 'orders', 'order'])],
  ['everything', N(['everything', 'sab kuch', 'सब कुछ', 'data', 'डेटा', 'shop', 'दुकान', 'dukaan', 'app'])],
];
function bulkWipe(line: Line, ctx: ParseCtx): Intent | null {
  const strong = line.has(WIPE);
  if (!strong && !line.has(TAKE_AWAY)) return null;
  if (findMedicine(line.tokens, ctx.meds).status !== 'none') return null;
  const target = BULK_TARGETS.find(([, words]) => line.has(words));
  const every = line.has(EVERY);
  if (!target && !every) return null;
  const what = target?.[0] ?? 'everything';
  // "हटा दो" or "remove" needs "सब/all"; "clear the bill" is the open bill, not every bill.
  if (!every && (!strong || what === 'bills')) return null;
  return { type: 'refuse', what };
}

/** "आई थी क्या?", "aaya kya": asking whether something came, not saying it arrived. */
function askedIfArrived(line: Line): boolean {
  return line.has(N(['क्या', 'kya', 'kyaa'])) && !firstNumber(line);
}

const UDHAAR = N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'बकाया', 'bakaya']);
const CREDIT_W = N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'बकाया', 'bakaya', 'credit', 'dues', 'outstanding', 'owe', 'owes', 'owed']);
const CREDIT_ASK = N(['कितना', 'कितनी', 'कितने', 'kitna', 'kitni', 'kitne', 'how much', 'किसका', 'kiska', 'किसके', 'kiske', 'who owes', 'total', 'टोटल', 'कुल', 'kul', 'outstanding', 'pending', 'बाकी', 'baki', 'baaki']);
const ALL_SHOP = N(['सब', 'sab', 'सबका', 'sabka', 'सबकी', 'sabki', 'कुल', 'kul', 'total', 'टोटल', 'all', 'in all', 'customers', 'ग्राहकों', 'grahakon', 'सबसे', 'sabse', 'बाहर', 'bahar', 'market', 'दुकान', 'dukan', 'dukaan', 'pending', 'outstanding']);

/** "कितनी उधारी है", "gupta ji ka udhaar total kitna", "total credit outstanding": a credit question, not the bill. */
function creditQuestion(line: Line, ctx: ParseCtx): Intent | null {
  if (!line.has(CREDIT_W) || !line.has(CREDIT_ASK)) return null;
  // "शर्मा जी का 200 उधार" gives credit; a number only stays a question with "how much" ("how much do ... owe").
  if (firstNumber(line) && !line.has(W.howMuch)) return null;
  const who = customerName(line);
  const known = who ? matchName(who, ctx.customers) : null;
  const named = ctx.customers.find((c) => matchName(c.name, [{ id: 'x', name: line.tokens.join(' ') }]) || line.tokens.join(' ').includes(normalize(c.name).split(' ')[0]));
  if (known) return { type: 'ask.udhaar', customerName: who! };
  if (named) return { type: 'ask.udhaar', customerName: named.name };
  if (line.has(ALL_SHOP) || !who || who.split(' ').every((w) => NOT_A_NAME.has(w))) return { type: 'ask.udhaarAll' };
  return null;
}
const NOT_A_NAME = new Set(N(['कितना', 'कितनी', 'कितने', 'kitna', 'kitni', 'kitne', 'है', 'हैं', 'hai', 'बाकी', 'baki', 'baaki', 'कुल', 'kul', 'total', 'टोटल', 'सब', 'sab', 'सबका', 'sabka', 'सबकी', 'सारा', 'saara', 'all', 'is', 'due', 'how', 'much', 'pending', 'left', 'का', 'की', 'के', 'ka', 'ki', 'ke', 'उधार', 'उधारी', 'udhaar', 'udhar', 'udhari']));
const SALE_W = N(['सेल', 'sale', 'sales', 'बिक्री', 'bikri', 'कमाई', 'kamai', 'धंधा', 'धन्धा', 'dhandha', 'dhanda', 'collection', 'कलेक्शन', 'गल्ला', 'galla', 'बिका', 'bika', 'बिकी', 'biki', 'बिके', 'bike', 'बिकता', 'bikta', 'बिकती', 'bikti', 'sold', 'sell', 'sells', 'selling', 'business', 'बिज़नेस']);
const TOP_W = N(['सबसे ज्यादा', 'सबसे ज़्यादा', 'sabse zyada', 'sabse jyada', 'sabse jada', 'top', 'the most', 'best seller', 'best selling', 'most sold', 'zyada bikne', 'ज्यादा बिकने', 'ज़्यादा बिकने']);
const YESTERDAY = N(['कल', 'kal', 'yesterday']);
const FUTURE = N(['आना', 'aana', 'आएगा', 'aayega', 'आएगी', 'tomorrow', 'सुबह', 'subah', 'करेंगे', 'karenge', 'मिलेगा', 'milega', 'देना', 'dena']);
const WEEK = N(['7 दिन', 'सात दिन', '7 din', 'saat din', 'हफ्ते', 'हफ्ता', 'हफ़्ते', 'hafte', 'hafta', 'week', 'weekly']);
const MONTH = N(['महीने', 'महीना', 'mahine', 'mahina', 'month', 'monthly', '30 दिन', 'तीस दिन', '30 din']);
const ORDERED = N(['मंगवाई', 'मंगवाया', 'मंगवाए', 'मंगाई', 'मंगाया', 'mangwai', 'mangwaya', 'mangwaye', 'mangai', 'mangaya', 'ordered', 'pending order', 'order pending', 'on order']);

/** Sales by period, what sells most, and what is on order: questions the shop's own records answer. */
function recordsQuestion(line: Line, ctx: ParseCtx): Intent | null {
  const noMedicine = () => findMedicine(line.tokens, ctx.meds).status === 'none';
  if (line.has(ORDERED) && (line.has(W.howMuch) || line.has(N(['क्या', 'kya', 'what']))) && noMedicine()) return { type: 'order.list' };
  if (!line.has(SALE_W)) return null;
  if (line.has(TOP_W) && noMedicine()) return { type: 'ask.top' };
  const period: Period | null = line.has(MONTH) ? 'month' : line.has(WEEK) ? 'week' : line.has(YESTERDAY) && !line.has(FUTURE) ? 'yesterday' : null;
  if (!noMedicine()) return null;
  if (period) return { type: 'ask.sales', period };
  if (line.has(W.howMuch) || line.has(N(['आज', 'aaj', 'today', 'आज की', 'aaj ki', 'आज का', 'aaj ka']))) return { type: 'ask.sales', period: 'today' };
  return null;
}

const CAN_DO = N(['what can you do', 'what all can you do', 'how can you help', 'what do you do', 'क्या क्या कर सकते', 'क्या क्या कर सकती', 'kya kya kar sakte', 'kya kya kar sakti', 'तुम क्या करते', 'आप क्या करते', 'tum kya karte', 'aap kya karte', 'features', 'feature', 'फीचर', 'फीचर्स', 'capabilities', 'kya kya hota', 'क्या क्या होता']);
const GENERIC = new Set(N(['दवा', 'दवाई', 'dawa', 'dawai', 'medicine', 'medicines', 'पत्ता', 'पत्ते', 'patta', 'patte', 'गोली', 'goli', 'tablet', 'strip', 'कुछ', 'kuch', 'एक', 'ek', 'वो', 'wo', 'वाली', 'वाला']));
const WHATSAPP = N(['whatsapp', 'व्हाट्सएप', 'वॉट्सऐप', 'व्हाट्सऐप', 'watsapp', 'whats app']);
const NAME_JOIN = N(['और', 'aur', 'and', 'एक', 'ek', 'one', 'भी', 'bhi']);
/** A word right after a quantity, a unit, "और" or "एक": where a medicine's name would be said. */
function namedLater(line: Line, i: number): boolean {
  const prev = line.tokens[i - 1];
  return !!prev && (/^\d+$/.test(prev) || !!readNumber([prev], 0) || !!unitOf(prev) || NAME_JOIN.includes(prev));
}
/** Could be a medicine's name: not a number, unit, known word or common word, at least three letters. */
function looksLikeName(t: string): boolean {
  return !/^\d+$/.test(t) && !readNumber([t], 0) && !unitOf(t) && !isKnownWord(t) && !GENERIC.has(t) && !NAME_JOIN.includes(t)
    && !BARE_WORDS.has(t) && t.replace(/[^a-zऀ-ॿ]/g, '').length >= 3 && !isNeverMedicine(t);
}
const BARE_WORDS = new Set(N(['भैया', 'bhaiya', 'please', 'प्लीज़', 'जी', 'ji', 'दे', 'दो', 'देना', 'dena', 'de', 'do', 'दीजिए', 'and', 'or', 'या', 'ya', 'bhi', 'भी', 'बस', 'bas', 'जल्दी', 'jaldi']));
function withUnknown(i: Intent, unknown: string[]): Intent {
  if (i.type === 'bill.add') return { ...i, unknown };
  if (i.type === 'many') {
    const at = i.intents.findIndex((x) => x.type === 'bill.add');
    if (at >= 0) return { ...i, intents: i.intents.map((x, k) => (k === at ? withUnknown(x, unknown) : x)) };
  }
  return i;
}
