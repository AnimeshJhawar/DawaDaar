// Reports as a small dashboard: pick a period, and every card follows it. Sales in numbers and by day (or by hour
// for a single day), how people paid, what sold, what patients asked for and did not get, and the regular customers.
// Credit due is always the current balance, since it is owed now whatever the period.
import { ArrowDown, ArrowUp, CalendarDays, ClipboardPlus, Mic } from 'lucide-react';
import { useState } from 'react';
import { balance } from '../../domain/ledger';
import { changePct, mostMissed, previousRange, salesByDay, salesByHour, topSellers } from '../../domain/insights';
import { missedSummary, wonBack } from '../../domain/missed';
import { billsIn, periodRange, salesSummary, type Period } from '../../domain/periods';
import { t } from '../../i18n/strings';
import { useAppState } from '../../store/store';
import { money } from '../format';
import { PersonIcon, phoneText } from '../Person';
import PeriodTabs from '../reports/PeriodTabs';
import SalesChart, { type Bar } from '../reports/SalesChart';
import { setReportDay, setReportPeriod, tap, useUI } from '../ui';
import DayCalendar from '../reports/DayCalendar';
import DayView from '../reports/DayView';

type Kpi = { label: string; value: string; sub?: string; change?: number | null };

export default function Insights() {
  const s = useAppState((x) => x);
  // Shared with the voice: "पिछले 7 दिन में कितना धंधा हुआ" opens Reports on 7 days.
  const { reportPeriod: period, reportDay: day } = useUI();
  // Reports lands on the month calendar (each day's sales); the button swaps it for the bar chart.
  const [calendar, setCalendar] = useState(true);
  const setPeriod = setReportPeriod;
  const lang = s.lang;
  const hi = lang === 'hi';
  const L = (h: string, e: string) => (hi ? h : e);
  const NAME: Record<Period, string> = { today: L('आज', 'Today'), yesterday: L('कल', 'Yesterday'), week: L('7 दिन', '7 days'), month: L('30 दिन', '30 days') };
  const IN: Record<Period, string> = { today: L('आज', 'today'), yesterday: L('कल', 'yesterday'), week: L('7 दिन में', 'in 7 days'), month: L('30 दिन में', 'in 30 days') };
  const BEFORE: Record<Period, string> = { today: L('कल इस समय तक से', 'vs yesterday by now'), yesterday: L('परसों से', 'vs the day before'), week: L('पिछले 7 दिन से', 'vs the 7 days before'), month: L('पिछले 30 दिन से', 'vs the 30 days before') };

  const now = new Date();
  const range = periodRange(period, now);
  const bills = billsIn(s.bills, range);
  const sum = salesSummary(bills);
  const change = changePct(sum.total, salesSummary(billsIn(s.bills, previousRange(period, now))).total);
  const byVoice = bills.filter((b) => b.byVoice).length;
  const demand = s.demand.filter((d) => d.at >= range.from && d.at <= range.to);
  const top = topSellers(bills, s.meds);
  const topMax = Math.max(1, ...top.map((x) => x.amount));
  const missed = mostMissed(demand, s.meds);
  const missedSum = missedSummary(demand, s.meds);
  const worthOf = (id: string) => missedSummary(demand.filter((d) => d.medicineId === id), s.meds).value;
  const back = wonBack(demand, s);
  // Kept low-key: how often a same-salt medicine was sold in place of the one asked for.
  const subbed = demand.filter((d) => d.sub?.taken).length;
  const onOrder = new Set(s.orders.filter((o) => o.status !== 'received').map((o) => o.medicineId));
  const mix = (['cash', 'upi', 'udhaar'] as const).map((p) => ({ p, amount: bills.filter((b) => b.payment === p).reduce((n, b) => n + b.total, 0) }));
  const mixTotal = Math.max(1, mix.reduce((n, x) => n + x.amount, 0));
  const PAY = { cash: [L('नकद', 'Cash'), 'bg-green'], upi: ['UPI', 'bg-blue'], udhaar: [L('उधार', 'Credit'), 'bg-amber'] } as const;
  const people = s.customers.map((c) => {
    const own = bills.filter((b) => b.customerId === c.id);
    return { c, visits: own.length, spent: own.reduce((n, b) => n + b.total, 0), due: Math.max(0, balance(c.id, s.ledger)) };
  }).sort((a, b) => b.spent - a.spent || b.due - a.due);
  const due = people.reduce((n, x) => n + x.due, 0);

  // One bar per hour for a single day (shop hours, widened to any hour that had a sale), else one per day.
  const single = period === 'today' || period === 'yesterday';
  const dayPart = (h: number) => (h < 4 || h >= 20 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : 'शाम');
  const hourName = (h: number) => (hi ? `${dayPart(h)} ${h % 12 || 12}` : `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`);
  const dateOf = (iso: string) => new Date(`${iso}T00:00:00`);
  const locale = hi ? 'hi-IN' : 'en-IN';
  let bars: Bar[];
  if (single) {
    const hours = salesByHour(bills);
    const sold = hours.filter((h) => h.count).map((h) => h.hour);
    const first = Math.min(9, ...sold), last = Math.max(20, ...sold);
    bars = hours.slice(first, last + 1).map((h) => ({ key: String(h.hour), label: hourName(h.hour), total: h.total, tick: h.hour % 3 === 0 }));
  } else {
    const days = salesByDay(bills, now, period === 'week' ? 7 : 30);
    bars = days.map((d, i) => ({
      key: d.date,
      label: dateOf(d.date).toLocaleDateString(locale, period === 'week' ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
      total: d.total,
      tick: period === 'week' || (days.length - 1 - i) % 5 === 0,
    }));
  }
  const peak = bars.reduce<Bar | null>((m, b) => (b.total > (m?.total ?? 0) ? b : m), null);

  const kpis: Kpi[] = [
    { label: L(`${NAME[period]} की सेल`, `Sales, ${NAME[period].toLowerCase()}`), value: money(sum.total), change },
    { label: L('बिल', 'Bills'), value: String(sum.count), sub: L(`औसत ${money(sum.average)}`, `Average ${money(sum.average)}`) },
    { label: L('बोलकर बने', 'Made by voice'), value: `${sum.count ? Math.round((byVoice / sum.count) * 100) : 0}%`, sub: L(`${byVoice} बिल`, `${byVoice} bills`) },
    { label: L('छूटी बिक्री', 'Missed sales'), value: money(missedSum.value), sub: L(`${missedSum.count} बार, ${IN[period]}`, `${missedSum.count} asked, ${IN[period]}`) },
    { label: L('उधार बाकी', 'Credit due'), value: money(due), sub: L(`अभी, ${people.filter((x) => x.due > 0).length} ग्राहक`, `Now, ${people.filter((x) => x.due > 0).length} customers`) },
  ];

  const top_ = (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1"><PeriodTabs value={day ? null : period} onChange={setPeriod} label={(p) => NAME[p]} /></div>
      <button type="button" onClick={() => setCalendar(!calendar)} aria-pressed={calendar || !!day} aria-label={L('एक दिन देखें', 'See one day')} title={L('एक दिन देखें', 'See one day')}
        className={`flex shrink-0 items-center gap-1.5 rounded-2xl border border-line px-3 text-sm font-semibold ${calendar || day ? 'bg-green text-green-ink' : 'bg-card text-ink'}`}>
        <CalendarDays size={18} /><span className="hidden sm:inline">{L('दिन चुनें', 'Pick a day')}</span>
      </button>
    </div>
  );
  const pick = (d: string) => setReportDay(d);
  if (day) {
    return (
      <div className="space-y-4">
        {top_}
        {calendar && <DayCalendar key={day.slice(0, 7)} bills={s.bills} selected={day} onPick={pick} hi={hi} />}
        <DayView s={s} day={day} hi={hi} onDay={pick} onClose={() => setReportDay(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {top_}

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-5">
        {kpis.map((k, i) => (
          <div key={k.label} className={`min-w-0 bg-card p-3 ${i === 0 ? 'col-span-2 md:col-span-1' : ''}`}>
            <p className="text-sm text-muted">{k.label}</p>
            <p className="truncate text-2xl font-bold leading-tight">{k.value}</p>
            {k.sub && <p className="text-xs text-muted">{k.sub}</p>}
            {k.change !== undefined && (k.change === null
              ? <p className="text-xs text-muted">{L('तुलना के लिए पहले की सेल नहीं', 'No earlier sales to compare')}</p>
              : <p className="flex flex-wrap items-center gap-x-1 text-xs">
                  <span className={`flex items-center font-semibold ${k.change >= 0 ? 'text-green' : 'text-danger'}`}>
                    {k.change >= 0 ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />}{Math.abs(k.change)}%
                  </span>
                  <span className="text-muted">{BEFORE[period]}</span>
                </p>)}
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        {calendar ? <div className="min-w-0 lg:col-span-2"><DayCalendar bills={s.bills} selected={null} onPick={pick} hi={hi} /></div> : (
        <section className="min-w-0 rounded-2xl border border-line bg-card p-4 lg:col-span-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{single ? L('घंटे के हिसाब से सेल', 'Sales by hour') : L('दिन के हिसाब से सेल', 'Sales by day')}</h2>
            <span className="font-bold">{money(sum.total)}</span>
          </div>
          <p className="mb-3 text-sm text-muted">
            {peak
              ? L(`${single ? 'सबसे ज़्यादा सेल' : 'सबसे अच्छा दिन'}: ${peak.label}, ${money(peak.total)}`, `${single ? 'Busiest hour' : 'Best day'}: ${peak.label}, ${money(peak.total)}`)
              : t('nothingYet', lang)}
          </p>
          <SalesChart bars={bars} values={period === 'week'} />
        </section>
        )}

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
                <span className="flex justify-between gap-2 text-sm"><span className="truncate font-semibold">{hi ? x.medicine.nameHi : x.medicine.name}</span><span className="shrink-0">{money(x.amount)}</span></span>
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
                <span className="min-w-0"><span className="block font-semibold">{hi ? x.medicine.nameHi : x.medicine.name}</span><span className="text-sm text-muted">{L(`${x.count} बार माँगी, ${money(worthOf(x.medicine.id))}`, `${x.count === 1 ? 'asked once' : `asked ${x.count} times`}, ${money(worthOf(x.medicine.id))}`)}</span></span>
                {demand.every((d) => d.medicineId !== x.medicine.id || back.ids.has(d.id))
                  ? <span className="shrink-0 rounded-lg bg-green/10 px-2 py-1 text-xs font-semibold text-green">{L('वापस बिकी', 'Won back')}</span>
                  : onOrder.has(x.medicine.id)
                  ? <span className="shrink-0 rounded-lg bg-line px-2 py-1 text-xs font-semibold text-ink">{L('ऑर्डर में है', 'On order')}</span>
                  : <button onClick={() => tap({ type: 'order.add', medicine: x.medicine, qty: null })} className="flex shrink-0 items-center gap-1 rounded-lg border border-line px-2 py-1 text-sm font-semibold text-ink"><ClipboardPlus size={14} />{L('ऑर्डर करें', 'Order')}</button>}
              </li>
            ))}
          </ul>
          {back.count > 0 && <p className="mt-3 text-sm font-semibold text-green">{L(`${back.count} छूटी बिक्री वापस ${back.count === 1 ? 'आई' : 'आईं'}: माल आया और बिका, ${money(back.value)}।`, `${back.count} won back: restocked and sold, ${money(back.value)}.`)}</p>}
          {subbed > 0 && <p className="mt-1 text-sm text-muted">{L(`${subbed} बार उसी साल्ट की दूसरी दवा दी।`, `Gave a same-salt medicine instead ${subbed === 1 ? 'once' : `${subbed} times`}.`)}</p>}
        </section>

        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="mb-3 text-lg font-bold">{L('ग्राहक', 'Customers')}</h2>
          <ul className="space-y-2.5">
            {people.map((x) => (
              <li key={x.c.id} className="flex items-center gap-3">
                <PersonIcon size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{x.c.name}</span>
                  <span className="block text-xs text-muted">
                    {phoneText(x.c.phone) || L('नंबर नहीं है', 'No number')}
                    {x.visits ? L(`, ${IN[period]} ${x.visits} बार`, `, ${x.visits} ${x.visits === 1 ? 'visit' : 'visits'} ${IN[period]}`) : L(`, ${IN[period]} नहीं आए`, `, no visits ${IN[period]}`)}
                  </span>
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
