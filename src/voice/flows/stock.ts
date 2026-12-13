// Stock running out and stock arriving.

import { parseExpiry, type Intent } from '../../domain/intents';
import { MONTHS } from '../../domain/vocabulary';
import { expiryProblem, monthKey, stockOf, toBase } from '../../domain/inventory';
import { matchName, normalize, wordScore } from '../../domain/match';
import type { Medicine } from '../../domain/types';
import * as store from '../../store/store';
import { L, money, monthText, qtyLabel, reply } from '../say';
import type { Reply } from '../say';
import { askQty, askText, confirm } from '../conversation';

// ---------- stock ----------

export function stockout(m: Medicine): Reply {
  const q = stockOf(m.id, store.getState().batches);
  // Already on the order book: said, so the owner knows it is coming and does not order it twice.
  const onOrder = () => store.getState().orders.some((o) => o.medicineId === m.id && o.status === 'open');
  const done = () => (onOrder()
    ? reply(`${m.nameHi} का स्टॉक खत्म नोट किया। पहले से ऑर्डर में है।`, `Noted: ${m.name} is out of stock. It is already on order.`)
    : reply(`${m.nameHi} का स्टॉक खत्म नोट किया।`, `Noted: ${m.name} is out of stock.`));
  if (q === 0) { store.recordStockout(m.id, false); return done(); }
  return confirm(
    // The question names the medicine: the yes is to zeroing that one.
    () => L(`${m.nameHi} के ${qtyLabel(m, q)} स्टॉक में दिख रहे हैं, शून्य कर दूं?`, `Stock shows ${qtyLabel(m, q)} of ${m.name}. Set it to zero?`),
    () => { store.recordStockout(m.id, true); return done(); },
    // "नहीं": the count stays and nothing is noted, and it says so.
    () => reply(`ठीक है, स्टॉक ${qtyLabel(m, q)} ही रहने दिया।`, `OK, stock left at ${qtyLabel(m, q)}.`),
  );
}

// "लक्ष्मी ट्रेडर्स से आया", "लक्ष्मी वाले": the words around a supplier's name are not part of it.
const SUPPLIER_NOISE = new Set(['से', 'se', 'आया', 'आए', 'आये', 'aaya', 'aaye', 'है', 'hai', 'हैं', 'hain', 'वाले', 'wale', 'वाला', 'wala', 'का', 'की', 'के', 'ka', 'ki', 'ke', 'ने', 'ne', 'माल', 'maal', 'थे', 'the', 'from'].map(normalize));
/** A known supplier, heard the way speech gives it: "लक्ष्मी ट्रेडर", "लक्ष्मीट्रेडर्स", "लछमी ट्रेडर्स". */
export function findSupplier(spoken: string): { id: string; name: string } | null {
  const s = store.getState();
  const words = normalize(spoken).split(' ').filter((w) => w && !SUPPLIER_NOISE.has(w));
  if (!words.length) return null;
  const exact = matchName(words.join(' '), s.suppliers);
  if (exact) return s.suppliers.find((x) => x.id === exact.id)!;
  // Every spoken word close to a word of the name (so "ट्रेडर्स" alone is not enough), or the whole name run together.
  // The name's own first word must be heard too ("sakshi traders" is not Lakshmi Traders).
  const score = (name: string) => {
    const own = normalize(name).split(' ');
    const each = words.map((w) => Math.max(...own.map((o) => wordScore(w, o))));
    const first = Math.max(...words.map((w) => wordScore(w, own[0])));
    const joined = wordScore(words.join(''), name);
    return joined >= 0.85 ? joined : first >= 0.68 ? Math.min(...each) : 0;
  };
  const ranked = s.suppliers.map((x) => ({ x, sc: score(x.name) })).sort((a, b) => b.sc - a.sc);
  if (!ranked.length || ranked[0].sc < 0.68 || (ranked[1] && ranked[0].sc - ranked[1].sc < 0.1)) return null;
  return ranked[0].x;
}

type StockInDraft = { medicine: Medicine; qtyBase: number | null; supplierId: string | null; supplierName: string | null; batchNo: string | null; expiry: string | null; mrp: number; noSupplier?: boolean };

export function stockInFlow(i: Extract<Intent, { type: 'stockin' }>): Reply {
  if (!i.medicine) {
    // Speech often mishears a new name: ask for it again instead of jumping to a form mid-conversation.
    return reply(`"${i.spokenName ?? 'यह दवा'}" दवाओं की लिस्ट में नहीं मिली। नाम फिर से बोलिए, या स्टॉक में "नई दवा" से जोड़िए।`, `"${i.spokenName ?? 'This medicine'}" was not found in the medicine list. Say the name again, or add it under Stock, New medicine.`, { again: true });
  }
  const m = i.medicine;
  const draft: StockInDraft = { medicine: m, qtyBase: i.qty === null ? null : toBase(m, i.qty, i.unit ?? (m.unit === 'strip' ? 'strip' : 'piece')), supplierId: null, supplierName: null, batchNo: i.batchNo, expiry: i.expiry, mrp: i.mrp ?? m.mrp };
  if (i.supplierName) {
    const found = findSupplier(i.supplierName);
    if (found) { draft.supplierId = found.id; draft.supplierName = found.name; return stockInSteps(draft); }
    const spoken = i.supplierName;
    return confirm(
      () => L(`नया सप्लायर ${spoken}, जोड़ दूं?`, `New supplier ${spoken}. Add them?`),
      () => { const x = store.addSupplier(spoken); draft.supplierId = x.id; draft.supplierName = x.name; return stockInSteps(draft); },
      () => stockInSteps(draft),
    );
  }
  return stockInSteps(draft);
}

function stockInSteps(d: StockInDraft): Reply {
  const m = d.medicine;
  if (d.qtyBase === null) return askQty(m, (qty, unit) => { d.qtyBase = toBase(m, qty, unit); return stockInSteps(d); }, true);
  if (!d.supplierId && m.defaultSupplierId) {
    const sup = store.getState().suppliers.find((x) => x.id === m.defaultSupplierId);
    if (sup) { d.supplierId = sup.id; d.supplierName = sup.name; }
  }
  if (!d.supplierId && !d.noSupplier) {
    const skip = () => { d.noSupplier = true; return stockInSteps(d); };
    return askText(() => L('किस सप्लायर से आया?', 'Which supplier is it from?'), (said) => {
      // "लक्ष्मी ट्रेडर्स, मार्च 2028": the expiry said along with the supplier is kept too.
      const words = normalize(said).split(' ');
      const exp = parseExpiry(words);
      const dateWord = (w: string) => !!MONTHS[w] || /^\d+$/.test(w);
      const spoken = exp ? words.filter((w) => !dateWord(w)).join(' ') : said;
      if (exp && !d.expiry) d.expiry = exp;
      const found = findSupplier(spoken);
      if (found) { d.supplierId = found.id; d.supplierName = found.name; return stockInSteps(d); }
      // A date or a number is not a supplier's name ("मार्च 2028" said one step early): ask again.
      if (!spoken.trim() || parseExpiry(normalize(spoken).split(' ')) || /\d/.test(spoken)) return null;
      return confirm(
        () => L(`नया सप्लायर ${spoken}, जोड़ दूं?`, `New supplier ${spoken}. Add them?`),
        () => { const x = store.addSupplier(spoken); d.supplierId = x.id; d.supplierName = x.name; return stockInSteps(d); },
        skip,
      );
    }, () => store.getState().suppliers.slice(0, 4).map((x) => ({ label: x.name, intent: { type: 'name', name: x.name } as Intent })), skip);
  }
  if (!d.expiry) {
    return askText(() => L('एक्सपायरी कब की है? जैसे मार्च 2027', 'What is the expiry? For example March 2027'), (spoken) => {
      const exp = parseExpiry(normalize(spoken).split(' '));
      if (!exp) return null;
      d.expiry = exp;
      return stockInSteps(d);
    });
  }
  const problem = expiryProblem(d.expiry);
  if (problem === 'expired') {
    // This month's stock is refused too, but it has not expired yet: said as it is.
    if (d.expiry === monthKey(new Date())) return reply(`यह माल इसी महीने (${monthText(d.expiry)}) एक्सपायर हो रहा है, स्टॉक में नहीं जोड़ा। सप्लायर को वापस कीजिए।`,
      `This stock expires this month (${monthText(d.expiry)}), so it was not added. Please return it to the supplier.`);
    return reply(`यह माल ${monthText(d.expiry)} में एक्सपायर हो चुका है, स्टॉक में नहीं जोड़ा। सप्लायर को वापस कीजिए।`,
      `This stock expired in ${monthText(d.expiry)}, so it was not added. Please return it to the supplier.`);
  }
  const qty = qtyLabel(m, d.qtyBase);
  // Only what was said is read back: no batch or supplier means nothing about them.
  const batchHi = d.batchNo ? ` बैच ${d.batchNo},` : '';
  const batchEn = d.batchNo ? ` batch ${d.batchNo},` : '';
  const fromHi = d.supplierName ? `, ${d.supplierName} से` : '';
  const fromEn = d.supplierName ? `, from ${d.supplierName}` : '';
  const soon = problem === 'soon' ? L(' ध्यान दें: एक्सपायरी में 3 महीने से कम बचे हैं।', ' Note: less than 3 months to expiry.') : '';
  const mrpJump = m.mrp > 0 && Math.abs(d.mrp - m.mrp) / m.mrp > 0.25 ? L(` पहले MRP ${money(m.mrp)} था।`, ` The MRP was ${money(m.mrp)} before.`) : '';
  return confirm(
    () => L(`${m.nameHi}, ${qty},${batchHi} एक्सपायरी ${monthText(d.expiry!)}, MRP ${money(d.mrp)}${fromHi}।${soon}${mrpJump} सही है?`,
      `${m.name}, ${qty},${batchEn} expiry ${monthText(d.expiry!)}, MRP ${money(d.mrp)}${fromEn}.${soon}${mrpJump} Correct?`),
    () => {
      store.stockIn({ medicineId: m.id, qtyBase: d.qtyBase!, batchNo: d.batchNo, expiry: d.expiry!, mrp: d.mrp, supplierId: d.supplierId });
      const total = stockOf(m.id, store.getState().batches);
      return reply(`स्टॉक में जोड़ा। अब ${qtyLabel(m, total)}।`, `Added to stock. Now ${qtyLabel(m, total)}.`, { nav: 'stock' });
    },
    () => reply('ठीक है, नहीं जोड़ा।', 'OK, not added.'),
  );
}
