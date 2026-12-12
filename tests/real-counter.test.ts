// A real shop day, mostly Hindi and Hinglish as a recogniser writes it (Devanagari, Latin and both in one line).
// Each describe is one cause found by running 160 fresh conversations through the app as it ships (rules, no AI).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let intents: typeof import('../src/domain/intents');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  intents = await import('../src/domain/intents');
  await store.init();
  store.setLang('hi');
});

const say = (t: string) => conv.handleAsync(t);
const lines = async (...ls: string[]) => { let r = await say(ls[0]); for (const l of ls.slice(1)) r = await say(l); return r; };
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const onBill = (n: string) => store.getState().openBill.find((l) => l.medicineId === med(n).id)?.qty ?? 0;
const ordered = (n: string) => store.getState().orders.filter((o) => o.medicineId === med(n).id && o.status === 'open').reduce((t, o) => t + o.qty, 0);
const stock = (n: string) => store.getState().batches.filter((b) => b.medicineId === med(n).id).reduce((t, b) => t + b.qty, 0);
const cust = (n: string) => store.getState().customers.find((c) => c.name === n);
const owes = (n: string) => store.getState().ledger.filter((e) => e.customerId === cust(n)?.id).reduce((t, e) => t + e.amount, 0);
const all = () => { const s = store.getState(); return JSON.stringify([s.ledger.length, s.bills.length, s.orders.map((o) => [o.medicineId, o.qty, o.status]), s.openBill, s.demand.length, s.stockouts.length, s.customers.length, s.batches.map((b) => b.qty)]); };
const parse = (t: string) => intents.interpret(t, { pending: null, meds: store.getState().meds, customers: store.getState().customers, suppliers: store.getState().suppliers, lang: 'hi' } as never);

describe('a line that takes a medicine off the bill never adds it', () => {
  it('"paanch din? toh augmentin nikaal do": the five is days, and Augmentin comes off', async () => {
    await lines('Augmentin 625 teen patte', 'aunty doctor ne kitne din ka likha hai?');
    await say('paanch din? toh augmentin nikaal do');
    await say('हाँ');
    expect(onBill('Augmentin 625')).toBe(0);
  });
  for (const [first, line, gone] of [
    ['Volini gel ek tube', 'Volini nikaal do, ghar pe rakhi hai unke', 'Volini Gel'],
    ['Combiflam ek patta', 'Combiflam nahi chahiye inko, hata do', 'Combiflam'],
    ['Wolini gel भी एक', 'अरे वोलीनी नहीं चाहिए उनको निकालो', 'Volini Gel'],
    ['Montair 10 ek patta', 'doctor ne LC likha hai, ye wala hatao', 'Montair 10'],
    ['डोलो 650 के दो पत्ते', 'डोलो हटा दो बच्चे के लिए सिरप लेंगे', 'Dolo 650'],
  ] as const) {
    it(`"${line}" takes ${gone} off, adds nothing`, async () => {
      await say(first);
      const was = onBill(gone);
      expect(was).toBeGreaterThan(0);
      await say(line);
      await say('हाँ');
      expect(onBill(gone)).toBe(0);
      expect(store.getState().openBill.every((l) => l.medicineId === med(gone).id ? false : true)).toBe(true);
    });
  }
  it('"Disprin hata do, Calpol hi lenge": Disprin off, Calpol stays as it was', async () => {
    await lines('Disprin ki chaar goli', 'aur Calpol ka ek patta');
    const calpol = onBill('Calpol 500');
    await say('Disprin hata do, Calpol hi lenge');
    await say('हाँ');
    expect(onBill('Disprin')).toBe(0);
    expect(onBill('Calpol 500')).toBe(calpol);
  });
});

describe('a question never puts anything on the bill', () => {
  for (const line of ['Do we have Benadryl syrup?', 'क्या Atorva 10 bill में add करूँ', 'Pan D capsule है क्या', 'Benadryl hai kya', 'is there any Volini gel left']) {
    it(`"${line}"`, async () => {
      await say('Ecosprin 75 दो strip');
      const before = all();
      await say(line);
      expect(all()).toBe(before);
    });
  }
});

describe('after the order book, a medicine with a number is more for the order book', () => {
  it('"Augmentin bhi paanch" after an order orders 5', async () => {
    await say('Azithral के 10 पत्ते ऑर्डर में डालो');
    await say('Augmentin bhi paanch');
    expect(ordered('Augmentin 625')).toBe(5);
    expect(onBill('Augmentin 625')).toBe(0);
  });
  it('"वोलिनी भी दस" after an order orders 10', async () => {
    await say('डाइजीन दो दर्जन ऑर्डर में लिख लो');
    await say('वोलिनी भी दस');
    expect(ordered('Volini Gel')).toBe(10);
  });
  it('"और Montair LC भी पाँच" after an order orders 5', async () => {
    await say('order book में Pan 40 दस strip डालो');
    await say('और Montair LC भी पाँच');
    expect(ordered('Montair LC')).toBe(5);
  });
  it('"allegra bhi paanch likh lo" after an order asks to make Allegra 5 (it was already ordered), never 1', async () => {
    expect(ordered('Allegra 120')).toBeGreaterThan(0);
    await say('montair lc ke das patte order mein daal do');
    const r = await say('allegra bhi paanch likh lo');
    expect(r.text).toMatch(/5/);
    await say('हाँ');
    expect(ordered('Allegra 120')).toBe(5);
  });
  it('"Montair 10 पाँच पत्ते और जोड़ दो" after reading the order book goes in the order book', async () => {
    await say('ऑर्डर में क्या क्या लिखा है अभी');
    await say('Montair 10 पाँच पत्ते और जोड़ दो');
    await say('हाँ');
    expect(ordered('Montair 10')).toBe(5);
    expect(onBill('Montair 10')).toBe(0);
  });
  it('"Add five more Thyronorm" after reading the order book', async () => {
    store.setLang('en');
    const was = ordered('Thyronorm 50');
    await say("What's in the order book so far?");
    await say('Add five more Thyronorm');
    await say('yes');
    expect(ordered('Thyronorm 50')).toBe(was + 5);
  });
  it('"Norflox TZ दस पत्ते" with the order screen just opened', async () => {
    await say('ऑर्डर वाली स्क्रीन खोलो');
    await say('Norflox TZ दस पत्ते');
    await say('हाँ');
    expect(ordered('Norflox TZ')).toBe(10);
    expect(onBill('Norflox TZ')).toBe(0);
  });
  it('a sale word still makes it a sale', async () => {
    await say('ऑर्डर में क्या क्या लिखा है अभी');
    await say('Montair 10 पाँच पत्ते बिल में डालो');
    expect(onBill('Montair 10')).toBe(5 * 15);
  });
});

describe('after stock came in, the next medicine with a number is stock coming in too', () => {
  for (const [first, line, name] of [
    ['dolo six fifty ke bees patte aaye batch DL2231 expiry march 2027', 'pan forty bhi das patta', 'Pan 40'],
    ['Augmentin 625 दस strip आए batch AU441 expiry June 2027', 'Wolini gel बारह tube भी', 'Volini Gel'],
  ] as const) {
    it(`"${line}" never goes on the bill`, async () => {
      await say(first);
      await say('हाँ');
      const was = stock(name);
      let r = await say(line);
      expect(store.getState().openBill.length).toBe(0);
      // The stock flow asks what it still needs (expiry, then a yes): answered as an owner would.
      for (let i = 0; i < 3 && stock(name) === was; i++) r = await say(/कब की है|when does/i.test(r.text) ? 'मार्च 2028' : 'हाँ');
      expect(stock(name)).toBeGreaterThan(was);
    });
  }
});

describe('talk that is not for the app changes nothing and offers nothing', () => {
  for (const line of ['विक्स की गोली लो खिच खिच दूर करो', 'Raju, Electral peeche wale dabbe mein hai, le aa', 'आंटी को सर दर्द है कुछ दे दो',
    'रमेश वर्मा के खाते में ढाई सौ रुपये उधार जोड़ा गया', 'sunita didi ke khate mein teen sau rupaye jod diye',
    'Vicks Vaporub Volini Gel Cetzine add हो गए total दो सौ दस रुपये', 'allegra 120 ke do patte bache hain', 'बिल में जोड़ दिया कुल 66 रुपये']) {
    it(`"${line}"`, async () => {
      await say('Ecosprin 75 दो strip');
      const before = all();
      const r = await say(line);
      await say('हाँ');
      expect(all()).toBe(before);
      expect(r.text).not.toMatch(/लोसार|Losar/);
    });
  }
  it('"... bus आ गई" is a sale, not stock arriving', async () => {
    await say('हाँ तो Dolo 650 के दो strip जल्दी करो भैया bus आ गई');
    expect(onBill('Dolo 650')).toBe(30);
  });
});

describe('the bill total, asked any way, with a bill open', () => {
  for (const line of ['kitna?', 'kitne ka hua', 'कितना बना', 'hisaab karo', 'कितने का बिल बना', 'कितने हुए', 'कितने हुए सब मिला के', 'How much is it?', 'हिसाब बताओ', 'total kitna', 'कुल कितना हुआ भैया']) {
    it(`"${line}"`, async () => {
      await say('डोलो 650 के दो पत्ते');
      const before = all();
      const r = await say(line);
      expect(r.text).toMatch(/₹66/);
      expect(r.text).not.toMatch(/ग्राहक नहीं मिला|not found/);
      expect(all()).toBe(before);
    });
  }
});

describe('the morning summary, asked any way', () => {
  for (const line of ['सुबह का हाल बताओ, आज का summary', "Give me today's briefing", 'Morning summary please', 'Chalo din shuru karte hain, aaj ka brief do', 'गुड मॉर्निंग, आज का ब्रीफ सुनाओ', 'सुबह की report सुनाओ', 'aaj ka summary batao']) {
    it(`"${line}"`, () => expect(parse(line).type).toBe('brief'));
  }
});

describe('questions about everyone and the best sellers', () => {
  for (const line of ['किस किस का उधार बाकी है', 'किस किस का udhaar बाकी है', 'kis kis ka udhaar baaki hai']) it(`"${line}"`, () => expect(parse(line).type).toBe('ask.udhaarAll'));
  for (const line of ['Sabse zyada kya nikal raha hai', 'सबसे ज़्यादा क्या निकल रहा है', 'kaunsi dawai sabse zyada chal rahi hai']) it(`"${line}"`, () => expect(parse(line).type).toBe('ask.top'));
});

describe('a short follow-up keeps the question before it', () => {
  for (const [first, line, period] of [
    ['How much did we sell today', 'And yesterday?', 'yesterday'],
    ['कल कितने की sale हुई थी', 'और आज अभी तक', 'today'],
    ['aaj kitne ka maal bika', 'aur is mahine ab tak', 'month'],
    ['What did we do this week in sales?', 'And how does this month look', 'month'],
    ['आज की बिक्री कितनी हुई', 'और कल की', 'yesterday'],
  ] as const) {
    it(`"${line}" after "${first}" is ${period}'s sales`, async () => {
      const want = (await say(period === 'today' ? 'आज की सेल कितनी हुई' : period === 'yesterday' ? 'कल की सेल कितनी हुई' : 'इस महीने की सेल कितनी हुई')).text.match(/₹[\d,]+/)?.[0];
      await say(first);
      const r = await say(line);
      expect(want).toBeTruthy();
      expect(r.text).toContain(want!);
    });
  }
});

describe('credit, said about the customer just talked about', () => {
  for (const [first, line] of [['शर्मा जी 500 दे गए हैं', 'अब उनका कितना बाकी है'], ['Gupta जी साढ़े तीन सौ दे गए हैं', 'अब उनका कितना balance बाकी है'], ['गुप्ता जी ने साढ़े तीन सौ दिए उधार के', 'अब कितना बाकी है उनका']] as const) {
    it(`"${line}" gives that customer's balance`, async () => {
      await say(first);
      await say('हाँ');
      const r = await say(line);
      const who = first.includes('शर्मा') ? 'शर्मा जी' : 'गुप्ता जी';
      expect(r.text).toContain(who);
      expect(r.text).toMatch(/बाकी/);
    });
  }
  it('"What does she still owe" after Sunita paid', async () => {
    store.setLang('en');
    await say('Sunita didi paid 300 towards her account');
    await say('yes');
    const r = await say('What does she still owe');
    expect(r.text).toMatch(/सुनीता दीदी/);
  });
  it('"वो आज 2000 जमा कर गया" after asking about Ramesh is Ramesh paying, never a customer called वो', async () => {
    const was = owes('रमेश वर्मा');
    await say('रमेश वर्मा का हिसाब बताओ');
    await say('वो आज 2000 जमा कर गया');
    await say('हाँ');
    expect(cust('वो')).toBeUndefined();
    expect(owes('रमेश वर्मा')).toBe(was - 2000);
  });
  it('"पूरा दे गए, 2350" after asking about Sharma ji', async () => {
    const was = owes('शर्मा जी');
    await say('शर्मा जी का कितना निकलता है');
    await say('पूरा दे गए, 2350');
    await say('हाँ');
    expect(owes('शर्मा जी')).toBe(was - 2350);
  });
});

describe('putting the open bill on a customer\'s account', () => {
  for (const [first, line, who] of [
    ['Ecosprin 75 bhi ek patta', 'Sunita didi ke khaate mein likh do', 'सुनीता दीदी'],
    ['Cipcal 500 एक strip', 'दीदी के udhaar में लिख दो', 'सुनीता दीदी'],
    ['Gupta ji ke liye Telma 40 ek patta', 'ye bhi unke khaate mein', 'गुप्ता जी'],
  ] as const) {
    it(`"${line}" goes on ${who}'s account`, async () => {
      const was = owes(who);
      const customers = store.getState().customers.length;
      await say(first);
      await say(line);
      await say('हाँ');
      expect(store.getState().customers.length).toBe(customers);
      expect(owes(who)).toBeGreaterThan(was);
    });
  }
  it('"Put it on his account" after Ramesh is named', async () => {
    store.setLang('en');
    const was = owes('रमेश वर्मा');
    await say('Ramesh Verma wants Losar 50 one strip');
    await say('Put it on his account');
    await say('yes');
    expect(owes('रमेश वर्मा')).toBeGreaterThan(was);
  });
});

describe('credit for a new customer, said in a recogniser\'s words', () => {
  it('"Bablu ko 250 udhaar likho" adds Bablu (as said, not lower case) and his 250', async () => {
    await say('Bablu ko 250 udhaar likho');
    await say('हाँ');
    await say('हाँ');
    expect(owes('Bablu')).toBe(250);
  });
  it('"पिंटू को 1 50 उधार दिए": "1 50" is 150', async () => {
    await say('पिंटू को 1 50 उधार दिए');
    await say('हाँ');
    await say('हाँ');
    expect(owes('पिंटू')).toBe(150);
  });
  it('"सलीम भाई को 450 का सामान उधार दिया, लिख लो" asks to add Salim bhai', async () => {
    const r = await say('सलीम भाई को 450 का सामान उधार दिया, लिख लो');
    expect(r.text).toMatch(/सलीम/);
  });
  it('"Sunita दीदी आई थी, डेढ़ सौ दे गई" is Sunita paying 150', async () => {
    const was = owes('सुनीता दीदी');
    await say('Sunita दीदी आई थी, डेढ़ सौ दे गई');
    await say('हाँ');
    expect(owes('सुनीता दीदी')).toBe(was - 150);
  });
  it('"Ramesh Verma came by, paid 1000 cash" is Ramesh paying 1000', async () => {
    store.setLang('en');
    const was = owes('रमेश वर्मा');
    await say('Ramesh Verma came by, paid 1000 cash');
    await say('yes');
    expect(owes('रमेश वर्मा')).toBe(was - 1000);
  });
});

describe('stock coming in, with boxes, batch and expiry said as printed', () => {
  for (const [line, name, strips, batch] of [
    ['Azithral 500, batch AZ7781 expiry 03/28 ke 10 patte aaye', 'Azithral 500', 10, 'AZ7781'],
    ['टेल्मा 40, दो डब्बे, हर डब्बे में 10 पत्ते, batch TL5512, एक्सपायरी जून 2028 आए हैं', 'Telma 40', 20, 'TL5512'],
    ['Metrogyl 400 ka ek box aaya, 20 patte wala, batch MG6603, exp 04/28', 'Metrogyl 400', 20, 'MG6603'],
    ['Cipcal 500 के 25 strip आए, batch number CP 1190, expiry January 2028', 'Cipcal 500', 25, 'CP1190'],
  ] as const) {
    it(`"${line}"`, async () => {
      const was = stock(name);
      await say(line);
      await say('हाँ');
      expect(stock(name) - was).toBe(strips * med(name).packSize);
      expect(store.getState().batches.some((b) => b.medicineId === med(name).id && b.batchNo === batch)).toBe(true);
    });
  }
});

describe('taking back the last thing, said any way', () => {
  for (const [first, line] of [
    ['Omez 20 एक पत्ता', 'पहले वाला गलत डाला, वो वापस लो'],
    ['Montair LC ek patta', 'arre galat ho gaya, wapas karo'],
  ] as const) {
    it(`"${line}"`, async () => {
      await say(first);
      expect(store.getState().openBill.length).toBe(1);
      await say(line);
      await say('हाँ');
      expect(store.getState().openBill.length).toBe(0);
    });
  }
});

describe('"I meant" another medicine', () => {
  it('"Undo that, I meant Pantocid" puts Pantocid 40 in place of Pan 40, same two strips, after a yes', async () => {
    store.setLang('en');
    await say('Pan 40, two strips');
    await say('Undo that, I meant Pantocid');
    expect(onBill('Pan 40')).toBe(30);
    await say('yes');
    expect(onBill('Pan 40')).toBe(0);
    expect(onBill('Pantocid 40')).toBe(30);
  });
});

describe('a missed sale, explained', () => {
  for (const [first, line, name] of [
    [null, 'Zincovit khatam hai na? ek madam maang rahi thi, likh lo', 'Zincovit'],
    ['Allegra 120 कितनी बची है?', 'इनको पाँच पत्ते चाहिए थे, दो ही हैं, demand में लिख लो', 'Allegra 120'],
    ['Montair LC के दो पत्ते', 'customer को पाँच strip चाहिए थे बाकी नहीं थे miss sale में लिख लो', 'Montair LC'],
    ['Crocin 650 stock में है?', 'ठीक है लिख लो कस्टमर ने क्रोसिन 650 माँगी थी', 'Crocin 650'],
  ] as const) {
    it(`"${line}" notes ${name} as missed`, async () => {
      if (first) await say(first);
      const was = store.getState().demand.filter((d) => d.medicineId === med(name).id).length + store.getState().stockouts.filter((d) => d.medicineId === med(name).id).length;
      await say(line);
      await say('हाँ');
      const now = store.getState().demand.filter((d) => d.medicineId === med(name).id).length + store.getState().stockouts.filter((d) => d.medicineId === med(name).id).length;
      expect(now).toBeGreaterThan(was);
    });
  }
});

describe('a line the recogniser cut in two', () => {
  it('"शेलकाल के" then "दो पत्ते" is two strips of Shelcal', async () => {
    await say('शेलकाल के');
    await say('दो पत्ते');
    expect(onBill('Shelcal 500')).toBe(30);
  });
});

// A second, held-out round: 45 conversations written by someone who had not seen the code. Each test below is one cause.
describe('held-out: nothing saved that was not asked for', () => {
  it('"aur omez 20 ka bhi" after a stock question asks Omez 20\'s stock, and bills nothing', async () => {
    await say('pan 40 ka stock batao');
    const r = await say('aur omez 20 ka bhi');
    expect(store.getState().openBill.length).toBe(0);
    expect(r.text).toMatch(/ओमेज 20: \d+ पत्ते/);
  });
  it('"ye dolo 650 wali pichhli baar bhi li thi na" is talk about last time, not a sale', async () => {
    await say('ye dolo 650 wali pichhli baar bhi li thi na');
    expect(store.getState().openBill.length).toBe(0);
  });
  it('a bare "do patta" right after a medicine added with no quantity sets it to two', async () => {
    await say('combiflam dena');
    expect(onBill('Combiflam')).toBe(20);
    await say('do patta');
    expect(onBill('Combiflam')).toBe(40);
  });
  it('"haan wahi do patta" after talk about Dolo 650 bills two strips once', async () => {
    await say('ye dolo 650 wali pichhli baar bhi li thi na');
    await say('haan wahi do patta');
    expect(onBill('Dolo 650')).toBe(30);
  });
  it('"sharma ji ko bol do ki dolo 650 aa gayi hai" is a message to pass on: no stock-in is started', async () => {
    const before = all();
    const r = await say('sharma ji ko bol do ki dolo 650 aa gayi hai');
    expect(r.text).not.toMatch(/एक्सपायरी/);
    expect(all()).toBe(before);
  });
});

describe('held-out: stock arriving from a supplier not on the list', () => {
  it('"... supplier mehta pharma" names the supplier', () => {
    const i = parse('maal aaya zincovit 50 patte batch ZN2231 expiry march 2027 supplier mehta pharma') as { type: string; supplierName: string | null; qty: number; batchNo: string; expiry: string };
    expect(i.type).toBe('stockin');
    expect(i.supplierName?.toLowerCase()).toBe('mehta pharma');
    expect([i.qty, i.batchNo, i.expiry]).toEqual([50, 'ZN2231', '2027-03']);
  });
  it('"... exp 08 2027 sharma agencies se" names only the supplier before से', () => {
    const i = parse('pantocid 40 ka stock aaya 30 patta batch P4410 exp 08 2027 sharma agencies se') as { type: string; supplierName: string | null; qty: number; batchNo: string; expiry: string; medicine: { id: string } | null };
    expect(i.type).toBe('stockin');
    expect(i.medicine?.id).toBe('pantocid40');
    expect(i.supplierName?.toLowerCase()).toBe('sharma agencies');
    expect([i.qty, i.batchNo, i.expiry]).toEqual([30, 'P4410', '2027-08']);
  });
});

describe('held-out: understood the way the counter means it', () => {
  it('"arre do kar do" answering "पैन 40?" takes Pan 40 at two strips', async () => {
    await say('पेन 40 एक पत्ता');
    await say('arre do kar do');
    expect(onBill('Pan 40')).toBe(30);
  });
  it('"nahi cipcal de do" right after Shelcal puts Cipcal in its place, after a yes', async () => {
    await say('shelcal 500 ek patta');
    await say('nahi cipcal de do');
    await say('हाँ');
    expect(onBill('Shelcal 500')).toBe(0);
    expect(onBill('Cipcal 500')).toBe(15);
  });
  it('"सुनीता दीदी को उधार" with no bill yet starts her bill, and "udhaar" later puts it on her account', async () => {
    const was = owes('सुनीता दीदी');
    const r = await say('सुनीता दीदी को उधार');
    expect(r.text).toMatch(/सुनीता दीदी/);
    await say('digene ek bottle limcee ek patta');
    await say('udhaar');
    await say('हाँ');
    expect(owes('सुनीता दीदी')).toBeGreaterThan(was);
  });
  it('"accha ek aunty aayi thi allegra 120 maang rahi thi nahi tha" notes Allegra 120 as missed (an aunty came, no stock did)', async () => {
    const was = store.getState().demand.filter((d) => d.medicineId === med('Allegra 120').id).length;
    const r = await say('accha ek aunty aayi thi allegra 120 maang rahi thi nahi tha');
    expect(r.text).not.toMatch(/एक्सपायरी|लिस्ट में नहीं/);
    await say('हाँ');
    expect(store.getState().demand.filter((d) => d.medicineId === med('Allegra 120').id).length).toBeGreaterThan(was);
  });
  it('"allegra 180 maang rahi thi nahi tha" (a strength the shop does not keep) is not noted against Allegra 120', async () => {
    const was = store.getState().demand.length;
    await say('allegra 180 maang rahi thi nahi tha');
    expect(store.getState().demand.length).toBe(was);
  });
  it('"is hafte ka top seller kya hai" asks the week\'s top sellers', () => {
    expect(parse('is hafte ka top seller kya hai')).toMatchObject({ type: 'ask.top' });
  });
  it('"good morning batao aaj ka brief" is the brief', () => {
    expect(parse('good morning batao aaj ka brief')).toMatchObject({ type: 'brief' });
  });
  it('"unka bhi ek aur" after Allegra 120 adds one more strip', async () => {
    await say('allegra 120 ek patta');
    await say('unka bhi ek aur');
    expect(onBill('Allegra 120')).toBe(20);
  });
  it('"uska hata do" takes off the medicine added last, after a yes', async () => {
    await say('pan 40 ek patta aur omez 20 ek patta');
    await say('uska hata do');
    await say('हाँ');
    expect(onBill('Omez 20')).toBe(0);
    expect(onBill('Pan 40')).toBe(15);
  });
});

describe('held-out: context kept across a question', () => {
  it('"combiflam dena", "kitne", "do patta": two strips, not three', async () => {
    await lines('combiflam dena', 'kitne', 'do patta');
    expect(onBill('Combiflam')).toBe(40);
  });
  it('"sharma ji ko bol do ki dolo 650 aa gayi hai" then "unka khata dekh lo" is Sharma ji\'s balance', async () => {
    await say('sharma ji ko bol do ki dolo 650 aa gayi hai');
    const r = await say('unka khata dekh lo');
    expect(r.text).toMatch(/शर्मा जी/);
  });
});

// A third round: a second held-out set of 50, written fresh. Each test is one cause it found.
describe('held-out 2: wrong saves and wrong read-backs', () => {
  it('"isko do kar do" after Omez 20 one strip makes it two strips, not three', async () => {
    await say('omez 20 ek patta');
    await say('isko do kar do');
    await say('हाँ');
    expect(onBill('Omez 20')).toBe(30);
  });
  it('"ye sab sharma ji ke khate me" puts the bill on Sharma ji, never a new customer "sab sharma ji"', async () => {
    const n = store.getState().customers.length;
    await lines('glycomet gp 1 do patta', 'ye sab sharma ji ke khate me');
    const r = await say('हाँ');
    expect(store.getState().customers.length).toBe(n);
    expect(r.text).toMatch(/शर्मा जी|सेव/);
  });
  it('"okacet maanga tha khatam tha likh lo" notes a missed sale and leaves the stock alone', async () => {
    const before = stock('Okacet');
    const was = store.getState().demand.filter((d) => d.medicineId === med('Okacet').id).length;
    await say('okacet maanga tha khatam tha likh lo');
    await say('हाँ');
    expect(stock('Okacet')).toBe(before);
    expect(store.getState().demand.filter((d) => d.medicineId === med('Okacet').id).length).toBeGreaterThan(was);
  });
  it('"lakshmi traders ka maal aaya telma 40 ..." reads Lakshmi Traders as the supplier', () => {
    const i = parse('lakshmi traders ka maal aaya telma 40 pachas patta batch T907 expiry december 2027') as { supplierName: string | null; qty: number };
    expect(i.supplierName?.toLowerCase()).toBe('lakshmi traders');
    expect(i.qty).toBe(50);
  });
  it('"pehle wala hata do" with Losar then Atorva on the bill takes off Losar, the first', async () => {
    await lines('losar 50 ek patta', 'atorva 10 ek patta');
    const r = await say('pehle wala hata do');
    expect(r.text).toMatch(/लोसार/);
    await say('हाँ');
    expect(onBill('Losar 50')).toBe(0);
    expect(onBill('Atorva 10')).toBe(15);
  });
});

describe('held-out 2: understood without asking twice', () => {
  it('"montair hata do" with only Montair 10 on the bill takes it off, without asking 10 or LC', async () => {
    await say('montair 10 ek patta telma 40 do patta');
    await say('montair hata do');
    await say('हाँ');
    expect(onBill('Montair 10')).toBe(0);
    expect(onBill('Telma 40')).toBe(30);
  });
  it('"accha ek patta de do" answers a read-back about Dolo 650 with one strip', async () => {
    await say('arre parcha dekho doctor ne likha hai dolo 650 din mein do baar khane ke baad paanch din');
    await say('accha ek patta de do');
    expect(onBill('Dolo 650')).toBe(15);
  });
  it('"aur order book me bhi daal do" after Allegra 120\'s stock puts Allegra 120 in the order book', async () => {
    await say('allegra 120 kitna hai');
    const r = await say('aur order book me bhi daal do');
    expect(r.text).toMatch(/एलेग्रा 120/);
  });
});

describe('held-out 2 regressions: a missed sale in one clause does not take the sale in the other', () => {
  it('"char patey shelcal 500 laga do aur kisi ne omez 20 maangi thi, nhi thi" never notes Shelcal as missed', async () => {
    const was = store.getState().demand.filter((d) => d.medicineId === med('Shelcal 500').id).length;
    await say('haan to char patey shelcal 500 laga do aur kisi ne omez 20 maangi thi, nhi thi');
    expect(store.getState().demand.filter((d) => d.medicineId === med('Shelcal 500').id).length).toBe(was);
  });
});

describe('an English "and ..." right after an order is more for the order book', () => {
  it('"add 4 bottles of Benadryl syrup to the order book", "and 6 strips of Okacet": nothing goes on the bill', async () => {
    await say('add 4 bottles of Benadryl syrup to the order book');
    await say('and 6 strips of Okacet');
    expect(onBill('Okacet')).toBe(0);
  });
  it('"dolo 650 and crocin advance" with no order before is still a sale', async () => {
    await say('dolo 650 and crocin advance');
    expect(onBill('Dolo 650')).toBe(15);
  });
});

// A fresh review of this work ran these lines through the app. Each saved or changed something without a yes.
describe('review: a "do" that means give is not the number two', () => {
  it('"pen 40 teen patte" then "haan do" adds the three strips read back', async () => {
    await say('pen 40 teen patte');
    await say('haan do');
    expect(onBill('Pan 40')).toBe(45);
  });
  it('"Dolo 650 teen patte aur zandu balm" then "haan do" adds three strips of Dolo 650', async () => {
    await say('Dolo 650 teen patte aur zandu balm');
    await say('haan do');
    expect(onBill('Dolo 650')).toBe(45);
  });
});
describe('review: a bare quantity only sets a quantity nobody said', () => {
  it('"combiflam ek patta" then "do patta" never makes three strips', async () => {
    await lines('combiflam ek patta', 'do patta');
    expect(onBill('Combiflam')).not.toBe(60);
  });
  it('"dolo 650 dena" then "do patta" is two strips: 650 is its strength, not a quantity said', async () => {
    await lines('dolo 650 dena', 'do patta');
    expect(onBill('Dolo 650')).toBe(30);
  });
  it('"combiflam dena" then "do bottle" does not make it two tablets', async () => {
    await lines('combiflam dena', 'do bottle');
    expect(onBill('Combiflam')).toBe(20);
  });
  it('"combiflam dena" then "pachaas patte" is read back before the bill changes', async () => {
    await lines('combiflam dena', 'pachaas patte');
    expect(onBill('Combiflam')).toBe(20);
  });
  it('a declined question about Dolo ends the open quantity for Combiflam', async () => {
    await lines('combiflam dena', 'dolo 650 bees patte', 'nahi', 'do patta');
    expect(onBill('Combiflam')).toBe(20);
  });
});
describe('review: nothing is swapped or ordered without a yes', () => {
  it('"nahi bhaiya, ek dolo 650 aur de do" keeps Combiflam', async () => {
    await lines('combiflam ek patta', 'nahi bhaiya, ek dolo 650 aur de do');
    expect(onBill('Combiflam')).toBe(20);
  });
  for (const line of ['combiflam ek patta jod do', 'combiflam ek patta add karo', 'aur dolo 650 teen patte']) {
    it(`after an order, "${line}" goes into no order book without a yes`, async () => {
      await say('Azithral ke 10 patte order me daalo');
      await say(line);
      expect(ordered('Combiflam') + ordered('Dolo 650')).toBe(0);
    });
  }
  it('"wo wala dolo 650 do patta dena" after asking about Sharma ji opens no bill in his name', async () => {
    await lines('sharma ji ka kitna baaki hai', 'wo wala dolo 650 do patta dena');
    expect(store.getState().billFor ?? null).toBeNull();
  });
  it('"utne hi benadryl bhi" after five Dolo tablets adds no Benadryl without a yes', async () => {
    await lines('dolo 650 paanch goli', 'utne hi benadryl bhi');
    expect(onBill('Benadryl Syrup')).toBe(0);
  });
});
describe('review: rules that took the wrong line', () => {
  it('"mujhe bata do ki dolo 650 kitni bachi hai" is a stock question', async () => {
    const r = await say('mujhe bata do ki dolo 650 kitni bachi hai');
    expect(r.text).toMatch(/डोलो 650: \d+ पत्ते/);
  });
  it('"Zincovit khatam hai, order me daal do, maang rahe the" keeps the order', async () => {
    const r = await say('Zincovit khatam hai, order me daal do, maang rahe the');
    expect(r.text).toMatch(/ऑर्डर/);
  });
  it('"Dolo 650 do patta add karo, demand bahut hai" is about two strips, never a missed-sale note', async () => {
    const was = store.getState().demand.length;
    const r = await say('Dolo 650 do patta add karo, demand bahut hai');
    expect(r.text).toMatch(/डोलो 650 2 पत्ते/);
    expect(r.text).not.toMatch(/मिस/);
    expect(store.getState().demand.length).toBe(was);
  });
  it('"matlab dolo 650 bhi de do" never takes Combiflam off', async () => {
    await lines('combiflam ek patta', 'matlab dolo 650 bhi de do', 'हाँ');
    expect(onBill('Combiflam')).toBe(20);
  });
  it('"gupta ji ke 200 wapas karo" never undoes Sharma ji\'s payment', async () => {
    await lines('sharma ji ne 500 jama kiye', 'हाँ');
    const after = owes('शर्मा जी');
    await lines('gupta ji ke 200 wapas karo', 'हाँ');
    expect(owes('शर्मा जी')).toBe(after);
  });
  it('"dolo 650 ke 2 dabba aur 5 patte aaye" is not two boxes of five', () => {
    const i = parse('dolo 650 ke 2 dabba aur 5 patte aaye') as { qty?: number };
    expect(i.qty).not.toBe(10);
  });
});

describe('right after an order, "X jod do" could be either: asked, never guessed', () => {
  it('"thyronorm 10 botal jod do" asks about the order book, and a yes writes it there', async () => {
    await say('montair lc ke das patte order mein daal do');
    const r = await say('thyronorm 10 botal jod do');
    // Thyronorm is already on order, so the order flow reads the change back: "पहले 5 बोतल, अब 10 बोतल कर दूं?".
    expect(r.text).toMatch(/थायरोनॉर्म 50.*\?/);
    expect(onBill('Thyronorm 50')).toBe(0);
    await say('हाँ');
    expect(ordered('Thyronorm 50')).toBe(10);
  });
});

// Round 3: 60 more conversations, mostly Hindi and Hinglish as the recogniser types it, written blind.
describe('round 3: a stray number before the first medicine does not shift the quantities', () => {
  it('"ek kaam karo montair 10 ek patta telma 40 do patta aur atorva 10 ek patta": 1, 2, 1 as said', () => {
    const p = parse('ek kaam karo montair 10 ek patta telma 40 do patta aur atorva 10 ek patta');
    expect(p.type).toBe('bill.add');
    if (p.type !== 'bill.add') return;
    expect(p.items.map((x) => [x.medicine.id, x.qty])).toEqual([['montair10', 1], ['telma40', 2], ['atorva10', 1]]);
    expect(p.unknown ?? []).toEqual([]);
  });
});

describe('round 3: सवा पत्ता is one and a quarter', () => {
  for (const l of ['combiflam sava patta', 'कॉम्बिफ्लेम सवा पत्ता']) {
    it(`"${l}" puts 25 tablets of Combiflam (pack of 20)`, async () => {
      await say(l);
      expect(onBill('Combiflam')).toBe(25);
    });
  }
});

describe('round 3: "दो तीन पत्ते" is two or three: asked, never guessed', () => {
  it('"डोलो के दो तीन पत्ते दे दो" asks which, and "तीन पत्ते" answers it', async () => {
    const r = await say('डोलो के दो तीन पत्ते दे दो');
    expect(onBill('Dolo 650')).toBe(0);
    expect(r.text).toMatch(/या/);
    await say('तीन पत्ते');
    expect(onBill('Dolo 650')).toBe(45);
  });
  it('a bare "teen" answers "2 पत्ते या 3?"', async () => {
    await say('dolo do teen patte dena');
    expect(onBill('Dolo 650')).toBe(0);
    await say('teen');
    expect(onBill('Dolo 650')).toBe(45);
  });
  it('"amlokind 5 ek-do patte chahiye" adds nothing before the answer', async () => {
    await say('amlokind 5 ek-do patte chahiye');
    expect(onBill('Amlokind 5')).toBe(0);
  });
});

describe('round 3: a new quantity for the line just added, said with filler', () => {
  it('"nahi bhaiya do hi kar do" makes Dolo 2 strips (the "hi" is ही, not hello)', async () => {
    await say('dolo 650 teen patta');
    await say('nahi bhaiya do hi kar do');
    expect(onBill('Dolo 650')).toBe(30);
  });
  it('"अच्छा तीन कर दो" makes Pan 40 3 strips', async () => {
    await say('पैन फोर्टी दो पत्ते');
    await say('अच्छा तीन कर दो');
    expect(onBill('Pan 40')).toBe(45);
  });
  it('"aur ek badha do" makes Ecosprin 2 strips', async () => {
    await say('ecosprin 75 ek patta');
    await say('aur ek badha do');
    expect(onBill('Ecosprin 75')).toBe(28);
  });
});

describe('round 3: "X नहीं चाहिए" right after adding X takes it off after a yes', () => {
  it('"रहने दो शेलकैल नहीं चाहिए" asks, and a yes removes Shelcal', async () => {
    await say('शेलकैल एक पत्ता');
    const r = await say('रहने दो शेलकैल नहीं चाहिए');
    expect(r.text).toMatch(/हटा/);
    await say('हाँ');
    expect(onBill('Shelcal 500')).toBe(0);
  });
});

describe('round 3: "नहीं नहीं जीपी वन" corrects to the other strength of the same medicine', () => {
  it('Glycomet 500 is swapped for Glycomet GP 1 after a yes', async () => {
    await say('ग्लाइकोमेट पाँच सौ दो पत्ते');
    const r = await say('नहीं नहीं जीपी वन');
    expect(r.text).toMatch(/जीपी 1/);
    expect(onBill('Glycomet 500')).toBe(40);
    await say('हाँ');
    expect(onBill('Glycomet 500')).toBe(0);
    expect(onBill('Glycomet GP 1')).toBe(30);
  });
});

describe('round 3: "अगले हफ्ते" is when the rest will come, not a sales report', () => {
  for (const l of ['sharma ji ne paanch sau diye baaki agle hafte denge', 'sharma ji ne 500 diye agle hafte baaki denge']) {
    it(`"${l}" is a payment of 500 from Sharma ji`, async () => {
      const before = owes('शर्मा जी');
      await say(l);
      await say('हाँ');
      expect(owes('शर्मा जी')).toBe(before - 500);
    });
  }
});

describe('round 3: shop questions said the Hindi way', () => {
  it('"अच्छा बताओ कम क्या चल रहा है" asks what is running low', () => {
    expect(parse('अच्छा बताओ कम क्या चल रहा है')).toMatchObject({ type: 'ask.stockAll', kind: 'low' });
  });
  for (const l of ['kal ka hisaab bata do', 'कल का हिसाब बताओ']) {
    it(`"${l}" is yesterday's sales, not a customer called कल`, () => {
      expect(parse(l)).toMatchObject({ type: 'ask.sales', period: 'yesterday' });
    });
  }
});

describe('round 3: stock arriving asks how many came, not how many are wanted', () => {
  it('"लक्ष्मी ट्रेडर्स से माल आया, डोलो के बीस डिब्बे" asks how many strips came', async () => {
    const r = await say('लक्ष्मी ट्रेडर्स से माल आया, डोलो के बीस डिब्बे');
    expect(r.text).toMatch(/आए/);
    expect(r.text).not.toMatch(/चाहिए/);
  });
});

describe('round 3 review: a quantity alone changes the bill only while the talk is on the bill', () => {
  it('after "dolo hai kya", "haan do patte kar do" leaves Combiflam as it was', async () => {
    await say('combiflam ek patta');
    await say('dolo hai kya');
    await say('haan do patte kar do');
    expect(onBill('Combiflam')).toBe(20);
  });
  it('after a credit question, "acha do kar do" leaves Combiflam as it was', async () => {
    await say('combiflam ek patta');
    await say('sharma ji ka udhaar kitna hai');
    await say('acha do kar do');
    expect(onBill('Combiflam')).toBe(20);
  });
});

describe('round 3 review: "two or three" only when the numbers belong together', () => {
  for (const [l, a, qa, b, qb] of [
    ['dolo ek, do patte combiflam', 'Dolo 650', 15, 'Combiflam', 40],
    ['पैन 40 एक, दो पत्ते टेल्मा 40', 'Pan 40', 15, 'Telma 40', 30],
  ] as const) {
    it(`"${l}": ${a} ${qa}, ${b} ${qb}, as said`, async () => {
      await say(l);
      expect(onBill(a)).toBe(qa);
      expect(onBill(b)).toBe(qb);
    });
  }
  it('two ranges in one line: each is asked', async () => {
    await say('dolo 650 do teen patte aur combiflam ek do patte');
    await say('teen');
    expect(onBill('Combiflam')).toBe(0);
    await say('do');
    expect(onBill('Dolo 650')).toBe(45);
    expect(onBill('Combiflam')).toBe(40);
  });
  it('"dolo ke do teen patte order mein daal do" orders nothing before the number is settled', async () => {
    const before = ordered('Dolo 650');
    await say('dolo ke do teen patte order mein daal do');
    expect(ordered('Dolo 650')).toBe(before);
  });
  it('"do teen patte kar do" does not change the line to two', async () => {
    await say('dolo ek patta');
    await say('do teen patte kar do');
    expect(onBill('Dolo 650')).toBe(15);
  });
  it('"dolo das gyarah goli" is asked, not 10 strips', async () => {
    await say('dolo das gyarah goli');
    expect(onBill('Dolo 650')).toBe(0);
  });
  for (const [ans, q] of [['ek', 15], ['एक', 15], ['एक पत्ता', 15], ['haan ek', 15], ['do nahi ek', 15]] as const) {
    it(`"${ans}" answers "1 पत्ता या 2 पत्ते?"`, async () => {
      await say('dolo ek do patte');
      await say(ans);
      expect(onBill('Dolo 650')).toBe(q);
    });
  }
  it('"teen hi" answers "2 या 3?"', async () => {
    await say('dolo do teen patte');
    await say('teen hi');
    expect(onBill('Dolo 650')).toBe(45);
  });
});

describe('round 3 review: a plain count after "नहीं" is not another strength', () => {
  it('"नहीं नहीं एक" after Glycomet 500 offers no swap to GP 1', async () => {
    await say('ग्लाइकोमेट पाँच सौ दो पत्ते');
    const r = await say('नहीं नहीं एक');
    expect(r.text).not.toMatch(/जीपी/);
    await say('हाँ');
    expect(onBill('Glycomet GP 1')).toBe(0);
  });
  it('"नहीं नहीं दस" after Montair LC offers no swap to Montair 10', async () => {
    await say('montair lc do patte');
    const r = await say('नहीं नहीं दस');
    expect(r.text).not.toMatch(/मोंटेयर 10/);
  });
});

describe('round 3 review: only the period said for next time is dropped', () => {
  it('"is mahine ki sale kitni hui, agle mahine ka order banana hai" is this month', () => {
    expect(parse('is mahine ki sale kitni hui, agle mahine ka order banana hai')).toMatchObject({ type: 'ask.sales', period: 'month' });
  });
  it('"next, is mahine ki sale kitni hui" is this month', () => {
    expect(parse('next, is mahine ki sale kitni hui')).toMatchObject({ type: 'ask.sales', period: 'month' });
  });
  it('"agle hafte ki sale" is not answered with today: the periods the reports have are offered', () => {
    expect(parse('agle hafte ki sale')).toMatchObject({ type: 'ask.sales', unsure: true });
  });
});

describe('round 3 review: "कल का हिसाब" with a person named is that person', () => {
  it('"pintu ka kal ka hisaab" is not the shop\'s sales', () => {
    expect(parse('pintu ka kal ka hisaab').type).not.toBe('ask.sales');
  });
  it('"kal ka hisaab sharma ji ka" is Sharma ji\'s account', () => {
    expect(parse('kal ka hisaab sharma ji ka')).toMatchObject({ type: 'ask.udhaar' });
  });
});

describe('round 3 review: the Hindi low-stock question only when it is about the shelf', () => {
  for (const l of ['kya kya kam pad raha hai', 'क्या क्या कम पड़ रहा है']) {
    it(`"${l}" is the low-stock list`, () => {
      expect(parse(l)).toMatchObject({ type: 'ask.stockAll', kind: 'low' });
    });
  }
  for (const l of ['bill mein kya kam hai', 'BP kam chal raha hai kya', 'kya kam hai bill mein 50 rupaye']) {
    it(`"${l}" is not the low-stock list`, () => {
      expect(parse(l).type).not.toBe('ask.stockAll');
    });
  }
});

describe('round 3 review: the दो of "रहने दो" is not two', () => {
  for (const l of ['रहने दो डोलो', 'डोलो रहने दो']) {
    it(`"${l}" after Dolo 2 strips adds no Dolo`, async () => {
      await say('dolo do patte');
      await say(l);
      expect(onBill('Dolo 650')).toBeLessThanOrEqual(30);
    });
  }
});

const bills = () => store.getState().bills;

describe('round 4: money coming in is never written as more credit', () => {
  it('"गुप्ता जी ने पाँच सौ गूगल पे किए हैं, उनके खाते से कम कर दो" is ₹500 paid', () => {
    expect(parse('गुप्ता जी ने पाँच सौ गूगल पे किए हैं, उनके खाते से कम कर दो')).toMatchObject({ type: 'udhaar.pay', amount: 500 });
  });
});

describe('round 4: stock going out of the shelf is not stock coming in', () => {
  for (const l of ['volini ke teen tube expire ho gaye, nikaal do stock se', 'ये सिपकाल एक्सपायरी वाली निकली, एक पत्ता बदल दो']) {
    it(`"${l}" adds no stock, whatever date is said next`, async () => {
      const before = all();
      await say(l);
      await say('मार्च 2028');
      await say('हाँ');
      expect(all()).toBe(before);
    });
  }
  it('"शेलकाल का बैच कौन सा चल रहा है, एक्सपायरी कब की है" is a stock question, not stock arriving', () => {
    expect(parse('सुनो, शेलकाल का बैच कौन सा चल रहा है, एक्सपायरी कब की है')).toMatchObject({ type: 'ask.stock' });
  });
  it('"गिनती की, डोलो तीस ही पत्ते हैं" then हाँ sells nothing', async () => {
    await say('गिनती की, डोलो तीस ही पत्ते हैं');
    await say('हाँ');
    expect(onBill('Dolo 650')).toBe(0);
  });
  it('"एक डाइजीन की बोतल टूट गई, स्टॉक से हटा दो" does not claim it was removed', async () => {
    const r = await say('अरे एक डाइजीन की बोतल टूट गई, स्टॉक से हटा दो');
    expect(r.text).not.toMatch(/हटा दी/);
  });
});

describe('round 4: talk about a medicine is not a sale', () => {
  for (const [l, m] of [
    ['distributor ko bol do becosules ke tees patte', 'Becosules'],
    ['this gentleman is returning five dolo tablets, he took extra', 'Dolo 650'],
    ['डोलो तो सबको चाहिए आजकल, बुखार फैला है', 'Dolo 650'],
  ] as const) {
    it(`"${l}" puts no ${m} on the bill`, async () => {
      await say(l);
      await say('हाँ');
      expect(onBill(m)).toBe(0);
    });
  }
  it('"everyone\'s asking for Allegra these days" notes no missed sale', async () => {
    const n = store.getState().demand.length;
    await say("everyone's asking for Allegra these days, pollen season");
    expect(store.getState().demand.length).toBe(n);
  });
  it('"लक्ष्मी वाले को बोल देना डोलो के बीस डिब्बे" writes no 20-strip order: boxes are not strips', async () => {
    const before = ordered('Dolo 650');
    await say('लक्ष्मी वाले को बोल देना डोलो के बीस डिब्बे');
    expect(ordered('Dolo 650')).toBe(before);
  });
});

describe('round 4: payment', () => {
  for (const [first, pay] of [['डोलो 650 के दो पत्ते', 'सौ कैश दिया बाकी फोन पे से'], ['सुनीता दीदी, मेट्रोजिल चार सौ एक पत्ता', 'आधा कैश दे रहीं, आधा खाते में']] as const) {
    it(`"${pay}" is two ways of paying: nothing is saved as one of them on a yes`, async () => {
      const n = bills().length;
      await say(first);
      const r = await say(pay);
      await say('हाँ');
      expect(bills().length).toBe(n);
      expect(r.text).toMatch(/नकद, UPI या उधार/);
      expect(r.text).not.toMatch(/सेव कर दूं/);
    });
  }
  for (const l of ['one strip of Pan forty and a Digene syrup, cash please', 'ये वाले भैया को एक मोंटेयर टेन, कैश']) {
    it(`"${l}": the payment said with the medicines is taken, and a yes saves it`, async () => {
      const n = bills().length;
      await say(l);
      await say('हाँ');
      expect(bills().length).toBe(n + 1);
      expect(bills().at(-1)!.payment).toBe('cash');
    });
  }
  it('"this is for Sharma ji, put it on his account" puts the bill on Sharma ji', async () => {
    const n = bills().length;
    await say('two strip Telma forty');
    await say('this is for Sharma ji, put it on his account');
    await say('हाँ');
    expect(bills().length).toBe(n + 1);
    expect(bills().at(-1)).toMatchObject({ payment: 'udhaar', customerId: cust('शर्मा जी')!.id });
  });
});

describe('round 4: "his account" with no name in the line is the customer just talked about', () => {
  it('"How much does Ramesh Verma owe us?" then a sale, "Put it on his account": Ramesh Verma', async () => {
    const n = bills().length;
    await say('How much does Ramesh Verma owe us?');
    await say('Okay, Losar 50 one strip and Glycomet 500 two strips');
    await say('Put it on his account');
    await say('हाँ');
    expect(bills().length).toBe(n + 1);
    expect(bills().at(-1)).toMatchObject({ payment: 'udhaar', customerId: cust('रमेश वर्मा')!.id });
  });
});

describe('round 4: units and halves', () => {
  it('"ऑगमेंटिन का हाफ पत्ता" is half a strip', async () => {
    await say('ऑगमेंटिन का हाफ पत्ता दे दो');
    expect(onBill('Augmentin 625')).toBe(med('Augmentin 625').packSize / 2);
  });
  it('"डोलो का आधा पत्ता" (7.5 tablets) is 8 whole tablets, said back', async () => {
    const r = await say('डोलो का आधा पत्ता');
    expect(onBill('Dolo 650')).toBe(8);
    expect(r.text).toMatch(/8 गोली/);
  });
  it('"थायरोनॉर्म एक बॉटल" is one bottle', async () => {
    await say('थायरोनॉर्म एक बॉटल');
    expect(onBill('Thyronorm 50')).toBe(1);
  });
});

describe('round 4 review: a supplier word is an order only when the supplier is the one told', () => {
  for (const l of ['supplier ne dolo ke 20 patte bheje hain', 'distributor wale bhaiya dolo ke 20 patte de gaye', 'gas agency wale bhaiya ko dolo do patte', 'distributor ka aadmi aaya hai, use dolo ke do patte de do', 'supplier ka payment 500 baaki hai, dolo 2 patte']) {
    it(`"${l}" writes no order`, async () => {
      const before = ordered('Dolo 650');
      await say(l);
      expect(ordered('Dolo 650')).toBe(before);
    });
  }
  it('"distributor ko bol do becosules ke tees patte" is still an order of 30', async () => {
    const before = ordered('Becosules');
    await say('distributor ko bol do becosules ke tees patte');
    expect(ordered('Becosules')).toBe(before + 30);
  });
});

describe('round 4 review: credit given with "कम" somewhere in the line is still credit given', () => {
  for (const l of ['गुप्ता जी के खाते में 300 लिख दो, कैश कम था', 'sharma ji ke khate mein 500 likh do, kam se kam', 'Gupta ji ke account mein 300 add karo, paise kam the', 'शर्मा जी के खाते में 500 और लिख दो, पिछली बार कम लिखा था']) {
    it(`"${l}" is not money paid`, () => {
      expect(parse(l).type).not.toBe('udhaar.pay');
    });
  }
});

describe('round 4 review: a payment after a comma is taken only when it is one clean way', () => {
  for (const tail of ['aadha cash, aadha udhaar', 'cash 50, baaki khate mein', 'cash, nahi nahi UPI', 'cash baad mein']) {
    it(`"dolo do patte, ${tail}" then हाँ saves no cash bill`, async () => {
      const n = bills().length;
      await say(`dolo do patte, ${tail}`);
      await say('हाँ');
      expect(bills().filter((b) => b.payment === 'cash').length).toBe(bills().slice(0, n).filter((b) => b.payment === 'cash').length);
    });
  }
});

describe('round 4 review: "his account" is never put on someone the word may not mean', () => {
  for (const l of ['Ramesh Verma ke bete ke liye hai, uske khate mein likh do', 'this is for Sharma ji wife, put it on her account', 'Sharma ji sent Gupta ji, put it on his account', 'Not Sharma ji, put it on his account']) {
    it(`"${l}" then हाँ saves no credit bill`, async () => {
      const n = store.getState().ledger.length;
      await say('two strip Telma forty');
      await say(l);
      await say('हाँ');
      expect(store.getState().ledger.length).toBe(n);
    });
  }
});

describe('round 4 review: the shelf rule, tightened', () => {
  it('"डोलो 650 तो सबको चाहिए आजकल" puts nothing on the bill: 650 is the name, not a count', async () => {
    await say('डोलो 650 तो सबको चाहिए आजकल, बुखार फैला है');
    expect(onBill('Dolo 650')).toBe(0);
  });
  it('"everyone is asking for Telma 40 these days" notes no missed sale', async () => {
    const n = store.getState().demand.length;
    await say('everyone is asking for Telma 40 these days');
    expect(store.getState().demand.length).toBe(n);
  });
  it('"dolo ke 5 patte damaged aaye" adds no stock, whatever is said next', async () => {
    const before = all();
    await say('dolo ke 5 patte damaged aaye');
    await say('march 2028');
    await say('हाँ');
    expect(all()).toBe(before);
  });
  for (const [l, m, q] of [['pet kharab ho gaya hai, digene ek bottle de do', 'Digene Syrup', 1], ['गला खराब हो गया है, साइनारेस्ट दो पत्ते दे दो', 'Sinarest', 20]] as const) {
    it(`"${l}" is a sale: a symptom is not damaged stock`, async () => {
      await say(l);
      expect(onBill(m)).toBe(q);
    });
  }
  it('"dolo ke do patte de do, expiry kya hai dekh lena" is a sale', async () => {
    await say('dolo ke do patte de do, expiry kya hai dekh lena');
    expect(onBill('Dolo 650')).toBe(30);
  });
  it('"Sunita didi ne 1000 diye, gin ke rakh diye, ginti sahi hai" is not a stock answer', () => {
    expect(parse('Sunita didi ne 1000 diye, gin ke rakh diye, ginti sahi hai').type).not.toBe('ask.stock');
  });
});

describe('round 4 review: halves and "bol do"', () => {
  it('"डोलो एक हाफ पत्ता" is half a strip, not a whole one', async () => {
    await say('डोलो एक हाफ पत्ता');
    expect(onBill('Dolo 650')).toBe(8);
  });
  it('"bol do patte dolo" is two strips', async () => {
    await say('bol do patte dolo');
    expect(onBill('Dolo 650')).toBe(30);
  });
});

describe('round 4 review: an undo is never a new payment for the customer talked about', () => {
  it('"sorry undo that 80 he paid it" after credit of 80 asks no new payment', async () => {
    store.setLang('en');
    await say('how much does Ramesh Verma owe us');
    await say('also put 80 on his credit');
    await say('yes');
    const r = await say('sorry undo that 80 he paid it');
    expect(r.text).not.toMatch(/Record ₹80 paid/);
  });
});

describe('round 4 review: a price line with a number is still a price line', () => {
  it('"Dolo 650 ka rate badal ke paanch rupaye patta kar do" offers no sale', async () => {
    const r = await say('Dolo 650 ka rate badal ke paanch rupaye patta kar do');
    expect(r.text).not.toMatch(/बिल में जोड़ दूं/);
    expect(onBill('Dolo 650')).toBe(0);
  });
});
