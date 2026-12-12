// A month on Reports: each day shaded by its sales, so a busy day shows at a glance. Tap a day for its report.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { dayKey } from '../../domain/insights';
import type { Bill } from '../../domain/types';

const WEEK_HI = ['र', 'सो', 'मं', 'बु', 'गु', 'शु', 'श'];
const WEEK_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));

export default function DayCalendar({ bills, selected, onPick, hi }: { bills: Bill[]; selected: string | null; onPick: (day: string) => void; hi: boolean }) {
  const today = new Date();
  const start = selected ? new Date(`${selected}T00:00:00`) : today;
  const [month, setMonth] = useState(() => new Date(start.getFullYear(), start.getMonth(), 1));
  const y = month.getFullYear();
  const m = month.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const totals = new Map<string, number>();
  for (const b of bills) {
    const d = new Date(b.at);
    if (d.getFullYear() === y && d.getMonth() === m) totals.set(dayKey(d), (totals.get(dayKey(d)) ?? 0) + b.total);
  }
  const max = Math.max(1, ...totals.values());
  const todayKey = dayKey(today);
  const lastMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
  const title = month.toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' });
  const cells = [...Array(month.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];

  return (
    <section className="rounded-2xl border border-line bg-card p-3" aria-label={hi ? 'दिन चुनें' : 'Pick a day'}>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setMonth(new Date(y, m - 1, 1))} aria-label={hi ? 'पिछला महीना' : 'Previous month'} title={hi ? 'पिछला महीना' : 'Previous month'} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-bg"><ChevronLeft size={18} /></button>
        <h2 className="font-bold">{title}</h2>
        <button type="button" onClick={() => setMonth(new Date(y, m + 1, 1))} disabled={lastMonth} aria-label={hi ? 'अगला महीना' : 'Next month'} title={hi ? 'अगला महीना' : 'Next month'} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-bg disabled:opacity-30"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {(hi ? WEEK_HI : WEEK_EN).map((w, i) => <span key={i} className="text-xs font-semibold text-muted">{w}</span>)}
        {cells.map((d, i) => {
          if (d === null) return <span key={`e${i}`} />;
          const key = dayKey(new Date(y, m, d));
          const total = totals.get(key) ?? 0;
          const future = key > todayKey;
          const picked = key === selected;
          const shade = total ? Math.round(12 + (total / max) * 48) : 0;
          return (
            <button key={key} type="button" disabled={future} onClick={() => onPick(key)} aria-pressed={picked}
              aria-label={`${new Date(y, m, d).toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long' })}${total ? `, ₹${Math.round(total)}` : ''}`}
              style={!picked && shade ? { background: `color-mix(in srgb, var(--color-green) ${shade}%, transparent)` } : undefined}
              className={`flex h-12 flex-col sm:h-14 items-center justify-center rounded-lg text-sm leading-tight disabled:opacity-30 ${picked ? 'bg-green font-bold text-green-ink' : ''} ${key === todayKey && !picked ? 'ring-2 ring-saffron' : ''}`}>
              <span className="font-semibold">{d}</span>
              {total > 0 && <span className={`text-[10px] ${picked ? '' : 'text-ink/70'}`}>₹{short(total)}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
