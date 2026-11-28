import { useState } from 'react';
import type { Unit } from '../../domain/types';
import { t } from '../../i18n/strings';
import { addMedicine, useAppState } from '../../store/store';
import { applyReply, closeForm, openForm } from '../ui';
import { Field, inputCls } from './Field';

/** Adds a new medicine to the shop's list. */
export default function MedicineForm({ prefill }: { prefill: Record<string, string | number> }) {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const [f, setF] = useState({ name: String(prefill.name ?? ''), nameHi: '', salt: '', saltHi: '', unit: 'strip' as Unit, packSize: 10, mrp: 0, reorderLevel: 5, supplierId: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value });
  const ok = f.name.trim() && f.salt.trim() && f.mrp > 0 && (f.unit !== 'strip' || f.packSize > 0);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!ok) return;
    const m = addMedicine({ name: f.name.trim(), nameHi: f.nameHi.trim() || f.name.trim(), salt: f.salt.trim(), saltHi: f.saltHi.trim(), unit: f.unit, packSize: f.unit === 'strip' ? f.packSize : 1, mrp: f.mrp, reorderLevel: f.reorderLevel, defaultSupplierId: f.supplierId || null });
    applyReply({ text: lang === 'hi' ? `${m.nameHi} जोड़ दी। अब माल चढ़ाइए।` : `Added ${m.name}. Now add its stock.`, buttons: [] });
    openForm({ kind: 'stockin', prefill: { medicineId: m.id } });
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border-2 border-green bg-card p-4">
      <h2 className="text-lg font-bold">{t('newMedicine', lang)}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('nameEn', lang)}><input required value={f.name} onChange={set('name')} className={inputCls} placeholder="Dolo 650" /></Field>
        <Field label={t('nameHi', lang)}><input value={f.nameHi} onChange={set('nameHi')} className={inputCls} placeholder="डोलो 650" /></Field>
        <Field label={t('salt', lang)}><input required value={f.salt} onChange={set('salt')} className={inputCls} placeholder="paracetamol 650mg" /></Field>
        <Field label={t('saltHi', lang)}><input value={f.saltHi} onChange={set('saltHi')} className={inputCls} placeholder="पेरासिटामोल" /></Field>
        <Field label={t('unit', lang)}>
          <select value={f.unit} onChange={set('unit')} className={inputCls}>
            <option value="strip">{t('unitStrip', lang)}</option><option value="bottle">{t('unitBottle', lang)}</option><option value="tube">{t('unitTube', lang)}</option>
          </select>
        </Field>
        {f.unit === 'strip' && <Field label={t('packSize', lang)}><input type="number" min={1} value={f.packSize} onChange={set('packSize')} className={inputCls} /></Field>}
        <Field label={`${t('mrp', lang)} (₹)`}><input type="number" min={0} step="0.01" required value={f.mrp || ''} onChange={set('mrp')} className={inputCls} /></Field>
        <Field label={t('reorderLevel', lang)}><input type="number" min={0} value={f.reorderLevel} onChange={set('reorderLevel')} className={inputCls} /></Field>
        <Field label={t('supplier', lang)}>
          <select value={f.supplierId} onChange={set('supplierId')} className={inputCls}>
            <option value="">{t('none', lang)}</option>
            {s.suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="flex gap-2">
        <button disabled={!ok} className="flex-1 rounded-xl bg-green py-3 font-semibold text-green-ink disabled:opacity-50">{t('save', lang)}</button>
        <button type="button" onClick={closeForm} className="rounded-xl border border-line px-4">{t('cancel', lang)}</button>
      </div>
    </form>
  );
}
