// A loud room, and an owner who does not answer plainly. A yes is deliberate, an answer answers only its own
// question, and the app's own words heard back change nothing. Every case here was found by attacking the app.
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
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const strips = (n: string) => (store.getState().openBill.find((l) => l.medicineId === med(n).id)?.qty ?? 0) / med(n).packSize;
const ordered = (n: string) => store.getState().orders.find((o) => o.medicineId === med(n).id)?.qty ?? 0;
const stock = (n: string) => store.getState().batches.filter((b) => b.medicineId === med(n).id).reduce((t, b) => t + b.qty, 0);
/** Everything that is money or stock. */
const all = () => { const s = store.getState(); return JSON.stringify([s.ledger.length, s.bills.length, s.orders.map((o) => [o.medicineId, o.qty]), s.openBill, s.demand.length, s.customers.length, s.batches.map((b) => b.qty), s.meds.length]); };
const lines = async (...ls: string[]) => { let r = await say(ls[0]); for (const l of ls.slice(1)) r = await say(l); return r; };

describe('a yes is deliberate', () => {
  const STRAY = ['bill de do', 'list de do', 'order kar do', 'stock add karo', 'ha ha', 'हा हा हा', 'done', "it's done", 'ho gaya', 'sent', 'send it', 'bhej do', 'save the bill', 'bas karo', 'phir karo', 'this is a small pharmacy', 'next slide please'];
  for (const stray of STRAY) {
    it(`"${stray}" does not write the credit entry that is being asked about`, async () => {
      await say('शर्मा जी का 200 उधार');
      const before = all();
      await say(stray);
      expect(all()).toBe(before);
    });
  }
  for (const yes of ['haan', 'हाँ', 'yes', 'ok', 'theek hai', 'sahi hai', 'ji', 'haan likh do', 'हाँ उधार लिख दो', 'kar do', 'likh do', 'yes please', 'haan ji', 'bilkul', 'sure', 'correct']) {
    it(`"${yes}" writes it`, async () => {
      await say('शर्मा जी का 200 उधार');
      const n = store.getState().ledger.length;
      await say(yes);
      expect(store.getState().ledger.length).toBe(n + 1);
    });
  }
  for (const yes of ['haan', 'save kar do', 'bill save karo', 'हाँ बिल सेव कर दो', 'save', 'save the bill', 'ok']) {
    it(`"${yes}" saves the bill when that is the question`, async () => {
      await lines('दो पत्ते डोलो', 'नकद');
      const n = store.getState().bills.length;
      await say(yes);
      expect(store.getState().bills.length).toBe(n + 1);
    });
  }
  for (const not of ['bas karo', 'phir karo', 'ha ha ha', 'done']) {
    it(`"${not}" does not save the bill`, async () => {
      await lines('दो पत्ते डोलो', 'नकद');
      const n = store.getState().bills.length;
      await say(not);
      expect(store.getState().bills.length).toBe(n);
    });
  }
});

describe('"it is fine as it is" is not a yes to changing it', () => {
  for (const keep of ['stock sahi hai', 'स्टॉक सही है', 'the stock is right', 'sahi hai', 'theek hai', 'theek hai rakho', 'rakho', 'save karo']) {
    it(`"${keep}" does not zero the stock`, async () => {
      const before = stock('Dolo 650');
      const q = await say('dolo khatam ho gaya');
      expect(q.text).toContain('शून्य');
      await say(keep);
      expect(stock('Dolo 650')).toBe(before);
    });
  }
  it('a plain yes does', async () => {
    await lines('dolo khatam ho gaya', 'haan kar do');
    expect(stock('Dolo 650')).toBe(0);
  });
  for (const keep of ['bill sahi hai', 'बिल सही है', 'bill theek hai rakho', 'sahi hai', 'theek hai rakho']) {
    it(`"${keep}" does not undo a saved bill`, async () => {
      await lines('दो पत्ते डोलो', 'नकद', 'हाँ');
      const n = store.getState().bills.length;
      const q = await say('undo');
      expect(q.text).toContain('वापस');
      await say(keep);
      expect(store.getState().bills.length).toBe(n);
    });
  }
  for (const save of ['save karo', 'bill save kar do', 'save it', 'bill theek hai', 'bill sahi hai']) {
    it(`"${save}" does not cancel the bill when asked "cancel it?"`, async () => {
      await lines('दो पत्ते डोलो', 'bill cancel');
      await say(save);
      expect(strips('Dolo 650')).toBe(2);
    });
    it(`"${save}" does not throw the bill away when asked "start a new one?"`, async () => {
      await lines('दो पत्ते डोलो', 'naya bill');
      await say(save);
      expect(strips('Dolo 650')).toBe(2);
    });
  }
  it('"cancel kar do" still cancels', async () => {
    await lines('दो पत्ते डोलो', 'bill cancel', 'haan cancel kar do');
    expect(strips('Dolo 650')).toBe(0);
  });
  it('a number in the answer is not a plain yes: "6 hi theek hai" keeps 6', async () => {
    const was = ordered('Pan 40');
    await lines('pan 40 order', '40');
    await say(`${was} hi theek hai`);
    expect(ordered('Pan 40')).toBe(was);
  });
});

describe('"how many?" takes a quantity, not the next line', () => {
  for (const other of ['gupta ji ka 20 udhaar', 'sharma ji ne 5 diye', 'combiflam 3 patte de do', 'pan 40', 'pan 40 ka stock', 'telma 40 kitna hai', 'zincovit 2 nahi hai', 'ek minute', 'ek minute ruko', 'abhi nahi 2 din baad', 'ten minutes', 'do not save', 'twenty twenty six', 'wait one minute', 'गुप्ता जी का बीस उधार']) {
    it(`"${other}" orders nothing`, async () => {
      const before = ordered('Dolo 650');
      const q = await say('dolo mangwa lo');
      expect(q.text).toContain('कितने');
      await say(other);
      expect(ordered('Dolo 650')).toBe(before);
    });
  }
  for (const [qty, n] of [['10', 10], ['दस', 10], ['10 patte', 10], ['das patte', 10], ['paanch', 5], ['5 hi', 5], ['bas 5', 5]] as const) {
    it(`"${qty}" orders ${n}`, async () => {
      await lines('limcee mangwa lo', qty);
      expect(ordered('Limcee')).toBe(n);
    });
  }
});

describe('"whose account?" takes a name, not a sentence', () => {
  for (const other of ['gupta ji ne 100 diye', 'gupta ji ka 100 udhaar likho', 'sharma ji ka balance kitna hai', '200', 'next slide please', 'तालियाँ बजाइए', 'mujhe nahi pata naam', 'sirf 1355 jama karo', 'lakshmi traders ko 2000 diye', 'credit card']) {
    it(`"${other}" then two stray yeses creates no customer and saves no bill`, async () => {
      await lines('दो पत्ते डोलो', 'udhaar');
      const before = [store.getState().customers.length, store.getState().bills.length];
      await lines(other, 'ok', 'ok');
      expect([store.getState().customers.length, store.getState().bills.length]).toEqual(before);
    });
  }
  it('a customer on the list answers it', async () => {
    const r = await lines('दो पत्ते डोलो', 'udhaar', 'gupta ji');
    expect(r.text).toContain('गुप्ता जी');
  });
  it('a new name is asked about first', async () => {
    const r = await lines('दो पत्ते डोलो', 'udhaar', 'mohan lal');
    expect(r.text).toMatch(/नया ग्राहक/);
  });
});

describe('a chip is picked by its own words or its place, not by a number or a stray word', () => {
  for (const stray of ['4', 'char', 'चार', 'four', '2', 'do', 'two', 'one second', 'just a second', 'give me one second', 'last slide', 'as you can see', 'save the bill', 'next slide', 'पहले ये देखो', 'second monitor']) {
    it(`"${stray}" after a medicine's menu changes nothing`, async () => {
      const q = await say('pan 40');
      expect(q.buttons.length).toBeGreaterThan(2);
      const before = all();
      await say(stray);
      expect(all()).toBe(before);
    });
  }
  for (const stray of ['two', 'three', '3', 'do', 'next slide']) {
    it(`"${stray}" at "bill, order book or both?" writes nothing`, async () => {
      await say('dolo 5 patte add karo');
      const before = all();
      await say(stray);
      expect(all()).toBe(before);
    });
  }
  for (const stray of ['दो लो', 'give me one second', 'second monitor', 'one second']) {
    it(`"${stray}" with the payment chips up asks nothing about saving`, async () => {
      await say('दो पत्ते डोलो');
      const r = await say(stray);
      expect(r.text).not.toMatch(/सेव कर दूं/);
    });
  }
  it('the place still picks: "दूसरा", "second one", "number 2", "the last one"', async () => {
    for (const [line, check] of [['दूसरा', () => strips('Pan 40') === 1], ['second one', () => strips('Pan 40') === 1], ['number 2', () => strips('Pan 40') === 1], ['option 2', () => strips('Pan 40') === 1]] as const) {
      store.resetDemo(); store.setLang('hi');
      await lines('pan 40', line);
      expect([line, check()]).toEqual([line, true]);
    }
  });
  it('the option\'s own words still pick: "bill mein jodo", "order book mein daal do"', async () => {
    await lines('pan 40', 'bill mein jodo');
    expect(strips('Pan 40')).toBe(1);
  });
});

describe('small talk while a question waits closes it, and a later yes does nothing', () => {
  for (const chat of ['thank you', 'hello', 'धन्यवाद', 'namaste']) {
    it(`"${chat}" then "haan" saves nothing, and the bill stays open`, async () => {
      await lines('दो पत्ते डोलो', 'नकद');
      const before = all();
      await lines(chat, 'haan');
      expect(all()).toBe(before);
    });
  }
});

describe('the app\'s own words heard back change nothing', () => {
  it('its own reply to a sale, in Hindi and English', async () => {
    for (const lang of ['hi', 'en'] as const) {
      store.resetDemo(); store.setLang(lang);
      const r = await say(lang === 'hi' ? 'दो पत्ते डोलो' : 'two strips dolo');
      const before = all();
      // Whole, and sentence by sentence, as a recogniser would hand it back.
      for (const part of [r.text, ...r.text.split(/[.।?]/)]) if (part.trim()) await say(part.replace(/[₹:,]/g, ' '));
      expect([lang, all()]).toEqual([lang, before]);
    }
  });
  it('its own question is not an answer to itself', async () => {
    for (const [lang, sale, pay] of [['hi', 'दो पत्ते डोलो', 'नकद'], ['en', 'two strips dolo', 'cash']] as const) {
      store.resetDemo(); store.setLang(lang);
      await say(sale);
      const q = await say(pay);
      const n = store.getState().bills.length;
      await say(q.text.replace(/[₹:,?]/g, ' '));
      const tail = q.text.split(/[.।]/).filter((x) => x.trim()).at(-1)!;
      if (lang === 'hi') await say(tail.replace(/[?]/g, ' '));
      expect([lang, store.getState().bills.length]).toEqual([lang, n]);
    }
  });
  it('a stock answer heard back is not a delivery', async () => {
    const before = all();
    const r = await say('डोलो 650 कितना है');
    await say(r.text.replace(/[₹:,/]/g, ' '));
    await say('ठीक है');
    expect(all()).toBe(before);
  });
  it('a missed-sale reply heard back is not another one', async () => {
    const r = await say('zincovit nahi hai');
    const before = all();
    await say(r.text.replace(/[₹:,]/g, ' '));
    expect(all()).toBe(before);
  });
  // Said again right away, it is asked about ("अभी जोड़ा था, एक बार और?"), and a yes makes it a second sale.
  it('the same sale said again by the owner is still a sale', async () => {
    await lines('डोलो 650 के 2 पत्ते', 'डोलो 650 के 2 पत्ते', 'हाँ');
    expect(strips('Dolo 650')).toBe(4);
  });
});
