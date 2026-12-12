// What a fresh review of the second reader's last fixes found. Each case is the line as it was said.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteReq, Routed } from '../src/voice/brain';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let reader: typeof import('../src/voice/reader');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  reader = await import('../src/voice/reader');
  await store.init();
  store.setLang('hi');
  reader.setSecondReader(false);
});

const ai = (u: Routed) => { const calls: RouteReq[] = []; return { ask: async (r: RouteReq) => { calls.push(r); return u; }, calls }; };
const none = () => ai({ kind: 'none' });
const say = (t: string, a = none()) => conv.handleAsync(t, a.ask);
const act = (action: string, details: Record<string, string | number> = {}): Routed => ({ kind: 'action', action, details, sure: true });
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const strips = (n: string) => (store.getState().openBill.find((l) => l.medicineId === med(n).id)?.qty ?? 0) / med(n).packSize;
const ordered = (n: string) => store.getState().orders.find((o) => o.medicineId === med(n).id)?.qty ?? 0;
const money = () => JSON.stringify([store.getState().ledger.map((l) => [l.customerId, l.amount]), store.getState().bills.length, store.getState().orders.map((o) => [o.medicineId, o.qty]), store.getState().openBill, store.getState().demand.length]);

/** "Limcee to the order book", then a line the reader reads as "the same for Cipcal": order 5, or bill 1? */
async function twoWay() {
  reader.setSecondReader(true);
  await say('limcee ke 5 patte order book mein daal do');
  const r = await say('same for Cipcal 500 as well', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
  expect(r.buttons.length).toBe(3);
  return r;
}

describe('the two-way question: only a plain naming picks', () => {
  for (const refusal of ['order book mein na daalo', 'ऑर्डर बुक में ना डालो', 'ऑर्डर बुक में ना डालना', 'order book me nai dalna', 'order book mein kyon', 'order book mein kyo daal rahe ho', 'ऑर्डर बुक में क्यूँ', 'order book kisne bola', 'order book ko chhod ke', "isn't the order book", 'order book incorrect', 'bill na banao', 'bill nai chahiye', 'बिल वाला ना', 'bill never', 'bill ke alawa']) {
    it(`"${refusal}" does neither`, async () => {
      await twoWay();
      const before = money();
      await say(refusal);
      expect(money()).toBe(before);
    });
  }
  it('the option\'s own words still pick it', async () => {
    await twoWay();
    await say('order book wala');
    expect(ordered('Cipcal 500')).toBe(5);
    expect(strips('Cipcal 500')).toBe(0);
  });
  it('"दूसरा" picks the second', async () => {
    await twoWay();
    await say('दूसरा वाला');
    expect(strips('Cipcal 500')).toBe(1);
    expect(ordered('Cipcal 500')).toBe(0);
  });
  for (const vague of ['haan', 'do', 'dono', 'undo']) {
    it(`"${vague}" does neither, and the question is asked again`, async () => {
      await twoWay();
      const before = money();
      const r = await say(vague);
      expect(money()).toBe(before);
      expect(r.buttons.length).toBe(3);
    });
  }
  it('"galat ho gaya" closes it with nothing done, and offers no undo of the earlier entry', async () => {
    await twoWay();
    const before = money();
    const r = await say('galat ho gaya');
    expect(money()).toBe(before);
    expect(r.text).toContain('कुछ नहीं किया');
    expect(conv.getPending()).toBeNull();
  });
  it('the line said again with a word in front is asked again, not run', async () => {
    await twoWay();
    const before = money();
    const r = await say('arre same quantity for cipcal 500 as well');
    expect(money()).toBe(before);
    expect(r.buttons.length).toBe(3);
  });
  it('"don\'t remove it" about the option\'s own medicine removes nothing', async () => {
    reader.setSecondReader(true);
    await say('atorva 10 ka ek patta');
    expect(strips('Atorva 10')).toBe(1);
    await say('sorry that last one was a mistake please undo it', ai(act('undo.last')));
    await say('atorva mat hatao');
    expect(strips('Atorva 10')).toBe(1);
  });
  it('a sale in a named bill, read the same by both for two medicines, keeps the name', async () => {
    reader.setSecondReader(true);
    const sharma = store.getState().customers.find((c) => /शर्मा|Sharma/.test(c.name))!.name;
    const r = await say('sharma ji ke bill mein dolo 650 2 nahi 3 patte aur combiflam ka ek patta', ai({ kind: 'actions', list: [{ action: 'bill.add', details: { medicine: 'Dolo 650', qty: 3 } }, { action: 'bill.add', details: { medicine: 'Combiflam', qty: 1 } }] }));
    if (r.buttons.length === 3) conv.tapPress(r.buttons[0].intent);
    expect(store.getState().billFor).toBe(sharma);
    expect(strips('Dolo 650')).toBe(3);
    expect(strips('Combiflam')).toBe(1);
  });
});

describe('"don\'t remove" removes nothing (reader off)', () => {
  for (const line of ['atorva mat hatao', 'एटोर्वा 10 बिल से मत हटाओ', "don't remove atorva"]) {
    it(line, async () => {
      await say('atorva 10 ka ek patta');
      await say(line);
      expect(strips('Atorva 10')).toBe(1);
    });
  }
});

describe('the answer to "which medicine?" is a name, not the next sale (reader off)', () => {
  it('a sale said next is a sale: nothing goes to the order book', async () => {
    const r = await say('woh thyroid wali dawa agli baar ki copy pe chadha dena zara', ai(act('order.add', { medicine: 'Thyronorm 50' })));
    expect(r.text).toContain('किस दवा');
    await say('combiflam ke 2 patte de do');
    expect(ordered('Combiflam')).toBe(0);
    expect(strips('Combiflam')).toBe(2);
  });
  it('a sale said next is not noted as a missed sale', async () => {
    await say('thyroid wali ka grahak khali haath laut gaya bhai', ai(act('demand', { medicine: 'Thyronorm 50' })));
    const missed = store.getState().demand.length;
    await say('pan 40 ka ek patta de do');
    expect(store.getState().demand.length).toBe(missed);
    expect(strips('Pan 40')).toBe(1);
  });
  for (const answer of ['combiflam', 'कॉम्बिफ्लेम', 'combiflam 2 patte', 'combiflam wali']) {
    it(`"${answer}" answers it: the order book, never the bill`, async () => {
      await say('woh thyroid wali dawa agli baar ki copy pe chadha dena zara', ai(act('order.add', { medicine: 'Thyronorm 50' })));
      const r = await say(answer);
      // With a quantity it is ordered; with only the name, the app asks how many.
      if (/\d/.test(answer)) expect(ordered('Combiflam')).toBe(2);
      else expect(r.text).toMatch(/कितने|ऑर्डर/);
      expect(strips('Combiflam')).toBe(0);
    });
  }
});

describe('a medicine the line did not name is not offered (reader off)', () => {
  it('a unit word shared with the answer is not a name: "which medicine?", not two Crocins', async () => {
    const r = await say('arre bhai zara do patte de dena jaldi se yaar', ai(act('bill.add', { medicine: 'Crocin patte', qty: 2 })));
    expect(r.buttons.map((b) => b.label).join(' ')).not.toMatch(/क्रोसिन/);
    expect(r.text).toMatch(/कौन सी दवा|नाम बोलिए/);
  });
  it('nor a near name offered for a word the line shares with the answer', async () => {
    const r = await say('grahak khali haath laut gaya ek patte ke liye', ai(act('demand', { medicine: 'Zincofer patte' })));
    expect(r.buttons.map((b) => b.label).join(' ')).not.toMatch(/जिंकोविट/);
  });
});

describe('whose account: never the customer in focus when the line names somebody else (reader off)', () => {
  it('a person who is not on the list', async () => {
    await say('gupta ji ka kitna baaki hai');
    const r = await say('mishra ji wale mein 200 aur badha dena', ai(act('udhaar.give', { amount: 200 })));
    expect(r.text).not.toContain('गुप्ता');
  });
  it('a supplier, in either script', async () => {
    await say('sharma ji ka kitna baaki hai');
    const r = await say('shree pharma distributors wale ko 500 thama diye the hisaab mein chadha do', ai(act('udhaar.pay', { amount: 500 })));
    expect(r.text).not.toContain('शर्मा');
    await say('gupta ji ka kitna baaki hai');
    const h = await say('श्री फार्मा डिस्ट्रीब्यूटर्स वाले को 500 थमा दिए थे हिसाब में चढ़ा दो', ai(act('udhaar.pay', { amount: 500 })));
    expect(h.text).not.toContain('गुप्ता');
  });
  it('a supplier named by the AI is not made a customer', async () => {
    const r = await say('shree pharma distributors wale ko 500 thama diye the hisaab mein chadha do', ai(act('udhaar.pay', { customer: 'Shree Pharma', amount: 500 })));
    expect(r.text).not.toMatch(/नया ग्राहक/);
  });
});

describe('a quantity the AI gives (reader off)', () => {
  it('counts when it equals the strength but the strength was not said', async () => {
    await say('atorva 10 ka stock batao');
    const a = ai(act('bill.add', { medicine: 'memory', qty: 10 }));
    const r = await say('woh wali ke 10 patte customer ke thaile mein pakda dena zara', a);
    expect(a.calls).toHaveLength(1);
    expect(r.text).toContain('10 पत्ते');
  });
  it('counts when it is said with a unit after the name', async () => {
    const a = ai(act('bill.add', { medicine: 'Amlokind 5', qty: 5 }));
    const r = await say('customer ko amlokind ke 5 patte pack kar dena kal ke liye', a);
    expect(a.calls).toHaveLength(1);
    expect(r.text).toContain('5 पत्ते');
  });
  it('does not count when it is only the strength in the name', async () => {
    const a = ai(act('bill.add', { medicine: 'Dolo 650', qty: 650 }));
    const r = await say('kal woh dolo 650 wali dena yaad rakhna', a);
    expect(a.calls).toHaveLength(1);
    expect(r.text).toContain('1 पत्ता');
  });
  it('is named in the order-book question', async () => {
    await say('dolo 650 ka stock batao');
    const r = await say('woh wali ke 20 patte agli baar ki copy pe chadha dena zara', ai(act('order.add', { medicine: 'memory', qty: 20 })));
    expect(r.text).toContain('20');
  });
});

describe('"2 नहीं 3": the corrected quantity (reader off)', () => {
  for (const line of ['dolo 650 2 nahi 3 patte', 'दो नहीं तीन पत्ते कर दो डोलो 650 के', 'arre nahi 2 nahi 3 patte kar do dolo 650 ke', '2 nhi 3 patte kar do dolo 650 ke']) {
    it(`with 2 on the bill, "${line}" makes it 3`, async () => {
      await say('dolo 650 ke 2 patte');
      expect(strips('Dolo 650')).toBe(2);
      const missed = store.getState().demand.length;
      await say(line);
      expect(strips('Dolo 650')).toBe(3);
      expect(store.getState().demand.length).toBe(missed);
    });
  }
  it('on an empty bill it is a sale of the corrected quantity', async () => {
    await say('dolo 650 2 nahi 3 patte');
    expect(strips('Dolo 650')).toBe(3);
  });
  it('with the reader on, the short spelling "nhi" is shown to it too', async () => {
    reader.setSecondReader(true);
    await say('dolo 650 ke 2 patte');
    const a = none();
    await say('2 nhi 3 patte kar do dolo 650 ke', a);
    expect(a.calls.length + (strips('Dolo 650') === 3 ? 1 : 0)).toBeGreaterThan(0);
  });
});

describe('an undo said in a long sentence (reader off)', () => {
  it('does not pick a payment chip', async () => {
    await say('dolo 650 ke 2 patte');
    const r = await say('sorry that last one was a mistake please undo it');
    expect(r.text).not.toContain('किसके खाते');
  });
});

describe('taking back, said in a longer sentence (reader off)', () => {
  const bill = () => JSON.stringify(store.getState().openBill.map((l) => [l.medicineId, l.qty]));
  for (const line of ["wait scrap that last one he doesn't want it", 'sorry that last one was a mistake please undo it', 'arre woh galat ho gaya wapas le lo']) {
    it(`"${line}" adds nothing, and offers to take the last line back`, async () => {
      await say('one strip of Pantocid 40 on the bill');
      await say('and two Combiflam strips');
      const before = bill();
      const r = await say(line);
      expect(bill()).toBe(before);
      expect(r.buttons.length).toBe(2);
      conv.press({ type: 'yes' });
      expect(strips('Combiflam')).toBe(0);
      expect(strips('Pantocid 40')).toBe(1);
    });
  }
  for (const line of ['dolo 650 galat likh diya', 'scrap the dolo 650', 'dolo 650 wapas kar do', 'that dolo 650 was a mistake']) {
    it(`"${line}" is never a sale`, async () => {
      await say(line);
      expect(strips('Dolo 650')).toBe(0);
    });
  }
  it('"don\'t undo that" undoes nothing without a yes', async () => {
    await say('one strip of Pantocid 40 on the bill');
    await say("no don't undo that");
    expect(strips('Pantocid 40')).toBe(1);
  });
});

describe('a refusal that names an option does not pick it (the app\'s own option questions, reader off)', () => {
  const state = () => JSON.stringify([store.getState().openBill, store.getState().orders.map((o) => [o.medicineId, o.qty])]);
  const ask = async () => { const q = await say('Add Electral Powder quantity 5'); expect(q.buttons.length).toBe(4); return state(); };
  for (const refusal of ['order book mein mat daalo', 'order book nahi', 'order book kyon', 'ऑर्डर बुक में ना डालो', 'bill mein na daalo', 'not the bill', 'bill never', 'पहला नहीं दूसरा', 'pehla wala nahi']) {
    it(`"${refusal}" writes nothing and opens no bill`, async () => {
      const before = await ask();
      const r = await say(refusal);
      expect(state()).toBe(before);
      expect(r.text).not.toMatch(/किसके नाम पर/);
    });
  }
  it('"not both, just the bill" still means the bill', async () => {
    await ask();
    const r = await say('dono nahi sirf bill');
    expect(r.text).toMatch(/किसके नाम पर|बिल में जोड़ा/);
  });
  it('the option\'s own words still pick it, with a "ना" that only asks', async () => {
    await ask();
    await say('order book mein daal do na');
    expect(ordered('Electral Powder')).toBe(5);
  });
  it('"दूसरा वाला" still picks the second', async () => {
    await ask();
    await say('दूसरा वाला');
    expect(ordered('Electral Powder')).toBe(5);
  });
});
