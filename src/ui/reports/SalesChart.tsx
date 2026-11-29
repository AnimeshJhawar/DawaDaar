// Bars for the sales chart: one per day, or one per hour when the period is a single day.
import { money } from '../format';

export type Bar = { key: string; label: string; total: number; tick: boolean };

export default function SalesChart({ bars, values }: { bars: Bar[]; values: boolean }) {
  const max = Math.max(1, ...bars.map((b) => b.total));
  const gap = bars.length > 12 ? 'gap-0.5' : 'gap-2';
  return (
    <div role="img" aria-label={bars.filter((b) => b.total).map((b) => `${b.label} ${money(b.total)}`).join(', ')}>
      <div className={`flex h-40 items-end ${gap}`}>
        {bars.map((b) => (
          <div key={b.key} title={`${b.label} ${money(b.total)}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            {values && <span className="text-[11px] text-muted">{b.total ? money(Math.round(b.total)) : ''}</span>}
            <div className="w-full rounded-t-md bg-green" style={{ height: `${(b.total / max) * 100}%`, minHeight: b.total ? 3 : 0 }} />
          </div>
        ))}
      </div>
      <div className={`mt-1 flex ${gap} border-t border-line pt-1`}>
        {bars.map((b) => (
          <span key={b.key} className="flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap text-[11px] text-muted">{b.tick ? b.label : ''}</span>
        ))}
      </div>
    </div>
  );
}
