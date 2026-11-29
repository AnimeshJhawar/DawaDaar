import type { Lang } from '../domain/types';

const S = {
  appTagline: ['दुकान की आवाज़ वाली स्टॉक बुक', 'Voice-first pharmacy counter'],
  home: ['होम', 'Home'], bill: ['बिल', 'Bill'], stock: ['स्टॉक', 'Stock'], orders: ['ऑर्डर', 'Orders'],
  udhaar: ['उधार', 'Udhaar'], insights: ['रिपोर्ट', 'Insights'], more: ['और', 'More'], customer: ['ग्राहक', 'Customer'],
  holdToTalk: ['दबाकर बोलिए', 'Hold to talk'],
  help: ['मदद', 'Help'], talk: ['बोलिए', 'Talk'], talkHint: ['यहाँ दबाइए और बोलिए: बिल, स्टॉक, उधार, रिपोर्ट', 'Tap here and talk: bills, stock, udhaar, reports'],
  stListening: ['सुन रहा हूँ...', 'Listening...'], stSpeaking: ['बोल रहा हूँ...', 'Speaking...'], stThinking: ['समझ रहा हूँ...', 'Working on it...'],
  stTyping: ['लिखकर बताइए', 'Type your request'], stDone: ['हो गया', 'Done'],
  tapToStop: ['बोल लिया? दबाइए', 'Done? Tap'], tapToSkip: ['बीच में बोलने के लिए दबाइए', 'Tap to interrupt'], tapToTalk: ['फिर बोलने के लिए दबाइए', 'Tap to talk'], write: ['लिखें', 'Type'], listening: ['सुन रहा है...', 'Listening...'], heard: ['सुना', 'Heard'],
  hintFirst: ['बोलिए, जैसे "दो पत्ते डोलो, एक क्रोसिन"', 'Say something like "two strips dolo and one crocin"'],
  typeCommand: ['लिखकर बोलें', 'Type a command'], send: ['भेजें', 'Send'],
  noMic: ['इस ब्राउज़र में आवाज़ नहीं चलती। Chrome में खोलें, या टैप से चलाइए।', 'Voice is not available in this browser. Open in Chrome, or use taps.'],
  noVoice: ['आवाज़ नहीं चल रही। Chrome पूरा बंद करके दोबारा खोलिए। तब तक जवाब यहाँ लिखे दिखेंगे।', "The voice isn't playing. Quit Chrome fully and reopen it. Replies show here meanwhile."],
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
  todayBills: ['आज के बिल', "Today's bills"],
  all: ['सब', 'All'], low: ['कम', 'Low'], expiring: ['एक्सपायरी', 'Expiring'], newMedicine: ['नई दवा', 'New medicine'],
  catChecking: ['दवाओं की लिस्ट में देख रहे हैं...', 'Checking the medicine list...'],
  catFound: ['असली दवा मिली', 'Real medicine found'],
  catFill: ['जानकारी भरें', 'Fill in details'],
  catBrand: ['यह ताकत/किस्म नहीं मिली। इस नाम से ये आती हैं:', 'That strength or variant was not found. This brand comes as:'],
  catUnknown: ['यह नाम दवाओं की लिस्ट में नहीं मिला।', 'This name is not in the medicine list.'],
  catClose: ['मिलते-जुलते नाम:', 'Close names:'],
  catNewOk: ['हाँ, यह नई दवा है, फिर भी जोड़ें', 'Yes, it is a new medicine, add it anyway'],
  catOffline: ['दवा की जाँच नहीं हो सकी (इंटरनेट)। फिर भी सेव कर सकते हैं।', "Couldn't check the name (no internet). You can still save."],
  batches: ['बैच', 'Batches'], batch: ['बैच', 'Batch'], expiry: ['एक्सपायरी', 'Expiry'], mrp: ['MRP', 'MRP'], qty: ['मात्रा', 'Quantity'],
  order: ['ऑर्डर', 'Order'], missed: ['मिस', 'Missed'], save: ['सेव करें', 'Save'], cancel: ['रद्द', 'Cancel'],
  nameEn: ['नाम (अंग्रेज़ी)', 'Name (English)'], nameHi: ['नाम (हिंदी)', 'Name (Hindi)'], salt: ['साल्ट (ताकत के साथ)', 'Salt with strength'], saltHi: ['साल्ट (हिंदी)', 'Salt (Hindi)'],
  unit: ['इकाई', 'Unit'], unitStrip: ['पत्ता', 'Strip'], unitBottle: ['बोतल', 'Bottle'], unitTube: ['ट्यूब', 'Tube'], unitTablet: ['गोली', 'Tablet'], unitPiece: ['पीस', 'Piece'],
  packSize: ['एक पत्ते में गोली', 'Tablets per strip'], reorderLevel: ['कम से कम स्टॉक (पत्ते)', 'Reorder level (strips)'], supplier: ['सप्लायर', 'Supplier'], none: ['कोई नहीं', 'None'],
  medicine: ['दवा', 'Medicine'], suggested: ['सुझाव', 'Suggested'], addToOrders: ['ऑर्डर में डालें', 'Add to orders'], markSent: ['भेज दी', 'Mark sent'], sent: ['भेजे गए', 'Sent'],
  noOrders: ['कोई खुला ऑर्डर नहीं', 'No open orders'], missedWeek: ['पिछले 7 दिन में मिस', 'Missed in the last 7 days'], received: ['माल आया', 'Received'],
  outstanding: ['कुल बाकी', 'Total outstanding'], addCustomer: ['नया ग्राहक', 'New customer'], give: ['उधार दिया', 'Gave on credit'], paid: ['जमा किया', 'Paid'], amount: ['रकम', 'Amount'], remind: ['याद दिलाएं', 'Remind'],
  sales7: ['पिछले 7 दिन की सेल', 'Sales, last 7 days'], topSellers: ['सबसे ज़्यादा बिकी', 'Top sellers'], mostMissed: ['सबसे ज़्यादा मिस', 'Most missed'],
  activity: ['आज की गतिविधि', "Today's activity"], settings: ['सेटिंग', 'Settings'], resetDemo: ['डेमो दुकान फिर से', 'Reset demo shop'], startEmpty: ['खाली दुकान शुरू करें', 'Start an empty shop'], sure: ['पक्का?', 'Are you sure?'],
  customerMode: ['ग्राहक मोड', 'Customer mode'], customerSide: ['ग्राहक: दवा माँगिए', 'Customer: ask for a medicine'], holdToRecord: ['दबाकर दवा का नाम बोलिए', 'Hold and say the medicine'],
  shopSide: ['दुकान: जवाब दीजिए', 'Shop: answer requests'], answerNow: ['जवाब देना शुरू करें', 'Start answering'], ask: ['पूछें', 'Ask'], listen: ['सुनें', 'Listen'],
  pending: ['जवाब बाकी', 'Waiting'], yesInStock: ['है, आ जाइए', 'In stock, come over'], notInStock: ['अभी नहीं है', 'Not in stock'], voiceNote: ['आवाज़ संदेश', 'Voice note'],
  recording: ['रिकॉर्ड हो रहा है...', 'Recording...'], requestSent: ['भेज दिया, जवाब का इंतज़ार कीजिए।', 'Sent. Wait for the shop to answer.'], close: ['बंद करें', 'Close'], remove: ['हटाएं', 'Remove'], more_: ['और', 'More'], less: ['कम', 'Less'], nothingYet: ['अभी कुछ नहीं', 'Nothing yet'], loading: ['खुल रहा है...', 'Loading...'],
} satisfies Record<string, [string, string]>;

export type Key = keyof typeof S;

export function t(key: Key, lang: Lang, vars: Record<string, string | number> = {}): string {
  let s = S[key][lang === 'hi' ? 0 : 1];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
