// Lines an attacker said at the counter that changed money or stock against what was said. The app as it ships:
// no AI, the second reader off.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});

const say = (t: string) => conv.handleAsync(t);
const lines = async (...ls: string[]) => { let r = await say(ls[0]); for (const l of ls.slice(1)) r = await say(l); return r; };
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const strips = (n: string) => (store.getState().openBill.find((l) => l.medicineId === med(n).id)?.qty ?? 0) / med(n).packSize;
const ordered = (n: string) => store.getState().orders.filter((o) => o.medicineId === med(n).id).reduce((t, o) => t + o.qty, 0);
const missed = () => store.getState().demand.length;
const all = () => { const s = store.getState(); return JSON.stringify([s.ledger.length, s.bills.length, s.orders.map((o) => [o.medicineId, o.qty]), s.openBill, s.demand.length, s.customers.length, s.batches.map((b) => b.qty)]); };

describe('an order line that says not to, asks, or tells of the past writes nothing', () => {
  for (const line of ['dolo 10 patte order mat karo', 'dolo 10 patte order nahi karna', 'dolo order mat karna 10 patte', 'डोलो दस पत्ते ऑर्डर मत करो', "don't order 10 strips of dolo", 'do not order dolo 10 strips',
    'dolo 10 patte mangwane hain kya', 'डोलो दस पत्ते मंगवाने हैं क्या', 'kya dolo 10 patte mangwaye the', 'dolo 10 patte kal mangwaye the', 'dolo 10 patte order ho gaya kya', 'did we order 10 strips of dolo', 'dolo 10 patte return kiye lakshmi ko']) {
    it(line, async () => {
      const before = all();
      await say(line);
      expect(all()).toBe(before);
    });
  }
  it('a plain order still writes', async () => {
    const was = ordered('Limcee');
    await say('limcee 10 patte order kar do');
    expect(ordered('Limcee')).toBe(was + 10);
  });
  for (const line of ['dolo 10 goli order kar do', 'order 10 tablets of dolo', 'डोलो दस गोली मंगवाओ']) {
    it(`"${line}" is never ten strips`, async () => {
      const was = ordered('Dolo 650');
      await say(line);
      expect(ordered('Dolo 650') - was).not.toBe(10);
    });
  }
});

describe('a medicine with "no" is a missed sale only when the shop did not have it', () => {
  for (const line of ['dolo nahi', 'डोलो नहीं', 'no dolo', 'arre dolo nahi', 'customer ne dolo nahi liya', 'dolo nahi lega', 'dolo nahi dena tha', 'dolo abhi nahi', 'combiflam nahi lena']) {
    it(`"${line}" with a bill open notes no missed sale`, async () => {
      await lines('dolo 2 patte', 'combiflam 1 patta');
      const n = missed();
      await say(line);
      expect(missed()).toBe(n);
    });
  }
  for (const line of ['dolo bina parchi ke nahi dena', 'डोलो बिना पर्ची के नहीं देना', 'sharma ji ko dolo nahi dena', 'dolo nahi bikta', 'aaj dolo nahi bika', 'dolo koi nahi leta', 'nobody asked for dolo', 'zincovit miss mat karo', "don't note zincovit as missed", 'zincovit ki zaroorat nahi hai', 'he asked for dolo']) {
    it(`"${line}" notes no missed sale`, async () => {
      const n = missed();
      await say(line);
      expect(missed()).toBe(n);
    });
  }
  for (const line of ['zincovit nahi hai', 'ज़िंकोविट नहीं है', 'zincovit khatam hai customer laut gaya', 'zincovit maanga tha par nahi tha']) {
    it(`"${line}" is still a missed sale`, async () => {
      const n = missed();
      await say(line);
      expect(missed()).toBeGreaterThan(n);
    });
  }
  for (const line of ['dolo 2 patte aur zincovit nahi hai', 'dolo 2 patte, zincovit nahi hai', '2 strips dolo and zincovit is not available']) {
    it(`"${line}" bills Dolo`, async () => {
      await say(line);
      expect(strips('Dolo 650')).toBe(2);
    });
  }
});

describe('everyday words are not medicines', () => {
  for (const line of ['पानी दे दो', 'एक पानी देना', 'pan card de do', 'दो मेज लगाओ']) {
    it(line, async () => {
      const before = all();
      await say(line);
      expect(all()).toBe(before);
    });
  }
  it('"pan 40 ek patta" is still Pan 40', async () => {
    await say('pan 40 ek patta');
    expect(strips('Pan 40')).toBe(1);
  });
});

describe('talking about the app is not using it', () => {
  for (const line of ['so as you can see it added two strips of dolo', 'for example two strips dolo', 'he said two strips dolo', 'can i say two strips dolo', 'i did not say two strips dolo', 'do not add two strips dolo']) {
    it(line, async () => {
      const before = all();
      await say(line);
      expect(all()).toBe(before);
    });
  }
  for (const line of ['this is a small pharmacy', 'it is a bit loud here', 'this is a great idea', 'give it a try', 'it is asking should i save the bill', 'he is asking about it', 'उसका नाम क्या है', 'इसका क्या करें']) {
    it(`"${line}" after a medicine was asked about changes nothing`, async () => {
      await say('how much dolo is left');
      const before = all();
      await say(line);
      expect(all()).toBe(before);
    });
  }
});

describe('after an order, "also" is another order', () => {
  it('"थायरोनॉर्म 50 की भी तीन बोतल" after an order goes to the order book (it is already there, so the change is asked)', async () => {
    const r = await lines('लोसार 50 के पांच पत्ते ऑर्डर में जोड़ो', 'थायरोनॉर्म 50 की भी तीन बोतल');
    expect(store.getState().openBill).toEqual([]);
    expect(r.text).toMatch(/थायरोनॉर्म 50 पहले \d+ बोतल, अब 3 बोतल/);
    await say('haan');
    expect(ordered('Thyronorm 50')).toBe(3);
  });
  it('"उसके भी पांच पत्ते लिख लो" after asking about a medicine and an order is an order for it', async () => {
    const was = ordered('Pantocid 40');
    await lines('पैन 40 का कितना स्टॉक पड़ा है', 'इसके दस पत्ते ऑर्डर की किताब में लिख लो', 'और पैंटोसिड 40 कितनी बची है', 'उसके भी पांच पत्ते लिख लो');
    expect(store.getState().openBill).toEqual([]);
    expect(ordered('Pantocid 40')).toBe(was + 5);
  });
  it('"combiflam 5 patte bhi" after an order is an order of 5', async () => {
    const was = ordered('Combiflam');
    await lines('dolo 10 patte mangwa lo', 'combiflam 5 patte bhi');
    expect(store.getState().openBill).toEqual([]);
    expect(ordered('Combiflam')).toBe(was + 5);
  });
  it('a sale after a sale stays a sale', async () => {
    await lines('dolo 2 patte', 'combiflam ke 1 patta bhi');
    expect(strips('Combiflam')).toBe(1);
  });
});

describe('taking back what was just added', () => {
  it('"अरे नहीं ये वाला गलत add हो गया इसे undo करो" offers to take Becosules off, and notes no missed sale', async () => {
    await lines('Shelcal 500 की एक strip bill में डाल दो', 'Becosules का भी one strip bill में add कर दो');
    const n = missed();
    const r = await say('अरे नहीं ये वाला गलत add हो गया इसे undo करो');
    expect(missed()).toBe(n);
    expect(r.text).toMatch(/बीकोस्यूल्स/);
  });
  it('"dolo nahi" with Dolo just added asks to take it off, and takes nothing off yet', async () => {
    await say('dolo 2 patte');
    const r = await say('dolo nahi');
    expect(r.text).toMatch(/हटा दूं/);
    expect(strips('Dolo 650')).toBe(2);
  });
  it('"cancel" with a bill open asks to cancel the bill', async () => {
    await say('dolo 2 patte');
    const r = await say('cancel');
    expect(r.text).toMatch(/रद्द कर दूं/);
  });
});

describe('payment lines', () => {
  it('"udhaar nahi" makes no customer called "nahi"', async () => {
    await say('dolo 2 patte');
    const n = store.getState().customers.length;
    await lines('udhaar nahi', 'haan', 'haan');
    expect(store.getState().customers.length).toBe(n);
  });
  it('"cash nahi upi" is UPI', async () => {
    await say('dolo 2 patte');
    const r = await say('cash nahi upi');
    expect(r.text).toMatch(/UPI/);
  });
});
