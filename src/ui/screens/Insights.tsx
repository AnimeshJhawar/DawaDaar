import { mostMissed, salesByDay, topSellers } from '../../domain/insights';
import { t } from '../../i18n/strings';
import { useAppState } from '../../store/store';
import { money } from '../format';

export default function Insights() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const hi = lang === 'hi';
  const days = salesByDay(s.bills);
  const max = Math.max(1, ...days.map((d) => d.total));
  const weekTotal = days.reduce((n, d) => n + d.total, 0);
  const top = topSellers(s.bills, s.meds);
  const missed = mostMissed(s.demand, s.meds);
  const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { weekday: 'short' });

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-card p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-bold">{t('sales7', lang)}</h2>
          <span className="font-bold">{money(weekTotal)}</span>
        </div>
        <div className="flex h-44 items-end gap-2" role="img" aria-label={days.map((d) => `${dayLabel(d.date)} ${money(d.total)}`).join(', ')}>
          {days.map((d) => (
            <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] text-muted">{d.total ? Math.round(d.total) : ''}</span>
              <div className="w-full rounded-t-md bg-green" style={{ height: `${(d.total / max) * 100}%`, minHeight: d.total ? 4 : 0 }} />
              <span className="text-xs text-muted">{dayLabel(d.date)}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="mb-2 text-lg font-bold">{t('topSellers', lang)}</h2>
          {top.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
          <ol className="space-y-1">
            {top.map((x, i) => <li key={x.medicine.id} className="flex justify-between"><span>{i + 1}. {hi ? x.medicine.nameHi : x.medicine.name}</span><span className="font-semibold">{money(x.amount)}</span></li>)}
          </ol>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="mb-2 text-lg font-bold">{t('mostMissed', lang)}</h2>
          <p className="mb-2 text-sm text-muted">{hi ? 'ग्राहक ने माँगी, दुकान में नहीं थी।' : 'Customers asked, the shop did not have it.'}</p>
          {missed.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
          <ol className="space-y-1">
            {missed.map((x, i) => <li key={x.medicine.id} className="flex justify-between"><span>{i + 1}. {hi ? x.medicine.nameHi : x.medicine.name}</span><span className="font-semibold text-saffron">{x.count}×</span></li>)}
          </ol>
        </section>
      </div>
    </div>
  );
}
