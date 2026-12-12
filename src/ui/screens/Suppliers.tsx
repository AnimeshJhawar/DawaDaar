import { Phone, Plus, Truck } from 'lucide-react';
import { useState } from 'react';
import { supplierBalance, supplierSummary } from '../../domain/suppliers';
import { t } from '../../i18n/strings';
import { addSupplier, addSupplierEntry, useAppState } from '../../store/store';
import { qtyLabel } from '../../voice/say';
import { money } from '../format';
import { inputCls } from '../forms/Field';
import { phoneText } from '../Person';
import { SpotItem } from '../Spot';
import { canDo } from '../../domain/roles';
import { useRole } from '../owner';

const SHOWN = 6;

/** Each supplier: what the shop owes, the bills and payments, what they sent, and the orders placed with them. */
export default function Suppliers() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const canPay = canDo(useRole(), 'supplier.pay');
  const hi = lang === 'hi';
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [newName, setNewName] = useState('');
  const entries = s.supplierLedger ?? [];
  const rows = s.suppliers.map((sp) => ({ sp, owed: supplierBalance(sp.id, entries) })).sort((a, b) => b.owed - a.owed);
  const total = rows.reduce((n, r) => n + Math.max(0, r.owed), 0);
  const date = (at: number) => new Date(at).toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' });
  const med = (id: string) => s.meds.find((m) => m.id === id);
  const STATUS = { open: hi ? 'लिस्ट में' : 'On the list', sent: hi ? 'भेजा' : 'Sent', received: hi ? 'आ गया' : 'Received' };

  function entry(supplierId: string, sign: 1 | -1) {
    const n = Number(amount);
    if (!(n > 0)) return;
    addSupplierEntry(supplierId, sign * n);
    setAmount('');
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-card p-4">
        <p className="text-sm text-muted">{hi ? 'सप्लायरों को देना है' : 'Owed to suppliers'}</p>
        <p className="text-3xl font-bold">{money(total)}</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (newName.trim()) { addSupplier(newName); setNewName(''); } }} className="flex flex-wrap gap-2 sm:flex-nowrap">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={hi ? 'नया सप्लायर' : 'New supplier'} aria-label={hi ? 'नया सप्लायर' : 'New supplier'} className={inputCls} />
        <button aria-label={hi ? 'सप्लायर जोड़ें' : 'Add supplier'} title={hi ? 'सप्लायर जोड़ें' : 'Add supplier'} className="flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-line bg-card px-4 font-semibold text-ink sm:w-auto"><Plus size={18} />{hi ? 'जोड़ें' : 'Add'}</button>
      </form>
      <ul className="space-y-2">
        {rows.map(({ sp, owed }) => {
          const isOpen = open === sp.id;
          const x = isOpen ? supplierSummary(s, sp.id) : null;
          return (
            <SpotItem key={sp.id} kind="supplier" id={sp.id} lang={lang} className="rounded-xl border border-line bg-card">
              <button onClick={() => { setOpen(isOpen ? null : sp.id); setAmount(''); }} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-3 py-3 text-left">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-bg text-muted"><Truck size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{sp.name}</span>
                  <span className="flex items-center gap-1 text-sm text-muted">{sp.phone ? <><Phone size={13} />{phoneText(sp.phone)}</> : (hi ? 'नंबर नहीं है' : 'No number')}</span>
                </span>
                <span className="text-right">
                  <span className={`block font-bold ${owed > 0 ? 'text-danger' : 'text-muted'}`}>{money(owed)}</span>
                  <span className="text-xs text-muted">{owed > 0 ? (hi ? 'देना है' : 'to pay') : owed < 0 ? (hi ? 'ज़्यादा दिए' : 'paid ahead') : (hi ? 'बराबर' : 'settled')}</span>
                </span>
              </button>
              {x && (
                <div className="space-y-4 border-t border-line px-3 py-3">
                  <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line text-center">
                    {[[hi ? 'कुल बिल' : 'Bills', x.billed, 'text-ink'], [hi ? 'दिए' : 'Paid', x.paid, 'text-green'], [hi ? 'बाकी' : 'Owed', x.owed, x.owed > 0 ? 'text-danger' : 'text-ink']].map(([label, n, cls]) => (
                      <div key={label as string} className="bg-card px-2 py-2"><p className="text-xs text-muted">{label}</p><p className={`font-bold ${cls}`}>{money(n as number)}</p></div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input type="number" min={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`${t('amount', lang)} (₹)`} aria-label={t('amount', lang)} className={`${inputCls} max-w-40`} />
                    <button onClick={() => entry(sp.id, 1)} className="rounded-xl border border-danger px-3 font-semibold text-danger">{hi ? 'बिल आया' : 'Bill came'}</button>
                    <button onClick={() => entry(sp.id, -1)} disabled={!canPay} title={canPay ? undefined : t('ownerOnly', lang)} className="rounded-xl bg-green px-3 font-semibold text-green-ink disabled:opacity-40">{hi ? 'पैसे दिए' : 'Paid them'}{canPay ? '' : ` · ${t('ownerOnly', lang)}`}</button>
                  </div>
                  <section>
                    <h3 className="mb-1 text-sm font-bold">{hi ? 'हिसाब' : 'Account'}</h3>
                    <ul className="space-y-1 text-sm">
                      {x.entries.slice(0, SHOWN).map((e) => (
                        <li key={e.id} className="flex justify-between gap-2">
                          <span className="text-muted">{date(e.at)} · {e.amount >= 0 ? (hi ? 'बिल' : 'Bill') : (hi ? 'दिए' : 'Paid')}</span>
                          <span className={e.amount >= 0 ? 'text-danger' : 'text-green'}>{money(Math.abs(e.amount))}</span>
                        </li>
                      ))}
                      {x.entries.length === 0 && <li className="text-muted">{t('nothingYet', lang)}</li>}
                    </ul>
                  </section>
                  <section>
                    <h3 className="mb-1 text-sm font-bold">{hi ? 'क्या माल आया' : 'What they sent'}</h3>
                    <ul className="space-y-1 text-sm">
                      {x.sent.slice(0, SHOWN).map((b) => { const m = med(b.medicineId); return (
                        <li key={b.id} className="flex justify-between gap-2">
                          <span className="min-w-0 truncate">{m ? (hi ? m.nameHi : m.name) : b.medicineId}{b.batchNo ? <span className="text-muted"> · {b.batchNo}</span> : null}</span>
                          <span className="shrink-0 text-muted">{m ? qtyLabel(m, b.qty) : b.qty} · {date(b.receivedAt)}</span>
                        </li>
                      ); })}
                      {x.sent.length > SHOWN && <li className="text-muted">{hi ? `और ${x.sent.length - SHOWN}` : `${x.sent.length - SHOWN} more`}</li>}
                      {x.sent.length === 0 && <li className="text-muted">{t('nothingYet', lang)}</li>}
                    </ul>
                  </section>
                  <section>
                    <h3 className="mb-1 text-sm font-bold">{hi ? 'ऑर्डर' : 'Orders'}</h3>
                    <ul className="space-y-1 text-sm">
                      {x.orders.slice(0, SHOWN).map((o) => { const m = med(o.medicineId); return (
                        <li key={o.id} className="flex justify-between gap-2">
                          <span className="min-w-0 truncate">{m ? (hi ? m.nameHi : m.name) : o.medicineId} <span className="text-muted">· {o.qty}</span></span>
                          <span className="shrink-0 text-muted">{STATUS[o.status]} · {date(o.at)}</span>
                        </li>
                      ); })}
                      {x.orders.length === 0 && <li className="text-muted">{t('nothingYet', lang)}</li>}
                    </ul>
                  </section>
                </div>
              )}
            </SpotItem>
          );
        })}
      </ul>
    </div>
  );
}
