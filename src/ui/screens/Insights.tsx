// Reports as a small dashboard (founder, 29 Nov: "not looking like a CRM"): the week in numbers, how people paid,
// what sold, what patients asked for and did not get, and who the regular customers are.
import { ClipboardPlus, Mic } from 'lucide-react';
import { balance } from '../../domain/ledger';
import { mostMissed, salesByDay, topSellers } from '../../domain/insights';
import { t } from '../../i18n/strings';
import { useAppState } from '../../store/store';
import { money } from '../format';
import { PersonIcon, phoneText } from '../Person';
import { tap } from '../ui';

const DAY = 86_400_000;

export default function Insights() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const hi = lang === 'hi';
  const L = (h: string, e: string) => (hi ? h : e);
  const days = salesByDay(s.bills);
  const max = Math.max(1, ...days.map((d) => d.total));
  const weekTotal = days.reduce((n, d) => n + d.total, 0);
  const since = Date.now() - 7 * DAY;
  const week = s.bills.filter((b) => b.at >= since);
  const avg = week.length ? weekTotal / week.length : 0;
  const byVoice = week.filter((b) => b.byVoice).length;
  const missedWeek = s.demand.filter((d) => d.at >= since).length;
  const due = s.customers.reduce((n, c) => n + Math.max(0, balance(c.id, s.ledger)), 0);
  const top = topSellers(s.bills, s.meds);
  const topMax = Math.max(1, ...top.map((x) => x.amount));
  const missed = mostMissed(s.demand, s.meds);
  const onOrder = new Set(s.orders.filter((o) => o.status !== 'received').map((o) => o.medicineId));
  const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { weekday: 'short' });
  const mix = (['cash', 'upi', 'udhaar'] as const).map((p) => ({ p, amount: week.filter((b) => b.payment === p).reduce((n, b) => n + b.total, 0) }));
  const mixTotal = Math.max(1, mix.reduce((n, x) => n + x.amount, 0));
  const PAY = { cash: [L('नकद', 'Cash'), 'bg-green'], upi: ['UPI', 'bg-blue'], udhaar: [L('उधार', 'Credit'), 'bg-amber'] } as const;
  const people = s.customers.map((c) => {
    const bills = week.filter((b) => b.customerId === c.id);
    return { c, visits: bills.length, spent: bills.reduce((n, b) => n + b.total, 0), due: Math.max(0, balance(c.id, s.ledger)) };
  }).sort((a, b) => b.spent - a.spent);

  const kpis: [string, string, string?][] = [
    [L('7 दिन की सेल', 'Sales, 7 days'), money(weekTotal)],
    [L('बिल', 'Bills'), String(week.length), L(`औसत ${money(Math.round(avg))}`, `Average ${money(Math.round(avg))}`)],
    [L('बोलकर बने', 'Made by voice'), `${week.length ? Math.round((byVoice / week.length) * 100) : 0}%`, L(`${byVoice} बिल`, `${byVoice} bills`)],
    [L('छूटी बिक्री', 'Missed sales'), String(missedWeek), L('7 दिन में', 'in 7 days')],
    [L('उधार बाकी', 'Credit due'), money(due), L(`${people.filter((x) => x.due > 0).length} ग्राहक`, `${people.filter((x) => x.due > 0).length} customers`)],
  ];

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {kpis.map(([label, value, sub]) => (
          <div key={label} className="rounded-2xl border border-line bg-card p-3">
            <p className="text-sm text-muted">{label}</p>
            <p className="text-2xl font-bold leading-tight">{value}</p>
            {sub && <p className="text-xs text-muted">{sub}</p>}
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-line bg-card p-4 lg:col-span-2">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-bold">{t('sales7', lang)}</h2>
            <span className="font-bold">{money(weekTotal)}</span>
          </div>
          <div className="flex h-44 items-end gap-2" role="img" aria-label={days.map((d) => `${dayLabel(d.date)} ${money(d.total)}`).join(', ')}>
            {days.map((d) => (
              <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] text-muted">{d.total ? money(Math.round(d.total)) : ''}</span>
                <div className="w-full rounded-t-md bg-green" style={{ height: `${(d.total / max) * 100}%`, minHeight: d.total ? 4 : 0 }} />
                <span className="text-xs text-muted">{dayLabel(d.date)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="mb-3 text-lg font-bold">{L('पैसे कैसे आए', 'How people paid')}</h2>
          <div className="flex h-3 overflow-hidden rounded-full bg-line" role="img" aria-label={mix.map((x) => `${PAY[x.p][0]} ${money(x.amount)}`).join(', ')}>
            {mix.map((x) => <span key={x.p} className={PAY[x.p][1]} style={{ width: `${(x.amount / mixTotal) * 100}%` }} />)}
          </div>
          <ul className="mt-3 space-y-2">
            {mix.map((x) => (
              <li key={x.p} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${PAY[x.p][1]}`} />{PAY[x.p][0]}</span>
                <span className="font-semibold">{money(x.amount)} <span className="text-sm font-normal text-muted">{Math.round((x.amount / mixTotal) * 100)}%</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-1.5 text-sm text-muted"><Mic size={14} className="text-saffron" />{L(`${byVoice} बिल बोलकर बने`, `${byVoice} bills made by voice`)}</p>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="mb-3 text-lg font-bold">{t('topSellers', lang)}</h2>
          {top.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
          <ul className="space-y-2.5">
            {top.map((x) => (
              <li key={x.medicine.id}>
                <span className="flex justify-between text-sm"><span className="font-semibold">{hi ? x.medicine.nameHi : x.medicine.name}</span><span>{money(x.amount)}</span></span>
                <span className="mt-1 block h-2 rounded-full bg-line"><span className="block h-2 rounded-full bg-green" style={{ width: `${(x.amount / topMax) * 100}%` }} /></span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="text-lg font-bold">{t('mostMissed', lang)}</h2>
          <p className="mb-3 text-sm text-muted">{L('मरीज़ ने माँगी, दुकान में नहीं थी।', 'Patients asked, the shop did not have it.')}</p>
          {missed.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
          <ul className="space-y-2">
            {missed.map((x) => (
              <li key={x.medicine.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0"><span className="block font-semibold">{hi ? x.medicine.nameHi : x.medicine.name}</span><span className="text-sm text-danger">{L(`${x.count} बार माँगी`, `asked ${x.count} times`)}</span></span>
                {onOrder.has(x.medicine.id)
                  ? <span className="shrink-0 rounded-lg bg-green/10 px-2 py-1 text-xs font-semibold text-green">{L('ऑर्डर में है', 'On order')}</span>
                  : <button onClick={() => tap({ type: 'order.add', medicine: x.medicine, qty: null })} className="flex shrink-0 items-center gap-1 rounded-lg border border-green px-2 py-1 text-sm font-semibold text-green"><ClipboardPlus size={14} />{L('ऑर्डर करें', 'Order')}</button>}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="mb-3 text-lg font-bold">{L('ग्राहक', 'Customers')}</h2>
          <ul className="space-y-2.5">
            {people.map((x) => (
              <li key={x.c.id} className="flex items-center gap-3">
                <PersonIcon size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{x.c.name}</span>
                  <span className="block text-xs text-muted">{phoneText(x.c.phone) || L('नंबर नहीं है', 'No number')}{x.visits ? L(`, 7 दिन में ${x.visits} बार`, `, ${x.visits} visits in 7 days`) : ''}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-semibold">{money(x.spent)}</span>
                  {x.due > 0 && <span className="block text-xs font-semibold text-danger">{L(`${money(x.due)} बाकी`, `${money(x.due)} due`)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
