import { ClipboardList, Mic, PackagePlus, Receipt, Volume2, X } from 'lucide-react';
import { useState } from 'react';
import { lowStock, nearExpiry } from '../../domain/inventory';
import { t } from '../../i18n/strings';
import { undo, useAppState } from '../../store/store';
import { applyReply, openForm, setScreen } from '../ui';
import { openAssistant, tryLine } from '../voiceSession';
import WhyStrip from '../WhyStrip';

const BANNER_KEY = 'dawadar-demo-banner-closed';
import { money, startOfDay, undoReasonReply } from '../format';

export default function Home() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const today = s.bills.filter((b) => b.at >= startOfDay());
  const total = today.reduce((n, b) => n + b.total, 0);
  const cards: [string, string | number, () => void][] = [
    [t('todaySales', lang), `${money(total)} · ${today.length} ${t('bills', lang)}`, () => setScreen('insights')],
    [t('missedToday', lang), s.demand.filter((d) => d.at >= startOfDay()).length, () => setScreen('orders')],
    [t('lowStock', lang), lowStock(s.meds, s.batches).length, () => setScreen('stock')],
    [t('nearExpiry', lang), nearExpiry(s.batches).length, () => setScreen('stock')],
    [t('openOrders', lang), s.orders.filter((o) => o.status === 'open').length, () => setScreen('orders')],
    [t('requests', lang), s.requests.reduce((n, r) => n + r.items.filter((i) => i.status === 'pending').length, 0), () => setScreen('customer')],
  ];
  const recent = s.activity.slice(-5).reverse();
  const [banner, setBanner] = useState(() => { try { return !localStorage.getItem(BANNER_KEY); } catch { return true; } });
  const hideBanner = () => { setBanner(false); try { localStorage.setItem(BANNER_KEY, '1'); } catch { /* private mode */ } };
  const hi = lang === 'hi';
  return (
    <div className="space-y-5">
      <section className="rounded-3xl bg-green p-5 text-green-ink">
        <p className="text-lg font-semibold opacity-90">{hi ? 'बोलकर चलने वाला दवा काउंटर' : 'The pharmacy counter you just talk to'}</p>
        <button id="hero-talk" onClick={openAssistant} className="mt-3 flex h-20 w-full items-center justify-center gap-3 rounded-2xl bg-saffron text-2xl font-bold text-saffron-ink shadow-lg">
          <Mic size={32} />{hi ? 'बोलिए' : 'Tap and talk'}
        </button>
        <button onClick={() => tryLine(hi ? 'आज का हिसाब' : "today's summary")} className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-green-ink/70 text-lg font-semibold">
          <Volume2 size={22} />{hi ? 'आज का हिसाब सुनिए' : "Hear today's summary"}
        </button>
        <p className="mt-4 text-sm opacity-90">{hi ? 'ऐसे बोलिए (दबाकर सुनिए):' : 'Say it like this (tap to try):'}</p>
        <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
          {(hi ? ['दो पत्ते डोलो, एक क्रोसिन', 'ज़िंकोविट नहीं है', 'शर्मा जी का दो सौ उधार'] : ['two strips dolo and one crocin', 'no zincovit', 'sharma owes two hundred']).map((x) => (
            <button key={x} onClick={() => tryLine(x)} className="shrink-0 rounded-full bg-green-ink/15 px-3 py-1.5 font-semibold">"{x}"</button>
          ))}
        </div>
        {banner && (
          <p className="mt-4 flex items-start justify-between gap-2 text-sm opacity-90">
            <span>{hi ? 'यह डेमो दुकान है: बेझिझक आज़माइए। बदलाव सिर्फ़ आपके ब्राउज़र में रहते हैं।' : 'This is a demo shop: go ahead and try it. Changes stay in your browser only.'} <button onClick={() => setScreen('help')} className="underline">{hi ? 'पूरी गाइड' : 'Full guide'}</button></span>
            <button onClick={hideBanner} aria-label={t('close', lang)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full"><X size={18} /></button>
          </p>
        )}
      </section>
      {/* The shop's own day first: the numbers the owner opens the app for. */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3">
        {cards.map(([label, value, go]) => (
          <button key={label} onClick={go} className="rounded-2xl border border-line bg-card px-3 py-2.5 text-left md:p-4">
            <span className="block text-sm text-muted">{label}</span>
            <span className="block text-lg font-bold md:text-xl">{value}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <button onClick={() => setScreen('bill')} className="flex flex-col items-center gap-1 rounded-2xl bg-green p-3 font-semibold text-green-ink"><Receipt />{t('newBill', lang)}</button>
        <button onClick={() => openForm({ kind: 'stockin', prefill: {} })} className="flex flex-col items-center gap-1 rounded-2xl border-2 border-green p-3 font-semibold text-green"><PackagePlus />{t('stockIn', lang)}</button>
        <button onClick={() => setScreen('orders')} className="flex flex-col items-center gap-1 rounded-2xl border-2 border-green p-3 font-semibold text-green"><ClipboardList />{t('orderBook', lang)}</button>
      </div>
      <WhyStrip />
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-lg font-bold">{t('recent', lang)}</h2>
          <button onClick={() => setScreen('more')} className="text-sm text-green underline">{t('seeAll', lang)}</button>
        </div>
        {recent.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
        <ul className="space-y-2">
          {recent.map((a) => (
            <li key={a.id} className={`flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-3 py-2 ${a.undone ? 'opacity-50 line-through' : ''}`}>
              <span>{lang === 'hi' ? a.textHi : a.textEn}</span>
              {a.undo && !a.undone && (
                <button onClick={() => { const r = undo(a.id); if (!r.ok) applyReply(undoReasonReply(r.reasonKey, lang)); }} className="shrink-0 rounded-lg border border-line px-3 text-sm">{t('undo', lang)}</button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
