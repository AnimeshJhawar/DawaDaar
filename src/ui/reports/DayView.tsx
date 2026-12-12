// One day on Reports: what sold and how it was paid, money that came back or went to suppliers, stock that came in,
// what patients asked for and did not get, and every bill of the day.
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { dayKey } from '../../domain/insights';
import { dayReport } from '../../domain/days';
import type { AppState } from '../../domain/types';
import { qtyLabel } from '../../voice/say';
import { money } from '../format';
import SalesChart, { type Bar } from './SalesChart';

export default function DayView({ s, day, hi, onDay, onClose }: { s: AppState; day: string; hi: boolean; onDay: (d: string) => void; onClose: () => void }) {
  const L = (h: string, e: string) => (hi ? h : e);
  const locale = hi ? 'hi-IN' : 'en-IN';
  const r = dayReport(s, day);
  const date = new Date(`${day}T00:00:00`);
  const shift = (n: number) => dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + n));
  const isToday = day === dayKey(new Date());
  const med = (id: string) => s.meds.find((m) => m.id === id);
  const who = (id: string | null) => (id ? s.customers.find((c) => c.id === id)?.name ?? '' : '');
  const dayPart = (h: number) => (h < 4 || h >= 20 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : 'शाम');
  const hourName = (h: number) => (hi ? `${dayPart(h)} ${h % 12 || 12}` : `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`);
  const sold = r.byHour.filter((h) => h.count).map((h) => h.hour);
  const bars: Bar[] = r.byHour.slice(Math.min(9, ...sold), Math.max(20, ...sold) + 1).map((h) => ({ key: String(h.hour), label: hourName(h.hour), total: h.total, tick: h.hour % 3 === 0 }));
  const PAY = { cash: [L('नकद', 'Cash'), 'bg-green'], upi: ['UPI', 'bg-blue'], udhaar: [L('उधार', 'Credit'), 'bg-amber'] } as const;
  const payTotal = Math.max(1, r.total);
  const kpis = [
    { label: L('सेल', 'Sales'), value: money(r.total), sub: L(`${r.count} बिल, औसत ${money(r.average)}`, `${r.count} bills, average ${money(r.average)}`) },
    { label: L('उधार वापस मिला', 'Credit paid back'), value: money(r.creditBack), sub: L(`उधार दिया ${money(r.creditGiven)}`, `Credit given ${money(r.creditGiven)}`) },
    { label: L('छूटी बिक्री', 'Missed sales'), value: money(r.missed.value), sub: L(`${r.missed.count} बार माँगी`, `${r.missed.count} asked`) },
    { label: L('सप्लायर को दिए', 'Paid to suppliers'), value: money(r.supplierPaid), sub: L(`नए बिल ${money(r.supplierBilled)}`, `New bills ${money(r.supplierBilled)}`) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => onDay(shift(-1))} aria-label={L('पिछला दिन', 'Previous day')} title={L('पिछला दिन', 'Previous day')} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-card"><ChevronLeft size={18} /></button>
        <h2 className="min-w-0 flex-1 text-center text-lg font-bold">{date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
        <button type="button" onClick={() => onDay(shift(1))} disabled={isToday} aria-label={L('अगला दिन', 'Next day')} title={L('अगला दिन', 'Next day')} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-card disabled:opacity-30"><ChevronRight size={18} /></button>
        <button type="button" onClick={onClose} aria-label={L('दिन बंद करें', 'Close the day')} title={L('दिन बंद करें', 'Close the day')} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-card text-muted"><X size={18} /></button>
      </div>

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="min-w-0 bg-card p-3">
            <p className="text-sm text-muted">{k.label}</p>
            <p className="truncate text-2xl font-bold leading-tight">{k.value}</p>
            <p className="text-xs text-muted">{k.sub}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="min-w-0 rounded-2xl border border-line bg-card p-4 lg:col-span-2">
          <h3 className="mb-3 text-lg font-bold">{L('घंटे के हिसाब से सेल', 'Sales by hour')}</h3>
          <SalesChart bars={bars} values={false} />
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h3 className="mb-3 text-lg font-bold">{L('पैसे कैसे आए', 'How people paid')}</h3>
          <div className="flex h-3 overflow-hidden rounded-full bg-line">
            {(['cash', 'upi', 'udhaar'] as const).map((p) => <span key={p} className={PAY[p][1]} style={{ width: `${(r.byPay[p] / payTotal) * 100}%` }} />)}
          </div>
          <ul className="mt-3 space-y-2">
            {(['cash', 'upi', 'udhaar'] as const).map((p) => (
              <li key={p} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${PAY[p][1]}`} />{PAY[p][0]}</span>
                <span className="font-semibold">{money(r.byPay[p])}</span>
              </li>
            ))}
          </ul>
          <h3 className="mb-2 mt-4 font-bold">{L('सबसे ज़्यादा बिकी', 'Top sellers')}</h3>
          <ul className="space-y-1 text-sm">
            {r.top.map((x) => <li key={x.medicine.id} className="flex justify-between gap-2"><span className="truncate">{hi ? x.medicine.nameHi : x.medicine.name}</span><span className="shrink-0">{money(x.amount)}</span></li>)}
            {!r.top.length && <li className="text-muted">{L('कुछ नहीं बिका', 'Nothing sold')}</li>}
          </ul>
        </section>
      </div>

      {r.receivedBatches.length > 0 && (
        <section className="rounded-2xl border border-line bg-card p-4">
          <h3 className="mb-2 text-lg font-bold">{L('माल आया', 'Stock received')}</h3>
          <ul className="space-y-1 text-sm">
            {r.receivedBatches.map((b) => { const m = med(b.medicineId); return (
              <li key={b.id} className="flex justify-between gap-2"><span className="truncate">{m ? (hi ? m.nameHi : m.name) : b.medicineId}</span><span className="shrink-0 text-muted">{m ? qtyLabel(m, b.qty) : b.qty}{b.supplierId ? ` · ${s.suppliers.find((x) => x.id === b.supplierId)?.name ?? ''}` : ''}</span></li>
            ); })}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-line bg-card p-4">
        <h3 className="mb-2 text-lg font-bold">{L(`दिन के बिल (${r.count})`, `Bills of the day (${r.count})`)}</h3>
        {!r.count ? <p className="text-muted">{L('इस दिन कोई बिल नहीं बना।', 'No bills on this day.')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="border-b border-line text-left text-muted">
                <th className="py-2 pr-2 font-semibold">{L('समय', 'Time')}</th><th className="py-2 pr-2 font-semibold">{L('दवाएं', 'Medicines')}</th>
                <th className="py-2 pr-2 font-semibold">{L('ग्राहक', 'Customer')}</th><th className="py-2 pr-2 font-semibold">{L('कैसे', 'Paid by')}</th><th className="py-2 text-right font-semibold">{L('रकम', 'Amount')}</th>
              </tr></thead>
              <tbody>
                {r.bills.map((b) => (
                  <tr key={b.id} className="border-b border-line last:border-0 align-top">
                    <td className="whitespace-nowrap py-2 pr-2 text-muted">{new Date(b.at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}</td>
                    <td className="py-2 pr-2">{b.lines.map((l) => { const m = med(l.medicineId); return m ? `${hi ? m.nameHi : m.name} ${qtyLabel(m, l.qty)}` : ''; }).filter(Boolean).join(', ')}</td>
                    <td className="py-2 pr-2">{who(b.customerId) || <span className="text-muted">{L('काउंटर', 'Walk-in')}</span>}</td>
                    <td className="py-2 pr-2">{PAY[b.payment][0]}</td>
                    <td className="py-2 text-right font-semibold">{money(b.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
