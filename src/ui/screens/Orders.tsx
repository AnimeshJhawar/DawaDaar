import { ClipboardPlus, Minus, Plus, Share2, Trash2, Truck } from 'lucide-react';
import { missedSummary, missedValue, wonBack } from '../../domain/missed';
import { bookReason, orderBook, type BookLine } from '../../domain/orderBook';
import type { Medicine, OrderLine } from '../../domain/types';
import { t } from '../../i18n/strings';
import { markSent, removeOrder, setOrderQty, useAppState } from '../../store/store';
import { openForm, tap } from '../ui';
import { canDo } from '../../domain/roles';
import { useRole } from '../owner';
import { SpotItem } from '../Spot';
import { money } from '../format';
import { supplierOrderLink } from '../../voice/say';

const DAY = 86_400_000;
const unitWord = (m: Medicine, qty: number, hi: boolean) => (m.unit === 'strip' ? (hi ? `${qty} पत्ते` : `${qty} strip${qty === 1 ? '' : 's'}`) : hi ? `${qty} पीस` : `${qty} pc`);

export default function Orders() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const canSend = canDo(useRole(), 'order.send');
  const hi = lang === 'hi';
  const med = (id: string) => s.meds.find((m) => m.id === id)!;
  const sent = s.orders.filter((o) => o.status === 'sent');
  const supName = (id: string) => s.suppliers.find((x) => x.id === id)?.name ?? (hi ? 'बिना सप्लायर' : 'No supplier');
  const book = orderBook(s);
  const week = Date.now() - 7 * DAY;
  const onOrder = new Set(s.orders.filter((o) => o.status !== 'received').map((o) => o.medicineId));
  const weekMisses = s.demand.filter((d) => d.at >= week);
  const weekSum = missedSummary(weekMisses, s.meds);
  const back = wonBack(weekMisses, s);
  const missed = new Map<string, { n: number; value: number }>();
  for (const d of weekMisses) { const x = missed.get(d.medicineId) ?? { n: 0, value: 0 }; missed.set(d.medicineId, { n: x.n + 1, value: x.value + missedValue(d, s.meds) }); }

  const shareText = (supId: string, lines: OrderLine[]) =>
    supplierOrderLink(s.suppliers.find((x) => x.id === supId) ?? { name: supName(supId), phone: null }, lines.map((o) => ({ m: med(o.medicineId), qty: o.qty })), s.shopName);
  const why = (l: BookLine) => l.reasons.map((r) => bookReason(r, l.medicine, hi)).join(', ');

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">{t('orderBook', lang)}</h2>
          <p className="text-sm text-muted">{hi ? 'हर सप्लायर से क्या मंगवाना है, और क्यों। सेल्समैन आए तो यहीं से।' : 'What to get from each supplier, and why. Open it when the salesman comes.'}</p>
        </div>
        {book.cards.length === 0 && <p className="text-muted">{t('noOrders', lang)}</p>}
        {book.cards.map((card) => {
          const supId = card.supplierId ?? '';
          const written = card.lines.flatMap((l) => (l.order ? [l.order] : []));
          return (
            <SpotItem key={supId} kind="supplier" id={supId} as="div" lang={lang} badge={false} className="rounded-2xl border border-line bg-card p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="flex min-w-0 items-center gap-2 font-semibold">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-line text-muted" aria-hidden><Truck size={18} /></span>
                  <span className="min-w-0 line-clamp-2 leading-tight">{supName(supId)}</span>
                  <span className="shrink-0 rounded-full bg-bg px-2 py-0.5 text-xs font-semibold text-muted" title={hi ? 'लिखी हुई दवाएं' : 'Written down'}>{written.length}</span>
                </h3>
                {written.length > 0 && (
                  <div className="flex shrink-0 gap-2">
                    {canSend && <a href={shareText(supId, written)} target="_blank" rel="noreferrer" aria-label={t('share', lang)} title={t('share', lang)} className="flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink"><Share2 size={16} /><span className="hidden sm:inline">{t('share', lang)}</span></a>}
                    <button onClick={() => markSent(written.map((o) => o.id))} disabled={!canSend} title={canSend ? undefined : t('ownerOnly', lang)} className="rounded-xl bg-green px-3 text-sm font-semibold text-green-ink disabled:opacity-40">{canSend ? t('markSent', lang) : `${t('markSent', lang)} · ${t('ownerOnly', lang)}`}</button>
                  </div>
                )}
              </div>
              <ul className="divide-y divide-line">
                {card.lines.map((l) => {
                  const m = l.medicine;
                  const o = l.order;
                  return (
                    <SpotItem key={m.id} kind="order" id={m.id} lang={lang} className="flex flex-wrap items-center justify-between gap-2 rounded-xl py-2">
                      <span className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                        <span className={`block font-semibold ${o ? '' : 'text-muted'}`}>{hi ? m.nameHi : m.name}</span>
                        <span className="block text-sm text-muted">{why(l)}</span>
                      </span>
                      {o ? (
                        <span className="flex shrink-0 items-center gap-1">
                          <button aria-label={t('less', lang)} title={t('less', lang)} onClick={() => o.qty > 1 && setOrderQty(o.id, o.qty - 1)} className="grid h-11 w-11 place-items-center rounded-xl border border-line"><Minus size={16} /></button>
                          <span className="w-20 text-center font-semibold">{unitWord(m, o.qty, hi)}</span>
                          <button aria-label={t('more_', lang)} title={t('more_', lang)} onClick={() => setOrderQty(o.id, o.qty + 1)} className="grid h-11 w-11 place-items-center rounded-xl border border-line"><Plus size={16} /></button>
                          <button aria-label={t('remove', lang)} title={t('remove', lang)} onClick={() => removeOrder(o.id)} className="grid h-11 w-11 place-items-center rounded-xl border border-line text-danger"><Trash2 size={16} /></button>
                        </span>
                      ) : (
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-sm text-muted">{unitWord(m, l.qty, hi)}</span>
                          <button onClick={() => tap({ type: 'order.add', medicine: m, qty: l.qty })} aria-label={`${hi ? 'लिख लें' : 'Add'}: ${hi ? m.nameHi : m.name}`} title={hi ? 'ऑर्डर बुक में लिख लें' : 'Add to the order book'} className="flex min-h-[44px] items-center gap-1 rounded-xl border border-green px-3 text-sm font-semibold text-green"><ClipboardPlus size={16} />{hi ? 'लिख लें' : 'Add'}</button>
                        </span>
                      )}
                    </SpotItem>
                  );
                })}
              </ul>
            </SpotItem>
          );
        })}
      </section>

      {book.once.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">{hi ? 'एक बार पूछी' : 'Asked once'}</h2>
          <p className="text-sm text-muted">{hi ? 'ग्राहक ने एक बार माँगी, अभी तय नहीं किया।' : 'A customer asked once; not decided yet.'}</p>
          <ul className="space-y-2">
            {book.once.map((l) => (
              <li key={l.medicine.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2">
                <span className="min-w-0"><span className="block font-semibold">{hi ? l.medicine.nameHi : l.medicine.name}</span><span className="block text-sm text-muted">{why(l)}</span></span>
                <button onClick={() => tap({ type: 'order.add', medicine: l.medicine, qty: l.qty })} aria-label={`${hi ? 'लिख लें' : 'Add'}: ${hi ? l.medicine.nameHi : l.medicine.name}`} title={hi ? 'ऑर्डर बुक में लिख लें' : 'Add to the order book'} className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-line px-3 text-sm font-semibold text-ink"><ClipboardPlus size={16} />{hi ? 'लिख लें' : 'Add'}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sent.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">{t('sent', lang)}</h2>
          <ul className="space-y-2">
            {sent.map((o) => {
              const m = med(o.medicineId);
              return (
                <li key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2">
                  <span className="min-w-0">{hi ? m.nameHi : m.name} · {unitWord(m, o.qty, hi)} <span className="text-sm text-muted">· {supName(o.supplierId ?? '')}</span></span>
                  <button onClick={() => openForm({ kind: 'stockin', prefill: { medicineId: m.id } })} className="shrink-0 rounded-xl border border-line px-3 font-semibold text-ink">{t('received', lang)}</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-bold">{t('missedWeek', lang)}</h2>
        {missed.size === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
        {missed.size > 0 && (
          <p className="text-sm text-muted">
            {hi ? `${weekSum.count} बार माँगी पर नहीं थी, ${money(weekSum.value)} की बिक्री छूटी।` : `${weekSum.count} missed, ${money(weekSum.value)} in sales.`}
            {back.count > 0 && <span className="font-semibold text-green">{hi ? ` ${back.count} वापस ${back.count === 1 ? 'बिकी' : 'बिकीं'}, ${money(back.value)}।` : ` ${back.count} won back, ${money(back.value)}.`}</span>}
          </p>
        )}
        <ul className="grid gap-2 sm:grid-cols-2">
          {[...missed.entries()].sort((a, b) => b[1].value - a[1].value).map(([id, x]) => (
            <li key={id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2">
              <span className="min-w-0">{hi ? med(id).nameHi : med(id).name} <span className="text-sm font-semibold text-muted">{x.n}×, {money(x.value)}</span></span>
              {weekMisses.every((d) => d.medicineId !== id || back.ids.has(d.id))
                ? <span className="shrink-0 rounded-lg bg-green/10 px-2 py-1 text-xs font-semibold text-green">{hi ? 'वापस बिकी' : 'Won back'}</span>
                : onOrder.has(id)
                ? <span className="shrink-0 rounded-lg bg-line px-2 py-1 text-xs font-semibold text-ink">{hi ? 'ऑर्डर में है' : 'On order'}</span>
                : <button onClick={() => tap({ type: 'order.add', medicine: med(id), qty: null })} aria-label={t('addToOrders', lang)} title={t('addToOrders', lang)} className="flex shrink-0 items-center gap-1 rounded-lg border border-line px-2 py-1 text-sm font-semibold text-ink"><ClipboardPlus size={14} />{hi ? 'ऑर्डर करें' : 'Order'}</button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
