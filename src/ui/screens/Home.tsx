// Home: white first, orange only for voice,
// the day's numbers, what needs attention, and recent bills with the ones made by voice marked.
import { ChevronRight, Mic, Plus, Receipt, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { nearExpiry, stockSummary } from '../../domain/inventory';
import { todayNumbers } from '../../domain/today';
import type { Medicine } from '../../domain/types';
import { useAppState } from '../../store/store';
import { money, startOfDay } from '../format';
import { setScreen } from '../ui';
import { HOME_EXAMPLES } from '../examples';
import { openAssistant, tryLine } from '../voiceSession';
import { dayGreeting } from '../greet';
import { useOwner } from '../owner';

type Row = { key: string; count: number; title: string; sub: string; action: string; tone: string; go: () => void };

export default function Home() {
  const s = useAppState((x) => x);
  const hi = s.lang === 'hi';
  const owner = useOwner();
  const { greeting, today } = dayGreeting(hi);
  const L = (h: string, e: string) => (hi ? h : e);
  const name = (m: Medicine) => (hi ? m.nameHi : m.name);
  const n = todayNumbers(s);
  const sum = stockSummary(s.meds, s.batches);
  const short = [...sum.out, ...sum.low];
  const expiring = nearExpiry(s.batches);
  const missedMeds = [...new Set(s.demand.filter((d) => d.at >= startOfDay()).map((d) => d.medicineId))].map((id) => s.meds.find((m) => m.id === id)).filter((m): m is Medicine => !!m);
  const open = s.orders.filter((o) => o.status === 'open');
  const suppliers = new Set(open.map((o) => o.supplierId)).size;
  const some = (list: Medicine[]) => (list.length > 2 ? L(`${list.slice(0, 2).map(name).join(', ')} और ${list.length - 2} और`, `${list.slice(0, 2).map(name).join(', ')} and ${list.length - 2} more`) : list.map(name).join(', '));
  const rows: Row[] = [
    { key: 'low', count: short.length, title: L('कम स्टॉक', 'Low stock'), sub: some(short), action: L('मंगवाएं', 'Reorder'), tone: 'bg-danger/10 text-danger', go: () => setScreen('stock', 'low') },
    { key: 'exp', count: expiring.length, title: L('60 दिन में एक्सपायर', 'Expiring in 60 days'), sub: L(`${expiring.length} बैच`, `${expiring.length} ${expiring.length === 1 ? 'batch' : 'batches'}`), action: L('देखें', 'Review'), tone: 'bg-amber/10 text-amber', go: () => setScreen('stock', 'expiring') },
    { key: 'missed', count: missedMeds.length, title: L('आज छूटी बिक्री', 'Missed sales today'), sub: some(missedMeds), action: L('ऑर्डर में डालें', 'Add to order'), tone: 'bg-line text-ink', go: () => setScreen('orders') },
    { key: 'orders', count: open.length, title: L('खुले ऑर्डर', 'Open orders'), sub: L(`${suppliers} सप्लायर से`, `From ${suppliers} ${suppliers === 1 ? 'supplier' : 'suppliers'}`), action: L('देखें', 'Track'), tone: 'bg-blue/10 text-blue', go: () => setScreen('orders') },
  ].filter((r) => r.count > 0);
  const [allRows, setAllRows] = useState(false);
  const examples = HOME_EXAMPLES.map((e) => (hi ? e.hi : e.en));
  const recent = s.bills.slice(-6).reverse();
  const time = (at: number) => new Date(at).toLocaleTimeString(hi ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' });
  const pay = { cash: [L('नकद', 'Cash'), 'bg-line text-ink'], upi: ['UPI', 'bg-green/10 text-green'], udhaar: [L('उधार', 'Credit'), 'bg-blue/10 text-blue'] } as const;

  return (
    <div className="space-y-4">
      {/* On a phone the header has no room for the greeting: it opens the home screen, as on a computer. */}
      <div className="lg:hidden">
        <h1 className="truncate text-xl font-bold">{greeting}{owner ? `, ${owner.name}` : ''}</h1>
        <p className="text-sm text-muted">{today}</p>
      </div>
      {/* Voice: visible, not a banner. Orange is only ever voice. */}
      <section className="rounded-2xl border border-saffron/40 bg-saffron/10 p-3 md:p-4">
        <div className="flex items-center gap-3">
          <button onClick={openAssistant} aria-label={L('बोलिए', 'Tap and talk')} title={L('बोलिए', 'Tap and talk')} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-saffron text-saffron-ink shadow ring-4 ring-saffron/25 md:h-14 md:w-14"><Mic size={24} /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold leading-tight">{L('बोलकर काम करें', 'Talk to DawaDaar')}</p>
            <p className="truncate text-sm text-muted md:hidden">{L('बिल, स्टॉक या उधार, हिंदी या अंग्रेज़ी में', 'Bill, stock or credit, in Hindi or English')}</p>
            <p className="hidden text-sm text-muted md:block">{L('माइक दबाएं, या Space दबाए रखें (दो बार दबाएं तो सुनता रहूँगा, एक बार दबाएं तो बंद)। हिंदी, अंग्रेज़ी या दोनों मिलाकर। सेव से पहले पढ़कर सुनाऊँगा।', 'Tap the mic, or hold Space to talk (tap it twice to keep listening, once to stop). Hindi, English or both mixed. I read it back before saving.')}</p>
          </div>
          <button onClick={() => tryLine(hi ? 'आज का हिसाब' : "today's summary")} aria-label={L('हिसाब सुनिए', 'Hear summary')} title={L('हिसाब सुनिए', 'Hear summary')} className="flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-line bg-card font-semibold md:w-auto md:px-4">
            <Volume2 size={18} /><span className="hidden md:inline">{L('हिसाब सुनिए', 'Hear summary')}</span>
          </button>
        </div>
        {/* On a phone the examples are one row that scrolls sideways, so the voice card stays short. */}
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 md:pl-[4.25rem]">
          {examples.map((x) => (
            <button key={x} onClick={() => tryLine(x)} className="shrink-0 whitespace-nowrap rounded-full border border-line bg-card px-3 py-1 text-sm">"{x}"</button>
          ))}
        </div>
      </section>

      {/* The day in numbers. */}
      <section className="rounded-2xl border border-line bg-card">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line md:grid-cols-[repeat(4,minmax(0,1fr))_auto] md:items-center md:gap-0 md:bg-transparent">
          <div className="bg-card p-3 md:border-r md:border-line md:p-4">
            <p className="text-sm text-muted">{L('आज की सेल', "Today's sales")}</p>
            <p className="text-xl font-bold md:text-3xl">{money(n.sales)}</p>
            {n.vsYesterday !== null && <p className={`text-xs font-semibold md:text-sm ${n.vsYesterday >= 0 ? 'text-green' : 'text-danger'}`}>{n.vsYesterday >= 0 ? '↑' : '↓'} {Math.abs(n.vsYesterday)}% {L('कल से', 'vs yesterday')}</p>}
          </div>
          <Stat label={L('बिल', 'Bills')} value={String(n.bills)} sub={L(`${n.byVoice} बोलकर`, `${n.byVoice} by voice`)} />
          <Stat label={L('उधार बाकी', 'Credit due')} value={money(n.udhaarDue)} sub={L(`${n.udhaarCustomers} ग्राहक`, `${n.udhaarCustomers} customers`)} />
          <Stat label={L('छूटी बिक्री', 'Missed sales')} value={String(n.missed)} sub={L('स्टॉक में नहीं', 'Not in stock')} subTone="text-danger" />
          <div className="col-span-2 bg-card p-3 md:col-span-1 md:p-4">
            <button onClick={() => setScreen('bill')} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-green px-5 font-semibold text-green-ink md:w-auto"><Plus size={20} />{L('नया बिल', 'New bill')}</button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-line bg-card">
          <header className="flex items-baseline justify-between px-4 pb-2 pt-3">
            <h2 className="font-bold">{L('ध्यान दें', 'Needs attention')}</h2>
            {rows.length > 3 && !allRows
              ? <button onClick={() => setAllRows(true)} className="text-sm font-semibold text-green lg:hidden">{L('सब देखें', 'See all')}</button>
              : null}
            <span className="hidden text-sm text-muted lg:inline">{L(`${rows.reduce((a, r) => a + r.count, 0)} चीज़ें`, `${rows.reduce((a, r) => a + r.count, 0)} items`)}</span>
          </header>
          {rows.length === 0 && <p className="px-4 pb-4 text-muted">{L('सब ठीक है।', 'All clear.')}</p>}
          <ul>
            {rows.map((r, i) => (
              <li key={r.key} className={`${i >= 3 && !allRows ? 'hidden lg:block' : ''} border-t border-line`}>
                <button onClick={r.go} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg font-bold ${r.tone}`}>{r.count}</span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{r.title}</span><span className="block truncate text-sm text-muted">{r.sub}</span></span>
                  <span className="hidden text-sm font-semibold text-green lg:inline">{r.action}</span>
                  <ChevronRight size={18} className="text-muted lg:hidden" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="min-w-0 rounded-2xl border border-line bg-card">
          <header className="flex items-baseline justify-between px-4 pb-2 pt-3">
            <h2 className="font-bold">{L('हाल के बिल', 'Recent activity')}</h2>
            <button onClick={() => setScreen('bill')} className="text-sm font-semibold text-green">{L('सब देखें', 'View all')}</button>
          </header>
          {recent.length === 0 && <p className="px-4 pb-4 text-muted">{L('आज अभी कोई बिल नहीं।', 'No bills yet.')}</p>}
          <ul>
            {recent.map((b) => {
              const who = s.customers.find((c) => c.id === b.customerId)?.name ?? L('बिना नाम', 'No name');
              const items = [...new Set(b.lines.map((l) => l.medicineId))].map((id) => s.meds.find((m) => m.id === id)).filter((m): m is Medicine => !!m);
              const [chip, tone] = pay[b.payment];
              return (
                <li key={b.id} className="flex items-center gap-3 border-t border-line px-4 py-2.5">
                  {b.byVoice ? <Mic size={18} className="shrink-0 text-saffron" aria-label={L('बोलकर बना', 'made by voice')} /> : <Receipt size={18} className="shrink-0 text-muted" />}
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{who}</span><span className="block truncate text-sm text-muted">{some(items)}</span></span>
                  <span className="hidden text-sm text-muted sm:inline">{time(b.at)}</span>
                  <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>{chip}</span>
                  <span className="w-16 text-right font-semibold">{money(b.total)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, subTone = 'text-muted' }: { label: string; value: string; sub: string; subTone?: string }) {
  return (
    <div className="bg-card p-3 md:border-r md:border-line md:p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="text-xl font-bold md:text-3xl">{value}</p>
      <p className={`text-xs md:text-sm ${subTone}`}>{sub}</p>
    </div>
  );
}
