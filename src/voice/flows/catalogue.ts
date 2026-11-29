// Real medicines the shop does not stock, found in the bundled catalogue, and adding people and medicines by voice.
import { distinct, type CatalogueHit, type Product } from '../../domain/catalogue';
import { type Intent } from '../../domain/intents';
import { findMedicine, matchName, normalize, SURE, wordScore } from '../../domain/match';
import type { Medicine } from '../../domain/types';
import * as store from '../../store/store';
import { orderFlow } from './orders';
import { stockInFlow } from './stock';
import { L, name, reply } from '../say';
import type { Reply } from '../say';
import { confirm, currentTurn, nextTurn, pickable, press, resetFails } from '../conversation';

// ---------- real medicines the shop does not stock (medicine catalogue) ----------
export function realNotStocked(hit: CatalogueHit): Reply {
  resetFails();
  if (hit.picked) return offerAdd(hit.picked, hit.said);
  const brand = hit.products[0].label.split(' ')[0];
  const options = distinct(hit.products).slice(0, 4);
  return reply(`${brand} दुकान की लिस्ट में नहीं है। कौन सी पूछी गई?`, `${brand} is not on the shop's list. Which one was asked for?`, {
    buttons: options.map((p) => ({ label: p.label, intent: { type: 'catalogue.add', product: p, heard: hit.said } as Intent })),
  });
}

export function offerAdd(p: Product, heard: string): Reply {
  return confirm(
    () => L(`${p.label} दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर मिस नोट करूँ?`, `${p.label} is not on the shop's list. Add it and note the missed sale?`),
    () => addAndMiss(p, heard),
    () => reply('ठीक है।', 'OK.', { again: true }),
  );
}

export type Find = (text: string, named?: boolean) => Promise<CatalogueHit | null>;

type StockIn = Extract<Intent, { type: 'stockin' }>;
/** Stock of a medicine not on the list: the real product from the catalogue, then the usual stock-in questions. */
export function stockFromCatalogue(hit: CatalogueHit, si: StockIn): Reply {
  resetFails();
  if (hit.picked) return offerAddStock(hit.picked, hit.said, si);
  const options = distinct(hit.products).slice(0, 4);
  const brand = options[0].label.split(/[\s-]/)[0];
  return reply(`${brand} की कौन सी आई?`, `Which ${brand} came in?`, {
    buttons: options.map((p) => ({ label: p.label, intent: { type: 'catalogue.add', product: p, heard: hit.said, miss: false, stockin: si } as Intent })),
  });
}

export function offerAddStock(p: Product, heard: string, si: StockIn): Reply {
  const pack = p.unit === 'strip' ? L(`, ${p.packSize} का पत्ता`, `, ${p.packSize} per strip`) : '';
  return confirm(
    () => L(`${p.label} (${p.salt}${pack}, ₹${p.mrp}) दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर स्टॉक में लूँ?`, `${p.label} (${p.salt}${pack}, ₹${p.mrp}) is not on the shop's list. Add it and take the stock?`),
    () => stockInFlow({ ...si, medicine: addFromCatalogue(p, heard), mrp: si.mrp ?? p.mrp }),
    () => reply('ठीक है, नहीं जोड़ी।', 'OK, not added.'),
  );
}

/** Latin names in title case ("rahul sharma" is Rahul Sharma); Devanagari as said. */
const titled = (n: string) => n.replace(/[।.,!?]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** "नया ग्राहक जोड़ो राहुल शर्मा": read back, add on yes, never twice. */
export function addPerson(kind: 'customer' | 'supplier', spoken: string): Reply {
  const nameSaid = titled(spoken);
  if (!nameSaid) return reply('नाम समझ नहीं आया।', "I didn't catch the name.", { again: true });
  const list = kind === 'customer' ? store.getState().customers : store.getState().suppliers;
  const same = matchName(nameSaid, list);
  if (same && same.score >= 0.9) {
    const who = list.find((x) => x.id === same.id)!;
    return reply(`${who.name} पहले से ${kind === 'customer' ? 'ग्राहकों' : 'सप्लायरों'} में है।`, `${who.name} is already on the ${kind} list.`);
  }
  return confirm(
    () => L(`नया ${kind === 'customer' ? 'ग्राहक' : 'सप्लायर'} ${nameSaid}, जोड़ दूं?`, `New ${kind} ${nameSaid}. Add them?`),
    () => { const x = kind === 'customer' ? store.addCustomer(nameSaid) : store.addSupplier(nameSaid); return reply(`${x.name} जोड़ दिया।`, `Added ${x.name}.`); },
    () => reply('ठीक है, नहीं जोड़ा।', 'OK, not added.'),
  );
}

/** Without the catalogue: already on the list, or the new-medicine form with the name filled in. */
export function newMedicineForm(spoken: string): Reply {
  const have = onList(spoken);
  if (have) return reply(`${name(have)} पहले से लिस्ट में है।`, `${name(have)} is already on the list.`);
  return confirm(
    () => L(`"${spoken}" दवाओं की लिस्ट में नहीं मिला। नई दवा का फॉर्म खोल दूँ?`, `"${spoken}" was not found in the medicine list. Open the new-medicine form?`),
    () => reply('फॉर्म खोल दिया। बाकी जानकारी भरिए।', 'Form opened. Fill in the rest.', { nav: 'stock', openForm: { kind: 'medicine', prefill: { name: titled(spoken) } } }),
    () => reply('ठीक है।', 'OK.'),
  );
}
/** A shop medicine whose name covers every word said ("मेफ्टाल स्पास" is not Meftal 500: "स्पास" is not in its name). */
const onList = (spoken: string) => {
  const said = normalize(spoken).split(' ').filter(Boolean);
  const r = findMedicine(said, store.getState().meds);
  if (r.status !== 'one' || r.score < SURE) return null;
  const own = normalize(`${r.medicine.name} ${r.medicine.nameHi} ${r.medicine.variant.join(' ')}`).split(' ');
  return said.every((t) => own.some((o) => o === t || wordScore(t, o) >= 0.8)) ? r.medicine : null;
};

/** "नई दवा जोड़ो meftal spas": the real medicine from the catalogue is added (no stock) on yes. */
export async function addMedicineByVoice(spoken: string, find?: Find): Promise<Reply> {
  const have = onList(spoken);
  if (have) return reply(`${name(have)} पहले से लिस्ट में है।`, `${name(have)} is already on the list.`);
  const mine = nextTurn();
  const hit = find ? await find(spoken, true).catch(() => null) : null;
  if (currentTurn() !== mine) return { text: '', buttons: [], stale: true };
  if (!hit) return press({ type: 'medicine.add', spokenName: spoken });
  if (hit.picked) return offerAddOnly(hit.picked, hit.said);
  const options = distinct(hit.products).slice(0, 4);
  const r = reply(`${options[0].label.split(' ')[0]} की कौन सी?`, `Which ${options[0].label.split(' ')[0]}?`, {
    buttons: options.map((p) => ({ label: p.label, intent: { type: 'catalogue.add', product: p, heard: hit.said, miss: false } as Intent })),
  });
  return pickable(r);
}

/** Adds a catalogue medicine to the list (no stock, no missed sale), after a read-back. */
export function offerAddOnly(p: Product, heardName: string): Reply {
  const pack = p.unit === 'strip' ? L(`, ${p.packSize} का पत्ता`, `, ${p.packSize} per strip`) : '';
  return confirm(
    () => L(`${p.label} (${p.salt}${pack}, ₹${p.mrp}) लिस्ट में जोड़ दूँ?`, `Add ${p.label} (${p.salt}${pack}, ₹${p.mrp}) to the list?`),
    () => { const m = addFromCatalogue(p, heardName); return reply(`${m.nameHi} लिस्ट में जोड़ दी। माल आए तो बोलिए, जैसे "${m.nameHi} के 10 पत्ते आए"।`, `Added ${m.name}. When stock comes, say "10 strips of ${m.name} arrived".`); },
    () => reply('ठीक है, नहीं जोड़ी।', 'OK, not added.'),
  );
}

const compact = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The shop's own medicine for a catalogue product, by name ignoring spaces and dashes, or a sure match. */
export function onListAs(p: Product): Medicine | null {
  const meds = store.getState().meds;
  return meds.find((x) => compact(x.name) === compact(p.label)) ?? onList(p.label);
}
export const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

function addFromCatalogue(p: Product, heardName: string): Medicine {
  // The Hindi name is what was heard ("मेफ्टाल स्पास", "ऑगमेंटिन 625") plus the product's other words ("Duo").
  const heardWords = heardName.split(' ');
  const brandWords = heardWords.filter((w) => !/^\d+$/.test(w)).length;
  const extra = p.label.split(/[\s-]+/).slice(brandWords).filter((w) => !heardWords.includes(w));
  const nameHi = /[ऀ-ॿ]/.test(heardWords[0]) ? [...heardWords, ...extra].join(' ') : p.label;
  return onListAs(p)
    ?? store.addMedicine({ name: p.label, nameHi, salt: p.salt, unit: p.unit, packSize: p.unit === 'strip' ? p.packSize : 1, mrp: p.mrp, reorderLevel: 5, defaultSupplierId: null });
}

/** Adds the catalogue medicine (no stock) once, notes the missed sale, and offers to order it. */
function addAndMiss(p: Product, heardAs: string): Reply {
  const m = addFromCatalogue(p, heardAs);
  store.recordDemand(m.id, m.packSize, 'counter');
  return confirm(
    () => L(`${m.nameHi} लिस्ट में जोड़ दी और मिस नोट किया। ऑर्डर में डालूँ?`, `Added ${m.name} to the list and noted the missed sale. Put it on the order?`),
    () => orderFlow(m, null),
    () => reply('ठीक है।', 'OK.'),
  );
}

export function swap(i: Intent, from: Medicine, to: Medicine): Intent {
  if (i.type === 'bill.add') return { ...i, items: i.items.map((x) => (x.medicine.id === from.id ? { ...x, medicine: to, sure: true } : x)) };
  if (i.type === 'many') return { ...i, intents: i.intents.map((x) => swap(x, from, to)) };
  if (i.type === 'ambiguous') return { ...i, then: swap(i.then, from, to) };
  if ('medicine' in i && i.medicine && i.medicine.id === from.id) return { ...i, medicine: to, ...('sure' in i ? { sure: true } : {}) } as Intent;
  return i;
}
