import { Mic, Minus, Plus, Trash2 } from 'lucide-react';
import { stockOf } from '../../domain/inventory';
import type { AppState, Lang, Medicine } from '../../domain/types';
import { t } from '../../i18n/strings';
import { priceOpenBill, setBillFor, setBillQty, type PricedLine } from '../../store/store';
import { qtyLabel } from '../../voice/conversation';
import { money } from '../format';
import { PersonIcon, phoneText } from '../Person';
import { JustNow, useSpot } from '../Spot';
import { Select } from '../Select';
import { tap } from '../ui';

const lFor = (lang: Lang) => (hi: string, en: string) => (lang === 'hi' ? hi : en);
/** One strip for strip medicines, one piece otherwise, in base units. */
const step = (m: Medicine) => (m.unit === 'strip' ? m.packSize : 1);
export const unitWord = (m: Medicine, lang: Lang) => {
  const L = lFor(lang);
  return m.unit === 'strip' ? L('पत्ता', 'strip') : m.unit === 'bottle' ? L('बोतल', 'bottle') : L('ट्यूब', 'tube');
};
const btn = 'grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line disabled:opacity-40';

/** The open bill as an invoice: shop and bill number, who it is for, the lines, the totals and payment. */
export function Invoice({ s }: { s: AppState }) {
  const lang = s.lang;
  const L = lFor(lang);
  const priced = priceOpenBill(s);
  const items = priced.lines.length;
  const known = s.billFor ? s.customers.find((c) => c.name === s.billFor) : undefined;
  const date = new Date().toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <section aria-label={t('openBill', lang)} className="@container overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-green px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-xl font-bold text-green">{s.shopName}</p>
          <p className="text-sm text-muted">{L('बिल', 'Bill')}</p>
        </div>
        <div className="text-right text-sm">
          <p className="font-semibold">{L('बिल नं.', 'Bill no.')} {s.bills.length + 1}</p>
          <p className="text-muted">{date}</p>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <PersonIcon size={40} tone={s.billFor ? 'bg-green/10 text-green' : 'bg-line text-muted'} />
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-xs font-semibold text-muted">{L('ग्राहक', 'Bill to')}</p>
          <p className={`truncate font-bold ${s.billFor ? '' : 'text-muted'}`}>{s.billFor ?? L('नाम नहीं जोड़ा', 'No name added')}</p>
          {known?.phone && <p className="whitespace-nowrap text-sm text-muted">{phoneText(known.phone)}</p>}
          {s.billFor && !known && <p className="text-sm text-muted">{L('नया ग्राहक', 'New customer')}</p>}
        </div>
        <Select value={s.billFor ?? ''} onChange={(v) => setBillFor(v || null)} label={L('ग्राहक चुनें', 'Pick customer')} className="w-full text-sm @md:w-56"
          placeholder={L('ग्राहक का नाम जोड़ें', 'Add customer name')}
          onAdd={{ prompt: L('नाम लिखें या खोजें', 'Type or search a name'), label: (n) => L(`"${n}" जोड़ें`, `Add "${n}"`), add: (n) => setBillFor(n) }}
          options={[{ value: '', label: L('बिना नाम', 'No name') }, ...(s.billFor && !known ? [{ value: s.billFor, label: s.billFor }] : []), ...s.customers.map((c) => ({ value: c.name, label: c.name }))]} />
      </div>

      <div role="table" aria-label={t('openBill', lang)}>
        <div role="row" className="hidden grid-cols-[1.75rem_minmax(0,1fr)_10.5rem_5.5rem_6rem_2.75rem] gap-x-2 bg-bg px-4 py-2 text-xs font-semibold text-muted @xl:grid">
          <span role="columnheader">#</span>
          <span role="columnheader">{L('दवा', 'Medicine')}</span>
          <span role="columnheader" className="text-center">{L('मात्रा', 'Qty')}</span>
          <span role="columnheader" className="text-right">{L('दर (MRP)', 'Rate (MRP)')}</span>
          <span role="columnheader" className="text-right">{L('रकम', 'Amount')}</span>
          <span role="columnheader" className="sr-only">{t('remove', lang)}</span>
        </div>
        {items === 0 ? (
          <div className="px-4 py-10 text-center">
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-saffron text-saffron-ink"><Mic size={22} aria-hidden /></span>
            <p className="text-lg font-semibold text-voice">{L('बोलिए: "दो पत्ते डोलो, एक क्रोसिन"', 'Say: "two strips Dolo, one Crocin"')}</p>
            <p className="mt-1 text-muted">{L('या दवा खोजकर उसे छुइए।', 'Or search for a medicine and tap it.')}</p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {priced.lines.map((p, i) => <Row key={p.medicineId} n={i + 1} line={p} s={s} />)}
          </div>
        )}
      </div>

      {items > 0 && (
        <footer className="border-t-2 border-line px-4 py-3">
          <dl className="ml-auto max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted">{L('उप-योग', 'Subtotal')}</dt><dd>{money(priced.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{L('आइटम', 'Items')}</dt><dd>{items}</dd></div>
            <div className="flex items-baseline justify-between border-t border-line pt-2"><dt className="text-lg font-bold">{t('total', lang)}</dt><dd className="text-3xl font-bold text-green">{money(priced.total)}</dd></div>
          </dl>
          <p className="mt-1 text-right text-xs text-muted">{L('सभी दाम MRP पर, टैक्स सहित', 'All prices at MRP, taxes included')}</p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button onClick={() => tap({ type: 'bill.pay', payment: 'cash', customerName: null })} className="min-h-12 rounded-xl bg-green font-semibold text-green-ink">{t('cash', lang)}</button>
            <button onClick={() => tap({ type: 'bill.pay', payment: 'upi', customerName: null })} className="min-h-12 rounded-xl bg-green font-semibold text-green-ink">{t('upi', lang)}</button>
            <button onClick={() => tap({ type: 'bill.pay', payment: 'udhaar', customerName: null })} className="min-h-12 rounded-xl border-2 border-green font-semibold text-green">{t('udhaar', lang)}</button>
          </div>
          <button onClick={() => tap({ type: 'bill.cancel' })} className="mt-2 min-h-11 w-full rounded-xl text-sm text-danger underline">{t('cancelBill', lang)}</button>
        </footer>
      )}
    </section>
  );
}

/** One bill line. Stacked on a narrow card, a table row on a wide one. */
function Row({ n, line, s }: { n: number; line: PricedLine; s: AppState }) {
  const lang = s.lang;
  const m = s.meds.find((x) => x.id === line.medicineId)!;
  const spot = useSpot<HTMLDivElement>('bill', m.id);
  // Rate is the MRP of the batch the line is priced from first (earliest expiry).
  const rate = s.batches.find((b) => b.id === line.parts[0]?.batchId)?.mrp ?? m.mrp;
  const atMax = line.qty >= stockOf(m.id, s.batches);
  return (
    <div ref={spot.ref} role="row" className={`grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-4 py-3 @xl:grid-cols-[1.75rem_minmax(0,1fr)_10.5rem_5.5rem_6rem_2.75rem] ${spot.cls}`}>
      <span role="cell" className="col-start-1 row-start-1 self-start pt-0.5 text-sm text-muted @xl:self-center @xl:pt-0">{n}</span>
      <span role="cell" className="col-start-2 row-start-1 min-w-0">
        <span className="flex flex-wrap items-center gap-2"><span className="truncate font-semibold">{lang === 'hi' ? m.nameHi : m.name}</span>{spot.on && <JustNow lang={lang} />}</span>
        <span className="block truncate text-xs text-muted">{m.salt}</span>
      </span>
      <span role="cell" className="col-start-2 row-start-2 text-sm text-muted @xl:col-start-4 @xl:row-start-1 @xl:text-right @xl:text-ink">
        {money(rate)}<span className="text-xs text-muted"> / {unitWord(m, lang)}</span>
      </span>
      <span role="cell" className="col-start-2 row-start-3 flex items-center gap-1 @xl:col-start-3 @xl:row-start-1 @xl:justify-center">
        <button aria-label={t('less', lang)} title={t('less', lang)} onClick={() => setBillQty(m.id, line.qty - step(m))} className={btn}><Minus size={18} /></button>
        <span className="w-20 text-center text-sm font-semibold leading-tight">{qtyLabel(m, line.qty)}</span>
        <button aria-label={t('more_', lang)} title={t('more_', lang)} disabled={atMax} onClick={() => setBillQty(m.id, line.qty + step(m))} className={btn}><Plus size={18} /></button>
      </span>
      <span role="cell" className="col-start-3 row-start-3 text-right font-bold @xl:col-start-5 @xl:row-start-1">{money(line.amount)}</span>
      <span role="cell" className="col-start-3 row-start-1 justify-self-end @xl:col-start-6">
        <button aria-label={t('remove', lang)} title={t('remove', lang)} onClick={() => tap({ type: 'bill.remove', medicine: m })} className={`${btn} text-danger`}><Trash2 size={18} /></button>
      </span>
    </div>
  );
}
