import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { stockOf } from '../../domain/inventory';
import type { AppState } from '../../domain/types';
import { t } from '../../i18n/strings';
import { qtyLabel } from '../../voice/conversation';
import { money } from '../format';
import { tap } from '../ui';
import { unitWord } from './Invoice';

/** Search the medicines and tap one to add a strip or piece to the bill. */
export function AddMedicine({ s, tapList }: { s: AppState; tapList: boolean }) {
  const lang = s.lang;
  const L = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? s.meds.filter((m) => m.name.toLowerCase().includes(q) || m.nameHi.includes(q) || m.salt.toLowerCase().includes(q)) : s.meds;
    return list.slice(0, q || tapList ? 40 : 6);
  }, [query, s.meds, tapList]);
  const inBill = (id: string) => s.openBill.filter((l) => l.medicineId === id).reduce((n, l) => n + l.qty, 0);

  return (
    <section aria-label={t('addMedicine', lang)} className="rounded-2xl border border-line bg-card p-4">
      <h2 className="mb-2 text-lg font-bold">{t('addMedicine', lang)}</h2>
      <label className="flex items-center gap-2 rounded-xl border-2 border-line bg-bg px-3 focus-within:border-green">
        <Search size={18} className="text-muted" aria-hidden />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('searchMedicine', lang)} aria-label={t('searchMedicine', lang)} className="min-h-11 min-w-0 flex-1 bg-transparent outline-none" />
      </label>
      {matches.length === 0 && <p className="mt-3 text-sm text-muted">{L('यह दवा सूची में नहीं है।', 'No medicine by that name.')}</p>}
      {/* On a phone the list waits for a search, so the bill stays right under the box. */}
      <ul className={`mt-2 max-h-[26rem] space-y-2 overflow-y-auto ${query.trim() || tapList ? '' : 'hidden xl:block'}`}>
        {matches.map((m) => {
          const stock = stockOf(m.id, s.batches);
          const left = Math.max(0, stock - inBill(m.id));
          return (
            <li key={m.id}>
              <button disabled={left === 0} onClick={() => tap({ type: 'bill.add', items: [{ medicine: m, qty: 1, unit: m.unit === 'strip' ? 'strip' : 'piece', sure: true }] })}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-line px-3 py-2 text-left hover:border-green disabled:opacity-60 disabled:hover:border-line">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{lang === 'hi' ? m.nameHi : m.name}</span>
                  <span className="block truncate text-xs text-muted">{m.salt}</span>
                </span>
                <span className="shrink-0 text-right text-xs">
                  <span className="block font-semibold">{money(m.mrp)} / {unitWord(m, lang)}</span>
                  <span className={`block ${left ? 'text-muted' : 'text-danger'}`}>{stock === 0 ? t('outOfStock', lang) : left ? `${qtyLabel(m, left)} ${L('बचे', 'left')}` : L('सब बिल में', 'All in the bill')}</span>
                </span>
                {left > 0 && <Plus size={18} className="shrink-0 text-green" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
