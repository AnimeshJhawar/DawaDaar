// The order book and customer refill requests.

import { orderSuggestions } from '../../domain/missed';
import type { Medicine, OrderLine, Supplier } from '../../domain/types';
import { bookReason, orderBook } from '../../domain/orderBook';
import * as store from '../../store/store';
import { getRole } from '../../data/profile';
import { canDo } from '../../domain/roles';
import { L, lang, name, orderQtyLabel, prefix, reply, supplierOrderLink } from '../say';
import type { Reply } from '../say';
import { ask, askQty, clearPending, confirm } from '../conversation';
import { list } from '../spoken';

// ---------- orders ----------
export function orderRemove(m: Medicine): Reply {
  const line = store.getState().orders.find((o) => o.medicineId === m.id && o.status !== 'received');
  if (!line) return reply(`${m.nameHi} ऑर्डर बुक में नहीं है।`, `${m.name} is not in the order book.`, { nav: 'orders' });
  return confirm(
    () => L(`${m.nameHi}, ${orderQtyLabel(m, line.qty)}, ऑर्डर बुक से हटा दूं?`, `Remove ${m.name}, ${orderQtyLabel(m, line.qty)}, from the order book?`),
    () => { store.removeOrder(line.id); return reply('ऑर्डर बुक से हटा दिया।', 'Removed from the order book.', { nav: 'orders' }); },
    () => reply('ठीक है, ऑर्डर में रहने दिया।', 'OK, it stays on order.', { nav: 'orders' }),
  );
}

export function orderFlow(m: Medicine, qty: number | null, readBack = false, supplierName?: string): Reply {
  const existing = store.getState().orders.find((o) => o.medicineId === m.id && o.status === 'open');
  if (qty === null && existing) {
    const r = askQty(m, (q) => orderFlow(m, q, false, supplierName));
    return { ...r, text: L(`${m.nameHi} पहले से ${orderQtyLabel(m, existing.qty)} ऑर्डर में है। कितने कर दूं?`, `${m.name} already has ${orderQtyLabel(m, existing.qty)} on order. How many should it be?`) };
  }
  if (qty === null) return askQty(m, (q) => orderFlow(m, q, false, supplierName));
  if (existing) {
    if (existing.qty === qty) return reply(`${m.nameHi} पहले से ऑर्डर में है।`, `${m.name} is already on the order list.`, { nav: 'orders', spot: { kind: 'order', id: m.id } });
    return confirm(
      () => L(`${m.nameHi} पहले ${orderQtyLabel(m, existing.qty)}, अब ${orderQtyLabel(m, qty)} कर दूं?`, `${m.name} is ${orderQtyLabel(m, existing.qty)}. Change it to ${orderQtyLabel(m, qty)}?`),
      () => { store.setOrderQty(existing.id, qty); return reply('बदल दिया।', 'Changed.', { nav: 'orders', spot: { kind: 'order', id: m.id } }); },
      () => reply('ठीक है, पुरानी मात्रा रखी।', 'OK, kept the old quantity.'),
    );
  }
  const sup = supplierName ? store.getState().suppliers.find((x) => x.name === supplierName) ?? null : null;
  const add = () => {
    store.addOrder(m.id, qty, sup?.id ?? null);
    return reply(`${m.nameHi}, ${orderQtyLabel(m, qty)}${sup ? ` ${sup.name} से` : ''} ऑर्डर में डाले।`, `Added ${orderQtyLabel(m, qty)} of ${m.name}${sup ? ` from ${sup.name}` : ''} to orders.`, { nav: 'orders', spot: { kind: 'order', id: m.id } });
  };
  if (qty >= 50 && !readBack) return confirm(() => L(`${m.nameHi}, ${orderQtyLabel(m, qty)} ऑर्डर करूं? सही है?`, `Order ${orderQtyLabel(m, qty)} of ${m.name}? Is that right?`), add, () => reply('ठीक है, ऑर्डर नहीं डाला।', 'OK, not ordered.'));
  return add();
}

/** The order book read aloud, and each supplier's list sent. With a supplier named ("लक्ष्मी ट्रेडर्स का ऑर्डर"):
 * only that supplier's card, opened on screen, with what else it suggests for them. */
export function orderList(supplierName?: string, only?: Medicine): Reply {
  const s = store.getState();
  // "सिर्फ क्रोसिन 650 का ऑर्डर भेजो": that one line, to its own supplier, then "sent?" marks only it.
  const one = only ? s.orders.find((o) => o.medicineId === only.id && o.status === 'open') : undefined;
  if (only && one) {
    if (!canDo(getRole(), 'order.send')) return reply(`ऑर्डर भेजना मालिक का काम है, मालिक के व्यू में भेजिए।`, `Sending orders is the owner's job: switch to Owner to send.`, { nav: 'orders' });
    const sup = s.suppliers.find((x) => x.id === one.supplierId);
    const to = sup ? sup.name : L('सप्लायर', 'the supplier');
    const qty = orderQtyLabel(only, one.qty);
    const noNumber = sup?.phone ? '' : L(' नंबर सेव नहीं है, चैट चुन लीजिए।', ' No number saved: pick their chat.');
    const r = confirm(
      () => L(`${name(only)}, ${qty}, ${to} को भेज रहा हूँ।${noNumber} व्हाट्सऐप बटन दबाकर भेजिए। भेज दी?`, `Sending ${name(only)}, ${qty}, to ${to}.${noNumber} Tap WhatsApp to send it. Sent?`),
      () => { store.markSent([one.id]); return reply(`${name(only)} का ऑर्डर भेजा हुआ लिख दिया।`, `Marked ${name(only)}'s order as sent.`, { nav: 'orders' }); },
      () => reply('ठीक है, ऑर्डर बुक में रहने दिया।', 'OK, it stays in the order book.', { nav: 'orders' }),
      () => ({ kind: 'list', title: to, rows: [{ name: name(only), detail: qty }] }),
    );
    return { ...r, nav: 'orders', share: supplierOrderLink(sup ?? { name: to, phone: null }, [{ m: only, qty: one.qty }], s.shopName) };
  }
  const sup = supplierName ? s.suppliers.find((x) => x.name === supplierName) ?? null : null;
  if (sup) return supplierOrder(sup);
  const open = s.orders.filter((o) => o.status === 'open');
  // Said aloud: only today's misses not already ordered (the screen shows the full ranked list).
  const suggested = orderSuggestions(s).filter((x) => x.why === 'today').map((x) => x.medicine);
  if (!open.length && !suggested.length) return reply('ऑर्डर लिस्ट खाली है।', 'The order list is empty.', { nav: 'orders' });
  if (!open.length) {
    const names = list(suggested.map(name), lang());
    return reply(`कोई खुला ऑर्डर नहीं है। आज ये माँगी गईं पर नहीं थीं: ${names}। मंगवानी हों तो बोलिए, जैसे "${suggested[0].nameHi} दस पत्ते मंगवाने हैं"।`,
      `There are no open orders. Asked for today but not in stock: ${names}. To order one, say for example "order ten strips of ${suggested[0].name}".`, { nav: 'orders' });
  }
  // Grouped by supplier, in the order each supplier first appears: the card shows the detail, the voice the count.
  const groups = new Map<string, OrderLine[]>();
  for (const o of open) groups.set(o.supplierId ?? '', [...(groups.get(o.supplierId ?? '') ?? []), o]);
  const supOf = (id: string) => s.suppliers.find((x) => x.id === id) ?? { name: L('बिना सप्लायर', 'No supplier'), phone: null };
  const rows = (lines: OrderLine[]) => lines.map((o) => { const m = s.meds.find((x) => x.id === o.medicineId)!; return { name: name(m), detail: orderQtyLabel(m, o.qty) }; });
  const lg = lang();
  const n = open.length, g = groups.size;
  const said = L(`ऑर्डर बुक में ${n} ${n === 1 ? 'दवा है' : 'दवाएं हैं'}, ${g} सप्लायर से।`, `${n} ${n === 1 ? 'medicine' : 'medicines'} in the order book, from ${g} ${g === 1 ? 'supplier' : 'suppliers'}.`);
  const sugg = suggested.length ? L(` आज इनकी भी माँग थी: ${list(suggested.map(name), lg)}।`, ` Also asked for today: ${list(suggested.map(name), lg)}.`) : '';
  const list_ = [...groups.entries()];
  let sentTo = 0;
  // One supplier at a time: their own message to their own chat, then "sent?" marks only their lines.
  const step = (i: number): Reply => {
    // Offered to the Owner, answered after switching to Staff: nothing more is sent.
    if (!canDo(getRole(), 'order.send')) return reply(`ऑर्डर भेजना मालिक का काम है, मालिक के व्यू में भेजिए।`, `Sending orders is the owner's job: switch to Owner to send.`, { nav: 'orders' });
    if (i >= list_.length) return reply(`${g} में से ${sentTo} सप्लायर को भेजा।`, `Sent to ${sentTo} of ${g} ${g === 1 ? 'supplier' : 'suppliers'}.`, { nav: 'orders' });
    const [supId, lines] = list_[i];
    const sup = supOf(supId);
    const k = lines.length;
    const noNumber = sup.phone ? '' : L(' नंबर सेव नहीं है, चैट चुन लीजिए।', ' No number saved: pick their chat.');
    const link = supplierOrderLink(sup, lines.map((o) => ({ m: s.meds.find((x) => x.id === o.medicineId)!, qty: o.qty })), s.shopName);
    const r = confirm(
      () => L(`${i + 1}/${g}: ${sup.name}, ${k} ${k === 1 ? 'दवा' : 'दवाएं'}।${noNumber} व्हाट्सऐप बटन दबाकर भेजिए। भेज दी?`,
        `${i + 1} of ${g}: ${sup.name}, ${k} ${k === 1 ? 'medicine' : 'medicines'}.${noNumber} Tap WhatsApp to send it. Sent?`),
      () => { store.markSent(lines.map((o) => o.id)); sentTo++; return step(i + 1); },
      () => step(i + 1),
      () => ({ kind: 'list', title: sup.name, rows: rows(lines) }),
    );
    return { ...r, share: link };
  };
  // Staff sees the list; sending it is the Owner's.
  if (!canDo(getRole(), 'order.send')) {
    const r = reply(`${said}${sugg} ऑर्डर भेजना मालिक का काम है, मालिक के व्यू में भेजिए।`, `${said}${sugg} Sending orders is the owner's job: switch to Owner to send.`, { nav: 'orders' });
    return { ...r, card: { kind: 'list', title: L('ऑर्डर बुक', 'Order book'), rows: list_.flatMap(([supId, lines]) => rows(lines).map((x) => ({ ...x, group: supOf(supId).name }))) } };
  }
  return confirm(
    () => L(`${said}${sugg} हर सप्लायर को उसकी लिस्ट भेज दूँ?`, `${said}${sugg} Shall I send each supplier their list?`),
    () => step(0),
    () => reply('ठीक है।', 'OK.', { nav: 'orders' }),
    () => ({ kind: 'list', title: L('ऑर्डर बुक', 'Order book'), rows: list_.flatMap(([supId, lines]) => rows(lines).map((x) => ({ ...x, group: supOf(supId).name }))) }),
  );
}

/** One supplier's card: what is written for them, read with its quantities, then sent on a yes (the Owner's job). */
function supplierOrder(sup: Supplier): Reply {
  const s = store.getState();
  const lg = lang();
  const where = { nav: 'orders' as const, spot: { kind: 'supplier' as const, id: sup.id } };
  const lines = s.orders.filter((o) => o.status === 'open' && o.supplierId === sup.id);
  const med = (id: string) => s.meds.find((x) => x.id === id)!;
  const rows = lines.map((o) => ({ name: name(med(o.medicineId)), detail: orderQtyLabel(med(o.medicineId), o.qty) }));
  // What the order book suggests for this supplier, not written yet: named with its first reason.
  const waiting = orderBook(s).cards.find((c) => c.supplierId === sup.id)?.lines.filter((l) => !l.order) ?? [];
  const also = waiting.length ? list(waiting.slice(0, 4).map((l) => `${name(l.medicine)} (${bookReason(l.reasons[0], l.medicine, lg === 'hi')})`), lg) : '';
  if (!lines.length) {
    return reply(also ? `${sup.name} के लिए अभी कुछ नहीं लिखा। ज़रूरत लगती है: ${also}।` : `${sup.name} के लिए ऑर्डर बुक में कुछ नहीं है।`,
      also ? `Nothing written for ${sup.name} yet. Looks needed: ${also}.` : `Nothing in the order book for ${sup.name}.`, where);
  }
  const said = `${sup.name}: ${list(rows.map((x) => `${x.name} ${x.detail}`), lg)}।`;
  const saidEn = `${sup.name}: ${list(rows.map((x) => `${x.name} ${x.detail}`), lg)}.`;
  const more = also ? L(` इनकी भी ज़रूरत लगती है: ${also}।`, ` Also looks needed: ${also}.`) : '';
  const card = () => ({ kind: 'list' as const, title: sup.name, rows });
  if (!canDo(getRole(), 'order.send')) {
    return { ...reply(`${said}${more} ऑर्डर भेजना मालिक का काम है, मालिक के व्यू में भेजिए।`, `${saidEn}${more} Sending orders is the owner's job: switch to Owner to send.`, where), card: card() };
  }
  const send = (): Reply => {
    if (!canDo(getRole(), 'order.send')) return reply('ऑर्डर भेजना मालिक का काम है, मालिक के व्यू में भेजिए।', "Sending orders is the owner's job: switch to Owner to send.", where);
    const noNumber = sup.phone ? '' : L(' नंबर सेव नहीं है, चैट चुन लीजिए।', ' No number saved: pick their chat.');
    const r = confirm(
      () => L(`व्हाट्सऐप बटन दबाकर भेजिए।${noNumber} भेज दी?`, `Tap WhatsApp to send it.${noNumber} Sent?`),
      () => { store.markSent(lines.map((o) => o.id)); return reply(`${sup.name} को भेज दिया।`, `Sent to ${sup.name}.`, where); },
      () => reply('ठीक है, ऑर्डर बुक में रहने दिया।', 'OK, it stays in the order book.', where),
      card,
    );
    return { ...r, share: supplierOrderLink(sup, lines.map((o) => ({ m: med(o.medicineId), qty: o.qty })), s.shopName) };
  };
  const r = confirm(() => L(`${said}${more} भेज दूँ?`, `${saidEn}${more} Send it?`), send, () => reply('ठीक है।', 'OK.', where), card);
  return { ...r, ...where };
}

// ---------- customer refill requests ----------
/** Reads the oldest unanswered request aloud and waits for है or नहीं. */
export function startRequests(): Reply {
  const s = store.getState();
  for (const req of s.requests) {
    const index = req.items.findIndex((x) => x.status === 'pending');
    if (index < 0) continue;
    const item = req.items[index];
    const m = item.medicineId ? s.meds.find((x) => x.id === item.medicineId) : null;
    return ask({
      parse: { kind: 'reply' },
      ask: () => ({
        text: m ? L(`ग्राहक पूछ रहे हैं: ${m.nameHi}। है या नहीं?`, `A customer asks for ${m.name}. In stock?`) : L(`ग्राहक का संदेश: "${req.transcript || 'आवाज़ सुनिए'}"। है या नहीं?`, `Customer message: "${req.transcript || 'listen to the voice note'}". In stock?`),
        buttons: [{ label: L('है', 'Yes, in stock'), intent: { type: 'reply', inStock: true } }, { label: L('नहीं है', 'Not in stock'), intent: { type: 'reply', inStock: false } }],
        nav: 'customer',
      }),
      on: (a) => {
        if (a.type === 'no') { clearPending(); return reply('ठीक है, बाद में।', 'OK, later.'); }
        if (a.type !== 'reply') return null;
        clearPending();
        store.answerRequest(req.id, index, a.inStock);
        return prefix(L('ग्राहक को बता दिया।', 'Customer informed.'), startRequests());
      },
    });
  }
  return reply('कोई नया सवाल नहीं है।', 'No new customer requests.');
}
