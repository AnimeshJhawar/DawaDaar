import { useEffect, useState } from 'react';
import type { Product } from '../../domain/catalogue';
import type { Unit } from '../../domain/types';
import { t } from '../../i18n/strings';
import { addMedicine, useAppState } from '../../store/store';
import { checkName } from '../../voice/catalogueLoader';
import { applyReply, closeForm, openForm } from '../ui';
import { Select } from '../Select';
import { Field, inputCls } from './Field';

/** Adds a new medicine to the shop's list. */
export default function MedicineForm({ prefill }: { prefill: Record<string, string | number> }) {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const [f, setF] = useState({ name: String(prefill.name ?? ''), nameHi: '', salt: '', saltHi: '', unit: 'strip' as Unit, packSize: 10, mrp: 0, reorderLevel: 5, supplierId: '' });
  // Fields the owner typed or chose by hand: the catalogue never overwrites them.
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setF({ ...f, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value });
    setEdited((x) => new Set(x).add(k));
  };
  const choose = (k: keyof typeof f) => (v: string) => { setF({ ...f, [k]: v }); setEdited((x) => new Set(x).add(k)); };
  // The name is checked against the medicine catalogue as it is typed.
  type Check = { status: 'idle' | 'checking' | 'found' | 'brand' | 'unknown' | 'offline'; found?: Product; close: string[] };
  const [check, setCheck] = useState<Check>({ status: 'idle', close: [] });
  const [newOk, setNewOk] = useState(false);
  useEffect(() => {
    const name = f.name.trim();
    setNewOk(false);
    if (name.length < 3) { setCheck({ status: 'idle', close: [] }); return; }
    let live = true;
    setCheck({ status: 'checking', close: [] });
    const timer = setTimeout(async () => {
      const r = await checkName(name).catch(() => null);
      if (!live) return;
      if (!r) setCheck({ status: 'offline', close: [] });
      else if (r.found.length) setCheck({ status: 'found', found: r.found[0], close: [] });
      else if (r.close.length && r.close.every((c) => c.toLowerCase().split(' ')[0] === name.toLowerCase().split(' ')[0])) setCheck({ status: 'brand', close: r.close });
      else setCheck({ status: 'unknown', close: r.close });
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [f.name]);
  // A real medicine fills every field the owner has not edited, so correcting the name updates them too.
  function fill(p: Product) {
    setF((x) => ({
      ...x,
      salt: edited.has('salt') ? x.salt : p.salt,
      unit: edited.has('unit') ? x.unit : p.unit,
      packSize: edited.has('packSize') || p.unit !== 'strip' ? x.packSize : p.packSize,
      mrp: edited.has('mrp') ? x.mrp : p.mrp,
    }));
  }
  const foundLabel = check.status === 'found' ? check.found?.label : undefined;
  useEffect(() => { if (check.status === 'found' && check.found) fill(check.found); }, [foundLabel]);
  // Unknown names need the tick; while the check is still running, Save waits (it takes under a second online).
  const needsYes = check.status === 'unknown' || check.status === 'brand';
  const ok = f.name.trim() && f.salt.trim() && f.mrp > 0 && (f.unit !== 'strip' || f.packSize > 0) && (!needsYes || newOk) && check.status !== 'checking';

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
        <div className="sm:col-span-2 -mt-1 text-sm" aria-live="polite">
          {check.status === 'checking' && <p className="text-muted">{t('catChecking', lang)}</p>}
          {check.status === 'found' && check.found && (
            <p className="rounded-lg bg-green/10 px-3 py-2 text-green">✓ {t('catFound', lang)}: <b>{check.found.label}</b> · {check.found.form} · {check.found.salt}{check.found.unit === 'strip' ? ` · ${check.found.packSize} ${lang === 'hi' ? 'का पत्ता' : 'per strip'}` : ''} · ₹{check.found.mrp}{check.found.maker ? ` · ${check.found.maker}` : ''}</p>
          )}
          {needsYes && (
            <div className="space-y-2 rounded-lg bg-danger/10 px-3 py-2 text-danger">
              <p>{t(check.status === 'brand' ? 'catBrand' : 'catUnknown', lang)}</p>
              {check.close.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {check.status === 'unknown' && <span>{t('catClose', lang)}</span>}
                  {check.close.map((c) => <button key={c} type="button" onClick={() => setF((x) => ({ ...x, name: c }))} className="rounded-full border border-line bg-card px-3 py-1 text-ink">{c}</button>)}
                </div>
              )}
              <label className="flex items-center gap-2 text-ink"><input type="checkbox" checked={newOk} onChange={(e) => setNewOk(e.target.checked)} className="h-5 w-5" />{t('catNewOk', lang)}</label>
            </div>
          )}
          {check.status === 'offline' && <p className="text-muted">{t('catOffline', lang)}</p>}
        </div>
        <Field label={t('nameHi', lang)}><input value={f.nameHi} onChange={set('nameHi')} className={inputCls} placeholder="डोलो 650" /></Field>
        <Field label={t('salt', lang)}><input required value={f.salt} onChange={set('salt')} className={inputCls} placeholder="paracetamol 650mg" /></Field>
        <Field label={t('saltHi', lang)}><input value={f.saltHi} onChange={set('saltHi')} className={inputCls} placeholder="पेरासिटामोल" /></Field>
        <Field label={t('unit', lang)}>
          <Select value={f.unit} onChange={choose('unit')} label={t('unit', lang)}
            options={[{ value: 'strip', label: t('unitStrip', lang) }, { value: 'bottle', label: t('unitBottle', lang) }, { value: 'tube', label: t('unitTube', lang) }]} />
        </Field>
        {f.unit === 'strip' && <Field label={t('packSize', lang)}><input type="number" min={1} value={f.packSize} onChange={set('packSize')} className={inputCls} /></Field>}
        <Field label={`${t('mrp', lang)} (₹)`}><input type="number" min={0} step="0.01" required value={f.mrp || ''} onChange={set('mrp')} className={inputCls} /></Field>
        <Field label={t('reorderLevel', lang)}><input type="number" min={0} value={f.reorderLevel} onChange={set('reorderLevel')} className={inputCls} /></Field>
        <Field label={t('supplier', lang)}>
          <Select value={f.supplierId} onChange={choose('supplierId')} label={t('supplier', lang)}
            options={[{ value: '', label: t('none', lang) }, ...s.suppliers.map((x) => ({ value: x.id, label: x.name }))]} />
        </Field>
      </div>
      <div className="flex gap-2">
        <button disabled={!ok} className="flex-1 rounded-xl bg-green py-3 font-semibold text-green-ink disabled:opacity-50">{t('save', lang)}</button>
        <button type="button" onClick={closeForm} className="rounded-xl border border-line px-4">{t('cancel', lang)}</button>
      </div>
    </form>
  );
}
