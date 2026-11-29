import { Minus, Plus, Share2, Trash2 } from 'lucide-react';
import type { Medicine, OrderLine } from '../../domain/types';
import { t } from '../../i18n/strings';
import { markSent, removeOrder, setOrderQty, useAppState } from '../../store/store';
import { openForm, tap } from '../ui';
import { SpotItem } from '../Spot';
import { startOfDay } from '../format';

const DAY = 86_400_000;
const unitWord = (m: Medicine, qty: number, hi: boolean) => (m.unit === 'strip' ? (hi ? `${qty} पत्ते` : `${qty} strip${qty === 1 ? '' : 's'}`) : hi ? `${qty} पीस` : `${qty} pc`);

export default function Orders() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const hi = lang === 'hi';
  const med = (id: string) => s.meds.find((m) => m.id === id)!;
  const open = s.orders.filter((o) => o.status === 'open');
  const sent = s.orders.filter((o) => o.status === 'sent');
  const groups = new Map<string, OrderLine[]>();
  for (const o of open) groups.set(o.supplierId ?? '', [...(groups.get(o.supplierId ?? '') ?? []), o]);
  const supName = (id: string) => s.suppliers.find((x) => x.id === id)?.name ?? (hi ? 'बिना सप्लायर' : 'No supplier');
  const ordered = new Set([...open, ...sent].map((o) => o.medicineId));
  const suggested = [...new Set(s.demand.filter((d) => d.at >= startOfDay() && !ordered.has(d.medicineId)).map((d) => d.medicineId))].map(med).filter(Boolean);
  const week = Date.now() - 7 * DAY;
  const missed = new Map<string, number>();
  for (const d of s.demand) if (d.at >= week) missed.set(d.medicineId, (missed.get(d.medicineId) ?? 0) + 1);

  const shareText = (supId: string, lines: OrderLine[]) =>
    `https://wa.me/?text=${encodeURIComponent(`${s.shopName} order for ${supName(supId)}\n${lines.map((o) => `- ${med(o.medicineId).name} ${unitWord(med(o.medicineId), o.qty, false)}`).join('\n')}`)}`;

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <h2 className="text-lg font-bold">{t('openOrders', lang)}</h2>
        {open.length === 0 && <p className="text-muted">{t('noOrders', lang)}</p>}
        {[...groups.entries()].map(([supId, lines]) => (
          <div key={supId} className="rounded-2xl border border-line bg-card p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="min-w-0 font-semibold">{supName(supId)}</h3>
              <div className="flex shrink-0 gap-2">
                <a href={shareText(supId, lines)} target="_blank" rel="noreferrer" aria-label={t('share', lang)} title={t('share', lang)} className="flex items-center gap-1 rounded-xl border border-green px-3 py-2 text-sm font-semibold text-green"><Share2 size={16} /><span className="hidden sm:inline">{t('share', lang)}</span></a>
                <button onClick={() => markSent(lines.map((o) => o.id))} className="rounded-xl bg-green px-3 text-sm font-semibold text-green-ink">{t('markSent', lang)}</button>
              </div>
            </div>
            <ul className="divide-y divide-line">
              {lines.map((o) => {
                const m = med(o.medicineId);
                return (
                  <SpotItem key={o.id} kind="order" id={o.medicineId} lang={lang} className="flex flex-wrap items-center justify-between gap-2 rounded-xl py-2">
                    <span className="min-w-0 basis-full font-semibold sm:basis-auto">{hi ? m.nameHi : m.name}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      <button aria-label={t('less', lang)} title={t('less', lang)} onClick={() => o.qty > 1 && setOrderQty(o.id, o.qty - 1)} className="grid h-11 w-11 place-items-center rounded-xl border border-line"><Minus size={16} /></button>
                      <span className="w-20 text-center font-semibold">{unitWord(m, o.qty, hi)}</span>
                      <button aria-label={t('more_', lang)} title={t('more_', lang)} onClick={() => setOrderQty(o.id, o.qty + 1)} className="grid h-11 w-11 place-items-center rounded-xl border border-line"><Plus size={16} /></button>
                      <button aria-label={t('remove', lang)} title={t('remove', lang)} onClick={() => removeOrder(o.id)} className="grid h-11 w-11 place-items-center rounded-xl border border-line text-danger"><Trash2 size={16} /></button>
                    </span>
                  </SpotItem>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      {suggested.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">{t('suggested', lang)}</h2>
          <p className="text-sm text-muted">{hi ? 'आज ग्राहक ने माँगी, पर ऑर्डर में नहीं है।' : 'Asked for today, not on any order yet.'}</p>
          <ul className="space-y-2">
            {suggested.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-saffron bg-card px-3 py-2">
                <span>{hi ? m.nameHi : m.name}</span>
                <button onClick={() => tap({ type: 'order.add', medicine: m, qty: Math.max(1, m.reorderLevel) })} className="shrink-0 rounded-xl bg-green px-3 font-semibold text-green-ink">{t('addToOrders', lang)}</button>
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
                  <button onClick={() => openForm({ kind: 'stockin', prefill: { medicineId: m.id } })} className="shrink-0 rounded-xl border border-green px-3 font-semibold text-green">{t('received', lang)}</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-bold">{t('missedWeek', lang)}</h2>
        {missed.size === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
        <ul className="grid gap-2 sm:grid-cols-2">
          {[...missed.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => (
            <li key={id} className="flex justify-between rounded-xl border border-line bg-card px-3 py-2"><span>{hi ? med(id).nameHi : med(id).name}</span><span className="font-semibold">{n}×</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
