// Answers from the shop's own records: sales, best sellers, one medicine's stock, the day's summary.

import { nearExpiry, stockOf, stockSummary } from '../../domain/inventory';
import { mostMissed, topSellers } from '../../domain/insights';
import { missedSummary } from '../../domain/missed';
import { billsIn, periodRange, salesSummary, type Period } from '../../domain/periods';
import { dayReport } from '../../domain/days';
import { balance } from '../../domain/ledger';
import type { Medicine } from '../../domain/types';
import { orderList } from './orders';
import { L, lang, money, monthText, name, orderQtyLabel, qtyLabel, reply, startOfDay } from '../say';
import type { Card, Reply } from '../say';
import { confirm } from '../conversation';
import { list, monthWords } from '../spoken';
import * as store from '../../store/store';

// ---------- the shop's records ----------
const PERIOD_WORDS: Record<Period, [string, string]> = { today: ['आज', 'today'], yesterday: ['कल', 'yesterday'], week: ['पिछले 7 दिन में', 'in the last 7 days'], month: ['पिछले 30 दिन में', 'in the last 30 days'] };

/** Sales for a period, with a day-by-day chart, on the Reports screen. */
export function salesAnswer(period: Period): Reply {
  const s = store.getState();
  const { total, count } = salesSummary(billsIn(s.bills, periodRange(period)));
  const [hi, en] = PERIOD_WORDS[period];
  // One day ("आज की सेल", "कल का हिसाब"): that day only, with what sold most that day, not a week of bars.
  if (period === 'today' || period === 'yesterday') {
    const top = topSellers(billsIn(s.bills, periodRange(period)), s.meds, 5);
    const best = top[0] ? L(` सबसे ज़्यादा बिकी ${name(top[0].medicine)}, ${money(top[0].amount)}।`, ` Top seller: ${name(top[0].medicine)}, ${money(top[0].amount)}.`) : '';
    return reply(`${hi} ${money(total)} की सेल हुई, ${count} बिल।${best}`, `${money(total)} in sales ${en}, from ${count} bills.${best}`, {
      nav: 'insights', period, ...(top.length ? { card: { kind: 'chart', title: L(`${hi} सबसे ज़्यादा बिकी`, `Top sellers ${en}`), bars: top.map((x) => ({ label: name(x.medicine), value: x.amount })) } } : {}),
    });
  }
  const days = period === 'month' ? 30 : 7;
  const bars = Array.from({ length: days }, (_, k) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1 - k));
    const next = d.getTime() + 86_400_000;
    return { label: d.toLocaleDateString(lang() === 'hi' ? 'hi-IN' : 'en-IN', days === 7 ? { weekday: 'short' } : { day: 'numeric' }), value: s.bills.filter((b) => b.at >= d.getTime() && b.at < next).reduce((n, b) => n + b.total, 0) };
  });
  return reply(`${hi} ${money(total)} की सेल हुई, ${count} बिल।`, `${money(total)} in sales ${en}, from ${count} bills.`, {
    nav: 'insights', period, card: { kind: 'chart', title: L(`पिछले ${days} दिन की सेल`, `Sales, last ${days} days`), bars },
  });
}

/** "5 दिसंबर", with the year when it is not this year. */
function dayWords(day: string): [string, string] {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', ...(y !== new Date().getFullYear() ? { year: 'numeric' } : {}) };
  return [date.toLocaleDateString('hi-IN', opts), date.toLocaleDateString('en-IN', opts)];
}

/** One day's report: Reports opens on that day, and the chat gets the day as a table. */
export function dayAnswer(day: string): Reply {
  const s = store.getState();
  const r = dayReport(s, day);
  const [hi, en] = dayWords(day);
  const rows = [
    { name: L('बिक्री', 'Sales'), detail: L(`${money(r.total)}, ${r.count} बिल`, `${money(r.total)}, ${r.count} bills`) },
    { name: L('नकद / UPI / उधार', 'Cash / UPI / Credit'), detail: `${money(r.byPay.cash)} / ${money(r.byPay.upi)} / ${money(r.byPay.udhaar)}` },
    { name: L('उधार वापस मिला', 'Credit paid back'), detail: money(r.creditBack) },
    { name: L('छूटी बिक्री', 'Missed sales'), detail: L(`${r.missed.count} बार, ${money(r.missed.value)}`, `${r.missed.count} times, ${money(r.missed.value)}`) },
    ...(r.top[0] ? [{ name: L('सबसे ज़्यादा बिकी', 'Top seller'), detail: `${name(r.top[0].medicine)}, ${money(r.top[0].amount)}` }] : []),
    ...(r.received ? [{ name: L('माल आया', 'Stock received'), detail: L(`${r.received} दवाएं`, `${r.received} medicines`) }] : []),
    ...(r.supplierPaid ? [{ name: L('सप्लायर को दिए', 'Paid to suppliers'), detail: money(r.supplierPaid) }] : []),
    ...(r.supplierBilled ? [{ name: L('सप्लायर के बिल', 'Supplier bills'), detail: money(r.supplierBilled) }] : []),
  ];
  const card: Card = { kind: 'list', title: L(`${hi} का हिसाब`, `${en}`), rows };
  if (!r.count) return reply(`${hi} को कोई बिल नहीं बना।`, `No bills on ${en}.`, { nav: 'insights', day, card });
  return reply(`${hi}: ${money(r.total)} की सेल, ${r.count} बिल।`, `${en}: ${money(r.total)} in sales from ${r.count} bills.`, { nav: 'insights', day, card });
}

/** What sells most, by amount over the last 30 days. */
export function topAnswer(): Reply {
  const s = store.getState();
  const top = topSellers(billsIn(s.bills, periodRange('month')), s.meds, 5);
  if (!top.length) return reply('अभी कोई बिक्री दर्ज नहीं है।', 'No sales recorded yet.', { nav: 'insights' });
  const names = top.slice(0, 3).map((x) => name(x.medicine));
  return reply(`सबसे ज़्यादा बिकती हैं ${list(names, 'hi')}।`, `Your best sellers are ${list(names, 'en')}.`, {
    nav: 'insights', period: 'month', card: { kind: 'chart', title: L('सबसे ज़्यादा बिकी (30 दिन)', 'Top sellers (30 days)'), bars: top.map((x) => ({ label: name(x.medicine), value: x.amount })) },
  });
}

export function stockAnswer(m: Medicine): Reply {
  const s = store.getState();
  const q = stockOf(m.id, s.batches);
  const soonest = s.batches.filter((b) => b.medicineId === m.id && b.qty > 0).map((b) => b.expiry).sort()[0];
  const exp = soonest ? L(`, सबसे पास एक्सपायरी ${monthText(soonest)}`, `, earliest expiry ${monthText(soonest)}`) : '';
  const st = stockSummary(s.meds, s.batches).each.get(m.id)?.status;
  const onOrder = s.orders.find((o) => o.medicineId === m.id && o.status === 'open');
  const card: Card = { kind: 'stock', name: name(m), qty: qtyLabel(m, q), expiry: soonest ? monthText(soonest) : null, status: q <= 0 ? 'out' : st === 'low' ? 'low' : 'ok' };
  return q > 0 ? reply(`${m.nameHi}: ${qtyLabel(m, q)}${exp}।`, `${m.name}: ${qtyLabel(m, q)}${exp}.`, { card, nav: 'stock', spot: { kind: 'medicine', id: m.id } }) : reply(`${m.nameHi} स्टॉक में नहीं है।${onOrder ? ` ${orderQtyLabel(m, onOrder.qty)} ऑर्डर में हैं।` : ''}`, `${m.name} is out of stock.${onOrder ? ` ${orderQtyLabel(m, onOrder.qty)} are on order.` : ''}`, { card, nav: 'stock', spot: { kind: 'medicine', id: m.id } });
}

/** "DawaDaar speaks first": the day in one breath, from the shop's own records, ending with the order list. */
export function brief(): Reply {
  // Said like a person, one thing per sentence: the screen and the voice share this text.
  const s = store.getState();
  const lg = lang();
  const from = startOfDay();
  const bills = s.bills.filter((b) => b.at >= from);
  const sales = bills.reduce((n, b) => n + b.total, 0);
  const parts: string[] = [bills.length
    ? L(`आज ${bills.length} बिल बने, कुल ${money(sales)} की सेल हुई।`, `You made ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'} today, ${money(sales)} in sales.`)
    : L('आज अभी तक कोई बिक्री नहीं हुई।', 'No sales yet today.')];
  const missed = mostMissed(s.demand.filter((d) => d.at >= from), s.meds, 3);
  // The count is every medicine missed today; only the top three are named.
  const missedCount = new Set(s.demand.filter((d) => d.at >= from).map((d) => d.medicineId)).size;
  if (missed.length) {
    const rest = missedCount - missed.length;
    const names = rest > 0 ? `${missed.map((x) => name(x.medicine)).join(', ')} ${L(`और ${rest} और`, `and ${rest} more`)}` : list(missed.map((x) => name(x.medicine)), lg);
    // What those misses were worth at MRP: the money the shop did not take today.
    const worth = money(missedSummary(s.demand.filter((d) => d.at >= from), s.meds).value);
    parts.push(missedCount === 1
      ? L(`एक दवा ग्राहक ने माँगी जो हमारे पास नहीं थी: ${names}।`, `One medicine a customer asked for was not in stock: ${names}.`)
      : L(`${missedCount} दवाएं ग्राहकों ने माँगीं जो हमारे पास नहीं थीं: ${names}।`, `${missedCount} medicines customers asked for were not in stock: ${names}.`));
    parts.push(L(`करीब ${worth} की बिक्री छूटी।`, `About ${worth} in sales missed.`));
  }
  const expiring = nearExpiry(s.batches).sort((a, b) => a.expiry.localeCompare(b.expiry));
  if (expiring.length) {
    const first = s.meds.find((m) => m.id === expiring[0].medicineId);
    const when = monthWords(expiring[0].expiry, lg);
    parts.push(first
      ? L(`${name(first)} का एक बैच ${when} में एक्सपायर होगा।`, `A batch of ${name(first)} expires in ${when}.`)
      : L(`एक बैच ${when} में एक्सपायर होगा।`, `A batch expires in ${when}.`));
    if (expiring.length > 1) parts.push(L(`कुल ${expiring.length} बैच जल्दी एक्सपायर होने वाले हैं।`, `${expiring.length} batches are expiring soon in all.`));
  }
  const owed = s.customers.map((c) => ({ c, due: balance(c.id, s.ledger) })).filter((x) => x.due > 0).sort((a, b) => b.due - a.due);
  if (owed.length) {
    const total = owed.reduce((n, x) => n + x.due, 0);
    parts.push(L(`उधार में ${money(total)} बाकी है, सबसे ज़्यादा ${owed[0].c.name} का।`, `${money(total)} of credit is due, the most from ${owed[0].c.name}.`));
  }
  const text = parts.join(' ');
  const toOrder = missed.length > 0 || s.orders.some((o) => o.status === 'open');
  if (!toOrder) return { text, buttons: [] };
  return confirm(() => `${text} ${L('ऑर्डर लिस्ट सप्लायर को भेज दूँ?', 'Shall I send the order list to the supplier?')}`, () => orderList(), () => reply('ठीक है।', 'OK.'));
}

/** "aaj kya miss hua": today's missed medicines, the most asked first, each with how many times. Opens the order book. */
export function missedAnswer(): Reply {
  const s = store.getState();
  const top = mostMissed(s.demand.filter((d) => d.at >= startOfDay()), s.meds, 50);
  if (!top.length) return reply('आज अभी तक कोई दवा मिस नहीं हुई।', 'Nothing missed so far today.', { nav: 'orders' });
  const each = top.map((x) => `${name(x.medicine)}${x.count > 1 ? L(` (${x.count} बार)`, ` (${x.count} times)`) : ''}`);
  return reply(
    top.length === 1 ? `आज एक दवा नहीं मिली: ${list(each, 'hi')}।` : `आज ${top.length} दवाएं नहीं मिलीं: ${list(each, 'hi')}।`,
    top.length === 1 ? `One medicine was missed today: ${list(each, 'en')}.` : `${top.length} medicines were missed today: ${list(each, 'en')}.`,
    { nav: 'orders' },
  );
}
