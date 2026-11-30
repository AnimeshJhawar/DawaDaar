// The detail under the app's line in the chat (spec Part C): a bill as a table, a list, one medicine's stock, one
// customer's udhaar. A new kind of card is one more component here; nothing else changes.
import type { Card } from '../voice/conversation';
import type { Lang } from '../domain/types';
import { money } from './format';

const PAY: Record<string, [string, string]> = { cash: ['नकद', 'Cash'], upi: ['UPI', 'UPI'], udhaar: ['उधार', 'Credit'] };
const STATUS: Record<'ok' | 'low' | 'out', [string, string, string]> = {
  ok: ['ठीक', 'In stock', 'bg-green/10 text-green'],
  low: ['कम', 'Low', 'bg-amber/10 text-amber'],
  out: ['खत्म', 'Out', 'bg-danger/10 text-danger'],
};

export function ChatCard({ card, lang }: { card: Card; lang: Lang }) {
  const L = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const box = 'mt-1.5 overflow-hidden rounded-xl border border-line bg-card text-sm font-normal';
  if (card.kind === 'bill') {
    return (
      <div className={box}>
        {card.for && <p className="bg-bg px-3 py-1.5 text-xs font-semibold text-muted">{L(`${card.for} का बिल`, `Bill for ${card.for}`)}</p>}
        <table className="w-full">
          <caption className="sr-only">{card.for ? L(`${card.for} का बिल`, `Bill for ${card.for}`) : L('बिल', 'Bill')}</caption>
          <thead className="bg-bg text-xs text-muted">
            <tr><th scope="col" className="px-3 py-1.5 text-left font-semibold">{L('दवा', 'Medicine')}</th><th scope="col" className="px-2 py-1.5 text-left font-semibold">{L('मात्रा', 'Qty')}</th><th scope="col" className="px-3 py-1.5 text-right font-semibold">{L('रकम', 'Amount')}</th></tr>
          </thead>
          <tbody>
            {card.rows.map((r, i) => (
              <tr key={i} className="border-t border-line"><td className="px-3 py-1.5">{r.name}</td><td className="whitespace-nowrap px-2 py-1.5 text-muted">{r.qty}</td><td className="px-3 py-1.5 text-right tabular-nums">{money(r.amount)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-bold">
              <td className="px-3 py-2" colSpan={2}>{L('कुल', 'Total')}{card.payment && <span className="ml-2 rounded-md bg-bg px-2 py-0.5 text-xs font-semibold">{L(...PAY[card.payment])}</span>}</td>
              <td className="px-3 py-2 text-right tabular-nums">{money(card.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }
  if (card.kind === 'list') {
    return (
      <div className={box}>
        <p className="bg-bg px-3 py-1.5 text-xs font-semibold text-muted">{card.title}</p>
        <ul>{card.rows.map((r, i) => (
          <li key={i}>
            {r.group && r.group !== card.rows[i - 1]?.group && <p className="border-t border-line px-3 pb-0.5 pt-2 text-xs font-semibold text-green">{r.group}</p>}
            <p className={`flex justify-between gap-3 px-3 py-1.5 ${r.group ? 'pl-5' : 'border-t border-line'}`}><span>{r.name}</span><span className="text-right text-muted">{r.detail}</span></p>
          </li>
        ))}</ul>
      </div>
    );
  }
  if (card.kind === 'stock') {
    const [hi, en, tone] = STATUS[card.status];
    return (
      <div className={`${box} flex items-center gap-3 px-3 py-2`}>
        <span className="min-w-0 flex-1"><span className="block font-semibold">{card.name}</span><span className="block text-muted">{card.qty}{card.expiry ? L(`, एक्सपायरी ${card.expiry}`, `, expiry ${card.expiry}`) : ''}</span></span>
        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>{L(hi, en)}</span>
      </div>
    );
  }
  if (card.kind === 'chart') {
    const max = Math.max(1, ...card.bars.map((b) => b.value));
    const many = card.bars.length > 10;
    return (
      <div className={`${box} px-3 py-2`}>
        <p className="mb-2 text-xs font-semibold text-muted">{card.title}</p>
        {many || card.bars.every((b) => b.label.length <= 4) ? (
          // Columns for days: tall enough to compare, labelled under each.
          <div className="flex h-24 items-end gap-1" role="img" aria-label={card.bars.map((b) => `${b.label} ${money(b.value)}`).join(', ')}>
            {card.bars.map((b, i) => (
              <span key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-0.5">
                <span className="w-full rounded-t bg-green" style={{ height: `${(b.value / max) * 100}%`, minHeight: b.value ? 3 : 0 }} />
                {(!many || i % 5 === 4) && <span className="text-[10px] text-muted">{b.label}</span>}
              </span>
            ))}
          </div>
        ) : (
          // Rows for named things (top sellers): a bar under each name.
          <ul className="space-y-1.5">
            {card.bars.map((b, i) => (
              <li key={i}>
                <span className="flex justify-between gap-2"><span className="truncate">{b.label}</span><span className="tabular-nums">{money(b.value)}</span></span>
                <span className="mt-0.5 block h-1.5 rounded-full bg-line"><span className="block h-1.5 rounded-full bg-green" style={{ width: `${(b.value / max) * 100}%` }} /></span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <div className={`${box} flex items-center justify-between gap-3 px-3 py-2`}>
      <span className="font-semibold">{card.name}</span>
      <span><span className="text-muted">{L('बाकी ', 'Due ')}</span><span className="font-bold tabular-nums">{money(card.balance)}</span></span>
    </div>
  );
}
