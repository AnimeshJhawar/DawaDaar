import { useState } from 'react';
import { expiryProblem, stockOf, toBase } from '../../domain/inventory';
import type { SaleUnit } from '../../domain/types';
import { t } from '../../i18n/strings';
import { addSupplier, getState, stockIn, useAppState } from '../../store/store';
import { qtyLabel } from '../../voice/conversation';
import { applyReply, closeForm } from '../ui';
import { Field, inputCls } from './Field';

const nextYear = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** Records stock arriving, as a tap alternative to the spoken stock-in. */
export default function StockInForm({ prefill }: { prefill: Record<string, string | number> }) {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const first = s.meds.find((m) => m.id === prefill.medicineId) ?? s.meds[0];
  const [medId, setMedId] = useState(first?.id ?? '');
  const med = s.meds.find((m) => m.id === medId);
  const [qty, setQty] = useState(10);
  const [unit, setUnit] = useState<SaleUnit>(first?.unit === 'strip' ? 'strip' : 'piece');
  const [batchNo, setBatchNo] = useState('');
  const [expiry, setExpiry] = useState(nextYear());
  const [mrp, setMrp] = useState<number>(first?.mrp ?? 0);
  const [supplierId, setSupplierId] = useState(first?.defaultSupplierId ?? '');
  const [newSupplier, setNewSupplier] = useState('');

  if (!med) return <p className="rounded-2xl border border-line bg-card p-4">{lang === 'hi' ? 'पहले एक दवा जोड़िए।' : 'Add a medicine first.'}</p>;

  function pick(id: string) {
    const m = s.meds.find((x) => x.id === id)!;
    setMedId(id); setMrp(m.mrp); setUnit(m.unit === 'strip' ? 'strip' : 'piece'); setSupplierId(m.defaultSupplierId ?? '');
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!med || qty <= 0 || mrp <= 0 || !/^\d{4}-\d{2}$/.test(expiry) || expiryProblem(expiry) === 'expired') return;
    let sup = supplierId || null;
    if (supplierId === '__new' && newSupplier.trim()) sup = addSupplier(newSupplier.trim()).id;
    if (supplierId === '__new' && !newSupplier.trim()) sup = null;
    stockIn({ medicineId: med.id, qtyBase: toBase(med, qty, unit), batchNo: batchNo.trim() || null, expiry, mrp, supplierId: sup });
    const total = stockOf(med.id, getState().batches);
    applyReply({ text: lang === 'hi' ? `स्टॉक में जोड़ा। ${med.nameHi} अब ${qtyLabel(med, total)}।` : `Added. ${med.name} is now ${qtyLabel(med, total)}.`, buttons: [] });
    closeForm();
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border-2 border-green bg-card p-4">
      <h2 className="text-lg font-bold">{t('stockIn', lang)}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('medicine', lang)}>
          <select value={medId} onChange={(e) => pick(e.target.value)} className={inputCls}>
            {s.meds.map((m) => <option key={m.id} value={m.id}>{lang === 'hi' ? m.nameHi : m.name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('qty', lang)}><input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className={inputCls} /></Field>
          <Field label={t('unit', lang)}>
            <select value={unit} onChange={(e) => setUnit(e.target.value as SaleUnit)} className={inputCls}>
              {med.unit === 'strip' ? <><option value="strip">{t('unitStrip', lang)}</option><option value="tablet">{t('unitTablet', lang)}</option></> : <option value="piece">{t('unitPiece', lang)}</option>}
            </select>
          </Field>
        </div>
        <Field label={t('batch', lang)}><input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} className={inputCls} placeholder="AB12" /></Field>
        <Field label={t('expiry', lang)}>
          <input type="month" required value={expiry} onChange={(e) => setExpiry(e.target.value)} className={inputCls} />
          {expiryProblem(expiry) === 'expired' && <span role="alert" className="mt-1 block text-sm font-semibold text-danger">{lang === 'hi' ? 'यह माल एक्सपायर हो चुका है, इसे स्टॉक में नहीं जोड़ सकते।' : 'This stock has expired and cannot be added.'}</span>}
          {expiryProblem(expiry) === 'soon' && <span className="mt-1 block text-sm font-semibold text-saffron">{lang === 'hi' ? 'ध्यान दें: एक्सपायरी में 3 महीने से कम बचे हैं।' : 'Note: less than 3 months to expiry.'}</span>}
        </Field>
        <Field label={`${t('mrp', lang)} (₹)`}><input type="number" min={0} step="0.01" value={mrp || ''} onChange={(e) => setMrp(Number(e.target.value))} className={inputCls} /></Field>
        <Field label={t('supplier', lang)}>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={inputCls}>
            <option value="">{t('none', lang)}</option>
            {s.suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            <option value="__new">+ {lang === 'hi' ? 'नया सप्लायर' : 'New supplier'}</option>
          </select>
        </Field>
        {supplierId === '__new' && <Field label={t('supplier', lang)}><input value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} className={inputCls} /></Field>}
      </div>
      <div className="flex gap-2">
        <button disabled={expiryProblem(expiry) === 'expired' || qty <= 0 || mrp <= 0} className="flex-1 rounded-xl bg-green py-3 font-semibold text-green-ink disabled:opacity-50">{t('save', lang)}</button>
        <button type="button" onClick={closeForm} className="rounded-xl border border-line px-4">{t('cancel', lang)}</button>
      </div>
    </form>
  );
}

