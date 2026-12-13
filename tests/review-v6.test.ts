// A fresh review of the attack fixes. Each case is the lines as said.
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
  store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
});
const say = (t: string) => conv.handleAsync(t);
const lines = async (...ls: string[]) => { let r = await say(ls[0]); for (const l of ls.slice(1)) r = await say(l); return r; };
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const strips = (n: string) => (store.getState().openBill.find((l) => l.medicineId === med(n).id)?.qty ?? 0) / med(n).packSize;
const ordered = (n: string) => store.getState().orders.filter((o) => o.medicineId === med(n).id).reduce((t, o) => t + o.qty, 0);
const all = () => { const s = store.getState(); return JSON.stringify([s.ledger.length, s.bills.length, s.orders.map((o) => [o.medicineId, o.qty]), s.openBill, s.demand.length, s.customers.length, s.batches.map((b) => b.qty)]); };

describe('the app\'s own question heard back never answers it', () => {
  for (const [lang, sale, pay, echo] of [['en', 'dolo 650 2 strips', 'cash', 'save the bill'], ['hi', 'डोलो 650 2 पत्ते', 'नकद', 'सेव कर दूं'], ['hi', 'डोलो 650 2 पत्ते', 'नकद', 'बिल सेव कर दूं']] as const) {
    it(`${lang}: "${echo}" does not save`, async () => {
      store.setLang(lang); (await import('../src/voice/say')).talkIn(lang);
      await lines(sale, pay);
      const n = store.getState().bills.length;
      await say(echo);
      expect(store.getState().bills.length).toBe(n);
    });
  }
  for (const [lang, line, echo] of [['en', 'dolo 50 strips', 'is that right'], ['en', 'dolo 50 strips', 'that right'], ['hi', 'डोलो 50 पत्ते', 'सही है']] as const) {
    it(`${lang}: "${echo}" does not confirm "${line}"`, async () => {
      store.setLang(lang); (await import('../src/voice/say')).talkIn(lang);
      await say(line);
      const before = all();
      await say(echo);
      expect(all()).toBe(before);
    });
  }
  for (const [lang, line, yes] of [['en', 'dolo 50 strips', 'yes'], ['hi', 'डोलो 50 पत्ते', 'हाँ सही है'], ['hi', 'डोलो 50 पत्ते', 'हाँ'], ['en', 'dolo 650 2 strips', 'yes save it']] as const) {
    it(`${lang}: "${yes}" still confirms`, async () => {
      store.setLang(lang); (await import('../src/voice/say')).talkIn(lang);
      await say(line);
      if (/2 strips/.test(line)) await say('cash');
      const before = all();
      await say(yes);
      expect(all()).not.toBe(before);
    });
  }
  it('its sale reply heard back with a word misheard adds nothing', async () => {
    await say('डोलो 650 2 पत्ते');
    await say('बिल में जोड़ा डोलू 650 2 पत्ते');
    expect(strips('Dolo 650')).toBe(2);
  });
  it('its English sale reply heard back with the total in words adds nothing', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('dolo 650 2 strips');
    await say('added to the bill dolo 650 2 strips total sixty six');
    expect(strips('Dolo 650')).toBe(2);
  });
  // Said again right away, it is asked about ("अभी जोड़ा था, एक बार और?"), and a yes makes it a second sale.
  it('the owner saying the same sale again right away is a second sale', async () => {
    await lines('डोलो 650 2 पत्ते', 'डोलो 650 2 पत्ते', 'हाँ');
    expect(strips('Dolo 650')).toBe(4);
  });
});

describe('give-words answer only a question that offers to give', () => {
  for (const said of ['jod do', 'daal do', 'de do']) {
    it(`en: "${said}" at "save the last bill first?" does not save it`, async () => {
      store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
      await lines('dolo 2 strips', 'cash', 'pan 40 one strip');
      const n = store.getState().bills.length;
      await say(said);
      expect(store.getState().bills.length).toBe(n);
    });
    it(`en: "${said}" at "undo this?" does not undo the order`, async () => {
      store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
      await say('limcee 10 strips order kar do');
      const was = ordered('Limcee');
      await say('undo');
      await say(said);
      expect(ordered('Limcee')).toBe(was);
    });
  }
});

describe('quantities', () => {
  it('"dolo 650 2 strips, not 3" is 2', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('dolo 650 2 strips, not 3');
    expect(strips('Dolo 650')).toBe(2);
  });
  for (const [answer, n] of [['make it ten', 10], ['make it 10', 10], ['put 10 of it', 10], ['10 मंगवा लेना', 10], ['10 patte order karo', 10], ['give 10', 10], ['add 10', 10], ['10 is fine', 10], ['ok 10', 10], ['yes 10', 10], ['10 strips yes', 10], ['10 of them', 10], ['around ten', 10]] as const) {
    it(`"how many?" answered "${answer}" orders ${n} and bills nothing`, async () => {
      store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
      const q = await say('order limcee');
      expect(q.text).toMatch(/how many|कितने/i);
      await say(answer);
      expect(ordered('Limcee')).toBe(n);
      expect(store.getState().openBill).toEqual([]);
    });
  }
});

describe('a sale after an order is a sale when it says so', () => {
  for (const line of ['डोलो 2 पत्ते बिल में लिख दो', 'डोलो भी एक पत्ता दे दो', 'also give him 2 strips of dolo', 'ग्राहक को पैन 40 भी 1 पत्ता दे दो']) {
    it(line, async () => {
      await say('limcee 10 patte order kar do');
      await say(line);
      expect(store.getState().openBill.length).toBe(1);
    });
  }
  it('after another line in between, "भी" is a sale', async () => {
    await lines('limcee 10 patte order kar do', 'dolo kitna hai', 'combiflam ke 2 patte bhi');
    expect(strips('Combiflam')).toBe(2);
  });
  it('"aur combiflam 5 patte bhi" right after an order is an order of 5', async () => {
    const was = ordered('Combiflam');
    await lines('limcee 10 patte order kar do', 'aur combiflam 5 patte bhi');
    expect(ordered('Combiflam')).toBe(was + 5);
  });
});

describe('missed sales', () => {
  for (const line of ['no, dolo 2 strips', 'no dolo 2 strips']) {
    it(`"${line}" is no missed sale`, async () => {
      store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
      const n = store.getState().demand.length;
      await say(line);
      expect(store.getState().demand.length).toBe(n);
    });
  }
  for (const line of ['dolo nahin hai', 'dolo nahi he', 'ज़िंकोविट नहीं मिली', 'डोलो नही है', 'dolo nai hai', 'dolo is not there', 'we have no dolo']) {
    it(`"${line}" is a missed sale`, async () => {
      const n = store.getState().demand.length;
      await say(line);
      expect(store.getState().demand.length).toBe(n + 1);
    });
  }
  it('"डोलो नहीं चाहिए" with Dolo on the bill asks to take it off, and takes nothing off yet', async () => {
    await say('dolo 2 patte');
    const r = await say('डोलो नहीं चाहिए');
    expect(r.text).toMatch(/हटा दूं/);
    expect(strips('Dolo 650')).toBe(2);
  });
  it('"dolo nahi" asks before taking it off', async () => {
    await say('dolo 2 patte');
    const r = await say('dolo nahi');
    expect(r.text).toMatch(/हटा दूं/);
    expect(strips('Dolo 650')).toBe(2);
    await say('haan');
    expect(strips('Dolo 650')).toBe(0);
  });
  it('"dolo 2 patte, baaki paise lauta do" bills Dolo', async () => {
    await say('dolo 2 patte, baaki paise lauta do');
    expect(strips('Dolo 650')).toBe(2);
  });
  it('"dolo 2 patte, bag nahi chahiye" is about the sale of Dolo (billed, or asked about the unread word), never a refusal of Dolo', async () => {
    const r = await say('dolo 2 patte, bag nahi chahiye');
    expect(strips('Dolo 650') === 2 || /डोलो 650/.test(r.text)).toBe(true);
    expect(r.text).not.toMatch(/किस बारे में|हटा/);
  });
});

describe('picking by voice', () => {
  for (const line of ['दूसरा वाला देना भाई', 'give the second one', 'I think the second one', 'दूसरे वाला']) {
    it(`"${line}" picks the second`, async () => {
      const q = await say('crocin');
      expect(q.buttons.length).toBeGreaterThan(1);
      const second = q.buttons[1].label;
      const r = await say(line);
      expect(r.text).toContain(second.split(' ')[0]);
    });
  }
});
