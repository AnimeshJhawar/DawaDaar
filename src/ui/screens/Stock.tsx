import { ArrowDownUp, ChevronDown, ChevronUp, ClipboardPlus, PackagePlus, Plus, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { isExpired, stockSummary } from '../../domain/inventory';
import type { Medicine } from '../../domain/types';
import { t, type Key } from '../../i18n/strings';
import { useAppState } from '../../store/store';
import { qtyLabel } from '../../voice/conversation';
import MedicineForm from '../forms/MedicineForm';
import StockInForm from '../forms/StockInForm';
import { money, monthText } from '../format';
import { openForm, tap, useUI } from '../ui';

type Filter = 'all' | 'low' | 'out' | 'expiring';
type Sort = 'name' | 'stock' | 'expiry';
type Status = 'out' | 'low' | 'expiring' | 'ok';

const STATUS_KEY: Record<Status, Key> = { out: 'invOut', low: 'invLow', expiring: 'invExpiring', ok: 'invOk' };
const STATUS_CLASS: Record<Status, string> = {
  // Orange is only ever voice (Home v3): low stock and expiry use amber.
  out: 'bg-danger text-white', low: 'bg-amber/15 text-amber', expiring: 'border border-amber text-ink', ok: 'bg-green/15 text-green',
};

const ACT = 'inline-flex h-9 items-center gap-1 rounded-lg border border-line px-2 text-xs font-semibold';

/** What the bar and the chips mean (founder, 29 Nov: the "30 पत्ते" chips and green bars were not clear). */
function Legend({ lang }: { lang: 'hi' | 'en' }) {
  const L = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const dot = (tone: string, label: string) => <span className="inline-flex items-center gap-1.5"><span className={`h-2 w-4 rounded-full ${tone}`} />{label}</span>;
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
      <span className="font-semibold text-ink">{L('रंग:', 'Colours:')}</span>
      {dot('bg-green', t('invOk', lang))}{dot('bg-amber', t('invLow', lang))}{dot('bg-danger', t('invOut', lang))}
      <span className="inline-flex items-center gap-1.5"><span className="h-3 w-0.5 rounded bg-ink/60" />{L('रेखा: दोबारा मंगाने का स्तर', 'Line: reorder level')}</span>
    </p>
  );
}

/** How full the shelf is against the medicine's own reorder level: the mark is where it should be reordered. */
function Gauge({ qty, reorderAt }: { qty: number; reorderAt: number }) {
  const full = Math.max(reorderAt * 3, 1);
  const fill = Math.min(qty / full, 1);
  const tone = qty === 0 ? 'bg-danger' : qty < reorderAt ? 'bg-amber' : 'bg-green';
  return (
    <span className="relative block h-2 w-28 rounded-full bg-line" aria-hidden>
      <span className={`absolute inset-y-0 left-0 rounded-full ${tone}`} style={{ width: `${Math.max(fill * 100, qty > 0 ? 4 : 0)}%` }} />
      <span className="absolute -top-1 bottom-[-4px] w-0.5 rounded bg-ink/60" style={{ left: `${(reorderAt / full) * 100}%` }} />
    </span>
  );
}

export default function Stock() {
  const s = useAppState((x) => x);
  const ui = useUI();
  const lang = s.lang;
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>(() => ui.stockFilter ?? 'all');
  const [sort, setSort] = useState<{ by: Sort; up: boolean }>({ by: 'name', up: true });
  const [open, setOpen] = useState<string | null>(null);

  const sum = stockSummary(s.meds, s.batches);
  const soonIds = sum.soon;
  const info = new Map(s.meds.map((m) => {
    const batches = s.batches.filter((b) => b.medicineId === m.id && b.qty > 0).sort((a, b) => a.expiry.localeCompare(b.expiry));
    return [m.id, { ...sum.each.get(m.id)!, status: sum.each.get(m.id)!.status as Status, batches, reorderAt: m.reorderLevel * (m.unit === 'strip' ? m.packSize : 1) }];
  }));
  const counts = { all: sum.all, low: sum.low.length, out: sum.out.length, expiring: sum.expiring };
  const totalValue = sum.value;

  const query = q.trim().toLowerCase();
  const name = (m: Medicine) => (lang === 'hi' ? m.nameHi : m.name);
  const rows = s.meds
    .filter((m) => !query || m.name.toLowerCase().includes(query) || m.nameHi.includes(q.trim()) || m.salt.toLowerCase().includes(query))
    .filter((m) => filter === 'all' || (filter === 'expiring' ? soonIds.has(m.id) : info.get(m.id)!.status === filter))
    .sort((a, b) => {
      const A = info.get(a.id)!, B = info.get(b.id)!;
      const d = sort.by === 'stock' ? A.qty / Math.max(A.reorderAt, 1) - B.qty / Math.max(B.reorderAt, 1)
        : sort.by === 'expiry' ? (A.batches[0]?.expiry ?? '9999').localeCompare(B.batches[0]?.expiry ?? '9999')
        : a.name.localeCompare(b.name);
      return sort.up ? d : -d;
    });
  const sortBy = (by: Sort) => setSort((x) => ({ by, up: x.by === by ? !x.up : true }));
  const SortHead = ({ by, k, className = '' }: { by: Sort; k: Key; className?: string }) => (
    <th className={`py-2 font-semibold ${className}`} aria-sort={sort.by === by ? (sort.up ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => sortBy(by)} className={`inline-flex items-center gap-1 ${sort.by === by ? 'text-ink' : ''}`}>{t(k, lang)}<ArrowDownUp size={13} /></button>
    </th>
  );
  const Actions = ({ m }: { m: Medicine }) => (
    <span className="flex justify-end gap-1.5">
      <button onClick={() => tap({ type: 'bill.add', items: [{ medicine: m, qty: 1, unit: m.unit === 'strip' ? 'strip' : 'piece', sure: true }] })} disabled={info.get(m.id)!.qty === 0}
        title={t('invSell', lang)} aria-label={`${t('invSell', lang)} ${name(m)}`} className={`${ACT} text-ink disabled:opacity-40`}><ShoppingCart size={16} />{t('invSell', lang)}</button>
      <button onClick={() => openForm({ kind: 'stockin', prefill: { medicineId: m.id } })} title={t('stockIn', lang)} aria-label={`${t('stockIn', lang)} ${name(m)}`}
        className={`${ACT} text-green`}><PackagePlus size={16} />{t('stockIn', lang)}</button>
      <button onClick={() => tap({ type: 'order.add', medicine: m, qty: null })} title={t('invOrder', lang)} aria-label={`${t('invOrder', lang)} ${name(m)}`}
        className={`${ACT} text-ink`}><ClipboardPlus size={16} />{t('invOrder', lang)}</button>
    </span>
  );
  const Batches = ({ m }: { m: Medicine }) => (
    <table className="w-full text-sm">
      <thead className="text-left text-muted"><tr><th>{t('batch', lang)}</th><th>{t('expiry', lang)}</th><th>{t('qty', lang)}</th><th>{t('mrp', lang)}</th></tr></thead>
      <tbody>
        {info.get(m.id)!.batches.map((b) => (
          <tr key={b.id} className={isExpired(b) ? 'text-danger line-through' : ''}><td>{b.batchNo ?? '-'}</td><td>{monthText(b.expiry)}</td><td>{qtyLabel(m, b.qty)}</td><td>{money(b.mrp)}</td></tr>
        ))}
        {info.get(m.id)!.batches.length === 0 && <tr><td colSpan={4} className="text-muted">{t('outOfStock', lang)}</td></tr>}
      </tbody>
    </table>
  );

  const FILTERS: [Filter, Key][] = [['all', 'invMedicines'], ['low', 'invLow'], ['out', 'invOut'], ['expiring', 'invExpiring']];

  return (
    <div className="space-y-4">
      {ui.form?.kind === 'medicine' && <MedicineForm key={JSON.stringify(ui.form.prefill)} prefill={ui.form.prefill} />}
      {ui.form?.kind === 'stockin' && <StockInForm key={JSON.stringify(ui.form.prefill)} prefill={ui.form.prefill} />}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {FILTERS.map(([f, k]) => (
          <button key={f} onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)} aria-pressed={filter === f}
            className={`rounded-2xl border p-3 text-left ${filter === f ? 'border-green bg-green/10' : 'border-line bg-card'}`}>
            <span className={`block text-2xl font-bold leading-tight ${f === 'out' && counts.out ? 'text-danger' : f === 'low' && counts.low ? 'text-amber' : ''}`}>{counts[f]}</span>
            <span className="block text-sm text-muted">{t(k, lang)}</span>
          </button>
        ))}
        <div className="col-span-2 rounded-2xl border border-line bg-card p-3 sm:col-span-1">
          <span className="block text-2xl font-bold leading-tight">{money(Math.round(totalValue))}</span>
          <span className="block text-sm text-muted">{t('invValue', lang)}</span>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchMedicine', lang)} aria-label={t('searchMedicine', lang)} className="min-h-[44px] flex-1 rounded-xl border border-line bg-card px-3" />
        {!ui.form && (
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button onClick={() => openForm({ kind: 'stockin', prefill: {} })} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-green px-4 font-semibold text-green-ink"><PackagePlus size={18} />{t('stockIn', lang)}</button>
            <button onClick={() => openForm({ kind: 'medicine', prefill: {} })} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-green px-4 font-semibold text-green"><Plus size={18} />{t('newMedicine', lang)}</button>
          </div>
        )}
      </div>

      {rows.length === 0 && (
        <p className="rounded-xl border border-line bg-card p-4 text-muted">{t('invNone', lang)} {filter !== 'all' && <button onClick={() => setFilter('all')} className="font-semibold text-green underline">{t('invShowAll', lang)}</button>}</p>
      )}

      {rows.length > 0 && <Legend lang={lang} />}

      {/* Desktop and tablet: an inventory table. */}
      {rows.length > 0 && (
        <div className="hidden overflow-hidden rounded-2xl border border-line bg-card md:block">
          <table className="w-full text-left">
            <thead className="border-b border-line text-sm text-muted">
              <tr>
                <SortHead by="name" k="medicine" className="pl-4" />
                <SortHead by="stock" k="invStock" />
                <th className="py-2 font-semibold">{t('invStatus', lang)}</th>
                <SortHead by="expiry" k="invNearest" />
                <th className="py-2 font-semibold">{t('mrp', lang)}</th>
                <th className="py-2 pr-4 text-right font-semibold">{t('invActions', lang)}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const x = info.get(m.id)!;
                const isOpen = open === m.id;
                return [
                  <tr key={m.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pl-4">
                      <button onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen} className="flex items-center gap-2 text-left">
                        {isOpen ? <ChevronUp size={16} className="shrink-0 text-muted" /> : <ChevronDown size={16} className="shrink-0 text-muted" />}
                        <span><span className="block font-semibold">{name(m)}</span><span className="block text-sm text-muted">{m.salt}</span></span>
                      </button>
                    </td>
                    <td className="py-2.5">
                      <span className="block text-sm font-semibold">{x.qty === 0 ? t('outOfStock', lang) : qtyLabel(m, x.qty)}</span>
                      <span title={`${t('invReorderAt', lang)}: ${qtyLabel(m, x.reorderAt)}`}><Gauge qty={x.qty} reorderAt={x.reorderAt} /></span>
                    </td>
                    <td className="py-2.5">
                      <span className={`rounded-lg px-2 py-1 text-xs font-bold ${STATUS_CLASS[x.status]}`}>{t(STATUS_KEY[x.status], lang)}</span>
                      {x.status !== 'expiring' && soonIds.has(m.id) && <span className={`ml-1 rounded-lg px-2 py-1 text-xs font-bold ${STATUS_CLASS.expiring}`}>{t('invExpiring', lang)}</span>}
                    </td>
                    <td className={`py-2.5 text-sm ${soonIds.has(m.id) ? 'font-semibold text-amber' : 'text-muted'}`}>{x.batches[0] ? monthText(x.batches[0].expiry) : '-'}</td>
                    <td className="py-2.5 text-sm">{money(m.mrp)}</td>
                    <td className="py-2.5 pr-4"><Actions m={m} /></td>
                  </tr>,
                  isOpen && <tr key={`${m.id}-b`} className="border-b border-line/60 bg-bg/60"><td colSpan={6} className="px-10 py-3"><Batches m={m} /></td></tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Phones: one card per medicine. */}
      <ul className="space-y-2 md:hidden">
        {rows.map((m) => {
          const x = info.get(m.id)!;
          const isOpen = open === m.id;
          return (
            <li key={m.id} className="rounded-xl border border-line bg-card">
              <button onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left">
                <span className="min-w-0">
                  <span className="block font-semibold">{name(m)}</span>
                  <span className="block truncate text-sm text-muted">{m.salt}</span>
                  <span className="mt-1.5 flex items-center gap-2"><Gauge qty={x.qty} reorderAt={x.reorderAt} /><span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold ${STATUS_CLASS[x.status]}`}>{t(STATUS_KEY[x.status], lang)}</span></span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-right">
                  <span>
                    <span className="block text-[11px] text-muted">{t('invStock', lang)}</span>
                    <span className={`block font-semibold ${x.qty === 0 ? 'text-danger' : x.status === 'low' ? 'text-amber' : ''}`}>{x.qty === 0 ? t('outOfStock', lang) : qtyLabel(m, x.qty)}</span>
                    {x.batches[0] && <span className={`block text-xs ${soonIds.has(m.id) ? 'font-semibold text-amber' : 'text-muted'}`}>{t('expiry', lang)} {monthText(x.batches[0].expiry)}</span>}
                  </span>
                  {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-line px-3 py-3">
                  <Batches m={m} />
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => openForm({ kind: 'stockin', prefill: { medicineId: m.id } })} className="rounded-xl bg-green px-4 py-2 font-semibold text-green-ink">{t('stockIn', lang)}</button>
                    <button onClick={() => tap({ type: 'order.add', medicine: m, qty: null })} className="rounded-xl border border-green px-4 py-2 font-semibold text-green">{t('addToOrders', lang)}</button>
                    <button onClick={() => tap({ type: 'demand', medicine: m, sure: true })} className="rounded-xl border border-line px-4 py-2">{t('missed', lang)}</button>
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
