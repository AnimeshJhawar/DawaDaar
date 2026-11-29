import { Share2 } from 'lucide-react';
import type { AppState, Bill, Medicine } from '../../domain/types';
import { t } from '../../i18n/strings';
import { money, startOfDay } from '../format';
import { PersonIcon } from '../Person';

/** Today's saved bills, newest first: who, when, what, how much, how paid, and a WhatsApp share. */
export function TodayBills({ s }: { s: AppState }) {
  const lang = s.lang;
  const L = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const med = (id: string) => s.meds.find((m) => m.id === id)!;
  const today = s.bills.filter((b) => b.at >= startOfDay()).slice().reverse();
  return (
    <section>
      <h2 className="mb-2 text-lg font-bold">{t('todayBills', lang)}</h2>
      {today.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
      <ul className="space-y-2">
        {today.slice(0, 15).map((b) => {
          const who = s.customers.find((c) => c.id === b.customerId)?.name;
          const names = [...new Set(b.lines.map((l) => l.medicineId))].map((id) => (lang === 'hi' ? med(id).nameHi : med(id).name));
          return (
            <li key={b.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card px-3 py-2">
              <PersonIcon size={36} tone={who ? 'bg-green/10 text-green' : 'bg-line text-muted'} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{who ?? L('बिना नाम का ग्राहक', 'Walk-in customer')}</span>
                <span className="block truncate text-xs text-muted">
                  {L('बिल नं.', 'Bill no.')} {s.bills.indexOf(b) + 1}, {new Date(b.at).toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' })}, {names.join(', ')}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-bold">{money(b.total)}</span>
                <span className="mt-0.5 inline-block rounded-full bg-green/10 px-2 text-xs font-semibold text-green">{b.payment === 'cash' ? t('cash', lang) : b.payment === 'upi' ? 'UPI' : t('udhaar', lang)}</span>
              </span>
              <a href={shareLink(b, s.shopName, med)} target="_blank" rel="noreferrer" aria-label={t('share', lang)} title={t('share', lang)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line text-green"><Share2 size={18} /></a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function shareLink(b: Bill, shop: string, med: (id: string) => Medicine): string {
  const lines = b.lines.map((l) => { const m = med(l.medicineId); return `${m.name}: ${money(l.amount)}`; });
  const text = `${shop}\n${new Date(b.at).toLocaleString('en-IN')}\n${lines.join('\n')}\nTotal: ${money(b.total)} (${b.payment})`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
