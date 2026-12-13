import { CheckCircle2, Mic, Play, RotateCcw, ShieldCheck, Undo2, WifiOff } from 'lucide-react';
import { useAppState } from '../../store/store';
import { tryLine } from '../voiceSession';
import WhyStrip from '../WhyStrip';
import { setScreen } from '../ui';
import { SPACE_HELP } from '../spaceHelp';

type Example = { hi: string; en: string; noteHi: string; noteEn: string };
type Group = { titleHi: string; titleEn: string; items: Example[] };

/** Every line here runs through the real assistant when tapped; they are written for the demo shop's medicines. */
const GROUPS: Group[] = [
  { titleHi: 'बिल बनाना', titleEn: 'Making a bill', items: [
    { hi: 'दो पत्ते डोलो, एक क्रोसिन', en: 'two strips dolo and one crocin', noteHi: 'दो क्रोसिन हैं, इसलिए पूछेगा कौन सी', noteEn: 'Two Crocins exist, so it asks which one' },
    { hi: 'डोलो पाँच गोली', en: 'five tablets of dolo', noteHi: 'खुली गोलियाँ भी बिकती हैं', noteEn: 'Loose tablets work too' },
    { hi: 'कुल कितना हुआ', en: 'what is the total', noteHi: 'कुल रकम बोलकर बताएगा', noteEn: 'Reads the total aloud' },
    { hi: 'नकद', en: 'cash', noteHi: 'पूछेगा "सेव कर दूं?", फिर हाँ बोलिए', noteEn: 'Asks "save it?", then say yes' },
  ] },
  { titleHi: 'दवा नहीं है तो', titleEn: 'When a medicine is out', items: [
    { hi: 'क्रोसिन 650 एक पत्ता', en: 'one strip crocin 650', noteHi: 'मिस सेल लिखेगा, उसी साल्ट की दूसरी दवा सुझाएगा', noteEn: 'Records the missed sale and offers a same-salt substitute' },
    { hi: 'ज़िंकोविट नहीं है', en: 'no zincovit', noteHi: 'ग्राहक को नहीं मिली, लिख लेगा', noteEn: 'Notes that a customer did not get it' },
  ] },
  { titleHi: 'स्टॉक', titleEn: 'Stock', items: [
    { hi: 'डोलो कितना बचा है', en: 'how much dolo is left', noteHi: 'स्टॉक और सबसे पास की एक्सपायरी', noteEn: 'Stock and the nearest expiry' },
    { hi: 'क्या एक्सपायर होने वाला है', en: 'what is expiring', noteHi: 'अगले 60 दिन', noteEn: 'Next 60 days' },
    { hi: 'लक्ष्मी ट्रेडर्स से बीस पत्ते एलेग्रा आए, बैच AL55, एक्सपायरी मार्च 2028', en: 'twenty strips of allegra from lakshmi traders, batch AL55, expiry march 2028', noteHi: 'माल आया: पढ़कर सुनाएगा, हाँ पर जोड़ेगा', noteEn: 'Stock in: reads it back, adds on yes' },
  ] },
  { titleHi: 'ऑर्डर', titleEn: 'Orders', items: [
    { hi: 'एलेग्रा दस पत्ते मंगवाने हैं', en: 'order ten strips of allegra', noteHi: 'ऑर्डर बुक में डालेगा', noteEn: 'Adds to the order book' },
    { hi: 'ऑर्डर लिस्ट', en: 'order list', noteHi: 'सप्लायर के हिसाब से पढ़ेगा, व्हाट्सऐप पर भेजेगा', noteEn: 'Reads it per supplier, sends on WhatsApp' },
  ] },
  { titleHi: 'उधार', titleEn: 'Udhaar', items: [
    { hi: 'शर्मा जी का दो सौ उधार', en: 'sharma owes two hundred', noteHi: 'हाँ पर खाते में लिखेगा', noteEn: 'Writes it to the ledger on yes' },
    { hi: 'शर्मा जी का कितना बाकी है', en: 'how much does sharma owe', noteHi: 'बाकी रकम बताएगा', noteEn: 'Tells the balance' },
  ] },
  { titleHi: 'रिपोर्ट और स्क्रीन', titleEn: 'Reports and screens', items: [
    { hi: 'आज का हिसाब', en: "today's summary", noteHi: 'दिन की सेल, छूटी दवाएँ, एक्सपायरी और उधार सुनाएगा, फिर ऑर्डर पूछेगा', noteEn: 'Reads the day: sales, missed medicines, expiry and credit, then offers the order' },
    { hi: 'आज की सेल कितनी हुई', en: "today's sales", noteHi: 'आज की कुल सेल', noteEn: "Today's total" },
    { hi: 'रिपोर्ट दिखाओ', en: 'show reports', noteHi: 'रिपोर्ट स्क्रीन खोलेगा', noteEn: 'Opens the reports screen' },
  ] },
];

export default function Help() {
  const lang = useAppState((s) => s.lang);
  const hi = lang === 'hi';
  const L = (h: string, e: string) => (hi ? h : e);

  return (
    <div className="space-y-6">
      {/* Moved from Home: what this demo shop is. */}
      <p className="rounded-xl border border-line bg-card px-4 py-3 text-sm">{L('यह डेमो दुकान है: बेझिझक आज़माइए। बदलाव सिर्फ़ आपके ब्राउज़र में रहते हैं।', 'This is a demo shop: go ahead and try it. Changes stay in your browser only.')}</p>
      <WhyStrip />
      <section className="rounded-2xl bg-green p-5 text-green-ink">
        <h2 className="text-2xl font-bold">{L('दवादार कैसे चलाएं', 'How to use DawaDaar')}</h2>
        <ol className="mt-3 space-y-2 text-lg">
          <li className="flex gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-saffron font-bold text-saffron-ink">1</span>{L('नीचे पीला "बोलिए" बटन एक बार दबाइए।', 'Tap the yellow "Talk" button once.')}</li>
          <li className="flex gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-saffron font-bold text-saffron-ink">2</span>{L('बीप के बाद आराम से बोलिए, जैसे दुकान पर हेल्पर से बोलते हैं।', 'After the beep, talk normally, as you would to a helper at the counter.')}</li>
          <li className="flex gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-saffron font-bold text-saffron-ink">3</span>{L('दवादार पढ़कर सुनाएगा। सही हो तो "हाँ" बोलिए। फिर वो अगली बात सुनता है। बंद करना हो तो "बस" बोलिए या ✕ दबाइए।', 'DawaDaar reads it back. Say "yes" if it is right. Then it listens for the next thing. To close it, say "stop" or tap ✕.')}</li>
        </ol>
        <p className="mt-3 text-sm opacity-90">{L('ज़्यादातर बातें फ़ोन पर ही समझी जाती हैं, और कोई लाइन एक ओपन AI मॉडल को भी दिखाई जा सकती है। आपकी बातचीत (आपकी लाइन और ऐप का जवाब) ऐप सुधारने के लिए DawaDaar के सर्वर पर रखी जाती है; सेटिंग में इसे बंद कर सकते हैं। आपका पूरा स्टॉक, बिक्री या ग्राहकों की लिस्ट नहीं जाती। फिर भी काम आपकी "हाँ" पर ही होता है।', 'Most lines are understood on the phone itself, and a line may also be shown to an open AI model. Your conversations (your line and the app\'s reply) are kept on the DawaDaar server to improve the app; you can turn this off in settings. Your full stock, sales and customer lists are not sent. It still acts only on your "yes".')}</p>
        <p className="mt-3 text-sm opacity-90">{L('रोकना हो तो "रुको" बोलिए या ✕ दबाइए। माइक नहीं है तो "लिखें" दबाकर लिखिए।', 'To stop, say "stop" or tap ✕. No microphone? Tap "Type" and write the same line.')}</p>
        {/* On a computer, the Space key does what the mic does. */}
        <ul className="mt-3 hidden space-y-1 text-sm lg:block">
          {SPACE_HELP.map((h) => <li key={h.keys}>{L(h.hi, `${h.keys} Space ${h.en}`)}</li>)}
        </ul>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-bold">{L('आज़माकर देखिए', 'Try these')}</h2>
          <p className="text-muted">{L('▶ दबाइए: यही लाइन दवादार को बोली हुई मानी जाएगी और सच में काम होगा। या खुद बोलकर देखिए।', 'Tap ▶ and the line runs as if you had said it, and really happens. Or say it yourself.')}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {GROUPS.map((g) => (
            <div key={g.titleEn} className="rounded-2xl border border-line bg-card p-4">
              <h3 className="mb-2 font-bold text-green">{L(g.titleHi, g.titleEn)}</h3>
              <ul className="space-y-2">
                {g.items.map((x) => (
                  <li key={x.en} className="flex items-center gap-3">
                    <button onClick={() => tryLine(L(x.hi, x.en))} aria-label={`${L('आज़माएं', 'Try')}: ${L(x.hi, x.en)}`} title={`${L('आज़माएं', 'Try')}: ${L(x.hi, x.en)}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-saffron text-saffron-ink"><Play size={18} /></button>
                    <span className="min-w-0">
                      <span className="block font-semibold">"{L(x.hi, x.en)}"</span>
                      <span className="block text-sm text-muted">{L(x.noteHi, x.noteEn)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-saffron/50 bg-card p-4">
        <h2 className="mb-2 text-xl font-bold">{L('ग्राहक की आवाज़ से पूछताछ', 'Customer voice requests')}</h2>
        <p>{L('ग्राहक मोड में ग्राहक दवा का नाम बोलकर पूछता है। दुकान "जवाब देना शुरू करें" दबाकर "है" या "नहीं" बोलती है। हर "नहीं" मिस सेल में जुड़ता है।', 'In customer mode a customer asks for a medicine by voice. The shop taps "Start answering" and says "yes" or "no". Every "no" becomes a missed sale.')}</p>
        <button onClick={() => setScreen('customer')} className="mt-3 rounded-xl bg-green px-4 py-2 font-semibold text-green-ink">{L('ग्राहक मोड खोलें', 'Open customer mode')}</button>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        {[
          [ShieldCheck, L('पैसे और स्टॉक हाँ के बाद ही', 'Money and stock only after a yes'), L('बिल, माल आना, उधार: सब पढ़कर सुनाता है और आपकी हाँ के बाद ही सेव होता है। बड़ी मात्रा (जैसे 50 पत्ते) पर दोबारा पूछता है।', 'Bills, stock in and credit are read back and saved only after your yes. Large quantities (like 50 strips) are checked again.')],
          [CheckCircle2, L('मिलती-जुलती दवा पर पूछता है', 'Asks about look-alike medicines'), L('क्रोसिन 650 और क्रोसिन एडवांस जैसी दवाओं में कभी खुद नहीं चुनता। एक्सपायर हो चुका माल स्टॉक में नहीं जुड़ता।', 'It never picks between look-alikes like Crocin 650 and Crocin Advance on its own. Expired stock cannot be added.')],
          [Undo2, L('हर काम वापस हो सकता है', 'Everything can be undone'), L('"और" स्क्रीन पर आज की गतिविधि में हर चीज़ के आगे "वापस लें" है।', 'Every action has "Undo" in today\'s activity on the More screen.')],
          [WifiOff, L('दुकान का डेटा आपके फ़ोन में', 'Your shop data stays on your device'), L('कोई अकाउंट नहीं। दुकान का डेटा इसी फ़ोन में रहता है; सिर्फ़ बातचीत सर्वर पर जाती है, सेटिंग में बंद कर सकते हैं। बिना इंटरनेट भी टैप से चलता है; आवाज़ पहचान के लिए इंटरनेट चाहिए।', 'No account. Shop data stays on this device; only conversations go to the server, and you can turn that off in settings. Taps work offline; voice recognition needs internet.')],
        ].map(([Icon, title, body], i) => {
          const I = Icon as typeof Mic;
          return (
            <div key={i} className="flex gap-3 rounded-2xl border border-line bg-card p-4">
              <I className="mt-1 shrink-0 text-green" />
              <span><span className="block font-bold">{title as string}</span><span className="text-muted">{body as string}</span></span>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="mb-2 text-xl font-bold">{L('दिक्कत हो तो', 'If something is not working')}</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>{L('माइक की इजाज़त नहीं: Chrome में पता बार के बाईं ओर ताले वाले निशान पर दबाकर माइक "Allow" कीजिए।', 'Mic blocked: in Chrome, tap the lock icon left of the address bar and allow the microphone.')}</li>
          <li>{L('आवाज़ नहीं पहचानी: Chrome या Edge में खोलिए। Firefox में आवाज़ नहीं चलती, वहाँ "लिखें" से चलाइए।', 'Voice not recognised: use Chrome or Edge. Firefox has no voice recognition, so use "Type" there.')}</li>
          <li>{L('भीड़ वाली दुकान: फ़ोन मुँह के पास रखकर साफ़ बोलिए; गलत सुना तो "नहीं" बोलकर दोबारा बोलिए।', 'Noisy shop: hold the phone close and speak clearly; if it heard wrong, say "no" and say it again.')}</li>
        </ul>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4">
        <span>{L('यह डेमो दुकान है, जो बदलेंगे वो सिर्फ़ इसी ब्राउज़र में रहेगा। शुरू से देखना है?', 'This is a demo shop; your changes stay in this browser only. Want to start over?')}</span>
        <button onClick={() => setScreen('more')} className="flex items-center gap-2 rounded-xl border border-line px-4 py-2 font-semibold"><RotateCcw size={18} />{L('डेमो रीसेट (और स्क्रीन पर)', 'Reset demo (on the More screen)')}</button>
      </section>
    </div>
  );
}
