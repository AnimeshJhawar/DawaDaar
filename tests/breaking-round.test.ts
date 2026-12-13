// Lines a shopkeeper says every day that broke when the app was pushed hard: each case is one break found and fixed.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Shard } from '../src/domain/catalogue';

const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let find: (t: string, named?: boolean) => Promise<import('../src/domain/catalogue').CatalogueHit | null>;
const say = (t: string) => conv.handleAsync(t, undefined, find);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  const cat = await import('../src/domain/catalogue');
  const { normalize } = await import('../src/domain/match');
  await store.init();
  store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
  const s = store.getState();
  const people = new Set([...s.customers, ...s.suppliers].flatMap((p) => normalize(p.name).split(' ')));
  find = async (t, named) => cat.findInCatalogue(normalize(t).split(' '), get, [], people, named);
});

describe('a customer named by first name only, in any script', () => {
  it.each(['Ramesh ka bill, 2 strip dolo', 'bill for Ramesh, 2 strips dolo', 'Ramesh ke naam bill, dolo 2 strip', '2 strip dolo Ramesh ke liye'])('"%s" is Ramesh Verma\'s bill', async (line) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say(line);
    expect(store.getState().billFor).toBe('रमेश वर्मा');
  });
});

describe('changing a quantity already on the bill sets it, never adds to it', () => {
  const dolo = () => store.getState().openBill.find((l) => store.getState().meds.find((m) => m.id === l.medicineId)?.name === 'Dolo 650')?.qty;
  it.each([
    ['en', 'dolo 2 strip', 'make it 3'],
    ['en', 'dolo 2 strip', 'make it 3 strips'],
    ['en', 'dolo 2 strip', 'dolo 3 strip kar do'],
    ['en', 'dolo 2 strip', 'change dolo to 3 strips'],
    ['hi', 'डोलो दो पत्ते', 'तीन कर दो'],
    ['hi', 'डोलो दो पत्ते', 'नहीं, तीन पत्ते'],
    ['hi', 'डोलो दो पत्ते', 'डोलो तीन पत्ते कर दो'],
  ] as const)('%s: "%s" then "%s" is 3 strips', async (lang, first, change) => {
    store.setLang(lang); (await import('../src/voice/say')).talkIn(lang);
    await say(first);
    const r = await say(change);
    expect(dolo()).toBe(45);
    expect(r.text).toMatch(/3 (पत्ते|strips)/);
  });
  it('"एक और डोलो" still adds one more', async () => {
    await say('डोलो दो पत्ते');
    await say('एक और डोलो');
    expect(dolo()).toBe(45);
  });
  it('"पैन 40 एक पत्ता कर दो" adds Pan, which is not on the bill yet, and leaves Dolo alone', async () => {
    await say('डोलो दो पत्ते');
    await say('पैन 40 एक पत्ता कर दो');
    expect(dolo()).toBe(30);
    expect(store.getState().openBill).toHaveLength(2);
  });
});

describe('a number in another kind of line never changes the bill', () => {
  it.each(['रमेश वर्मा ने 200 दिए', '200 उधार कर दो रमेश वर्मा का', 'नहीं, UPI', 'UPI kar do'])('"%s" with Dolo on the bill leaves Dolo at 2 strips', async (line) => {
    await say('डोलो दो पत्ते');
    await say(line);
    expect(store.getState().openBill.find((l) => l.qty !== 30)).toBeUndefined();
  });
});

describe('a strength said in a delivery is part of the name, never the quantity', () => {
  it.each([
    ['Allegra 180 ke 5 patte aaye', 'Allegra 120', '180 strips'],
    ['Atorva 20 ke 10 patte aaye', 'Atorva 10', '20 strips'],
    ['Atorva 40 aaya 10 patte', 'Atorva 10', '40 strips'],
    ['Calpol 650 ke 10 patte aaye', '', '650 strips'],
  ])('"%s" is not read as %s or %s', async (line, wrongMed, wrongQty) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const r = await say(line);
    if (wrongMed) expect(r.text).not.toContain(`${wrongMed},`);
    expect(r.text).not.toContain(wrongQty);
  });
  it('"Calpol 650 ke 10 patte aaye" keeps 10 strips through the catalogue steps', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const r = await say('Calpol 650 ke 10 patte aaye');
    expect(r.text).toMatch(/Calpol 650/i);
  });
  it.each(['डोलो 650 के 20 पत्ते आए', 'dolo 650 ke 20 patte aaye', 'dolo ke 20 patte aaye'])('"%s" is still Dolo 650, 20 strips', async (line) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say(line);
    const r = await say('March 2028');
    expect(r.text).toMatch(/Dolo 650, 20 strips/);
  });
});

describe('a yes that says something more is not a plain yes', () => {
  const bills = () => store.getState().bills.length;
  it.each(['उधार कर दो', 'हाँ उधार में', 'हाँ UPI से', 'ठीक है पर UPI', 'yes credit', 'ok but upi', 'UPI कर दो'])('"%s" at the cash save question does not save it as cash', async (line) => {
    const n = bills();
    await say('दो पत्ते डोलो'); await say('नकद');
    await say(line);
    const saved = store.getState().bills.slice(n);
    expect(saved.filter((b) => b.payment === 'cash')).toHaveLength(0);
  });
  it.each(['हाँ रुको', 'ok wait', 'yes wait', 'हाँ 600', 'हाँ मैं आ रहा हूँ', 'हाँ भाई बोलो'])('"%s" at the save question does not save', async (line) => {
    const n = bills();
    await say('दो पत्ते डोलो'); await say('नकद');
    await say(line);
    expect(bills()).toBe(n);
  });
  it.each(['हाँ', 'हाँ जी', 'हां।', 'जी हाँ', 'हाँ कर दो', 'हाँ सेव कर दो', 'yes', 'ok', 'yes go ahead', 'ठीक है', 'अच्छा ठीक है', 'हाँ बिल्कुल'])('"%s" still saves', async (line) => {
    const n = bills();
    await say('दो पत्ते डोलो'); await say('नकद');
    await say(line);
    expect(bills()).toBe(n + 1);
  });
  it('"हाँ UPI से" switches the payment and asks again', async () => {
    await say('दो पत्ते डोलो'); await say('नकद');
    const r = await say('हाँ UPI से');
    expect(r.text).toMatch(/UPI/);
  });
  it('"हाँ 600" for a ₹500 payment does not record ₹500', async () => {
    const before = store.getState().ledger.length;
    await say('रमेश वर्मा ने 500 दिए');
    await say('हाँ 600');
    expect(store.getState().ledger.slice(before).filter((e) => Math.abs(e.amount) === 500)).toHaveLength(0);
  });
});

describe('a full counter walkthrough, said the ways speech really hears it', () => {
  it.each(['Meftal Spas के 10 पत्ते आए हैं', 'Meftal Spas के 10 पत्ते आए हैं जी', 'Meftal Spas के 10 पत्ते आए हुए हैं', 'Meftal Spas के 10 पत्ते आए थे', 'Meftal Spas के 10 पत्तें आए', 'Meftal Spas के 10 पत्ते आ गए', 'Meftal Spas के 10 पत्ते आ गये हैं', 'Meftal Spas की 10 पत्ते आयी'])('"%s" finds Meftal-Spas', async (line) => {
    const r = await say(line);
    expect(r.text).toContain('Meftal-Spas');
  });
  it.each(['नगद', 'कैश'])('"%s" is cash', async (line) => {
    await say('दो पत्ते डोलो');
    expect((await say(line)).text).toMatch(/नकद। बिल सेव/);
  });
  it.each(['जी', 'हान', 'सेव करो', 'सेव कर दो', 'save karo'])('"%s" at the save question saves', async (line) => {
    const n = store.getState().bills.length;
    await say('दो पत्ते डोलो'); await say('नकद');
    await say(line);
    expect(store.getState().bills.length).toBe(n + 1);
  });
  it.each(['लक्ष्मी ट्रेडर्स से आया', 'लक्ष्मी ट्रेडर्स से है', 'लक्ष्मी ट्रेडर', 'लक्ष्मीट्रेडर्स', 'लछमी ट्रेडर्स', 'लक्ष्मी ट्रेडर्स से आए'])('supplier "%s" is Lakshmi Traders', async (line) => {
    await say('Meftal Spas के 10 पत्ते आए'); await say('हाँ');
    const r = await say(line);
    expect(r.text).toMatch(/एक्सपायरी कब की है/);
    expect(store.getState().suppliers).toHaveLength(3);
  });
  it.each(['उधार पर', 'उधार में रखो', 'उधार रख लो', 'उधार में डाल दो'])('"%s" on Ramesh\'s bill puts it on his account and makes no new customer', async (line) => {
    await say('रमेश वर्मा के नाम बिल बनाओ, दो पत्ते डोलो');
    const r = await say(line);
    expect(r.text).toMatch(/रमेश वर्मा के खाते में/);
    expect(store.getState().customers).toHaveLength(4);
  });
  it.each(['रमेश वर्मा के नाम पर बनाओ', 'रमेश वर्मा के नाम पर', 'रमेश वर्मा जी'])('the bill-name answer "%s" is Ramesh Verma', async (line) => {
    await say('Electral Powder 5 add करो'); await say('दोनों');
    const r = await say(line);
    expect(r.text).toMatch(/रमेश वर्मा के बिल में जोड़ा/);
    expect(store.getState().customers).toHaveLength(4);
  });
  it.each(['दोनों', 'उधार में', 'नकद'])('"%s" at the bill-name question is not taken as a customer\'s name', async (line) => {
    await say('Electral Powder 5 add करो'); await say('दोनों');
    await say(line);
    await say('हाँ');
    expect(store.getState().customers).toHaveLength(4);
  });
  it('"रमेश शर्मा" (two customers\' names mixed) is not billed to Sharma ji', async () => {
    await say('रमेश शर्मा के नाम बिल बनाओ, दो पत्ते डोलो');
    expect(store.getState().billFor ?? null).not.toBe('शर्मा जी');
  });
  it('"रमेश शर्मा को याद दिलाओ" does not remind Sharma ji', async () => {
    const r = await say('रमेश शर्मा को याद दिलाओ');
    expect(r.share ?? '').not.toContain(encodeURIComponent('शर्मा जी'));
  });
  it('"रमेश वर्मा के नाम बिल बनाओ" alone, then the items, is Ramesh\'s bill', async () => {
    await say('रमेश वर्मा के नाम बिल बनाओ');
    const r = await say('दो पत्ते डोलो');
    expect(r.text).toMatch(/रमेश वर्मा के बिल में जोड़ा/);
  });
  it.each(['एडवान्स', 'ऐडवांस वाला', 'एडवांस'])('"%s" picks Crocin Advance and keeps Dolo', async (line) => {
    await say('रमेश वर्मा के नाम बिल बनाओ, दो पत्ते डोलो और एक क्रोसिन');
    const r = await say(line);
    expect(r.text).toMatch(/डोलो 650 2 पत्ते, क्रोसिन एडवांस 1 पत्ता। कुल ₹94/);
  });
});

describe('money and reports said the everyday way', () => {
  it.each([['शर्मा जी को 1,200 उधार दिया', '₹1,200'], ['gupta ji paid 1,000', '₹1,000'], ['Sharma ji ne 2,500 jama kiye', '₹2,500']])('"%s" asks about %s', async (line, amount) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    expect((await say(line)).text).toContain(amount);
  });
  it.each(['सुनीता दीदी का उधार हटा दो', 'शर्मा जी का उधार हटा दो', 'रमेश का उधार चुका दो'])('"%s" never offers ₹2 of credit', async (line) => {
    const r = await say(line);
    expect(r.text).not.toMatch(/₹2(?![\d,])/);
  });
  it.each(['credit list', 'udhaar list', 'उधार की लिस्ट'])('"%s" shows the credit, not the supplier order list', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    const r = await say(line);
    expect(r.nav).toBe('udhaar');
    expect(r.text).not.toMatch(/भेज दूँ|send it/i);
  });
  it.each(['उधार बताओ', 'उधारी बताओ', 'कितना पैसा बाकी है'])('"%s" answers the credit', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/उधार|बाकी/);
    expect(r.text).not.toMatch(/बिल खाली/);
  });
  // One day said ("परसों", "2 दिन पहले", "सोमवार") is that day's own report.
  it.each(['परसों की सेल', '2 दिन पहले की सेल', 'सोमवार की सेल'])('"%s" answers that one day, not today', async (line) => {
    const r = await say(line);
    expect(r.text).not.toMatch(/^आज ₹|in sales today/);
    expect(r.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it.each(['last 3 days sales', 'पिछले 15 दिन की सेल', 'this year sales', 'पिछले 14 दिन में कितना धंधा हुआ'])('"%s" is not answered with today\'s figure', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    const r = await say(line);
    expect(r.text).not.toMatch(/^आज ₹|in sales today/);
    expect(r.buttons.length).toBeGreaterThan(0);
  });
  it.each(['आज की सेल', 'कल की सेल', 'पिछले 7 दिन में कितना धंधा हुआ?', 'इस महीने की सेल'])('"%s" still answers', async (line) => {
    expect((await say(line)).text).toMatch(/₹[\d,]+ की सेल/);
  });
});

describe('with a bill open, questions and past payments are not "save this bill?"', () => {
  it.each(['आज कितना cash आया', 'कितना UPI आया आज', 'रमेश वर्मा ने पूरा उधार चुका दिया', 'रमेश वर्मा ने उधार चुका दिया'])('"%s" does not ask to save the bill', async (line) => {
    await say('डोलो दो पत्ते');
    const r = await say(line);
    expect(r.text).not.toMatch(/बिल सेव कर दूं/);
  });
  it.each(['नकद', 'कैश दिया', 'उधार में', 'रमेश वर्मा के खाते में'])('"%s" still settles the bill', async (line) => {
    await say('डोलो दो पत्ते');
    expect((await say(line)).text).toMatch(/बिल सेव कर दूं|किसके खाते में/);
  });
});

describe('orders, units and stockouts', () => {
  const zincOrder = () => store.getState().orders.find((o) => store.getState().meds.find((m) => m.id === o.medicineId)?.name === 'Zincovit' && o.status !== 'received');
  it.each(['zincovit order se hatao', 'ऑर्डर बुक से जिंकोविट हटाओ', 'remove zincovit from order'])('"%s" asks, then removes it from the order book, never from the bill', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say('डोलो दो पत्ते');
    const r = await say(line);
    expect(r.text).not.toMatch(/बिल खाली|हटा दी।/);
    await say('हाँ');
    expect(zincOrder()).toBeUndefined();
    expect(store.getState().openBill).toHaveLength(1);
  });
  it('"zincovit order se hatao" then "नहीं" keeps the order', async () => {
    await say('zincovit order se hatao'); await say('नहीं');
    expect(zincOrder()).toBeDefined();
  });
  it.each(['dolo ki 2 box aayi', 'डोलो के 2 डिब्बे आए', 'dolo 1 dabba aaya'])('"%s" is never read as tablets', async (line) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    let r = await say(line);
    if (/expiry/i.test(r.text)) r = await say('March 2028');
    expect(r.text).not.toMatch(/\d+ tablets?|\d+ गोली/);
  });
  it('"पैन 40 खत्म हो गया" then "नहीं" says the stock was left as it is', async () => {
    await say('पैन 40 खत्म हो गया');
    const r = await say('नहीं');
    expect(r.text).not.toMatch(/खत्म नोट किया/);
  });
  it('a delivery of 2 strips against an order of 10 keeps the rest on order', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('zincovit ke 2 patte aaye'); await say('march 2028'); await say('yes');
    expect(zincOrder()?.qty).toBe(8);
  });
  it('"glycomet ke 10 patte aaye" asks which of the shop\'s Glycomets, and never adds a new Glycomet', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const n = store.getState().meds.length;
    const r = await say('glycomet ke 10 patte aaye');
    expect(r.text).not.toMatch(/not on the shop's list/);
    await say('yes');
    expect(store.getState().meds.length).toBe(n);
  });
});

describe('bill edits said in passing', () => {
  it.each(['आखिरी वाला हटाओ', 'remove the last one'])('"%s" takes the last line off the bill', async (line) => {
    await say('डोलो दो पत्ते'); await say('पैन 40 एक पत्ता');
    const r = await say(line);
    expect(r.text).not.toMatch(/किसके खाते|Whose account/);
    expect(store.getState().openBill).toHaveLength(1);
  });
});

describe('part strips are whole tablets', () => {
  const dolo = () => store.getState().openBill[0]?.qty;
  it.each([['ढाई पत्ते डोलो', 38], ['आधा पत्ता डोलो', 8], ['half strip dolo', 8], ['डेढ़ पत्ता डोलो', 23]])('"%s" bills %i tablets', async (line, n) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say(line);
    expect(dolo()).toBe(n);
  });
});

describe('one medicine in place of another on the bill', () => {
  const names = () => store.getState().openBill.map((l) => store.getState().meds.find((m) => m.id === l.medicineId)!.name);
  it.each(['क्रोसिन एडवांस की जगह डोलो दो', 'क्रोसिन एडवांस नहीं, डोलो देना', 'give dolo instead of crocin advance', 'क्रोसिन एडवांस के बदले डोलो'])('"%s" swaps Crocin Advance for Dolo', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say('दो पत्ते क्रोसिन एडवांस');
    const r = await say(line);
    // A medicine said with no quantity is checked first ("डोलो 650?").
    if (r.buttons.some((x) => /^(हाँ|Yes)$/.test(x.label))) await say(store.getState().lang === 'hi' ? 'हाँ' : 'yes');
    expect(names()).toEqual(['Dolo 650']);
  });
});

describe('credit said with a twist', () => {
  it.each(['रमेश वर्मा ने 500 नहीं दिए', 'रमेश वर्मा ने अभी 500 नहीं दिए'])('"%s" offers nothing to record as paid', async (line) => {
    expect((await say(line)).text).not.toMatch(/जमा लिख दूं/);
  });
  it('"रमेश वर्मा का उधार 500 कम कर दो" is ₹500 off his credit, not ₹500 more', async () => {
    expect((await say('रमेश वर्मा का उधार 500 कम कर दो')).text).toMatch(/रमेश वर्मा से ₹500 जमा लिख दूं/);
  });
  it.each(['रमेश की पत्नी को 300 उधार दिया', 'शर्मा जी के बेटे को 200 उधार दिया'])('"%s" is not a payment by the customer', async (line) => {
    expect((await say(line)).text).not.toMatch(/जमा लिख दूं|उधार लिख दूं/);
  });
  it('paying more than is owed says so in the question', async () => {
    const r = await say('रमेश वर्मा ने 5000 दिए');
    expect(r.text).toMatch(/ज़्यादा|बाकी सिर्फ/);
  });
});

describe('a named supplier, a named bill, a new bill', () => {
  const orderOf = (name: string) => { const s = store.getState(); return s.orders.find((o) => s.meds.find((m) => m.id === o.medicineId)?.name === name && o.status === 'open'); };
  it.each(['Aastha Medicos se dolo 10 patte mangwao', 'डोलो 10 पत्ते आस्था से मंगवाओ'])('"%s" orders Dolo from Aastha Medicos', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    const r = await say(line);
    if (r.buttons.some((x) => /^(हाँ|Yes)$/.test(x.label))) await say(store.getState().lang === 'hi' ? 'हाँ' : 'yes');
    const aastha = store.getState().suppliers.find((x) => x.name === 'Aastha Medicos')!;
    expect(orderOf('Dolo 650')?.supplierId).toBe(aastha.id);
  });
  it.each(['this is for sharma ji', 'ये बिल शर्मा जी का है', 'यह शर्मा जी के लिए है'])('"%s" names the bill and adds nothing', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say('2 strip dolo');
    await say(line);
    expect(store.getState().billFor).toBe('शर्मा जी');
    expect(store.getState().openBill[0].qty).toBe(30);
  });
  it('"नया बिल शुरू करो" with a bill open asks before dropping it, and "हाँ" starts empty', async () => {
    await say('डोलो दो पत्ते');
    const r = await say('नया बिल शुरू करो');
    expect(r.text).toMatch(/खुला है/);
    expect(store.getState().openBill).toHaveLength(1);
    await say('हाँ');
    expect(store.getState().openBill).toHaveLength(0);
  });
  it('"नया बिल शुरू करो" then "नहीं" keeps the bill', async () => {
    await say('डोलो दो पत्ते'); await say('नया बिल शुरू करो'); await say('नहीं');
    expect(store.getState().openBill).toHaveLength(1);
  });
});

describe('a new medicine while "save the bill?" waits', () => {
  it('asks to save the last bill first; "हाँ" saves it and starts the next bill with the new medicine', async () => {
    const n = store.getState().bills.length;
    await say('डोलो दो पत्ते'); await say('नकद');
    const r = await say('पैन 40 एक पत्ता');
    expect(r.text).toMatch(/सेव नहीं हुआ/);
    await say('हाँ');
    const s = store.getState();
    expect(s.bills.length).toBe(n + 1);
    expect(s.bills.at(-1)!.total).toBe(66);
    expect(s.openBill.map((l) => s.meds.find((m) => m.id === l.medicineId)!.name)).toEqual(['Pan 40']);
  });
  it('"नहीं" adds the medicine to the same bill', async () => {
    await say('डोलो दो पत्ते'); await say('नकद');
    await say('पैन 40 एक पत्ता');
    await say('नहीं');
    expect(store.getState().openBill).toHaveLength(2);
  });
  it('"और एक पत्ता पैन 40 भी" is clearly the same bill: added without asking', async () => {
    await say('डोलो दो पत्ते'); await say('नकद');
    const r = await say('और एक पत्ता पैन 40 भी');
    expect(r.text).not.toMatch(/सेव नहीं हुआ/);
    expect(store.getState().openBill).toHaveLength(2);
  });
});

describe('review: the quick bill edits never fire on other lines', () => {
  const dolo = () => store.getState().openBill.find((l) => store.getState().meds.find((m) => m.id === l.medicineId)?.name === 'Dolo 650');
  it.each(['2 बजे फोन करो', 'नहीं 650 वाला', '500 का कर दो'])('"%s" leaves Dolo at 1 strip', async (line) => {
    await say('डोलो 650 एक पत्ता');
    await say(line);
    expect(dolo()?.qty).toBe(15);
  });
  it.each(['रमेश वर्मा का खाता खोलो', 'शर्मा जी को फोन करना है'])('"%s" does not rename the open bill', async (line) => {
    await say('डोलो 650 एक पत्ता');
    await say(line);
    expect(store.getState().billFor ?? null).toBeNull();
  });
  it('a named bill that was cancelled does not name the next walk-in bill', async () => {
    await say('रमेश वर्मा के नाम बिल बनाओ'); await say('बिल रद्द करो'); await say('हाँ'); await say('आज की सेल');
    await say('डोलो 650 एक पत्ता');
    expect(store.getState().billFor ?? null).toBeNull();
  });
  it('"5 गोली कर दो" sets 5 tablets with the tablet unit', async () => {
    await say('डोलो 650 एक पत्ता');
    await say('5 गोली कर दो');
    expect(dolo()).toMatchObject({ qty: 5, saleUnit: 'tablet' });
  });
  it('"डोलो की जगह क्रोसिन 650" (out of stock) keeps Dolo on the bill', async () => {
    await say('डोलो 650 एक पत्ता');
    await say('डोलो की जगह क्रोसिन 650');
    expect(dolo()).toBeDefined();
  });
  it('save-first "हाँ" keeps the saved bill\'s WhatsApp link', async () => {
    await say('डोलो दो पत्ते'); await say('नकद');
    await say('पैन 40 एक पत्ता');
    const r = await say('हाँ');
    expect(r.share).toBeTruthy();
  });
});

describe('round 2: the shortcuts fire only on their exact pattern', () => {
  const names = () => store.getState().openBill.map((l) => store.getState().meds.find((m) => m.id === l.medicineId)!.name);
  const doloQty = () => store.getState().openBill.find((l) => store.getState().meds.find((m) => m.id === l.medicineId)?.name === 'Dolo 650')?.qty;
  it.each(['डोलो दो, क्रोसिन एडवांस नहीं', 'क्रोसिन एडवांस नहीं चाहिए, डोलो ठीक है', 'क्रोसिन एडवांस नहीं है तो डोलो ही दो', 'is calpol fine instead of dolo?', 'not crocin advance, dolo is fine', 'customer wanted crocin 650 not dolo'])('"%s" never takes Dolo off the bill', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say('डोलो दो पत्ते');
    await say(line);
    expect(names()).toContain('Dolo 650');
  });
  it('"ये शर्मा जी का नहीं है" then "उधार में" + "हाँ" never puts credit on Sharma ji', async () => {
    const before = store.getState().ledger.length;
    await say('डोलो दो पत्ते'); await say('ये शर्मा जी का नहीं है'); await say('उधार में'); await say('हाँ');
    const sharma = store.getState().customers.find((c) => c.name === 'शर्मा जी')!;
    expect(store.getState().ledger.slice(before).filter((e) => e.customerId === sharma.id)).toHaveLength(0);
  });
  it.each(['शर्मा जी का फोन आया था', 'शर्मा जी कब आएंगे', 'what does sharma ji owe', 'sharma ji will pay tomorrow', 'show ramesh verma\'s old bill', 'रमेश वर्मा के खाते में मत डालना', 'रमेश वर्मा की पत्नी के लिए', 'ramesh verma\'s son'])('"%s" does not rename the open bill', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say('डोलो दो पत्ते');
    await say(line);
    expect(store.getState().billFor ?? null).toBeNull();
  });
  it.each(['10 रुपये कम कर दो', '60 रुपये कर दो', 'नहीं 500 दिए', '500 जमा कर दो', 'no, the customer paid 100', '650 कर दो', '10 पत्ते ऑर्डर कर दो', 'कल 3 बजे कर देंगे', 'no not 3', 'डोलो 650 कर दो'])('"%s" leaves Dolo at 2 strips', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say('डोलो दो पत्ते');
    await say(line);
    expect(doloQty()).toBe(30);
  });
  it.each(['पिछला बिल हटाओ', 'आखिरी ऑर्डर हटाओ', 'remove last month\'s order', 'पिछली बार वाला उधार हटाओ'])('"%s" does not remove the last bill line', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    await say('डोलो दो पत्ते');
    await say(line);
    expect(names()).toContain('Dolo 650');
  });
  it.each(['डोलो 3 पत्ते कर दो', 'make it 3'])('"%s" at the save question changes this bill, not a new one', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    const n = store.getState().bills.length;
    await say('डोलो दो पत्ते'); await say(store.getState().lang === 'hi' ? 'नकद' : 'cash');
    await say(line);
    expect(store.getState().bills.length).toBe(n);
    expect(doloQty()).toBe(45);
  });
  it.each(['save it', 'yes save it', 'do it'])('"%s" at the save question saves, with no extra Dolo', async (line) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const n = store.getState().bills.length;
    await say('dolo 2 strips'); await say('cash');
    await say(line);
    expect(store.getState().bills.length).toBe(n + 1);
    expect(store.getState().openBill).toHaveLength(0);
  });
  it.each(['order 10 strips dolo from mehta traders', 'order 10 strips dolo, not from aastha medicos'])('"%s" does not pick a supplier from a shared word or a "not"', async (line) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const r = await say(line);
    if (r.buttons.some((x) => x.label === 'Yes')) await say('yes');
    const s = store.getState();
    const o = s.orders.find((x) => s.meds.find((m) => m.id === x.medicineId)?.name === 'Dolo 650' && x.status === 'open');
    const aastha = s.suppliers.find((x) => x.name === 'Aastha Medicos')!;
    if (o) expect(o.supplierId === aastha.id && /not/.test(line)).toBe(false);
    expect(r.text).not.toMatch(/from Lakshmi Traders|from Aastha Medicos/);
  });
  it.each(['sakshi traders', 'rashmi traders', 'asthana medicos', 'shreeram distributors'])('supplier "%s" is not matched to a known one', async (line) => {
    await say('Meftal Spas के 10 पत्ते आए'); await say('हाँ');
    const r = await say(line);
    expect(r.text).toMatch(/नया सप्लायर/);
  });
  it.each(['हाँ बना दो', 'हाँ बस', 'हाँ बस इतना ही', 'हाँ जी सर', 'हाँ सेव कर दो ना', 'yes confirm', 'yes that\'s right', 'sure, save the bill'])('"%s" saves at the save question', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    const n = store.getState().bills.length;
    await say('डोलो दो पत्ते'); await say(store.getState().lang === 'hi' ? 'नकद' : 'cash');
    await say(line);
    expect(store.getState().bills.length).toBe(n + 1);
  });
  it('"हाँ उधार लिख दो" at "₹300 उधार लिख दूं?" writes it', async () => {
    const before = store.getState().ledger.length;
    await say('शर्मा जी को 300 उधार दिया');
    await say('हाँ उधार लिख दो');
    expect(store.getState().ledger.length).toBe(before + 1);
  });
  it.each([['souvik kar', 'souvik kar'], ['ravi do', 'ravi do'], ['अमित बना', 'अमित बना']])('the new customer "%s" keeps the whole name', async (said, kept) => {
    store.setLang(/[ऀ-ॿ]/.test(said) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(said) ? 'hi' : 'en');
    await say('Electral Powder 5 add करो'); await say('दोनों');
    const r = await say(said);
    expect(r.text).toContain(kept);
  });
  it('"बाकी नकद" with a bill open is cash', async () => {
    await say('डोलो दो पत्ते');
    expect((await say('बाकी नकद')).text).toMatch(/नकद। बिल सेव/);
  });
  it.each(['last 30 days sales', 'this week\'s sales'])('"%s" answers the right period', async (line) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    expect((await say(line)).text).toMatch(/last (30|7) days/);
  });
});

describe('round 2: the demo said other natural ways', () => {
  it.each(['दे दो', 'डाल दो', 'जोड़ दो', 'करो'])('"%s" is a yes to "डोलो 650 है, वो दे दूं?"', async (line) => {
    await say('क्रोसिन 650 एक पत्ता');
    const r = await say(line);
    expect(store.getState().openBill.some((l) => l.medicineId === 'dolo650')).toBe(true);
    expect(r.text).not.toMatch(/ऑर्डर में डालूं/);
  });
  it.each(['बाद में देंगे', 'बाद में दूंगा', 'कल देंगे'])('"%s" on Ramesh\'s bill is credit', async (line) => {
    await say('रमेश वर्मा के नाम बिल बनाओ, दो पत्ते डोलो');
    expect((await say(line)).text).toMatch(/रमेश वर्मा के खाते में/);
  });
  it.each(['पैसे मिल गए', 'पैसे दे दिए', 'पैसे मिल गए हैं'])('"%s" with a bill open is cash', async (line) => {
    await say('दो पत्ते डोलो');
    expect((await say(line)).text).toMatch(/नकद। बिल सेव/);
  });
  it.each(['मार्च ट्वेंटी ट्वेंटी एट', 'march twenty twenty eight', 'मार्च दो हजार अट्ठाईस'])('expiry "%s" is 03/2028', async (line) => {
    await say('Meftal Spas के 10 पत्ते आए'); await say('हाँ'); await say('लक्ष्मी ट्रेडर्स');
    expect((await say(line)).text).toMatch(/03\/2028/);
  });
  it('"लक्ष्मी ट्रेडर्स, मार्च 2028" at the supplier question takes both', async () => {
    await say('Meftal Spas के 10 पत्ते आए'); await say('हाँ');
    const r = await say('लक्ष्मी ट्रेडर्स, मार्च 2028');
    expect(r.text).toMatch(/03\/2028.*Lakshmi Traders/);
  });
  it.each(['Meftal Spas के 10 पत्ते आए हैं लक्ष्मी ट्रेडर्स से', 'डोलो के 20 पत्ते आए आस्था से'])('"%s" keeps the medicine and the supplier', async (line) => {
    const r = await say(line);
    expect(r.text).not.toMatch(/नहीं मिली/);
  });
  it.each(['रमेश वर्मा को मैसेज भेजो', 'रमेश वर्मा को व्हाट्सएप करो'])('"%s" prepares the credit reminder', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/याद दिलाने का संदेश/);
  });
  it('"सबको याद दिलाओ" asks which customer, never reminds one', async () => {
    const r = await say('सबको याद दिलाओ');
    expect(r.share ?? null).toBeNull();
  });
  it.each(['टॉप सेलिंग दवाइयां', 'top selling medicines'])('"%s" answers the top sellers', async (line) => {
    store.setLang(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en'); (await import('../src/voice/say')).talkIn(/[ऀ-ॿ]/.test(line) ? 'hi' : 'en');
    expect((await say(line)).text).toMatch(/सबसे ज़्यादा बिकती|best sellers/);
  });
});

describe('round 2: an expiry said one step early', () => {
  it('"मार्च 2028" at the supplier question keeps the date and asks the supplier again, never a supplier named "मार्च 2028"', async () => {
    await say('Meftal Spas के 10 पत्ते आए'); await say('हाँ');
    const r = await say('मार्च 2028');
    expect(r.text).toMatch(/किस सप्लायर/);
    const r2 = await say('लक्ष्मी ट्रेडर्स');
    expect(r2.text).toMatch(/03\/2028/);
    expect(store.getState().suppliers).toHaveLength(3);
  });
});

describe('round 3: regressions from the sweep', () => {
  const doloQty = () => store.getState().openBill.find((l) => store.getState().meds.find((m) => m.id === l.medicineId)?.name === 'Dolo 650')?.qty;
  it('a bill opened in Ramesh\'s name keeps it through the which-Crocin question, and saves on his credit', async () => {
    const before = store.getState().bills.length;
    await say('रमेश वर्मा के नाम बिल बनाओ'); await say('दो पत्ते डोलो और एक क्रोसिन'); await say('एडवांस वाला');
    expect((await say('उधार में')).text).toMatch(/रमेश वर्मा के खाते में/);
    await say('हाँ');
    const b = store.getState().bills.at(-1)!;
    expect(store.getState().bills.length).toBe(before + 1);
    expect(b.total).toBe(94);
    expect(b.payment).toBe('udhaar');
  });
  it('a named bill keeps its name across a question in between', async () => {
    await say('रमेश वर्मा का बिल बनाओ'); await say('शर्मा जी का उधार कितना है'); await say('दो पत्ते डोलो');
    expect(store.getState().billFor).toBe('रमेश वर्मा');
  });
  it('"डोलो 3 पत्ते" while the save question waits asks to save first (the next customer)', async () => {
    await say('डोलो दो पत्ते'); await say('नकद');
    expect((await say('डोलो 3 पत्ते')).text).toMatch(/सेव नहीं हुआ/);
  });
  it.each(['डोलो एक कम कर दो', 'एक कम कर दो', '1 पत्ता कम कर दो', 'डोलो 1 पत्ता कम करो'])('"%s" takes one strip off', async (line) => {
    await say('डोलो दो पत्ते');
    await say(line);
    expect(doloQty()).toBe(15);
  });
  it('"this is not for sharma ji" adds nothing and names no one', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('2 strip dolo');
    await say('this is not for sharma ji');
    expect(doloQty()).toBe(30);
    expect(store.getState().billFor ?? null).toBeNull();
  });
  it('"हाँ डोलो वाला बिल सेव करो" saves the bill as it is', async () => {
    const n = store.getState().bills.length;
    await say('डोलो दो पत्ते'); await say('नकद');
    await say('हाँ डोलो वाला बिल सेव करो');
    expect(store.getState().bills.length).toBe(n + 1);
    expect(store.getState().bills.at(-1)!.total).toBe(66);
  });
  it('"nahi" at a which-one question backs out', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('glycomet ke 10 patte aaye');
    expect((await say('nahi')).text).toMatch(/OK/);
  });
  it.each(['रमेश वर्मा ने आधा दिया', 'मोदी जी ने 500 करोड़ दिए'])('"%s" offers no odd amount', async (line) => {
    expect((await say(line)).text).not.toMatch(/₹0\.5|₹500 जमा/);
  });
  it('a name said alone reads the bill back with the payment buttons', async () => {
    await say('डोलो दो पत्ते');
    const r = await say('रमेश वर्मा');
    expect(r.text).toMatch(/कुल ₹66/);
    expect(r.buttons.length).toBeGreaterThan(0);
  });
  it.each([['one and a half strip dolo', 23], ['1.5 strips dolo', 23]])('"%s" bills %i tablets', async (line, n) => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say(line);
    expect(doloQty()).toBe(n);
  });
  it('expiry "3.28" is still March 2028', async () => {
    await say('Meftal Spas के 10 पत्ते आए'); await say('हाँ'); await say('लक्ष्मी ट्रेडर्स');
    expect((await say('3.28')).text).toMatch(/03\/2028/);
  });
  it.each(['मार्च दो हज़ार अट्ठाइस', 'मार्च दो हजार अठाईस'])('expiry "%s" is March 2028', async (line) => {
    await say('Meftal Spas के 10 पत्ते आए'); await say('हाँ'); await say('लक्ष्मी ट्रेडर्स');
    expect((await say(line)).text).toMatch(/03\/2028/);
  });
  it('"actually cash" at "whose account?" switches to cash, never a customer named "actually"', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('1 strip dolo'); await say('credit');
    const r = await say('actually cash');
    expect(r.text).toMatch(/cash\. Save the bill/);
    expect(store.getState().customers).toHaveLength(4);
  });
  it.each(['उसने 500 दिए', 'UPI से दिया'])('"%s" proposes no new customer', async (line) => {
    await say('डोलो दो पत्ते');
    const r = await say(line);
    expect(r.text).not.toMatch(/नया ग्राहक/);
  });
  it('"सुनीता दीदी का बिल भेजो" does not rename the open bill', async () => {
    await say('डोलो दो पत्ते');
    await say('सुनीता दीदी का बिल भेजो');
    expect(store.getState().billFor ?? null).toBeNull();
  });
});

describe('round 4: backing out of a bill opened in a name', () => {
  it.each(['रद्द', 'नहीं रहने दो', 'cancel', 'छोड़ो'])('"%s" after "रमेश वर्मा का बिल बनाओ" drops the name', async (line) => {
    await say('रमेश वर्मा का बिल बनाओ');
    await say(line);
    await say('डोलो 2 पत्ते');
    expect(store.getState().billFor ?? null).toBeNull();
  });
});
