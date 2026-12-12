import { medicineWords } from '../domain/words';
import type { AppState, Batch, Bill, Demand, LedgerEntry, Medicine, OrderLine, Unit } from '../domain/types';

// [id, name, nameHi, salt, saltHi, unit, packSize, mrp, reorderLevel]
type Row = [string, string, string, string, string, Unit, number, number, number];
const ROWS: Row[] = [
  ['dolo650', 'Dolo 650', 'डोलो 650', 'paracetamol 650mg', 'पेरासिटामोल', 'strip', 15, 33, 20],
  ['crocin650', 'Crocin 650', 'क्रोसिन 650', 'paracetamol 650mg', 'पेरासिटामोल', 'strip', 15, 34, 10],
  ['crocinadv', 'Crocin Advance', 'क्रोसिन एडवांस', 'paracetamol 500mg', 'पेरासिटामोल', 'strip', 15, 28, 10],
  ['calpol500', 'Calpol 500', 'कैलपोल 500', 'paracetamol 500mg', 'पेरासिटामोल', 'strip', 15, 15, 10],
  ['combiflam', 'Combiflam', 'कॉम्बिफ्लेम', 'ibuprofen 400mg paracetamol 325mg', 'आइबुप्रोफेन', 'strip', 20, 48, 10],
  ['montair10', 'Montair 10', 'मोंटेयर 10', 'montelukast 10mg', 'मोंटेलुकास्ट', 'strip', 15, 270, 4],
  ['montairlc', 'Montair LC', 'मोंटेयर एलसी', 'montelukast 10mg levocetirizine 5mg', 'मोंटेलुकास्ट', 'strip', 15, 250, 4],
  ['telma40', 'Telma 40', 'टेल्मा 40', 'telmisartan 40mg', 'टेल्मिसार्टन', 'strip', 15, 215, 6],
  ['pantocid40', 'Pantocid 40', 'पैंटोसिड 40', 'pantoprazole 40mg', 'पैंटोप्राजोल', 'strip', 15, 180, 6],
  ['pan40', 'Pan 40', 'पैन 40', 'pantoprazole 40mg', 'पैंटोप्राजोल', 'strip', 15, 155, 6],
  ['omez20', 'Omez 20', 'ओमेज 20', 'omeprazole 20mg', 'ओमेप्राजोल', 'strip', 15, 60, 5],
  ['azithral500', 'Azithral 500', 'एजिथ्राल 500', 'azithromycin 500mg', 'एजिथ्रोमाइसिन', 'strip', 5, 119, 6],
  ['augmentin625', 'Augmentin 625', 'ऑगमेंटिन 625', 'amoxicillin 500mg clavulanic acid 125mg', 'एमोक्सिसिलिन', 'strip', 10, 220, 4],
  ['ecosprin75', 'Ecosprin 75', 'इकोस्प्रिन 75', 'aspirin 75mg', 'एस्पिरिन', 'strip', 14, 6, 15],
  ['shelcal500', 'Shelcal 500', 'शेलकाल 500', 'calcium 500mg vitamin d3 250iu', 'कैल्शियम', 'strip', 15, 120, 6],
  ['cipcal500', 'Cipcal 500', 'सिपकाल 500', 'calcium 500mg vitamin d3 250iu', 'कैल्शियम', 'strip', 15, 110, 6],
  ['cetzine', 'Cetzine', 'सेटजीन', 'cetirizine 10mg', 'सेटिरिजीन', 'strip', 10, 20, 10],
  ['okacet', 'Okacet', 'ओकासेट', 'cetirizine 10mg', 'सेटिरिजीन', 'strip', 10, 18, 10],
  ['allegra120', 'Allegra 120', 'एलेग्रा 120', 'fexofenadine 120mg', 'फेक्सोफेनाडीन', 'strip', 10, 210, 4],
  ['glycomet500', 'Glycomet 500', 'ग्लाइकोमेट 500', 'metformin 500mg', 'मेटफॉर्मिन', 'strip', 20, 30, 15],
  ['glycometgp1', 'Glycomet GP 1', 'ग्लाइकोमेट जीपी 1', 'metformin 500mg glimepiride 1mg', 'मेटफॉर्मिन', 'strip', 15, 110, 8],
  ['amlokind5', 'Amlokind 5', 'एम्लोकाइंड 5', 'amlodipine 5mg', 'एम्लोडिपिन', 'strip', 15, 25, 10],
  ['losar50', 'Losar 50', 'लोसार 50', 'losartan 50mg', 'लोसार्टन', 'strip', 10, 50, 8],
  ['atorva10', 'Atorva 10', 'एटोर्वा 10', 'atorvastatin 10mg', 'एटोरवास्टेटिन', 'strip', 15, 95, 6],
  ['thyronorm50', 'Thyronorm 50', 'थायरोनॉर्म 50', 'thyroxine 50mcg', 'थायरोक्सिन', 'bottle', 1, 190, 4],
  ['sinarest', 'Sinarest', 'साइनारेस्ट', 'paracetamol phenylephrine chlorpheniramine', 'पेरासिटामोल', 'strip', 10, 60, 6],
  ['metrogyl400', 'Metrogyl 400', 'मेट्रोजिल 400', 'metronidazole 400mg', 'मेट्रोनिडाजोल', 'strip', 15, 20, 6],
  ['norfloxtz', 'Norflox TZ', 'नॉरफ्लॉक्स टीजेड', 'norfloxacin 400mg tinidazole 600mg', 'नॉरफ्लॉक्सासिन', 'strip', 10, 80, 5],
  ['zincovit', 'Zincovit', 'जिंकोविट', 'multivitamin multimineral', 'मल्टीविटामिन', 'strip', 15, 110, 6],
  ['becosules', 'Becosules', 'बीकोस्यूल्स', 'vitamin b complex vitamin c', 'विटामिन', 'strip', 20, 50, 8],
  ['limcee', 'Limcee', 'लिमसी', 'vitamin c 500mg', 'विटामिन सी', 'strip', 15, 25, 8],
  ['digene', 'Digene Syrup', 'डाइजीन सिरप', 'antacid gel', 'एंटासिड', 'bottle', 1, 130, 4],
  ['benadryl', 'Benadryl Syrup', 'बेनाड्रिल सिरप', 'diphenhydramine', 'डाइफेनहाइड्रामाइन', 'bottle', 1, 120, 4],
  ['ascorills', 'Ascoril LS', 'एस्कोरिल एलएस', 'ambroxol levosalbutamol guaiphenesin', 'एम्ब्रोक्सोल', 'bottle', 1, 115, 4],
  ['volini', 'Volini Gel', 'वोलिनी जेल', 'diclofenac gel', 'डाइक्लोफेनाक', 'tube', 1, 140, 4],
  ['betadine', 'Betadine Ointment', 'बीटाडीन ऑइंटमेंट', 'povidone iodine', 'पोविडोन', 'tube', 1, 120, 3],
  ['vicks', 'Vicks Vaporub', 'विक्स वेपोरब', 'menthol camphor', 'मेंथॉल', 'tube', 1, 155, 4],
  ['electral', 'Electral Powder', 'इलेक्ट्रॉल पाउडर', 'oral rehydration salts', 'ओआरएस', 'tube', 1, 22, 15],
  ['disprin', 'Disprin', 'डिस्प्रिन', 'aspirin 350mg', 'एस्पिरिन', 'strip', 10, 12, 8],
  ['cheston', 'Cheston Cold', 'चेस्टन कोल्ड', 'cetirizine paracetamol phenylephrine', 'सेटिरिजीन', 'strip', 10, 55, 6],
];

/** Deterministic pseudo-random numbers, so the demo shop is the same every time. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const month = (d: Date, plus: number) => { const x = new Date(d.getFullYear(), d.getMonth() + plus, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };

export function emptyState(): AppState {
  return { version: 1, lang: 'en', shopName: 'Balaji Medical Store', meds: [], batches: [], bills: [], demand: [], stockouts: [], orders: [], suppliers: [], customers: [], ledger: [], supplierLedger: [], requests: [], activity: [], chats: [], openBill: [] };
}

// Real numbers of the team that runs the demo, chosen by the owner, so a WhatsApp order or reminder from the demo shop
// reaches someone in the room and never a stranger. Lakshmi Traders gets the first open order, so it goes to the
// teammate who plays the supplier; everyone else is the team's own number.
const TEAM = '9755605857';
const SUPPLIER_DESK = '9315673710';
const SUPPLIERS = [{ id: 's-lakshmi', name: 'Lakshmi Traders', phone: SUPPLIER_DESK }, { id: 's-aastha', name: 'Aastha Medicos', phone: TEAM }, { id: 's-shree', name: 'Shree Pharma Distributors', phone: TEAM }];
// Stock levels that make the demo interesting: out of stock, low, and a few expiring soon.
const ZERO = new Set(['crocin650', 'zincovit']);
const LOW = new Set(['pan40', 'allegra120', 'montairlc', 'electral']);
const SOON = new Set(['dolo650', 'cetzine', 'benadryl', 'limcee', 'glycomet500']);

/** Raise when the demo shop changes, so returning visitors get the new one. */
export const DEMO_VERSION = 5;

/** A date as YYYY-MM-DD in the device's own time zone. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function demoState(today: Date = new Date()): AppState {
  const r = rng(42);
  const s = emptyState();
  s.demo = DEMO_VERSION;
  s.demoDay = dayKey(today);
  s.suppliers = SUPPLIERS.map((x) => ({ ...x }));
  s.meds = ROWS.map(([id, name, nameHi, salt, saltHi, unit, packSize, mrp, reorderLevel], i): Medicine => ({
    id, name, nameHi, salt, unit, packSize, mrp, reorderLevel, defaultSupplierId: SUPPLIERS[i % 3].id, ...medicineWords(name, nameHi, salt, saltHi),
  }));
  const batches: Batch[] = [];
  for (const m of s.meds) {
    const units = (n: number) => n * m.packSize;
    const n = ZERO.has(m.id) ? 0 : LOW.has(m.id) ? 1 : 1 + Math.floor(r() * 2);
    for (let k = 0; k < n; k++) {
      const strips = LOW.has(m.id) ? Math.max(1, Math.floor(m.reorderLevel / 2)) : m.reorderLevel + 5 + Math.floor(r() * 25);
      const expiry = SOON.has(m.id) && k === 0 ? month(today, 1) : month(today, 4 + Math.floor(r() * 18));
      batches.push({ id: `b-${m.id}-${k}`, medicineId: m.id, batchNo: `${m.id.slice(0, 2).toUpperCase()}${2600 + Math.floor(r() * 99)}`, expiry, qty: units(strips), mrp: m.mrp, supplierId: m.defaultSupplierId, receivedAt: today.getTime() - (30 + k * 20) * 86400000 });
    }
  }
  s.batches = batches;
  s.customers = [
    { id: 'c-sharma', name: 'शर्मा जी', phone: TEAM }, { id: 'c-gupta', name: 'गुप्ता जी', phone: TEAM },
    { id: 'c-ramesh', name: 'रमेश वर्मा', phone: TEAM }, { id: 'c-sunita', name: 'सुनीता दीदी', phone: TEAM },
  ];
  const bills: Bill[] = [];
  const ledger: LedgerEntry[] = [];
  const sellable = s.meds.filter((m) => !ZERO.has(m.id));
  // One day of bills. The order of random draws matters: the last 7 days use the shop's main stream `r`, and
  // tests depend on today's bills, so this body must draw exactly as it always has.
  const addDay = (day: number, count: number, rand: () => number) => {
    for (let b = 0; b < count; b++) {
      // Today's bills fall between 8 am (shop hours) and now; a visitor before 9 am gets them from midnight, so
      // there is always a day to look at.
      const opens = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 8).getTime();
      const dayStart = today.getTime() - opens >= 3600000 ? opens : new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
      const at = day === 0
        ? dayStart + Math.floor(rand() * (today.getTime() - dayStart))
        : new Date(today.getFullYear(), today.getMonth(), today.getDate() - day, 9 + Math.floor(rand() * 12), Math.floor(rand() * 60)).getTime();
      if (at > today.getTime()) continue;
      const lines = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => {
        const m = sellable[Math.floor(rand() * sellable.length)];
        const strips = m.unit === 'strip' ? 1 + Math.floor(rand() * 2) : 1;
        const qty = strips * m.packSize;
        return { medicineId: m.id, batchId: `b-${m.id}-0`, qty, saleUnit: m.unit === 'strip' ? ('strip' as const) : ('piece' as const), amount: m.mrp * strips };
      });
      const total = lines.reduce((n, l) => n + l.amount, 0);
      const roll = rand();
      const udhaar = roll > 0.92;
      // Some cash and UPI bills carry a regular's name too, so the bill list shows who each bill was for; the pick
      // uses no random draw, so the rest of the demo shop stays exactly as it was.
      const customerId = udhaar ? s.customers[Math.floor(rand() * 3)].id : (day * 7 + b) % 3 === 0 ? s.customers[(day + b) % 4].id : null;
      const id = `bill-${day}-${b}`;
      // About two in three demo bills were made by voice (no random draw, so the rest of the shop stays the same).
      bills.push({ id, at, lines, total, payment: udhaar ? 'udhaar' : roll > 0.6 ? 'upi' : 'cash', customerId, byVoice: (day * 5 + b) % 3 !== 0 });
      if (udhaar && customerId) ledger.push({ id: `l-${id}`, customerId, at, amount: total, billId: id });
    }
  };
  for (let day = 6; day >= 0; day--) addDay(day, 7 + Math.floor(r() * 7), r);
  // The 23 older days come from their own stream, so the main one (and with it today and the stock) is unchanged.
  // Sundays are lighter and Saturdays busier. Stock is not taken off for these bills, as for the recent ones.
  const old = rng(4242);
  for (let day = 29; day >= 7; day--) {
    const weekday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - day).getDay();
    const count = weekday === 0 ? 7 + Math.floor(old() * 3) : weekday === 6 ? 9 + Math.floor(old() * 5) : 7 + Math.floor(old() * 7);
    addDay(day, count, old);
  }
  s.bills = bills.sort((a, b) => a.at - b.at);
  ledger.push({ id: 'l-sharma-open', customerId: 'c-sharma', at: today.getTime() - 9 * 86400000, amount: 450, billId: null });
  ledger.push({ id: 'l-gupta-paid', customerId: 'c-gupta', at: today.getTime() - 3 * 86400000, amount: -100, billId: null });
  ledger.push({ id: 'l-ramesh-open', customerId: 'c-ramesh', at: today.getTime() - 12 * 86400000, amount: 980, billId: null });
  s.ledger = ledger;
  const ago = (d: number) => today.getTime() - d * 86400000;
  const demand: [string, number][] = [['zincovit', 0], ['zincovit', 1], ['zincovit', 3], ['crocin650', 0], ['crocin650', 2], ['montairlc', 1]];
  s.demand = demand.map(([medicineId, d], i): Demand => ({ id: `d-${i}`, medicineId, at: ago(d), qty: s.meds.find((m) => m.id === medicineId)!.packSize, source: 'counter' }));
  const orders: OrderLine[] = [
    { id: 'o-zincovit', medicineId: 'zincovit', qty: 10, supplierId: 's-lakshmi', status: 'open', at: ago(1) },
    { id: 'o-pan40', medicineId: 'pan40', qty: 6, supplierId: 's-shree', status: 'open', at: ago(0) },
    { id: 'o-allegra', medicineId: 'allegra120', qty: 10, supplierId: 's-aastha', status: 'open', at: ago(0) },
    { id: 'o-ecosprin', medicineId: 'ecosprin75', qty: 20, supplierId: 's-aastha', status: 'open', at: ago(1) },
    { id: 'o-thyronorm', medicineId: 'thyronorm50', qty: 5, supplierId: 's-lakshmi', status: 'open', at: ago(2) },
    { id: 'o-shelcal', medicineId: 'shelcal500', qty: 15, supplierId: 's-shree', status: 'sent', at: ago(3) },
    { id: 'o-digene', medicineId: 'digene', qty: 6, supplierId: 's-lakshmi', status: 'sent', at: ago(4) },
  ];
  s.orders = orders;
  // The supplier account: Lakshmi's last bill is part paid, Shree's is still open, Aastha is settled.
  s.supplierLedger = [
    { id: 'e-lakshmi-bill', supplierId: 's-lakshmi', at: ago(12), amount: 18400 },
    { id: 'e-aastha-bill', supplierId: 's-aastha', at: ago(20), amount: 6200 },
    { id: 'e-aastha-paid', supplierId: 's-aastha', at: ago(8), amount: -6200 },
    { id: 'e-lakshmi-paid', supplierId: 's-lakshmi', at: ago(5), amount: -10000 },
    { id: 'e-shree-bill', supplierId: 's-shree', at: ago(3), amount: 9750 },
  ];
  // Crocin 650 was short twice, and Dolo 650 (same salt) was given instead.
  for (const d of s.demand) if (d.medicineId === 'crocin650') d.sub = { medicineId: 'dolo650', taken: true };
  // Misses won back: a few medicines were asked for and not in stock, came in the next day, and sold the day after.
  // Built around bills that already exist (1 to 4 days ago) by moving the stock-in date of their newest batch, so the
  // shop's sales and stock stay exactly as they were.
  // Well-known names first, then any other medicine in good stock and not on order, so there are always some.
  const busy = new Set([...ZERO, ...LOW, ...demand.map(([id]) => id), ...orders.map((o) => o.medicineId)]);
  const wonBackFrom = [...new Set(['telma40', 'pantocid40', 'augmentin625', 'montair10', 'atorva10', 'cipcal500', 'losar50', ...s.meds.map((m) => m.id)])].filter((id) => !busy.has(id));
  let added = 0;
  for (const id of wonBackFrom) {
    if (added === 4) break;
    const has = (b: Bill) => b.lines.some((l) => l.medicineId === id);
    const sold = s.bills.find((b) => b.at >= ago(4) && b.at < ago(1) && has(b));
    const batch = batches.find((b) => b.id === `b-${id}-0`);
    if (!sold || !batch) continue;
    // It was not in stock between the miss and the stock-in, so no bill may sell it then.
    if (s.bills.some((b) => b.at >= sold.at - 2 * 86400000 && b.at <= sold.at - 86400000 && has(b))) continue;
    batch.receivedAt = sold.at - 86400000;
    const m = s.meds.find((x) => x.id === id)!;
    s.demand.push({ id: `d-won-${id}`, medicineId: id, at: sold.at - 2 * 86400000, qty: m.packSize, source: 'counter' });
    added++;
  }
  s.demand.sort((a, b) => a.at - b.at);
  s.requests = [{ id: 'r-1', at: ago(0), transcript: 'मुझे टेल्मा 40 चाहिए', audio: null, items: [{ medicineId: 'telma40', status: 'hai', demandId: null }] }];
  return s;
}
