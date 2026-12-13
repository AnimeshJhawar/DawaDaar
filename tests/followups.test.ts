// Four follow-ups read from the conversation's context, with no AI: "one more", "the same for <customer>",
// "undo that" and "what did you just do"; and "next customer", which ends the context.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Mem = typeof import('../src/voice/memory');
type Follow = typeof import('../src/voice/followups');
let store: Store;
let conv: Conv;
let mem: Mem;
let follow: Follow;
const say = (text: string) => conv.handleAsync(text);
const bill = () => store.getState().openBill.map((l) => `${l.medicineId} ${l.qty} ${l.saleUnit}`);
const ledger = () => store.getState().ledger.map((e) => `${store.getState().customers.find((c) => c.id === e.customerId)!.name} ${e.amount}`);
const yesNo = (r: { buttons: { intent: { type: string } }[] }) => r.buttons.map((b) => b.intent.type).join() === 'yes,no';
const stock = (id: string) => store.getState().batches.filter((b) => b.medicineId === id).reduce((n, b) => n + b.qty, 0);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  mem = await import('../src/voice/memory');
  follow = await import('../src/voice/followups');
  await store.init();
  store.resetDemo();
  store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
  mem.resetContext();
});

describe('one more', () => {
  it.each(['एक और', 'और एक दे दो', 'ek aur', 'ek aur de do', 'one more', 'another one'])('"%s" adds one more strip of what was just billed', async (line) => {
    await say('दो पत्ते डोलो 650');
    const r = await say(line);
    expect(bill()).toEqual(['dolo650 45 strip']);
    expect(r.text).toContain('3 पत्ते');
  });
  it('after tablets, one more tablet', async () => {
    await say('डोलो 650 की पांच गोली');
    await say('एक और');
    expect(bill()).toEqual(['dolo650 6 tablet']);
  });
  it('with nothing billed it is not a follow-up', async () => {
    const r = await say('एक और');
    expect(bill()).toEqual([]);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['nav', 'nav', 'nav', 'nav', 'nav']);
  });
  it('after the line was taken off, it adds nothing', async () => {
    await say('दो पत्ते डोलो 650');
    await say('एक पत्ता लिमसी');
    store.setBillQty('limcee', 0);
    await say('एक और');
    expect(bill()).toEqual(['dolo650 30 strip']);
  });
  it('still works after a question about the same bill', async () => {
    await say('दो पत्ते डोलो 650');
    await say('बिल का टोटल बताओ');
    await say('एक और');
    expect(bill()).toEqual(['dolo650 45 strip']);
  });
  it('is not read once the talk has moved to another medicine', async () => {
    await say('दो पत्ते डोलो 650');
    await say('पैन 40');
    await say('एक और');
    expect(bill()).toEqual(['dolo650 30 strip']);
  });
  it('is read again once the talk comes back to that medicine', async () => {
    await say('दो पत्ते डोलो 650');
    await say('पैन 40 कितना है');
    await say('डोलो 650 कितना बचा है');
    await say('एक और');
    expect(bill()).toEqual(['dolo650 45 strip']);
  });
  it('is not read after two medicines went on in one line: which one is not known', async () => {
    await say('दो पत्ते डोलो 650 और एक पत्ता पैन 40');
    expect(follow.followUp('एक और')).toBeNull();
  });
  it('never bills more than the stock: what is left is offered', async () => {
    const pack = store.getState().meds.find((m) => m.id === 'limcee')!.packSize;
    store.addToBill('limcee', stock('limcee') - pack - 5, 'tablet');
    await Promise.resolve();
    store.addToBill('limcee', pack, 'strip');
    const r = await say('एक और');
    expect(yesNo(r)).toBe(true);
    expect(store.getState().openBill[0].qty).toBe(stock('limcee') - 5);
  });
});

describe('the same for another customer', () => {
  it('a credit entry: asks with the name and the amount, and saves only on a yes', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    const before = ledger();
    const r = await say('वही गुप्ता जी के लिए');
    expect(r.text).toMatch(/गुप्ता जी.*₹200.*उधार/);
    expect(yesNo(r)).toBe(true);
    expect(ledger()).toEqual(before);
    await say('हाँ');
    expect(ledger()).toEqual([...before, 'गुप्ता जी 200']);
  });
  it('a no saves nothing', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    const before = ledger();
    await say('same for Gupta ji');
    await say('नहीं');
    expect(ledger()).toEqual(before);
  });
  it('a payment is repeated as a payment', async () => {
    await say('शर्मा जी ने दो सौ दिए');
    await say('हाँ');
    const before = ledger();
    const r = await say('गुप्ता जी के लिए भी वही');
    expect(r.text).toContain('जमा');
    await say('हाँ');
    expect(ledger()).toEqual([...before, 'गुप्ता जी -200']);
  });
  it.each([['same for Sunita Didi', 'सुनीता दीदी'], ['wahi Ramesh Verma ke liye', 'रमेश वर्मा'], ['सुनीता दीदी का भी वही', 'सुनीता दीदी']])('"%s" names %s, said in either script', async (line, who) => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    const r = await say(line);
    expect(r.text).toContain(`${who}, ₹200 उधार लिख दूं?`);
  });
  it('is not read once the talk has moved to a medicine', async () => {
    await say('गुप्ता जी का सौ उधार लिख दो');
    await say('हाँ');
    await say('डोलो 650 कितना बचा है');
    expect(follow.followUp('ramesh verma ka bhi same')).toBeNull();
  });
  it('is read after asking about that other customer', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    await say('गुप्ता जी का कितना बाकी है');
    expect((await say('वही गुप्ता जी के लिए')).text).toContain('गुप्ता जी, ₹200 उधार लिख दूं?');
  });
  it('for the same customer again it is not a follow-up', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    expect(follow.followUp('वही शर्मा जी के लिए')).toBeNull();
  });
  it('after a bill line it names the bill, as before', async () => {
    await say('दो पत्ते डोलो 650');
    await say('वही गुप्ता जी के लिए');
    expect(store.getState().billFor).toBe('गुप्ता जी');
    expect(bill()).toEqual(['dolo650 30 strip']);
  });
});

describe('undo', () => {
  it('a credit entry: the question names it, a yes removes it', async () => {
    const before = ledger();
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    const r = await say('उसे हटा दो');
    expect(r.text).toMatch(/शर्मा जी.*₹200/);
    expect(yesNo(r)).toBe(true);
    expect(ledger()).toHaveLength(before.length + 1);
    await say('हाँ');
    expect(ledger()).toEqual(before);
  });
  it('a no keeps the entry', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    const saved = ledger();
    await say('undo that');
    await say('नहीं');
    expect(ledger()).toEqual(saved);
  });
  it('a bill line: a yes takes off what was just added, not the whole line', async () => {
    await say('दो पत्ते डोलो 650');
    await say('एक और');
    const r = await say('गलत हो गया');
    expect(r.text).toMatch(/डोलो 650.*1 पत्ता/);
    expect(bill()).toEqual(['dolo650 45 strip']);
    await say('हाँ');
    expect(bill()).toEqual(['dolo650 30 strip']);
  });
  it('two medicines said in one line come off together, both named in the question', async () => {
    await say('एक पत्ता लिमसी');
    await say('दो पत्ते डोलो 650 और एक पत्ता पैन 40');
    const r = await say('गलत हो गया');
    expect(r.text).toMatch(/डोलो 650 2 पत्ते.*पैन 40 1 पत्ता/);
    await say('हाँ');
    expect(bill()).toEqual(['limcee 15 strip']);
  });
  it('the only line: a yes empties the bill', async () => {
    await say('दो पत्ते डोलो 650');
    await say('undo');
    await say('हाँ');
    expect(bill()).toEqual([]);
  });
  it('a saved bill, right after saving', async () => {
    const bills = store.getState().bills.length;
    const had = stock('dolo650');
    await say('दो पत्ते डोलो 650');
    await say('नकद');
    await say('हाँ');
    expect(store.getState().bills).toHaveLength(bills + 1);
    const r = await say('गलत हो गया');
    expect(yesNo(r)).toBe(true);
    expect(store.getState().bills).toHaveLength(bills + 1);
    await say('हाँ');
    expect(store.getState().bills).toHaveLength(bills);
    expect(stock('dolo650')).toBe(had);
  });
  it('stock that was sold meanwhile cannot be undone: it says why and changes nothing', async () => {
    const soon = new Date();
    const expiry = `${soon.getFullYear() + (soon.getMonth() === 11 ? 1 : 0)}-${String(((soon.getMonth() + 1) % 12) + 1).padStart(2, '0')}`;
    // Telma 40 has no batch expiring next month, so a sale takes from this one first.
    const pack = store.getState().meds.find((m) => m.id === 'telma40')!.packSize;
    store.stockIn({ medicineId: 'telma40', qtyBase: pack, batchNo: null, expiry, mrp: 100, supplierId: null });
    const r = await say('undo');
    expect(r.text).toContain('टेल्मा 40');
    expect(yesNo(r)).toBe(true);
    store.addToBill('telma40', pack, 'strip');
    store.finishBill('cash', null);
    const had = stock('telma40');
    const after = conv.handle('हाँ');
    expect(after.text).toContain('वापस नहीं हो सकता');
    expect(stock('telma40')).toBe(had);
  });
  it('"इसे हटा दो" points: once the talk has moved to a medicine it is not about an older entry; "undo" still is', async () => {
    await say('गुप्ता जी का सौ उधार लिख दो');
    await say('हाँ');
    await say('डोलो 650 कितना बचा है');
    expect(follow.followUp('इसे हटा दो')).toBeNull();
    expect((await say('undo')).text).toMatch(/गुप्ता जी.*₹100/);
  });
  it.each(['रद्द कर दो', 'हाँ रद्द कर दो', 'कैंसल कर दो', 'हाँ'])('the undo question is answered yes by "%s"', async (answer) => {
    const before = ledger();
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    await say('गलत हो गया');
    await say(answer);
    expect(ledger()).toEqual(before);
  });
  it('"बिल रद्द कर दो" at the question about undoing a credit entry is about the bill, not a yes', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    const saved = ledger();
    await say('गलत हो गया');
    await say('बिल रद्द कर दो');
    expect(ledger()).toEqual(saved);
  });
  it('and so is the question about taking a bill line off', async () => {
    await say('दो पत्ते डोलो 650');
    await say('undo');
    await say('रद्द कर दो');
    expect(bill()).toEqual([]);
  });
  it('with nothing done, it says so', async () => {
    const r = await say('undo');
    expect(r.text).toContain('वापस लेने को कुछ नहीं');
    expect(r.buttons).toEqual([]);
  });
});

describe('what was just done', () => {
  it('a credit entry', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    expect((await say('क्या किया')).text).toMatch(/शर्मा जी.*₹200/);
  });
  it('a bill line', async () => {
    await say('दो पत्ते डोलो 650');
    expect((await say('what did you just do')).text).toMatch(/डोलो 650.*2 पत्ते/);
  });
  it('nothing yet', async () => {
    expect((await say('abhi kya kiya')).text).toContain('अभी कुछ नहीं किया');
  });
  it('changes nothing', async () => {
    await say('दो पत्ते डोलो 650');
    await say('क्या किया');
    expect(bill()).toEqual(['dolo650 30 strip']);
    expect(mem.context().lastDone).toEqual({ kind: 'bill', lines: [{ medicineId: 'dolo650', qty: 2, unit: 'strip' }] });
  });
});

describe('next customer', () => {
  it('with no bill open, nothing is carried over', async () => {
    await say('शर्मा जी का कितना बाकी है');
    const r = await say('अगला ग्राहक');
    expect(mem.recall()).toEqual({ medicine: null, customer: null });
    expect(r.text).toContain('अगला ग्राहक');
  });
  it('with a bill open, it asks before cancelling it', async () => {
    await say('दो पत्ते डोलो 650');
    const r = await say('next customer');
    expect(yesNo(r)).toBe(true);
    expect(bill()).toEqual(['dolo650 30 strip']);
    await say('नहीं');
    expect(bill()).toEqual(['dolo650 30 strip']);
    await say('next customer');
    await say('हाँ');
    expect(bill()).toEqual([]);
    expect(mem.recall()).toEqual({ medicine: null, customer: null });
  });
  it('"नया ग्राहक" still adds a customer', async () => {
    expect((await say('नया ग्राहक')).text).toContain('ग्राहक का नाम बोलिए');
  });
});

describe('when it is not a follow-up', () => {
  it.each(['एक और', 'undo', 'क्या किया'])('"%s" while "save the bill?" waits is not an answer to it', async (line) => {
    await say('दो पत्ते डोलो 650');
    await say('नकद');
    const bills = store.getState().bills.length;
    const r = await say(line);
    expect(r.text).toMatch(/समझ नहीं आया.*बिल सेव कर दूं\?/);
    expect(bill()).toEqual(['dolo650 30 strip']);
    expect(store.getState().bills).toHaveLength(bills);
  });
  it.each(['एक और डोलो दो', 'undo that and add crocin', 'क्या किया तुमने कल', 'one more strip of dolo', 'गुप्ता जी के लिए दो पत्ते वही'])('"%s" is a longer line, left to the rules', async (line) => {
    await say('दो पत्ते डोलो 650');
    expect(follow.followUp(line)).toBeNull();
  });
});

describe('every phrase, in both app languages', () => {
  it.each(['hi', 'en'] as const)('%s', async (lang) => {
    for (const p of follow.PHRASES.more) {
      store.cancelBill(); mem.resetContext(); store.setLang(lang); (await import('../src/voice/say')).talkIn(lang);
      await say('दो पत्ते डोलो 650');
      await say(p);
      expect(bill(), p).toEqual(['dolo650 45 strip']);
    }
    for (const p of follow.PHRASES.undo) {
      store.cancelBill(); mem.resetContext();
      await say('दो पत्ते डोलो 650');
      expect(yesNo(await say(p)), p).toBe(true);
      await say(lang === 'hi' ? 'हाँ' : 'yes');
      expect(bill(), p).toEqual([]);
    }
    for (const p of follow.PHRASES.what) {
      store.cancelBill(); mem.resetContext();
      await say('दो पत्ते डोलो 650');
      expect((await say(p)).text, p).toMatch(/Dolo 650|डोलो 650/);
    }
    for (const p of follow.PHRASES.next) {
      store.cancelBill(); mem.resetContext();
      await say('शर्मा जी का कितना बाकी है');
      await say(p);
      expect(mem.recall().customer, p).toBeNull();
    }
  });
});
