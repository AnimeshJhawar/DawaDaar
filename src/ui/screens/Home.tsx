import { ClipboardList, Mic, PackagePlus, Receipt, X } from 'lucide-react';
import { useState } from 'react';
import { lowStock, nearExpiry } from '../../domain/inventory';
import { t } from '../../i18n/strings';
import { undo, useAppState } from '../../store/store';
import { applyReply, openForm, setScreen } from '../ui';
import { tryLine } from '../voiceSession';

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
      {banner && (
        <section className="relative rounded-2xl border-2 border-saffron bg-card p-4 pr-12">
          <button onClick={hideBanner} aria-label={t('close', lang)} className="absolute right-2 top-2 grid h-10 w-10 place-items-center rounded-full text-muted"><X size={20} /></button>
          <h2 className="text-lg font-bold">{hi ? 'यह डेमो दुकान है: बेझिझक आज़माइए' : 'This is a demo shop: go ahead and try it'}</h2>
          <p className="mt-1 text-muted">{hi ? 'नीचे "बोलिए" दबाइए और बोलिए, जैसे "दो पत्ते डोलो"। बदलाव सिर्फ़ आपके ब्राउज़र में रहते हैं।' : 'Tap "Talk" below and say something like "two strips dolo". Changes stay in your browser only.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => tryLine(hi ? 'दो पत्ते डोलो' : 'two strips dolo')} className="flex items-center gap-2 rounded-xl bg-saffron px-4 py-2 font-semibold text-saffron-ink"><Mic size={18} />{hi ? 'उदाहरण चलाइए: "दो पत्ते डोलो"' : 'Run an example: "two strips dolo"'}</button>
            <button onClick={() => setScreen('help')} className="rounded-xl border-2 border-green px-4 py-2 font-semibold text-green">{hi ? 'पूरी गाइड देखें' : 'See the full guide'}</button>
          </div>
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {cards.map(([label, value, go]) => (
          <button key={label} onClick={go} className="rounded-2xl border border-line bg-card p-4 text-left">
            <span className="block text-sm text-muted">{label}</span>
            <span className="block text-xl font-bold">{value}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <button onClick={() => setScreen('bill')} className="flex flex-col items-center gap-1 rounded-2xl bg-green p-3 font-semibold text-green-ink"><Receipt />{t('newBill', lang)}</button>
        <button onClick={() => openForm({ kind: 'stockin', prefill: {} })} className="flex flex-col items-center gap-1 rounded-2xl border-2 border-green p-3 font-semibold text-green"><PackagePlus />{t('stockIn', lang)}</button>
        <button onClick={() => setScreen('orders')} className="flex flex-col items-center gap-1 rounded-2xl border-2 border-green p-3 font-semibold text-green"><ClipboardList />{t('orderBook', lang)}</button>
      </div>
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
