// The words the rules listen for, in Hindi, English and Hinglish, and the map that reads Hindi spellings of English words.

import { neverMedicine, normalize } from './match';

// Chrome's Hindi recognizer writes English words in Devanagari ("टू स्ट्रिप्स", "ऐड करो", "आज की सेल्स"): read them as the
// English words the rules know. Only words that are not
// everyday Hindi: "लो" (take), "इस" (this) and "इन" (these) stay Hindi.
export const DEVANAGARI_ENGLISH = new Map<string, string>(([
  ['ऑर्डर्स', 'orders'], ['वन', 'one'], ['टू', 'two'], ['टु', 'two'], ['थ्री', 'three'], ['फोर', 'four'], ['फ़ोर', 'four'], ['फाइव', 'five'], ['फ़ाइव', 'five'], ['सिक्स', 'six'],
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
export const LOW_STOCK_HI = normalize('लो स्टॉक').split(' ');
export function english(text: string): string {
  const t = text.split(' ');
  const out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    // Whole words only: "डोलो स्टॉक" must stay Dolo's stock.
    if (t[i] === LOW_STOCK_HI[0] && t[i + 1] === LOW_STOCK_HI[1]) { out.push('low', 'stock'); i++; continue; }
    out.push(DEVANAGARI_ENGLISH.get(t[i]) ?? t[i]);
  }
  return out.join(' ');
}
/** A line as the rules read it: normalised, with Hindi spellings of English words mapped to English. */
export const canon = (text: string) => english(normalize(text));
// Every phrase list goes through the same mapping as the line, so "नया सप्लायर" still matches "नया supplier".
export const N = (list: string[]) => list.map((w) => english(normalize(w)));
// Everyday verbs and fillers that must never fuzzy-match a medicine ("डाल" is not डोलो).
neverMedicine(['पानी', 'pani', 'paani', 'मेज', 'mez', 'mej', 'पान', 'ना', 'ने', 'नी', 'अपन', 'apan', 'आपो', 'aapo', 'दीजिए', 'dijiye', 'डाल', 'डालो', 'दे', 'देना', 'दीजिए', 'दिया', 'दिए', 'कर', 'करो', 'करना', 'निकाल', 'निकालो', 'भेजो', 'रख', 'रखो', 'लिख', 'लिखो', 'लो', 'ले', 'है', 'हैं', 'था', 'जी', 'भैया', 'दीदी', 'वाली', 'वाला', 'खाते', 'में', 'पे', 'pe', 'dal', 'daal', 'karo', 'kar', 'diya', 'de', 'do', 'lo', 'hai',
  // Latin "mein" and "total" joined read like "menthol" (Vicks's salt): everyday words never match a medicine.
  'mein', 'me', 'total', 'टोटल', 'kitna', 'कितना', 'kitni', 'कितनी',
  // Everyday words for "put it on the bill": never a medicine the shop does not keep ("ओमेज 20 लगा दो", "bil me jodo").
  // Said around a sale, never a medicine: "2 patte dedo", "मुझे दो पत्ते", "sirf ek".
  'dedo', 'dedena', 'mujhe', 'मुझे', 'isko', 'इसको', 'usko', 'उसको', 'only', 'sirf', 'सिर्फ', 'quickly', 'bech', 'बेच',
  'दर्जन', 'darjan', 'dozen', 'couple', 'uncle', 'aunty', 'auntie', 'aadmi', 'आदमी', 'अंकल', 'आंटी', 'saaman', 'saman', 'सामान', 'summary', 'सारांश',
  'लगा', 'लगाओ', 'लगाना', 'laga', 'lagao', 'lagana', 'jodo', 'jod', 'jodna', 'jodiye', 'likho', 'likh', 'bil', 'for', 'jaldi', 'जल्दी', 'abhi', 'अभी']);
// Room talk: a pronoun or "हूं" is never a piece of a name ("मैं तो" sounds like मेंथोल, one of Vicks's names).
// Times of day are never a name ("कल" sounds like the end of Shelcal and Cipcal).
neverMedicine(['कल', 'kal', 'शाम', 'sham', 'shaam', 'सुबह', 'subah', 'रात', 'raat', 'दोपहर', 'dopahar', 'परसों', 'parson', 'parso']);
neverMedicine(['मैं', 'मै', 'हम', 'तुम', 'तू', 'वो', 'वह', 'हूं', 'हूँ', 'तो', 'यार', 'hoon', 'hun', 'yaar']);
export const W = {
  yes: N(['haan', 'han', 'haa', 'ha', 'हाँ', 'हां', 'हा', 'हान', 'सेव', 'save', 'do it', 'go ahead', 'दे दो', 'de do', 'डाल दो', 'daal do', 'dal do', 'जोड़ दो', 'jod do', 'करो', 'karo', 'sahi', 'सही', 'theek', 'ठीक', 'yes', 'ok', 'okay', 'ओके', 'bilkul', 'बिल्कुल', 'kar do', 'कर दो', 'yeah', 'sure', 'correct', 'right', 'done', 'हो गया', 'ho gaya', 'bhej di', 'भेज दी', 'bhej diya', 'भेज दिया', 'sent']),
  no: N(['nahi', 'nahin', 'nai', 'नहीं', 'नही', 'galat', 'गलत', 'no', 'mat', 'मत', 'rehne do', 'रहने दो', 'not', 'wrong', 'ना']),
  cancel: N(['रद्द', 'radd', 'cancel', 'कैंसल', 'कैंसिल', 'cancil', 'छोड़ो', 'chhodo', 'रहने दो', 'rehne do']),
  send: N(['bhej', 'भेज', 'send']),
  filler: N(['है', 'hai', 'जी', 'ji', 'please', 'भैया', 'bhaiya', 'bhai', 'भाई', 'तो', 'to', 'yaar', 'यार', 'sir', 'madam', 'is', 'it', 'that', 'वाला', 'वाली', 'wala', 'wali']),
  unitStrip: N(['strip', 'strips', 'पत्ता', 'पत्ते', 'पत्ती', 'patta', 'patte', 'स्ट्रिप', 'स्ट्रिप्स', 'पत्तों', 'परते', 'पत्तें', 'पत्तियां', 'पत्तियाँ']),
  unitTablet: N(['गोली', 'गोलियां', 'गोलियाँ', 'goli', 'goliyan', 'tablet', 'tablets', 'tab', 'tabs', 'टेबलेट', 'टैबलेट', 'कैप्सूल', 'capsule', 'capsules', 'kapsul']),
  unitPiece: N(['unit', 'units', 'pcs', 'nos', 'bottle', 'bottles', 'बोतल', 'botal', 'बॉटल', 'बोटल', 'बोतलें', 'bottal', 'shishi', 'शीशी', 'piece', 'pieces', 'पीस', 'tube', 'tubes', 'ट्यूब', 'डिब्बा', 'डिब्बे', 'dibba', 'dibbe', 'dabba', 'dabbe', 'डब्बा', 'डब्बे', 'box', 'boxes', 'पैकेट', 'packet', 'packets', 'sachet', 'पाउच', 'pouch', 'sheeshi', 'sheshi', 'शीशियां', 'शीशियाँ']),
  numFiller: N(['of', 'का', 'की', 'के', 'wali', 'वाली', 'wala', 'वाला', 'quantity', 'qty', 'क्वांटिटी', 'item', 'items', 'more']),
  requestsW: N(['customer request', 'customer requests', 'customer ki request', 'customer message', 'customer messages', 'ग्राहक का सवाल', 'ग्राहक के सवाल', 'ग्राहक का संदेश', 'ग्राहक की रिक्वेस्ट', 'grahak ka sawal', 'grahak ke sawal', 'कस्टमर रिक्वेस्ट', 'कस्टमर का सवाल']),
  // Money still to come: "has to pay 500" is owed, not paid.
  oweLater: N(['has to pay', 'have to pay', 'needs to pay', 'need to pay', 'will pay', 'due', 'pending', 'dena hai', 'देना है', 'देने हैं', 'dene hain', 'baaki hai', 'बाकी है', 'baki hai']),
  // A promise to pay later: "has to pay 500" is owed. "paid 300, 200 pending" is still a payment.
  /** "बाद में देंगे", "कल देंगे": the bill goes on the customer's account. */
  laterPay: N(['बाद में देंगे', 'बाद में दूंगा', 'बाद में दूँगा', 'बाद में देगा', 'बाद में देगी', 'कल देंगे', 'कल दूंगा', 'baad mein denge', 'baad me denge', 'baad mein dunga', 'kal denge', 'pay later', 'will pay later']),
  payLater: N(['has to pay', 'have to pay', 'needs to pay', 'need to pay', 'will pay', 'dena hai', 'देना है', 'देने हैं', 'dene hain']),
  remind: N(['याद दिलाओ', 'याद दिला दो', 'याद दिलाना', 'yaad dilao', 'yaad dila do', 'remind', 'reminder', 'रिमाइंडर', 'तकादा', 'takaza', 'tagada', 'तगादा']),
  both: N(['both', 'दोनों', 'dono', 'donon']),
  // Around a medicine's name in a stock line, never part of it: "Meftal Spas ke 10 patte aaye", "came in".
  stockNoise: N(['ka', 'ki', 'ke', 'in']),
  /** Helper verbs around "आए": "आए हैं", "आए हुए हैं", "आ गए थे". Never part of a medicine's name. */
  arrivedAux: N(['हैं', 'hain', 'है', 'hai', 'थे', 'थी', 'था', 'the', 'tha', 'thi', 'हुए', 'hue', 'हुआ', 'hua', 'गए', 'गये', 'gaye', 'gae', 'गया', 'gaya', 'गई', 'gayi', 'आ', 'aa', 'जी', 'ji']),
  navTrigger: N(['दिखाओ', 'dikhao', 'दिखा दो', 'dikha do', 'खोलो', 'kholo', 'खोल दो', 'khol do', 'show', 'open', 'चलो', 'chalo', 'ले चलो', 'le chalo', 'ले जाओ', 'le jao', 'go', 'take me', 'जाओ', 'jao', 'पेज', 'page', 'screen', 'स्क्रीन', 'पन्ना', 'panna', 'khol', 'खोल']),
  cashW: N(['नकद', 'naqad', 'nakad', 'कैश', 'cash', 'kesh', 'नगद', 'nagad', 'नक़द', 'नकदी', 'पैसे मिल गए', 'पैसे मिल गये', 'पैसे दे दिए', 'पैसे मिले', 'paise mil gaye', 'paise de diye', 'paise mile']),
  upiW: N(['upi', 'यूपीआई', 'यू पी आई', 'online', 'ऑनलाइन', 'gpay', 'google pay', 'google pe', 'गूगल पे', 'phonepe', 'phone pe', 'फोनपे', 'फोन पे', 'paytm', 'पेटीएम']),
  account: N(['khaate', 'khaata', 'khaate mein', 'खाते', 'खाता', 'khate', 'khata', 'account', 'उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'credit']),
  owe: N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'owe', 'owes', 'credit', 'लिखो', 'likho', 'लिख लो', 'likh lo', 'बकाया', 'चढ़ा', 'चढा', 'chadha', 'chadhao', 'baki likh', 'बाकी लिख', 'on credit', 'लिख', 'likh']),
  paid: N(['दिए', 'दिये', 'diye', 'जमा', 'jama', 'paid', 'pays', 'pay', 'चुकाए', 'चुका दिया', 'चुका दिए', 'चुकाया', 'chuka diya', 'chukaya', 'लौटाए', 'lautaye', 'gave', 'दे गए', 'दे गये', 'de gaye', 'दे दिए', 'दिया', 'returned', 'return कर दिए', 'return kar diye', 'return कर दिया', 'return kiye', 'return किए', 'चुकता', 'chukta', 'paid back', 'cleared', 'दे गई', 'दे गया', 'de gye', 'de gyi', 'de gayi', 'de gaya', 'लौटा', 'lauta', 'handed']),
  howMuch: N(['कितना', 'kitna', 'कितने', 'kitne', 'कितनी', 'kitni', 'how much', 'how many', 'बाकी', 'baki', 'baaki', 'balance']),
  total: N(['कुल', 'kul', 'total', 'टोटल', 'कितना हुआ', 'kitna hua', 'come to', 'comes to', 'altogether']),
  bill: N(['बिल', 'bill', 'bil']),
  // गल्ला is the cash box: "आज का गल्ला कितना हुआ" is today's sales.
  sales: N(['सेल', 'sale', 'sales', 'बिक्री', 'bikri', 'कमाई', 'kamai', 'बिका', 'bika', 'गल्ला', 'galla', 'gallа']),
  expiry: N(['एक्सपायर', 'एक्सपायरी', 'expire', 'expiring', 'expiry', 'exp', 'डेट निकलने', 'date nikalne', 'डेट निकल', 'date nikal', 'near expiry', 'खराब होने', 'kharab hone']),
  question: N(['क्या', 'kya', 'what', 'which', 'कौन', 'kaun', 'होने', 'hone', 'soon', 'वाला', 'wala', 'वाली', 'wali']),
  list: N(['लिस्ट', 'list', 'सूची', 'suchi']),
  remove: N(['हटाओ', 'hatao', 'हटा', 'hata', 'remove', 'delete', 'निकालो', 'nikalo', 'बिल में से', 'bill mein se', 'bill me se', 'बिल से', 'bill se', 'off the bill', 'हटा दो', 'hata do', 'हटा दीजिए', 'रिमूव', 'from the bill', 'bill से', 'बिल se',
    'nikaal', 'nikaalo', 'nikaal do', 'nikal do', 'निकाल दो', 'निकाल दीजिए', 'हटाना', 'hatana', 'हटाइए', 'hataiye', 'take off', 'take it off']),
  // "डोलो की जगह क्या दे सकते हैं" asks what else; "डोलो की जगह क्रोसिन" (a medicine after it) swaps on the bill.
  subst: N(['कोई और', 'koi aur', 'substitute', 'alternative', 'दूसरी', 'doosri', 'dusri', 'बदले में', 'badle me', 'generic', 'जगह क्या', 'jagah kya', 'जगह पे क्या', 'जगह पर क्या', 'jagah pe kya', 'बदले क्या', 'badle kya', 'instead of what', 'what else instead']),
  // "ka stock", "check stock of", "kitni goli hai", "expiry kab hai": a question about one medicine.
  stockQ: N(['do we have', 'have we got', 'we got any', 'any left', 'bache', 'bachi', 'bache hain', 'बचे हैं', 'बची है', 'stock', 'स्टॉक', 'check', 'चेक', 'kitni', 'expiry kab', 'एक्सपायरी कब', 'kab expire', 'कब एक्सपायर', 'कितना', 'kitna', 'कितने', 'kitne', 'कितनी', 'बचा', 'bacha', 'बचे', 'बची', 'how much', 'how many', 'left', 'है क्या', 'hai kya', 'milega', 'मिलेगा', 'in stock', 'available', 'is there', 'do you have', 'have you got', 'hai ki nahi', 'है कि नहीं', 'mil jayega', 'मिल जाएगा']),
  arrived: N(['आए', 'आये', 'aaye', 'aaya', 'आया', 'आई', 'aayi', 'आयी', 'आयीं', 'आईं', 'आ गए', 'आ गये', 'आ गया', 'आ गई', 'aa gaye', 'aa gaya', 'aa gae', 'aa gayi', 'received', 'came', 'arrived', 'मिले', 'mile', 'माल', 'स्टॉक में डालो', 'स्टॉक में डाल', 'स्टॉक में जोड़', 'stock me dalo', 'stock mein dalo', 'stock me daalo', 'stock mein daalo', 'स्टॉक में जोड़ो', 'स्टॉक में जोड़ दो', 'स्टॉक में डाल दो', 'add to stock', 'to stock', 'into stock', 'to the stock', 'maal', 'स्टॉक आ गया', 'स्टॉक आ गए', 'स्टॉक आया', 'stock aa gaya', 'stock aa gaye', 'stock aaya', 'stock arrived']),
  // Not an arrival: a phone call, or something that will come later.
  notArrived: N(['कम पड़', 'कम पड', 'kam pad', 'जाएगा', 'जाएगी', 'जाएंगे', 'jayega', 'jayegi', 'मांगने', 'माँगने', 'mangne', 'मिला नहीं', 'mila nahi', 'फोन', 'phone', 'call', 'कॉल', 'आएगी', 'आएगा', 'आएंगे', 'aayega', 'aayegi', 'tomorrow', 'will', 'कब', 'kab']),
  batch: N(['बैच', 'batch']),
  mrp: N(['mrp', 'एमआरपी', 'एम आर पी']),
  from: N(['से', 'se', 'from']),
  // "Crocin 650 stock out हो गई है": said in English inside a Hindi line, as the recognizer writes it.
  out: N(['stock out', 'स्टॉक आउट', 'stockout', 'स्टॉकआउट', 'ज़ीरो हो', 'जीरो हो', 'zero ho', 'स्टॉक ज़ीरो', 'स्टॉक जीरो', 'stock zero', 'खत्म', 'khatam', 'khatm', 'खतम', 'finished', 'ran out', 'out of stock', 'we are out', 'out of', 'finish', 'is over', 'are over', 'over ho gaya', 'over ho gayi', 'khatam ho gaya', 'एक भी नहीं', 'ek bhi nahi', 'नहीं बचा', 'nahi bacha', 'नहीं बची', 'none left']),
  // "खत्म तो नहीं हुई ना?" asks; it does not report.
  askTag: N(['तो नहीं', 'to nahi', 'ना', 'na', 'क्या', 'kya', 'is it']),
  missed: N(['मांगने', 'माँगने', 'mangne', 'मिला नहीं', 'mila nahi', 'नहीं है', 'nahi hai', 'नहीं था', 'nahi tha', 'not available', 'unavailable', 'नहीं मिला', 'nahi mila', 'मांगा', 'maanga', 'manga', 'asked', 'नहीं', 'nahi', 'nahin', 'मिस', 'miss', 'missed', 'पूछ', 'पूछा', 'poochh', 'puchh', 'asking', 'माँग रहा', 'मांग रहा',
    // Every person of "मांगा": "किसी ने माँगी थी", "दो लोग मांगे", "aunty maang rahi thi".
    'मांगी', 'माँगी', 'मांगे', 'माँगे', 'माँगा', 'maangi', 'mangi', 'maange', 'mange', 'माँग रही', 'मांग रही', 'माँग रहे', 'मांग रहे', 'maang raha', 'mang raha', 'maang rahi', 'mang rahi', 'maang rahe', 'mang rahe',
    'don t have', 'dont have', 'do not have', 'not have', 'nhi tha', 'nhi thi', 'nhi hai', 'nahi thi', 'नहीं थी', "didn't have", 'did not have', 'didnt have', 'had none']),
  orderW: N(['order', 'ऑर्डर', 'आर्डर', 'reorder', 'भेजो', 'bhejo', 'भिजवा', 'bhijwa']),
  orderPrefix: N(['मंगवा', 'मंगा', 'mangwa', 'mangva', 'mangaa', 'लाना', 'lana']),
  // "डोलो दो पत्ते बेचे": the sale said in the past is still the sale, never a medicine called "बेचे".
  sell: N(['बेचना', 'बेचो', 'sell', 'बिल', 'बेचे', 'बेचा', 'बेची', 'बेच', 'beche', 'becha', 'bechi', 'bech', 'sold']),
  first: N(['pehla', 'pehli', 'pehle', 'पहला', 'पहली', 'पहले', 'first', '1']),
  second: N(['dusra', 'doosra', 'dusri', 'दूसरा', 'दूसरी', 'second', '2']),
  third: N(['teesra', 'tisra', 'teesri', 'तीसरा', 'तीसरी', 'तीसरे', 'third', '3']),
  fourth: N(['chautha', 'chauthi', 'चौथा', 'चौथी', 'चौथे', 'fourth', '4']),
  last: N(['आखिरी', 'आख़िरी', 'अंतिम', 'aakhri', 'akhri', 'last']),
  nameEnd: N(['का', 'की', 'के', 'ने', 'पर', 'ka', 'ki', 'ke', 'ne', 'par']),
  enNameEnd: N(['owes', 'owe', 'paid', 'pays', 'gave', 'has']),
  // The spoken day summary. Bare "हिसाब" is left alone: "शर्मा जी का हिसाब" is a person's account.
  orderListQ: N(['क्या क्या मंगाना', 'क्या क्या मंगवाना', 'kya kya mangana', 'kya kya mangwana', 'what to order', 'what all to order', 'what have i ordered', 'what did i order']),
  brief: N(['morning summary', 'aaj ka summary', 'आज का summary', 'आज का समरी', 'summary please', 'brief', 'ब्रीफ', 'briefing', 'ब्रीफिंग', 'सुबह की report', 'subah ki report', 'सुबह की रिपोर्ट', 'morning report', 'report sunao', 'रिपोर्ट सुनाओ', 'report सुनाओ', 'सुबह का हाल', 'subah ka haal', 'आज का हाल', 'aaj ka haal', 'din shuru', 'दिन शुरू', 'दिन भर का', 'पूरा हिसाब', 'pura hisab', 'poora hisab', 'हिसाब किताब', 'hisab kitab', 'आज का हिसाब', 'हिसाब सुनाओ', 'हिसाब बताओ', 'दिन कैसा रहा', 'आज कैसा रहा', 'aaj ka hisab', 'aaj ka hisaab', 'hisab sunao', 'hisaab sunao', "today's summary", 'todays summary', 'day summary', 'daily summary', 'how was today', 'summary sunao', 'summary batao', 'summary bolo',
    'aaj ka summary', 'aaj ki summary', 'din ka summary', 'समरी सुनाओ', 'समरी बताओ', 'आज का समरी', 'आज की समरी', 'दिन का समरी', 'summary of the day', 'summary of today', 'आज का सारांश', 'पूरा सारांश', 'सारांश सुना', 'saransh', 'पूरा ब्यौरा', 'पूरा ब्योरा', 'ब्यौरा सुना', 'din bhar ka', 'din ka pura', 'how did the day go', 'how today went', 'summary suna']),
  hisab: N(['हिसाब', 'hisab', 'hisaab']),
  dayWords: N(['batao', 'बताओ', 'bataiye', 'बताइए', 'sunao', 'सुनाओ', 'dikhao', 'दिखाओ', 'bolo', 'बोलो', 'zara', 'ज़रा', 'जरा', 'please', 'ka', 'का', 'शुरू', 'shuru', 'करते', 'karte', 'करें', 'karen', 'हैं', 'hain', 'सुबह', 'subah', 'morning', 'गुड', 'good', 'मॉर्निंग', 'चलो', 'chalo', 'आज', 'aaj', 'today', 'दिन', 'din', 'भर', 'bhar', 'पूरा', 'पूरे', 'pura', 'poora', 'भाई', 'bhai', 'भैया', 'bhaiya', 'यार', 'yaar', 'whole', 'the', 'day']),
  // Small talk: answered politely, never treated as a failed command.
  who: N(['who are you', 'what can you do', 'कौन हो', 'kaun ho', 'कौन हैं', 'kaun hain', 'क्या कर सकते', 'kya kar sakte']),
  thanks: N(['thank you', 'thanks', 'thank', 'धन्यवाद', 'dhanyavaad', 'dhanyawad', 'शुक्रिया', 'shukriya', 'थैंक यू', 'थैंक्स']),
  greet: N(['hi', 'hello', 'hey', 'हेलो', 'हैलो', 'हाय', 'namaste', 'नमस्ते', 'नमस्कार', 'namaskar', 'good morning', 'good evening', 'good afternoon', 'गुड मॉर्निंग', 'गुड मोर्निंग', 'गुड इवनिंग', 'गुड आफ्टरनून', 'how are you',
    'कैसे हो', 'kaise ho', 'कैसे हैं', 'kaise hain', 'क्या हाल है', 'kya haal hai', 'हाल चाल', 'haal chaal']),
};
// A line that names a medicine but is not a sale: advice questions, rules, chit-chat, the future.
export const NOT_SALE = N(['le aa', 'ले आ', 'लेकर आ', 'leke aa', 'lekar aa', 'le aao', 'ले आओ', 'ला दे', 'la de', 'लाओ', 'laao', 'bring', 'दूर करो', 'door karo', 'dur karo', 'मत', 'mat', 'सकते', 'सकता', 'sakte', 'sakta', 'बिक रही', 'बिकती', 'बिक रहा', 'bik rahi', 'आएगी', 'आएगा', 'आएंगे', 'कल', 'kal', 'tomorrow', 'खुराक', 'dose', 'dosage', 'साथ ले', 'with', 'can i', 'should', 'चाहिए क्या', 'बहुत',
  // "डोलो आ जाए तो बताना": when it comes, later; nothing is sold now.
  'आ जाए', 'आ जाये', 'aa jaye', 'aa jaaye', 'तो बताना', 'तो बता देना', 'to batana', 'to bata dena',
  'let me know when', 'tell me when', 'when it comes', 'once it comes', 'when it arrives']);
export const MONTHS: Record<string, number> = {};
[['जनवरी', 'jan', 'january'], ['फरवरी', 'feb', 'february'], ['मार्च', 'mar', 'march'], ['अप्रैल', 'apr', 'april'], ['मई', 'may'], ['जून', 'jun', 'june'],
  ['जुलाई', 'jul', 'july'], ['अगस्त', 'aug', 'august'], ['सितंबर', 'सितम्बर', 'sep', 'sept', 'september'], ['अक्टूबर', 'अक्तूबर', 'oct', 'october'],
  ['नवंबर', 'नवम्बर', 'nov', 'november'], ['दिसंबर', 'दिसम्बर', 'dec', 'december']].forEach((names, i) => names.forEach((n) => { MONTHS[normalize(n)] = i + 1; }));
export const ENGLISH_I = new Set([normalize('आई')]);
export const DALO = normalize('डालो');
export const ASKED = N(['was asking', 'were asking', 'asked for', 'asking for', 'wanted', 'customer wanted', 'mang raha', 'maang raha', 'mang rahi', 'maang rahi', 'maang rahe', 'mang rahe', 'मांग रहे', 'माँग रहे', 'मांग रहा', 'माँग रहा', 'मांग रही', 'माँग रही', 'मांगा', 'माँगा', 'पूछ रहा', 'पूछ रही', 'puch raha', 'pooch raha', 'lene aaya', 'lene aayi', 'lene aaye', 'lene aai', 'लेने आया', 'लेने आई', 'लेने आए', 'पूछ के गया', 'पूछ कर गया', 'puch rahe', 'puch rhe', 'pooch rahe', 'came asking',
  // Every person and tense: "किसी ने माँगी थी", "दो लोग पूछ के गए".
  'मांगी', 'माँगी', 'मांगे', 'माँगे', 'mangi', 'maangi', 'mange', 'maange', 'पूछ के गए', 'पूछ कर गए', 'पूछ के गई', 'पूछ कर गई', 'puch ke gaye', 'pooch ke gaye', 'puch ke gaya', 'pooch ke gaya', 'पूछा था', 'पूछी थी', 'poocha tha', 'pucha tha']);
// Words after a leading "डालो" that make it the medicine (a unit, out, missed, how much, have).
export const DALO_CONTEXT = new Set(N(['पत्ते', 'पत्ता', 'पत्ती', 'गोली', 'strip', 'strips', 'patte', 'patta', 'goli', 'खत्म', 'khatam', 'नहीं', 'nahi', 'कितना', 'कितने', 'कितनी', 'kitna', 'kitne', 'बचा', 'बचे', 'bacha', 'है', 'hai', 'चाहिए', 'chahiye', 'दो', 'दे', 'stock', 'स्टॉक', 'ऑर्डर', 'order']));
export const VERB_BEFORE_DO = new Set(['बोल', 'bol', 'रहने', 'rehne', 'rahne', 'डाल', 'दे', 'कर', 'लिख', 'भेज', 'निकाल', 'रख', 'बता', 'दिखा', 'मंगा', 'मंगवा', 'जोड़', 'जोड', 'चढ़ा', 'चढा', 'हटा', 'चुका', 'माफ़', 'माफ', 'मिटा', 'बना', 'बदल', 'लगा', 'सुना', 'dal', 'daal', 'de', 'kar', 'likh', 'bhej', 'nikal', 'rakh', 'bata', 'jod', 'hata', 'chuka', 'maaf', 'mita', 'bana', 'badal', 'laga', 'काट', 'घटा', 'खोल', 'kaat', 'ghata', 'suna', 'khol', 'chadha', 'mangwa', 'manga', 'mangva', 'dikha', 'bhijwa', 'likhwa'].map(normalize));
export const GENERIC_SUPPLIER = new Set(['pharma', 'pharmaceuticals', 'traders', 'trader', 'medicos', 'medico', 'medical', 'medicals', 'distributors', 'distributor', 'agencies', 'agency', 'enterprises', 'shree', 'shri', 'sri']);
// Letter names as they come out of Hindi speech recognition: "टीएन 4410" is batch TN4410.
export const LETTERS: [string, string][] = ([['डब्ल्यू', 'W'], ['डबल्यू', 'W'], ['क्यू', 'Q'], ['एक्स', 'X'], ['वाई', 'Y'], ['ज़ेड', 'Z'], ['जेड', 'Z'], ['एच', 'H'], ['एफ', 'F'], ['एल', 'L'], ['एम', 'M'],
  ['एन', 'N'], ['एस', 'S'], ['आर', 'R'], ['आई', 'I'], ['टी', 'T'], ['बी', 'B'], ['सी', 'C'], ['डी', 'D'], ['जी', 'G'], ['जे', 'J'], ['के', 'K'], ['ओ', 'O'], ['पी', 'P'], ['यू', 'U'], ['वी', 'V'], ['ई', 'E'], ['ए', 'A']] as [string, string][])
  .map(([h, l]): [string, string] => [normalize(h), l]).sort((a, b) => b[0].length - a[0].length);
export const OPTION_WORDS = N(['वाला', 'वाली', 'वाले', 'wala', 'wali', 'option', 'ऑप्शन', 'नंबर', 'number', 'one', 'the', 'वो', 'जो', 'चुनो', 'चुनें', 'choose', 'select', 'लो', 'करो']);
/** Ways of asking whether the shop has a medicine, or asking for one. */
export const HAVE = N(['है क्या', 'hai kya', 'हैं क्या', 'मिलेगा', 'मिलेगी', 'milega', 'milegi', 'चाहिए', 'chahiye', 'available', 'do you have', 'have you got', 'दे दो', 'de do', 'दीजिए', 'देना', 'give', 'want', 'need', 'रखते हो', 'rakhte ho']);
export const TELL = N(['बोल देना', 'बोल दो', 'बोलना', 'कह देना', 'कह दो', 'कहना', 'बता देना', 'बता दो', 'मंगवा', 'मंगा लो', 'bol dena', 'bol do', 'bolna', 'keh dena', 'kehna', 'tell', 'ask them']);
export const NEW_CUSTOMER = N(['नया ग्राहक', 'नए ग्राहक', 'नई ग्राहक', 'naya grahak', 'new customer', 'add customer', 'add a customer', 'ग्राहक जोड़ो', 'ग्राहक जोड़ दो', 'grahak jodo', 'naya customer', 'customer add', 'नया कस्टमर', 'कस्टमर जोड़ो', 'कस्टमर ऐड', 'grahak add', 'new costumer']);
export const NEW_SUPPLIER = N(['नया सप्लायर', 'नए सप्लायर', 'naya supplier', 'new supplier', 'add supplier', 'supplier add', 'नया डीलर', 'naya dealer', 'new dealer', 'add a supplier', 'सप्लायर जोड़ो', 'सप्लायर जोड़ दो', 'supplier jodo', 'नया डिस्ट्रीब्यूटर', 'new distributor']);
export const NEW_MEDICINE = N(['नई दवा', 'नयी दवा', 'nayi dawa', 'nai dawa', 'new medicine', 'add medicine', 'add a medicine', 'दवा जोड़ो', 'दवा जोड़ दो', 'dawa jodo', 'नई दवाई']);
export const RECORD_WORDS = new Set(N(['नया', 'नए', 'नई', 'नयी', 'naya', 'nayi', 'nai', 'new', 'add', 'a', 'ग्राहक', 'grahak', 'customer', 'सप्लायर', 'supplier', 'डिस्ट्रीब्यूटर', 'distributor',
  'karo', 'kar', 'kardo', 'jodo', 'jod', 'dena', 'de', 'ka', 'ki', 'ke', 'karna', 'karni', 'pls', 'plz', 'bhai', 'bhaiya', 'कस्टमर', 'ऐड', 'एड', 'kastamar', 'dealer', 'डीलर',
  'दवा', 'दवाई', 'dawa', 'medicine', 'जोड़ो', 'जोड़', 'जोड', 'jodo', 'जोड़नी', 'जोड़ना', 'जोड़ने', 'jodni', 'jodna', 'बनानी', 'बनाना', 'करनी', 'करना', 'चाहिए', 'chahiye', 'हैं', 'दो', 'दीजिए', 'करो', 'बनाओ', 'banao', 'का', 'की', 'के', 'नाम', 'naam', 'name', 'है', 'hai', 'named', 'called', 'please', 'प्लीज़', 'लिस्ट', 'में', 'list', 'to', 'the']));
/** Said to get attention before the request itself ("सुनो ...", "अरे ...", "hey ..."): never part of a name or an action. */
export const LEAD_IN = new Set(N(['सुनो', 'सुनिए', 'suno', 'suniye', 'अरे', 'arre', 'arey', 'ज़रा', 'अच्छा', 'accha', 'acha', 'achha', 'देखो', 'dekho', 'listen', 'please', 'quickly']));
/** "हाँ तो ...", "okay so ...": the two words together open a line; "हाँ" alone is still an answer. */
/** "एक काम करो ...", "ek kaam karo ...": "do one thing", said before the request. */
export const LEAD_IN_PHRASE = [N(['एक', 'ek']), N(['काम', 'kaam']), N(['करो', 'karo', 'कीजिए', 'kijiye', 'करना', 'karna'])].map((x) => new Set(x));
export const LEAD_IN_PAIR: [Set<string>, Set<string>] = [new Set(N(['हाँ', 'हां', 'haan', 'han', 'ok', 'okay', 'अच्छा', 'accha', 'acha'])), new Set(N(['तो', 'to', 'so']))];
/** Unit words a loosely spelt word after a number is matched to ("das patey", "2 bottel"). */
export const NEAR_UNITS = ['patte', 'patta', 'strips', 'strip', 'goliyan', 'goli', 'tablets', 'tablet', 'bottles', 'bottle', 'capsules', 'capsule'];
/** Everyday words and names that only look like a unit ("pata karo", "golu ke khate mein"). */
export const NOT_A_UNIT = new Set(['pata', 'pita', 'pati', 'gali', 'golu', 'gola', 'gold', 'goal', 'strap', 'battle', 'table', 'tabla', 'title', 'patel']);
/** Zero as a quantity word. Not a number in general: "ज़ीरो था, 20 पत्ते आए" and "बाकी शून्य है" say something else. */
export const ZERO_WORDS = N(['शून्य', 'ज़ीरो', 'zero', 'shunya', 'sifar']);
export const HONORIFIC_WORDS = N(['जी', 'ji', 'दीदी', 'didi', 'भैया', 'bhaiya', 'साहब', 'sahab', 'भाई', 'bhai', 'आंटी', 'aunty', 'अंकल', 'uncle', 'मैडम', 'madam']);
// "कितना माल पड़ा है", "dolo kitna bacha": stock lying on the shelf is asked about, not arriving.
export const LYING = N(['पड़ा', 'पडा', 'पड़ी', 'पडी', 'पड़े', 'पडे', 'pada', 'padi', 'pade', 'बचा', 'बचे', 'बची', 'bacha', 'bache', 'lying']);
export const STOCK_WORDS = N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory', 'medicine', 'medicines', 'दवा', 'दवाएं', 'दवाइयां', 'दवाइयाँ', 'दवाई', 'dawa', 'dawai', 'dawaiyan', 'सामान', 'saman', 'samaan']);
export const SHOP_WORDS = N(['दुकान', 'dukaan', 'dukan', 'shop', 'store', 'medical']);
export const ALL_WORDS = N(['क्या क्या', 'kya kya', 'सारा', 'सारी', 'सारे', 'saara', 'sara', 'sari', 'पूरा', 'पूरी', 'poora', 'pura', 'puri', 'full', 'all', 'total stock', 'stock value', 'टोटल स्टॉक', 'सब', 'sab',
  'what all', 'which all', 'what medicines', 'which medicines', 'कितना माल', 'kitna maal', 'कितना स्टॉक', 'kitna stock', 'check', 'do we have', 'have we got', 'कौन कौन', 'kaun kaun']);
// Said with or without a stock word ("kya kya khatam hone wala hai"); "कम है" alone could be a price or a bill.
export const LOW_STRONG = N(['low stock', 'कम स्टॉक', 'स्टॉक कम', 'stock kam', 'खत्म होने', 'खतम होने', 'khatam hone', 'khatm hone', 'ज़ीरो पे', 'zero pe', 'zero par', 'running low', 'running out',
  // "कौन सी दवा खत्म हो रही है": running out, said as it happens.
  'खत्म हो रही', 'खत्म हो रहा', 'खत्म हो रहे', 'खतम हो रही', 'खतम हो रहा', 'khatam ho rahi', 'khatam ho raha', 'khatam ho rahe', 'कम हो रही', 'कम हो रहा', 'कम हो रहे', 'kam ho rahi', 'kam ho raha', 'kam ho rahe',
  // "कौन सी दवा खत्म हो गई": already out. The answer names what is out first, then what is low.
  'खत्म हो गई', 'खत्म हो गया', 'खत्म हो गए', 'खतम हो गई', 'खतम हो गया', 'khatam ho gayi', 'khatam ho gaya', 'khatam ho gaye', 'ran out']);
/** "कम क्या चल रहा है", "kya kya kam hai": what is running low, asked the Hindi way. With no stock word, only in a line of
 *  these words and LOW_HINDI_OK. */
export const LOW_HINDI = N(['कम चल रहा', 'कम चल रही', 'कम चल रहे', 'kam chal raha', 'kam chal rahi', 'kam chal rahe', 'क्या कम है', 'kya kam hai', 'क्या क्या कम', 'kya kya kam', 'कम क्या चल', 'kam kya chal']);
export const LOW_HINDI_OK = new Set(N(['कम', 'kam', 'क्या', 'kya', 'चल', 'chal', 'रहा', 'रही', 'रहे', 'raha', 'rahi', 'rahe', 'है', 'हैं', 'hai', 'hain', 'बताओ', 'batao', 'बताइए', 'bataiye',
  'अच्छा', 'accha', 'acha', 'achha', 'ज़रा', 'जरा', 'zara', 'भैया', 'bhaiya', 'अभी', 'abhi', 'आज', 'aaj', 'दुकान', 'dukaan', 'में', 'me', 'mein', 'सुनो', 'suno', 'तो', 'to', 'अब', 'ab', 'पड़', 'पड़', 'pad', 'padh', 'par']));
export const LOW_WEAK = N(['कम है', 'कम हैं', 'kam hai', 'kam hain', 'कम बचा', 'kam bacha', 'कम बची', 'low']);
export const MEDICINE_WORDS = N(['stock', 'स्टॉक', 'माल', 'maal', 'inventory', 'medicine', 'medicines', 'दवा', 'दवाएं', 'दवाइयां', 'दवाइयाँ', 'दवाई', 'dawa', 'dawai', 'dawaiyan']);
// Wiping many records at once is never done by voice: one misheard line must not empty a shop.
/** Telling what was already written ("उधार जोड़ा गया", "jod diye", "add हो गए"): often DawaDaar's own reply heard back,
 * never a request to write it again. */
export const REPORTED = N(['जोड़ा गया', 'जोड़ दिया', 'जोड़ दिए', 'जोड़ दिये', 'jod diya', 'jod diye', 'jod diya gaya', 'joda gaya', 'add हो गए', 'add हो गया',
  'add ho gaye', 'add ho gaya', 'added', 'लिखा गया', 'likha gaya', 'लिख दिया गया', 'likh diya gaya', 'डाल दिया गया', 'daal diya gaya']);
export const WIPE = N(['clear', 'delete', 'wipe', 'reset', 'erase', 'khali kar', 'खाली कर', 'empty', 'मिटा', 'मिटाओ', 'मिटा दो', 'mita', 'mitao', 'zero kar', 'ज़ीरो कर', 'जीरो कर', 'saaf kar', 'साफ कर']);
export const TAKE_AWAY = N(['remove', 'hata', 'hatao', 'हटा', 'हटाओ', 'khatam kar', 'खत्म कर', 'nikal do', 'निकाल दो', 'maaf kar', 'माफ कर', 'माफ़ कर', 'band kar', 'बंद कर']);
export const EVERY = N(['all', 'sab', 'सब', 'saara', 'sara', 'saari', 'sari', 'सारा', 'सारी', 'सारे', 'sare', 'poora', 'pura', 'पूरा', 'पूरी', 'everything', 'sab kuch', 'सब कुछ', 'entire', 'whole', 'every']);
export const UDHAAR = N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'बकाया', 'bakaya']);
export const CREDIT_W = N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'udhaari', 'बकाया', 'bakaya', 'credit', 'dues', 'outstanding', 'owe', 'owes', 'owed']);
export const CREDIT_ASK = N(['what does', 'what do', 'still owe', 'still owes', 'balance', 'बैलेंस', 'कितना', 'कितनी', 'कितने', 'kitna', 'kitni', 'kitne', 'how much', 'किसका', 'kiska', 'किसके', 'kiske', 'who owes', 'total', 'टोटल', 'कुल', 'kul', 'outstanding', 'pending', 'बाकी', 'baki', 'baaki']);
export const ALL_SHOP = N(['सब', 'sab', 'सबका', 'sabka', 'सबकी', 'sabki', 'कुल', 'kul', 'total', 'टोटल', 'all', 'in all', 'customers', 'ग्राहकों', 'grahakon', 'सबसे', 'sabse', 'बाहर', 'bahar', 'market', 'दुकान', 'dukan', 'dukaan', 'pending', 'outstanding']);
export const NOT_A_NAME = new Set(N(['किस', 'kis', 'किसका', 'kiska', 'किसकी', 'kiski', 'किन', 'kin', 'किनका', 'kinka', 'कौन', 'kaun', 'कितना', 'कितनी', 'कितने', 'kitna', 'kitni', 'kitne', 'है', 'हैं', 'hai', 'बाकी', 'baki', 'baaki', 'कुल', 'kul', 'total', 'टोटल', 'सब', 'sab', 'सबका', 'sabka', 'सबकी', 'सारा', 'saara', 'all', 'is', 'due', 'how', 'much', 'pending', 'left', 'का', 'की', 'के', 'ka', 'ki', 'ke', 'उधार', 'उधारी', 'udhaar', 'udhar', 'udhari']));
/** "what does that mean?": a question about a line, never the line itself. */
export const MEANING = N(['what does that mean', 'what does it mean', 'what does this mean', 'what is the meaning', 'means what', 'matlab kya', 'kya matlab', 'iska matlab', 'मतलब क्या', 'क्या मतलब', 'इसका मतलब', 'इसका क्या मतलब']);
/** "go ahead", "बोलिए": said with a yes, it is still just a yes. */
export const GO_AHEAD = N(['go', 'ahead', 'go ahead', 'proceed', 'bolo', 'boliye', 'बोलो', 'बोलिए', 'batao', 'bataiye', 'बताओ', 'बताइए', 'chalo', 'चलो', 'ji', 'जी', 'please']);
/** "I need to make a bill", "बिल बनाना है": open the bill (no medicine said yet). */
export const MAKE_BILL = N(['make a bill', 'make bill', 'create a bill', 'create bill', 'start a bill', 'bill banana', 'bill banao', 'bill bana do', 'बिल बनाना', 'बिल बनाओ', 'बिल बना दो', 'बिल बनाइए']);
/** Words around "उधार" that are never a person: "udhaar mein likh do". */
export const NOT_A_PERSON = N(['में', 'mein', 'me', 'mai', 'पे', 'pe', 'पर', 'par', 'खाते', 'khate', 'khata', 'खाता', 'account', 'लिख', 'likh', 'लिखो', 'likho', 'दो', 'do', 'दें', 'den', 'कर', 'kar', 'करो', 'karo', 'डाल', 'daal', 'डालो', 'daalo', 'dalo', 'है', 'hai', 'ही', 'hi', 'on', 'credit', 'please']);
/** Words that are never part of a person's name: payment, commands and joiners ("उधार में रखो", "के नाम पर बनाओ", "दोनों"). */
export const PERSON_JUNK = new Set(N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'credit', 'खाते', 'खाता', 'khate', 'khata', 'account', 'नकद', 'नगद', 'कैश', 'cash', 'naqad', 'nakad', 'upi', 'यूपीआई',
  'बनाओ', 'बनाना', 'बना', 'banao', 'bana', 'रखो', 'रख', 'rakho', 'rakh', 'लो', 'lo', 'डालो', 'डाल', 'daalo', 'dalo', 'daal', 'लिखो', 'लिख', 'likho', 'likh', 'करो', 'कर', 'karo', 'kar', 'दीजिए', 'दो', 'do',
  'के', 'का', 'की', 'ke', 'ka', 'ki', 'नाम', 'naam', 'nam', 'name', 'पर', 'par', 'पे', 'pe', 'से', 'se', 'में', 'mein', 'me', 'for', 'बिल', 'bill', 'दोनों', 'दोनो', 'both', 'वाला', 'वाले', 'wala', 'wale']));
/** A box or packet holds an unknown number of strips: the quantity is asked, never guessed as tablets. */
export const BOX = N(['box', 'boxes', 'डिब्बा', 'डिब्बे', 'dibba', 'dibbe', 'dabba', 'dabbe', 'डब्बा', 'डब्बे', 'पैकेट', 'packet', 'packets']);
/** Someone related to a customer ("रमेश की पत्नी", "Sharma ji's son"): not the customer. */
export const RELATIONS = N(['पत्नी', 'बीवी', 'पति', 'बेटा', 'बेटे', 'बेटी', 'बहन', 'माँ', 'मां', 'पापा', 'पिता', 'बच्चा', 'बच्चे', 'patni', 'biwi', 'pati', 'beta', 'bete', 'beti', 'bahan', 'behen', 'wife', 'husband', 'son', 'daughter', 'brother', 'sister', 'mother', 'father']);
const PAYMENT_JUNK = new Set(N(['उधार', 'उधारी', 'udhaar', 'udhar', 'udhari', 'credit', 'खाते', 'खाता', 'khate', 'khata', 'account', 'नकद', 'नगद', 'कैश', 'cash', 'naqad', 'nakad', 'upi', 'यूपीआई', 'दोनों', 'दोनो', 'both']));
/**
 * The person's name out of an answer: "उधार में रखो", "के नाम पर बनाओ" around a name come off, but a name's own
 * last word stays ("Souvik Kar", "Ravi Do"). Words come off only from the edges, as a run of two or more, or a
 * payment word; a line of nothing but such words is no name.
 */
const PRONOUN_NAMES = new Set(N(['उसने', 'उन्होंने', 'इसने', 'मैंने', 'वो', 'वह', 'यह', 'ये', 'usne', 'unhone', 'wo', 'woh', 'he', 'she', 'they', 'someone', 'koi', 'कोई', 'actually', 'अच्छा']));
/** Question words: "ये कितने का है" asks a price, "कितने" is nobody's name. They come off either edge of a name. */
const QUESTION_NAMES = new Set(N(['कितने', 'कितना', 'कितनी', 'kitne', 'kitna', 'kitni', 'क्या', 'kya', 'कौन', 'kaun', 'कहाँ', 'कहां', 'kahan', 'how', 'much', 'what', 'which']));
export function cleanName(all: string[]): string[] {
  let from = 0;
  let to = all.length;
  while (from < to && QUESTION_NAMES.has(all[from])) from++;
  while (to > from && QUESTION_NAMES.has(all[to - 1])) to--;
  const tokens = all.slice(from, to);
  if (tokens.every((t) => PERSON_JUNK.has(t) || PRONOUN_NAMES.has(t) || QUESTION_NAMES.has(t))) return [];
  let a = 0;
  let b = tokens.length;
  const run = (from: number, step: number) => { let n = 0; for (let i = from; i >= 0 && i < tokens.length && PERSON_JUNK.has(tokens[i]); i += step) n++; return n; };
  const strips = (from: number, n: number, step: number) => n >= 2 || Array.from({ length: n }, (_, k) => tokens[from + k * step]).some((t) => PAYMENT_JUNK.has(t));
  const lead = run(0, 1);
  if (lead && strips(0, lead, 1)) a = lead;
  const tail = run(tokens.length - 1, -1);
  if (tail && strips(tokens.length - 1, tail, -1)) b = tokens.length - tail;
  return tokens.slice(a, Math.max(a, b));
}
/** Words that take something back or call it wrong. A line with one is never read as a sale.
 * Not "निकाल दो": at a counter that is "give me". */
export const TAKE_BACK = N(['वापस', 'wapas', 'wapis', 'undo', 'अंडू', 'हटा', 'हटाओ', 'hata', 'hatao', 'remove', 'cancel', 'कैंसल', 'रद्द', 'गलत', 'galat', 'गलती', 'galti', 'mistake', 'wrong', 'scrap']);
export const NEGATION = N(['नहीं', 'नही', 'nahi', 'nahin', 'मत', 'mat', 'not', 'no', "don't", 'dont']);
export const GIVE = N(['दे दो', 'दे दीजिए', 'दो', 'दे', 'de do', 'de', 'give', 'dena', 'देना', 'chahiye', 'चाहिए']);
export const SALE_W = N(['सेल', 'sale', 'sales', 'बिक्री', 'bikri', 'कमाई', 'kamai', 'धंधा', 'धन्धा', 'dhandha', 'dhanda', 'collection', 'कलेक्शन', 'गल्ला', 'galla', 'बिका', 'bika', 'बिकी', 'biki', 'बिके', 'bike', 'बिकता', 'bikta', 'बिकती', 'bikti', 'sold', 'sell', 'sells', 'selling', 'business', 'बिज़नेस', 'पैसे आए', 'पैसे आये', 'paise aaye', 'paisa aaya', 'earning', 'earnings', 'कमाया', 'kamaya', 'गल्ले', 'galle', 'बिक', 'bik', 'बिकने', 'bikne']);
/** Words that, with "most", mean selling: "सबसे ज्यादा जाती है", "chalne wali", "fastest moving". */
export const MOVES = N(['nikal raha', 'निकल रहा', 'nikal rahi', 'निकल रही', 'nikal rahe', 'निकल रहे', 'chal raha', 'चल रहा', 'chal rahi', 'चल रही', 'chal rahe', 'चल रहे', 'uth raha', 'उठ रहा', 'uth rahi', 'उठ रही', 'जाती', 'jaati', 'jati', 'चलती', 'chalti', 'चलने', 'chalne', 'moving', 'निकलती', 'nikalti']);
/** Best sellers, asked without a sales word. */
export const TOP_ALONE = N(['sells most', 'sell most', 'sold most', 'selling most', 'most selling', 'टॉप सेलिंग', 'बेस्ट सेलिंग', 'बेस्ट सेलर', 'best selling', 'best seller', 'bestseller', 'best sellers', 'top 5', 'top 10', 'top items', 'top selling', 'fastest moving', 'fast moving',
  'top seller', 'top sellers', 'टॉप सेलर', 'टॉप सेलर्स', 'sabse zyada bika', 'sabse jyada bika', 'सबसे ज्यादा बिका', 'सबसे ज़्यादा बिका', 'sabse zyada bikta', 'सबसे ज्यादा बिकता', 'सबसे ज़्यादा बिकता']);
export const ORDER_WORD = N(['ऑर्डर', 'order', 'orders', 'ordered']);
export const ORDER_Q = N(['क्या क्या', 'kya kya', 'क्या', 'kya', 'what', 'कितने', 'kitne', 'how many', 'pending', 'बाकी', 'baki', 'abhi tak', 'अभी तक']);
export const ORDER_DO = N(['डाल', 'डालो', 'daal', 'dal', 'करो', 'karo', 'कर दो', 'kar do', 'मंगवा दो', 'mangwa do', 'add']);
export const TO_COME = N(['आना बाकी', 'aana baki', 'आना है', 'aana hai']);
export const TOP_W = N(['सबसे ज्यादा', 'सबसे ज़्यादा', 'sabse zyada', 'sabse jyada', 'sabse jada', 'top', 'the most', 'best seller', 'best selling', 'most sold', 'zyada bikne', 'ज्यादा बिकने', 'ज़्यादा बिकने']);
export const YESTERDAY = N(['कल', 'kal', 'yesterday']);
export const FUTURE = N(['आना', 'aana', 'आएगा', 'aayega', 'आएगी', 'tomorrow', 'सुबह', 'subah', 'करेंगे', 'karenge', 'मिलेगा', 'milega', 'देना', 'dena']);
export const WEEK = N(['last 7 days', '7 days', 'seven days', '7 दिन', 'सात दिन', '7 din', 'saat din', '7 दिनों', 'सात दिनों', '7 dinon', 'saat dinon', 'हफ़्ता', 'हफ़्ते', 'हफ्ते', 'हफ्ता', 'हफ़्ते', 'hafte', 'hafta', 'week', 'weekly']);
export const MONTH = N(['महीने', 'महीना', 'mahine', 'mahina', 'month', 'monthly', '30 दिन', 'तीस दिन', '30 din', '30 days', 'thirty days', '30 दिनों']);
export const ORDERED = N(['मंगवाई', 'मंगवाया', 'मंगवाए', 'मंगाई', 'मंगाया', 'mangwai', 'mangwaya', 'mangwaye', 'mangai', 'mangaya', 'ordered', 'pending order', 'order pending', 'on order']);
export const CAN_DO = N(['what can you do', 'what all can you do', 'how can you help', 'what do you do', 'क्या क्या कर सकते', 'क्या क्या कर सकती', 'kya kya kar sakte', 'kya kya kar sakti', 'तुम क्या करते', 'आप क्या करते', 'tum kya karte', 'aap kya karte', 'features', 'feature', 'फीचर', 'फीचर्स', 'capabilities', 'kya kya hota', 'क्या क्या होता']);
export const GENERIC = new Set(N(['दवा', 'दवाई', 'dawa', 'dawai', 'medicine', 'medicines', 'पत्ता', 'पत्ते', 'patta', 'patte', 'गोली', 'goli', 'tablet', 'strip', 'कुछ', 'kuch', 'एक', 'ek', 'वो', 'wo', 'वाली', 'वाला']));
export const WHATSAPP = N(['whatsapp', 'व्हाट्सएप', 'वॉट्सऐप', 'व्हाट्सऐप', 'watsapp', 'whats app']);
export const NAME_JOIN = N(['और', 'aur', 'and', 'एक', 'ek', 'one', 'भी', 'bhi']);
export const BARE_WORDS = new Set(N(['भैया', 'bhaiya', 'please', 'प्लीज़', 'जी', 'ji', 'दे', 'दो', 'देना', 'dena', 'de', 'do', 'दीजिए', 'and', 'or', 'या', 'ya', 'bhi', 'भी', 'बस', 'bas', 'जल्दी', 'jaldi']));
