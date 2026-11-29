import { Mic, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useAppState } from '../store/store';

/** What DawaDaar is for, in three lines: the problem, how voice solves it, and the guardrails. */
export default function WhyStrip() {
  const hi = useAppState((s) => s.lang) === 'hi';
  const L = (h: string, e: string) => (hi ? h : e);
  const cards = [
    { icon: TriangleAlert, title: L('मुश्किल', 'The problem'),
      text: L('भीड़ में टाइप करने का समय नहीं होता। जो दवा नहीं थी और जो उधार दिया, वो लिखा ही नहीं जाता।', 'A busy counter has no time to type. Medicines customers asked for, and udhaar given, never get written down.') },
    { icon: Mic, title: L('बस बोलिए', 'Just say it'),
      text: L('जैसे हेल्पर से बोलते हैं। दवादार बिल बनाता है, छूटी बिक्री लिखता है, ऑर्डर बनाता है और दिन का हिसाब सुनाता है।', 'Talk like you would to a helper. DawaDaar bills, records what you could not sell, builds the order and reads you the day.') },
    { icon: ShieldCheck, title: L('पैसा और माल सिर्फ़ "हाँ" पर', 'Money and stock move only on "yes"'),
      text: L('हर काम पढ़कर सुनाता है। एक जैसी दवाओं पर पूछता है, एक्सपायर्ड माल नहीं लेता, पांच और पचास पर रुककर पूछता है।', 'It reads everything back, asks between look-alike medicines, refuses expired stock and double-checks big quantities.') },
  ];
  return (
    <section aria-label={L('दवादार क्यों', 'Why DawaDaar')} className="grid gap-3 md:grid-cols-3">
      {cards.map((c) => (
        <div key={c.title} className="rounded-2xl border border-line bg-card p-4">
          <p className="flex items-center gap-2 text-lg font-bold"><c.icon size={20} className="shrink-0 text-green" />{c.title}</p>
          <p className="mt-1 text-muted">{c.text}</p>
        </div>
      ))}
    </section>
  );
}
