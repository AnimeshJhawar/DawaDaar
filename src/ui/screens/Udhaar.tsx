import { MessageCircle, Phone, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { balance } from '../../domain/ledger';
import { t } from '../../i18n/strings';
import { addCustomer, addLedger, useAppState } from '../../store/store';
import { money } from '../format';
import { reminderLink } from '../../voice/say';
import { inputCls } from '../forms/Field';
import { PersonIcon, phoneText } from '../Person';
import { SpotItem } from '../Spot';

export default function Udhaar() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const hi = lang === 'hi';
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const rows = s.customers.map((c) => ({ c, bal: balance(c.id, s.ledger) })).sort((a, b) => b.bal - a.bal);
  const total = rows.reduce((n, r) => n + Math.max(0, r.bal), 0);

  function entry(customerId: string, sign: 1 | -1) {
    const n = Number(amount);
    if (!(n > 0)) return;
    addLedger(customerId, sign * n, null);
    setAmount('');
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-card p-4">
        <p className="text-sm text-muted">{t('outstanding', lang)}</p>
        <p className="text-3xl font-bold">{money(total)}</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (newName.trim()) { addCustomer(newName, newPhone); setNewName(''); setNewPhone(''); } }} className="flex flex-wrap gap-2 sm:flex-nowrap">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('addCustomer', lang)} aria-label={t('addCustomer', lang)} className={inputCls} />
        <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} inputMode="tel" placeholder={hi ? 'मोबाइल नंबर (ज़रूरी नहीं)' : 'Mobile number (optional)'} aria-label={hi ? 'मोबाइल नंबर' : 'Mobile number'} className={`${inputCls} sm:max-w-56`} />
        <button className="flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-line bg-card px-4 font-semibold text-ink sm:w-auto"><UserPlus size={18} />{t('addCustomerBtn', lang)}</button>
      </form>
      <ul className="space-y-2">
        {rows.map(({ c, bal }) => {
          const isOpen = open === c.id;
          const entries = s.ledger.filter((e) => e.customerId === c.id).sort((a, b) => b.at - a.at);
          // With a number, the reminder opens that customer's own WhatsApp chat.
          const remind = reminderLink(c, bal, s.shopName);
          return (
            <SpotItem key={c.id} kind="customer" id={c.id} lang={lang} className="rounded-xl border border-line bg-card">
              <button onClick={() => { setOpen(isOpen ? null : c.id); setAmount(''); }} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-3 py-3 text-left">
                <PersonIcon />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{c.name}</span>
                  <span className="flex items-center gap-1 text-sm text-muted">{c.phone ? <><Phone size={13} />{phoneText(c.phone)}</> : (hi ? 'नंबर नहीं है' : 'No number')}</span>
                </span>
                <span className={`font-bold ${bal > 0 ? 'text-danger' : 'text-muted'}`}>{money(bal)}</span>
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-line px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    <input type="number" min={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`${t('amount', lang)} (₹)`} className={`${inputCls} max-w-40`} />
                    <button onClick={() => entry(c.id, 1)} className="rounded-xl border border-danger px-3 font-semibold text-danger">{t('give', lang)}</button>
                    <button onClick={() => entry(c.id, -1)} className="rounded-xl bg-green px-3 font-semibold text-green-ink">{t('paid', lang)}</button>
                    {bal > 0 && <a href={remind} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-xl border border-line px-3 py-2 font-semibold text-ink"><MessageCircle size={16} />{t('remind', lang)}</a>}
                  </div>
                  <ul className="space-y-1 text-sm">
                    {entries.map((e) => (
                      <li key={e.id} className="flex justify-between">
                        <span className="text-muted">{new Date(e.at).toLocaleDateString(hi ? 'hi-IN' : 'en-IN')} · {e.amount >= 0 ? t('give', lang) : t('paid', lang)}</span>
                        <span className={e.amount >= 0 ? 'text-danger' : 'text-green'}>{money(Math.abs(e.amount))}</span>
                      </li>
                    ))}
                    {entries.length === 0 && <li className="text-muted">{t('nothingYet', lang)}</li>}
                  </ul>
                </div>
              )}
            </SpotItem>
          );
        })}
      </ul>
    </div>
  );
}
