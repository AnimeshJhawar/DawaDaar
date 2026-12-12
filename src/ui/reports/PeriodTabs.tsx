// The date filter at the top of Reports: one tap picks the period every card follows.
import type { Period } from '../../domain/periods';

export const PERIODS: Period[] = ['today', 'yesterday', 'week', 'month'];

export default function PeriodTabs({ value, onChange, label }: { value: Period | null; onChange: (p: Period) => void; label: (p: Period) => string }) {
  return (
    <div role="group" className="flex gap-1 rounded-2xl border border-line bg-card p-1">
      {PERIODS.map((p) => (
        <button key={p} type="button" onClick={() => onChange(p)} aria-pressed={value === p}
          className={`min-h-[40px] flex-1 whitespace-nowrap rounded-xl px-2 text-sm font-semibold ${value === p ? 'bg-green text-green-ink' : 'text-muted'}`}>
          {label(p)}
        </button>
      ))}
    </div>
  );
}
