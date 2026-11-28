import { ChevronDown, ChevronUp, PackagePlus, Plus } from 'lucide-react';
import { useState } from 'react';
import { isExpired, lowStock, nearExpiry, stockOf } from '../../domain/inventory';
import { t } from '../../i18n/strings';
import { useAppState } from '../../store/store';
import { qtyLabel } from '../../voice/conversation';
import MedicineForm from '../forms/MedicineForm';
import StockInForm from '../forms/StockInForm';
import { money, monthText } from '../format';
import { openForm, tap, useUI } from '../ui';

type Filter = 'all' | 'low' | 'expiring';

export default function Stock() {
  const s = useAppState((x) => x);
  const ui = useUI();
  const lang = s.lang;
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  const low = new Set(lowStock(s.meds, s.batches).map((m) => m.id));
  const soon = nearExpiry(s.batches);
  const soonIds = new Set(soon.map((b) => b.medicineId));
  const query = q.trim().toLowerCase();
  const rows = s.meds
    .filter((m) => !query || m.name.toLowerCase().includes(query) || m.nameHi.includes(q.trim()) || m.salt.toLowerCase().includes(query))
    .filter((m) => filter === 'all' || (filter === 'low' ? low.has(m.id) : soonIds.has(m.id)))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
      {ui.form?.kind === 'medicine' && <MedicineForm key={JSON.stringify(ui.form.prefill)} prefill={ui.form.prefill} />}
      {ui.form?.kind === 'stockin' && <StockInForm key={JSON.stringify(ui.form.prefill)} prefill={ui.form.prefill} />}
      {!ui.form && (
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => openForm({ kind: 'stockin', prefill: {} })} className="flex items-center justify-center gap-2 rounded-2xl bg-green p-3 font-semibold text-green-ink"><PackagePlus size={20} />{t('stockIn', lang)}</button>
          <button onClick={() => openForm({ kind: 'medicine', prefill: {} })} className="flex items-center justify-center gap-2 rounded-2xl border-2 border-green p-3 font-semibold text-green"><Plus size={20} />{t('newMedicine', lang)}</button>
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchMedicine', lang)} className="min-h-[44px] w-full rounded-xl border border-line bg-card px-3" />
      <div role="group" className="flex gap-2">
        {(['all', 'low', 'expiring'] as Filter[]).map((f) => (
          <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className={`rounded-full border px-4 text-sm font-semibold ${filter === f ? 'border-green bg-green text-green-ink' : 'border-line bg-card'}`}>
            {t(f, lang)} {f === 'low' ? `(${low.size})` : f === 'expiring' ? `(${soonIds.size})` : `(${s.meds.length})`}
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {rows.map((m) => {
          const qty = stockOf(m.id, s.batches);
          const batches = s.batches.filter((b) => b.medicineId === m.id && b.qty > 0).sort((a, b) => a.expiry.localeCompare(b.expiry));
          const isOpen = open === m.id;
          return (
            <li key={m.id} className="rounded-xl border border-line bg-card">
              <button onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left">
                <span className="min-w-0">
                  <span className="block font-semibold">{lang === 'hi' ? m.nameHi : m.name}</span>
                  <span className="block truncate text-sm text-muted">{m.salt} · {money(m.mrp)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-right">
                  <span>
                    <span className={`block font-semibold ${qty === 0 ? 'text-danger' : low.has(m.id) ? 'text-saffron' : ''}`}>{qty === 0 ? t('outOfStock', lang) : qtyLabel(m, qty)}</span>
                    {batches[0] && <span className={`block text-xs ${soonIds.has(m.id) ? 'font-semibold text-saffron' : 'text-muted'}`}>{t('expiry', lang)} {monthText(batches[0].expiry)}</span>}
                  </span>
                  {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-line px-3 py-3">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted"><tr><th>{t('batch', lang)}</th><th>{t('expiry', lang)}</th><th>{t('qty', lang)}</th><th>{t('mrp', lang)}</th></tr></thead>
                    <tbody>
                      {batches.map((b) => (
                        <tr key={b.id} className={isExpired(b) ? 'text-danger line-through' : ''}><td>{b.batchNo ?? '-'}</td><td>{monthText(b.expiry)}</td><td>{qtyLabel(m, b.qty)}</td><td>{money(b.mrp)}</td></tr>
                      ))}
                      {batches.length === 0 && <tr><td colSpan={4} className="text-muted">{t('outOfStock', lang)}</td></tr>}
                    </tbody>
                  </table>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => openForm({ kind: 'stockin', prefill: { medicineId: m.id } })} className="rounded-xl bg-green px-4 font-semibold text-green-ink">{t('stockIn', lang)}</button>
                    <button onClick={() => tap({ type: 'order.add', medicine: m, qty: null })} className="rounded-xl border border-green px-4 font-semibold text-green">{t('addToOrders', lang)}</button>
                    <button onClick={() => tap({ type: 'demand', medicine: m, sure: true })} className="rounded-xl border border-line px-4">{t('missed', lang)}</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
