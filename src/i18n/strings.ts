import type { Lang } from '../domain/types';

const S = {
  appTagline: ['दुकान की आवाज़ वाली स्टॉक बुक', 'Voice-first pharmacy counter'],
  home: ['होम', 'Home'], bill: ['बिल', 'Bill'], stock: ['स्टॉक', 'Stock'], orders: ['ऑर्डर', 'Orders'],
  udhaar: ['उधार', 'Udhaar'], insights: ['रिपोर्ट', 'Insights'], more: ['और', 'More'], customer: ['ग्राहक', 'Customer'],
  holdToTalk: ['दबाकर बोलिए', 'Hold to talk'], listening: ['सुन रहा है...', 'Listening...'], heard: ['सुना', 'Heard'],
  hintFirst: ['बोलिए, जैसे "दो पत्ते डोलो, एक क्रोसिन"', 'Say something like "two strips dolo and one crocin"'],
  typeCommand: ['लिखकर बोलें', 'Type a command'], send: ['भेजें', 'Send'],
  noMic: ['इस ब्राउज़र में आवाज़ नहीं चलती। Chrome में खोलें, या टैप से चलाइए।', 'Voice is not available in this browser. Open in Chrome, or use taps.'],
  micDenied: ['माइक की इजाज़त नहीं मिली। ब्राउज़र में माइक चालू करें।', 'Microphone permission was denied. Allow the mic in your browser.'],
  noNet: ['इंटरनेट नहीं है, आवाज़ पहचान बंद है। टैप से चलाइए।', 'No internet, so voice recognition is off. Use taps.'],
  notSaved: ['यह ब्राउज़र डेटा सेव नहीं कर रहा, बंद करने पर डेटा चला जाएगा।', 'This browser cannot save data; it will be lost when closed.'],
  share: ['व्हाट्सऐप पर भेजें', 'Share on WhatsApp'],
  todaySales: ['आज की सेल', "Today's sales"], bills: ['बिल', 'bills'], missedToday: ['आज मिस', 'Missed today'],
  lowStock: ['कम स्टॉक', 'Low stock'], nearExpiry: ['जल्दी एक्सपायरी', 'Expiring soon'], openOrders: ['खुले ऑर्डर', 'Open orders'],
  requests: ['ग्राहक के सवाल', 'Customer requests'], newBill: ['नया बिल', 'New bill'], stockIn: ['माल आया', 'Stock in'],
  orderBook: ['ऑर्डर बुक', 'Order book'], recent: ['हाल की गतिविधि', 'Recent activity'], undo: ['वापस लें', 'Undo'], undone: ['वापस लिया', 'Undone'],
  seeAll: ['सब देखें', 'See all'],
  openBill: ['चालू बिल', 'Current bill'], emptyBill: ['बिल खाली है। बोलिए या नीचे से दवा चुनिए।', 'The bill is empty. Speak, or pick a medicine below.'],
  total: ['कुल', 'Total'], cash: ['नकद', 'Cash'], upi: ['UPI', 'UPI'], cancelBill: ['बिल रद्द', 'Cancel bill'],
  addMedicine: ['दवा जोड़ें', 'Add medicine'], searchMedicine: ['दवा खोजें', 'Search medicine'], inStock: ['स्टॉक', 'in stock'], outOfStock: ['स्टॉक खत्म', 'out of stock'],
  todayBills: ['आज के बिल', "Today's bills"], remove: ['हटाएं', 'Remove'], more_: ['और', 'More'], less: ['कम', 'Less'], nothingYet: ['अभी कुछ नहीं', 'Nothing yet'], loading: ['खुल रहा है...', 'Loading...'],
} satisfies Record<string, [string, string]>;

export type Key = keyof typeof S;

export function t(key: Key, lang: Lang, vars: Record<string, string | number> = {}): string {
  let s = S[key][lang === 'hi' ? 0 : 1];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
