// The open bill: adding lines, short stock, payment, saving and sharing.

import { type BillItem, type Intent, type Payment } from '../../domain/intents';
import { stockOf, substitutes, toBase } from '../../domain/inventory';
import { matchName } from '../../domain/match';
import type { Medicine, SaleUnit } from '../../domain/types';
import * as store from '../../store/store';
import { L, money, name, prefix, qtyLabel, reply } from '../say';
import type { Card, Reply } from '../say';
import { askText, confirm, ifSureQty, isVoiceSession } from '../conversation';
import { onlyPointing } from '../understanding';

// ---------- billing ----------
const available = (medId: string) => {
  const s = store.getState();
  return Math.max(0, stockOf(medId, s.batches) - s.openBill.filter((l) => l.medicineId === medId).reduce((n, l) => n + l.qty, 0));
};
const unitFor = (m: Medicine, qtyBase: number): SaleUnit => (m.unit !== 'strip' ? 'piece' : qtyBase % m.packSize === 0 ? 'strip' : 'tablet');

/** Big numbers are where speech goes wrong most (पांच vs पचास), so they are read back first. */
const isBig = (qty: number, unit: SaleUnit) => (unit === 'tablet' ? qty >= 50 : qty >= 20);

/** subs: same-salt medicines given in place of short ones so far, read back with what was asked for. */
export function addItems(items: BillItem[], k: number, bigOk = false, subs: string[] = []): Reply {
  if (k >= items.length) return billSummary(true, [...items.map((x) => x.medicine.id), ...subs]);
  const item = items[k];
  const m = item.medicine;
  const next = (sub?: string) => addItems(items, k + 1, false, sub ? [...subs, sub] : subs);
  if (!bigOk && !item.readBack && isBig(item.qty, item.unit)) {
    return confirm(
      () => L(`${m.nameHi}, ${qtyLabel(m, toBase(m, item.qty, item.unit))}? सही है?`, `${m.name}, ${qtyLabel(m, toBase(m, item.qty, item.unit))}? Is that right?`),
      () => addItems(items, k, true, subs),
      () => prefix(L(`ठीक है, ${m.nameHi} नहीं जोड़ी।`, `OK, ${m.name} not added.`), next()),
    );
  }
  return ifSureQty(m, item.sure, () => {
    const want = toBase(m, item.qty, item.unit);
    const avail = available(m.id);
    if (avail >= want) { store.addToBill(m.id, want, item.unit); const r = next(); return { ...r, spot: r.spot ?? { kind: 'bill', id: m.id } }; }
    if (avail > 0) {
      return confirm(
        () => L(`${m.nameHi} सिर्फ ${qtyLabel(m, avail)} है, ${qtyLabel(m, avail)} दे दूं?`, `Only ${qtyLabel(m, avail)} of ${m.name} left. Give ${qtyLabel(m, avail)}?`),
        () => { store.addToBill(m.id, avail, unitFor(m, avail)); const d = store.recordDemand(m.id, want - avail, 'bill'); return afterShort(m, want - avail, d.id, next); },
        () => { const d = store.recordDemand(m.id, want, 'bill'); return afterShort(m, want, d.id, next); },
      );
    }
    const d = store.recordDemand(m.id, want, 'bill');
    return prefix(L(`${m.nameHi} नहीं है, मिस नोट किया।`, `${m.name} is out of stock, noted as missed.`), afterShort(m, want, d.id, next));
  }, (qty, unit) => addItems([...items.slice(0, k), { ...item, qty, unit: unit ?? item.unit, sure: true }, ...items.slice(k + 1)], k, false, subs));
}

/**
 * After a shortfall: offer a same-salt substitute that is in stock, then offer to add the medicine to the order book.
 * Whether the substitute was taken is kept on the missed sale (demandId), quietly: the reply does not say it.
 */
export function afterShort(m: Medicine, missing: number, demandId: string, next: (sub?: string) => Reply, orderWithoutSub = true, sayAdded = false): Reply {
  const s = store.getState();
  const sub = substitutes(m, s.meds, s.batches).find((x) => available(x.id) > 0);
  if (sub) {
    return confirm(
      () => L(`${sub.nameHi} है, वो दे दूं?`, `${sub.name} is in stock. Give that instead?`),
      () => { const give = Math.min(missing, available(sub.id)); store.addToBill(sub.id, give, unitFor(sub, give)); store.noteSubstitute(demandId, sub.id, true); const r = offerOrder(m, () => next(sub.id)); return sayAdded ? prefix(L(`${sub.nameHi} बिल में जोड़ा।`, `${sub.name} added to the bill.`), r) : r; },
      () => { store.noteSubstitute(demandId, sub.id, false); return offerOrder(m, () => next()); },
    );
  }
  return orderWithoutSub ? offerOrder(m, () => next()) : next();
}
function offerOrder(m: Medicine, next: () => Reply): Reply {
  if (store.getState().orders.some((o) => o.medicineId === m.id && o.status === 'open')) return next();
  return confirm(
    () => L(`${m.nameHi} ऑर्डर में डालूं?`, `Add ${m.name} to the order book?`),
    () => { store.addOrder(m.id, m.reorderLevel); return prefix(L('ऑर्डर में डाला।', 'Added to orders.'), next()); },
    next,
  );
}

/** "दो पत्ते डोलो का मतलब?": what that quantity is in tablets and money, and an offer to bill it. */
export function meaningAnswer(item: BillItem): Reply {
  const m = item.medicine;
  const base = toBase(m, item.qty, item.unit);
  const price = money(Math.round((base / m.packSize) * m.mrp));
  const strips = m.unit === 'strip' && item.unit === 'strip';
  const text = strips
    ? L(`${m.nameHi} के ${item.qty} पत्ते मतलब ${base} गोली (एक पत्ते में ${m.packSize})। MRP से ${price}। बिल में जोड़ूँ?`, `${item.qty} strip${item.qty === 1 ? '' : 's'} of ${m.name} is ${base} tablets (${m.packSize} in a strip), ${price} at MRP. Add it to the bill?`)
    : L(`${m.nameHi} ${qtyLabel(m, base)}, MRP से ${price}। बिल में जोड़ूँ?`, `${m.name}, ${qtyLabel(m, base)}, ${price} at MRP. Add it to the bill?`);
  return { text, buttons: [{ label: L('बिल में जोड़ें', 'Add to bill'), intent: { type: 'bill.add', items: [{ ...item, sure: true }] } }] };
}

/**
 * added: the reply to adding something, which says so and asks how it was paid. addedIds: the medicines just
 * added; only they are said, as a helper would, and how to finish is said only on the bill's first add.
 */
export function billSummary(added = false, addedIds: string[] = []): Reply {
  const s = store.getState();
  if (!s.openBill.length) return reply('बिल खाली है।', 'The bill is empty.', { nav: 'bill' });
  const said = (ls: typeof s.openBill) => ls.map((l) => { const m = s.meds.find((x) => x.id === l.medicineId)!; return `${name(m)} ${qtyLabel(m, l.qty)}`; }).join(', ');
  const lines = said(s.openBill);
  const total = store.openBillTotal();
  // Whose bill it is, when it has a name: the owner said it, so it is said back.
  const who = s.billFor;
  const justAdded = s.openBill.filter((l) => addedIds.includes(l.medicineId));
  const later = justAdded.length > 0 && justAdded.length < s.openBill.length;
  return {
    text: added && later
      ? L(`${who ? `${who} के ` : ''}बिल में जोड़ा: ${said(justAdded)}। कुल ${money(total)}। और कुछ?`, `Added to ${who ? `${who}'s` : 'the'} bill: ${said(justAdded)}. Total ${money(total)}. Anything else?`)
      : added
      ? L(`${who ? `${who} के ` : ''}बिल में जोड़ा: ${lines}। कुल ${money(total)}। और कुछ? बिल पूरा करना हो तो बताइए, पैसे कैसे मिले: नकद, UPI या उधार।`, `Added to ${who ? `${who}'s` : 'the'} bill: ${lines}. Total ${money(total)}. Anything else? To finish, say how they paid: cash, UPI or credit.`)
      : L(`बिल: ${lines}। कुल ${money(total)}।`, `Bill: ${lines}. Total ${money(total)}.`),
    buttons: [
      // The chips finish the bill, so they say so.
      { label: L('नकद मिला', 'Paid cash'), intent: { type: 'bill.pay', payment: 'cash', customerName: null } },
      { label: L('UPI से मिला', 'Paid by UPI'), intent: { type: 'bill.pay', payment: 'upi', customerName: null } },
      { label: L('उधार में', 'On credit'), intent: { type: 'bill.pay', payment: 'udhaar', customerName: null } },
    ],
    nav: 'bill',
    card: { ...billCard(s.openBill.length ? priceRows() : [], total), ...(who ? { for: who } : {}) },
  };
}

/** The open bill as table rows (medicine, quantity, amount). */
function priceRows(): Extract<Card, { kind: 'bill' }>['rows'] {
  const s = store.getState();
  return store.priceOpenBill().lines.map((l) => { const m = s.meds.find((x) => x.id === l.medicineId)!; return { name: name(m), qty: qtyLabel(m, l.qty), amount: l.amount }; });
}
const billCard = (rows: Extract<Card, { kind: 'bill' }>['rows'], total: number, payment?: Payment): Card => ({ kind: 'bill', rows, total, ...(payment ? { payment } : {}) });

export function withCustomer(spoken: string, then: (customerId: string, who: string) => Reply): Reply {
  const s = store.getState();
  const found = matchName(spoken, s.customers);
  if (found) return then(found.id, s.customers.find((c) => c.id === found.id)!.name);
  // "इनका 200 उधार" with nobody being talked about: a pointing word is not a new customer's name.
  // "Lakshmi Traders ko 5000 dene hain": the shop's own supplier is never offered as a new customer.
  const supplier = matchName(spoken, s.suppliers);
  if (supplier) {
    const n = s.suppliers.find((x) => x.id === supplier.id)!.name;
    return reply(`${n} आपके सप्लायर हैं, ग्राहक नहीं। सप्लायर का हिसाब ऐसे बोलिए: "${n} को 5000 दिए" या "${n} का 5000 का बिल आया"।`, `${n} is your supplier, not a customer. For the supplier account, say "Paid ${n} 5000" or "${n} bill of 5000".`, { nav: 'suppliers' });
  }
  if (onlyPointing(spoken)) return reply('किस ग्राहक का? नाम के साथ दोबारा बोलिए।', 'Which customer? Say it again with the name.', { again: true });
  return confirm(
    () => L(`नया ग्राहक ${spoken}, जोड़ दूं?`, `New customer ${spoken}. Add them?`),
    () => { const c = store.addCustomer(spoken); return then(c.id, c.name); },
    () => reply('ठीक है, नहीं जोड़ा।', 'OK, not added.'),
  );
}

/** Who the open bill is for, as on the customer list when they are on it. */
export function setBillFor(said: string | null) {
  const s = store.getState();
  const c = said ? matchName(said, s.customers) : null;
  store.setBillFor(c ? s.customers.find((x) => x.id === c.id)!.name : said);
}

export function pay(payment: Payment, customerName: string | null): Reply {
  const s = store.getState();
  if (!s.openBill.length) { store.setBillFor(null); return reply('बिल खाली है।', 'The bill is empty.'); }
  const billFor = s.billFor ?? null;
  // A cash or UPI bill made for a customer is saved under their name too.
  if (payment !== 'udhaar') {
    const c = billFor ? matchName(billFor, s.customers) : null;
    return confirmSave(payment, c?.id ?? null, billFor);
  }
  customerName ??= billFor;
  if (!customerName) {
    return askText(() => L('किसके खाते में?', 'Whose account?'), (who) => pay('udhaar', who),
      () => store.getState().customers.slice(0, 4).map((c) => ({ label: c.name, intent: { type: 'name', name: c.name } as Intent })), undefined, true);
  }
  return withCustomer(customerName, (cid, who) => confirmSave('udhaar', cid, who));
}

/** Cuts the open bill to what stock can still fill; the cut part is a missed sale. Returns what to tell the helper, or null. */
function fixShort(): string | null {
  const cut = store.trimOpenBill();
  if (!cut.length) return null;
  const s = store.getState();
  for (const c of cut) store.recordDemand(c.medicineId, c.missing, 'bill');
  const names = cut.map((c) => name(s.meds.find((m) => m.id === c.medicineId)!)).join(', ');
  return L(`${names} का स्टॉक कम है, बिल उतना कर दिया।`, `Not enough ${names} in stock, so the bill was reduced.`);
}

/** The bill as a WhatsApp message (the owner picks the customer's chat and sends it). */
function billLink(bill: { at: number; lines: { medicineId: string; qty: number; amount: number }[]; total: number; payment: Payment }): string {
  const s = store.getState();
  const lines = bill.lines.map((l) => { const m = s.meds.find((x) => x.id === l.medicineId); return m ? `${m.name} x ${qtyLabel(m, l.qty)}: ${money(l.amount)}` : ''; }).filter(Boolean);
  const text = `${s.shopName}\n${new Date(bill.at).toLocaleString('en-IN')}\n${lines.join('\n')}\nTotal: ${money(bill.total)} (${bill.payment})`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** "बिल भेज दो": the last saved bill, to send on WhatsApp. An open bill is finished first. */
export function sendLastBill(): Reply {
  const s = store.getState();
  if (s.openBill.length) return prefix(L('पहले बिल पूरा करें: नकद, UPI या उधार?', 'Finish the bill first: cash, UPI or credit?'), billSummary());
  const last = [...s.bills].sort((a, b) => b.at - a.at)[0];
  if (!last) return reply('अभी कोई बिल नहीं बना है।', 'No bill has been made yet.');
  return reply(`पिछला बिल, ${money(last.total)}। व्हाट्सएप बटन दबाइए और ग्राहक की चैट चुनिए।`, `The last bill, ${money(last.total)}. Tap the WhatsApp button and pick the customer's chat.`, { share: billLink(last), nav: 'bill' });
}

function confirmSave(payment: Payment, customerId: string | null, who: string | null): Reply {
  const note = fixShort();
  if (note && !store.getState().openBill.length) return reply(`${note} बिल खाली है।`, `${note} The bill is empty.`, { nav: 'bill' });
  if (note) return prefix(note, confirmSave(payment, customerId, who));
  const total = store.openBillTotal();
  const how = payment === 'cash' ? L('नकद', 'cash') : payment === 'upi' ? 'UPI' : L(`${who} के खाते में`, `on ${who}'s account`);
  return confirm(
    () => L(`कुल ${money(total)}, ${how}। बिल सेव कर दूं?`, `Total ${money(total)}, ${how}. Save the bill?`),
    () => {
      // The bill may have changed by tap since the total was read back: never save an amount that was not confirmed.
      if (store.priceOpenBill().short > 0 || store.openBillTotal() !== total) return prefix(L('बिल बदल गया है।', 'The bill has changed.'), confirmSave(payment, customerId, who));
      const bill = store.finishBill(payment, customerId, isVoiceSession());
      if (!bill) return reply('बिल सेव नहीं हो सका, स्टॉक देखिए।', 'The bill could not be saved. Please check the stock.', { nav: 'bill' });
      const meds = store.getState().meds;
      const rows = bill.lines.map((l) => { const m = meds.find((x) => x.id === l.medicineId)!; return { name: name(m), qty: qtyLabel(m, l.qty), amount: l.amount }; });
      return reply(`बिल सेव हुआ, ${money(bill.total)}।`, `Bill saved, ${money(bill.total)}.`, { share: billLink(bill), nav: 'bill', card: billCard(rows, bill.total, payment) });
    },
    () => reply('ठीक है, बिल अभी खुला है।', 'OK, the bill is still open.'),
    () => billCard(priceRows(), total, payment),
  );
}
