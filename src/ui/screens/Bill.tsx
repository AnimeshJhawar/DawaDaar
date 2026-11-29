import { Minus, Plus, Search, Share2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { stockOf } from '../../domain/inventory';
import type { Bill as BillT, Medicine } from '../../domain/types';
import { t } from '../../i18n/strings';
import { priceOpenBill, setBillQty, useAppState } from '../../store/store';
import { qtyLabel } from '../../voice/conversation';
import { money, startOfDay } from '../format';
import { tap, useUI } from '../ui';
import { PersonIcon } from '../Person';

const step = (m: Medicine) => (m.unit === 'strip' ? m.packSize : 1);

export default function Bill() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const ui = useUI();
  const [query, setQuery] = useState('');
  const med = (id: string) => s.meds.find((m) => m.id === id)!;
  const priced = priceOpenBill(s);
  const total = priced.total;
  const today = s.bills.filter((b) => b.at >= startOfDay()).slice().reverse();
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? s.meds.filter((m) => m.name.toLowerCase().includes(q) || m.nameHi.includes(q) || m.salt.toLowerCase().includes(q)) : s.meds;
    return list.slice(0, q || ui.tapList ? 40 : 8);
  }, [query, s.meds, ui.tapList]);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="mb-2 text-lg font-bold">{t('openBill', lang)}</h2>
        {s.openBill.length === 0 && <p className="text-muted">{t('emptyBill', lang)}</p>}
        <ul className="divide-y divide-line">
          {s.openBill.map((l) => {
            const m = med(l.medicineId);
            const amount = priced.lines.find((p) => p.medicineId === l.medicineId)?.amount ?? 0;
            return (
              <li key={l.medicineId} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{lang === 'hi' ? m.nameHi : m.name}</p>
                  <p className="text-sm text-muted">{qtyLabel(m, l.qty)} · {money(amount)}</p>
                </div>
                <button aria-label={t('less', lang)} title={t('less', lang)} onClick={() => setBillQty(m.id, l.qty - step(m))} className="grid h-11 w-11 place-items-center rounded-xl border border-line"><Minus size={18} /></button>
                <button aria-label={t('more_', lang)} title={t('more_', lang)} onClick={() => setBillQty(m.id, l.qty + step(m))} className="grid h-11 w-11 place-items-center rounded-xl border border-line"><Plus size={18} /></button>
                <button aria-label={t('remove', lang)} title={t('remove', lang)} onClick={() => tap({ type: 'bill.remove', medicine: m })} className="grid h-11 w-11 place-items-center rounded-xl border border-line text-danger"><Trash2 size={18} /></button>
              </li>
            );
          })}
        </ul>
        {s.openBill.length > 0 && (
          <>
            <p className="mt-3 flex items-baseline justify-between text-xl font-bold"><span>{t('total', lang)}</span><span>{money(total)}</span></p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button onClick={() => tap({ type: 'bill.pay', payment: 'cash', customerName: null })} className="rounded-xl bg-green py-3 font-semibold text-green-ink">{t('cash', lang)}</button>
              <button onClick={() => tap({ type: 'bill.pay', payment: 'upi', customerName: null })} className="rounded-xl bg-green py-3 font-semibold text-green-ink">{t('upi', lang)}</button>
              <button onClick={() => tap({ type: 'bill.pay', payment: 'udhaar', customerName: null })} className="rounded-xl border-2 border-green py-3 font-semibold text-green">{t('udhaar', lang)}</button>
            </div>
            <button onClick={() => tap({ type: 'bill.cancel' })} className="mt-2 w-full text-sm text-muted underline">{t('cancelBill', lang)}</button>
          </>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">{t('addMedicine', lang)}</h2>
        <label className="flex items-center gap-2 rounded-xl border border-line bg-card px-3">
          <Search size={18} className="text-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('searchMedicine', lang)} aria-label={t('searchMedicine', lang)} className="min-h-[44px] flex-1 bg-transparent outline-none" />
        </label>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {matches.map((m) => {
            const q = stockOf(m.id, s.batches);
            return (
              <li key={m.id}>
                <button onClick={() => tap({ type: 'bill.add', items: [{ medicine: m, qty: 1, unit: m.unit === 'strip' ? 'strip' : 'piece', sure: true }] })} className="flex w-full items-center justify-between rounded-xl border border-line bg-card px-3 py-2 text-left">
                  <span className="min-w-0"><span className="block truncate font-semibold">{lang === 'hi' ? m.nameHi : m.name}</span><span className="block text-xs text-muted">{m.salt}</span></span>
                  <span className={`shrink-0 text-sm ${q ? 'text-muted' : 'text-danger'}`}>{q ? `${qtyLabel(m, q)}` : t('outOfStock', lang)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">{t('todayBills', lang)}</h2>
        {today.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
        <ul className="space-y-2">
          {today.slice(0, 15).map((b) => (
            <li key={b.id} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2">
              {/* Who the bill was for (founder, 29 Nov), the time, what was in it, the amount and how it was paid. */}
              <PersonIcon size={36} tone={b.customerId ? 'bg-green/10 text-green' : 'bg-line text-muted'} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{s.customers.find((c) => c.id === b.customerId)?.name ?? (lang === 'hi' ? 'बिना नाम का ग्राहक' : 'Walk-in customer')}</span>
                <span className="block truncate text-xs text-muted">{new Date(b.at).toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' })}, {b.lines.map((l) => (lang === 'hi' ? med(l.medicineId).nameHi : med(l.medicineId).name)).join(', ')}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-bold">{money(b.total)}</span>
                <span className="block text-xs font-semibold text-muted">{b.payment === 'cash' ? t('cash', lang) : b.payment === 'upi' ? 'UPI' : t('udhaar', lang)}</span>
              </span>
              <a href={shareLink(b, s.shopName, med)} target="_blank" rel="noreferrer" aria-label={t('share', lang)} title={t('share', lang)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line text-green"><Share2 size={18} /></a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function shareLink(b: BillT, shop: string, med: (id: string) => Medicine): string {
  const lines = b.lines.map((l) => { const m = med(l.medicineId); return `${m.name}: ${money(l.amount)}`; });
  const text = `${shop}\n${new Date(b.at).toLocaleString('en-IN')}\n${lines.join('\n')}\nTotal: ${money(b.total)} (${b.payment})`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
