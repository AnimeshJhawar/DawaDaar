// The conversation's context: who and what is being talked about and what was last done. It outlives the panel
// closing, and ends with the customer: a bill saved or cancelled, a new bill, or ten minutes of silence.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Mem = typeof import('../src/voice/memory');
let store: Store;
let conv: Conv;
let mem: Mem;
const say = (text: string) => conv.handleAsync(text);
const focus = () => mem.context().focus.medicines.map((m) => m.id);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  mem = await import('../src/voice/memory');
  await store.init();
  store.resetDemo();
  store.setLang('hi');
  mem.resetContext();
});

describe('what is being talked about', () => {
  it('is still "it" after the panel closes', async () => {
    await say('टेल्मा 40 कितना है');
    conv.endConversation();
    const r = await say('इसे ऑर्डर में डाल दो');
    expect(r.text).toContain('टेल्मा 40');
  });
  it('keeps the three newest medicines, newest first, each once', async () => {
    for (const line of ['डोलो 650 कितना है', 'टेल्मा 40 कितना है', 'डोलो 650 कितना है', 'लिमसी कितना है', 'ओकासेट कितना है']) await say(line);
    expect(focus()).toEqual(['okacet', 'limcee', 'dolo650']);
  });
  it('a bill opened in a name keeps the name when the panel closes before the first medicine', async () => {
    await say('रमेश वर्मा का बिल बनाओ');
    conv.endConversation();
    await say('दो पत्ते डोलो 650');
    expect(store.getState().billFor).toBe('रमेश वर्मा');
  });
});

describe('what was last done comes from the store', () => {
  it('a credit entry saved inside a yes', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    expect(mem.context().lastDone).toBeNull();
    await say('हाँ');
    const done = mem.context().lastDone;
    expect(done?.kind).toBe('activity');
    expect(store.getState().activity.at(-1)!.id).toBe(done?.kind === 'activity' ? done.id : '');
  });
  it('a bill line, in the unit that was added', async () => {
    await say('दो पत्ते डोलो 650');
    expect(mem.context().lastDone).toEqual({ kind: 'bill', lines: [{ medicineId: 'dolo650', qty: 2, unit: 'strip' }] });
    await say('डोलो 650 की पांच गोली और');
    expect(mem.context().lastDone).toEqual({ kind: 'bill', lines: [{ medicineId: 'dolo650', qty: 5, unit: 'tablet' }] });
  });
  it('two medicines said in one line are one thing done', async () => {
    await say('दो पत्ते डोलो 650 और एक पत्ता पैन 40');
    expect(mem.context().lastDone).toEqual({ kind: 'bill', lines: [{ medicineId: 'dolo650', qty: 2, unit: 'strip' }, { medicineId: 'pan40', qty: 1, unit: 'strip' }] });
  });
  it("a customer's own request coming in is not something the owner did", async () => {
    await say('दो पत्ते डोलो 650');
    const done = mem.context().lastDone;
    store.addRequest('टेल्मा 40 है क्या', null);
    expect(mem.context().lastDone).toEqual(done);
  });
  it('is nothing once the line it points at is taken off by tap', async () => {
    await say('दो पत्ते डोलो 650');
    await say('एक पत्ता लिमसी');
    store.setBillQty('limcee', 0);
    expect(mem.context().lastDone).toBeNull();
  });
  it('is nothing once the entry it points at is undone', async () => {
    await say('शर्मा जी का दो सौ उधार लिख दो');
    await say('हाँ');
    store.undo(store.getState().activity.at(-1)!.id);
    expect(mem.context().lastDone).toBeNull();
  });
});

describe('when a context ends', () => {
  it('a saved bill ends it; the saved bill is what was last done', async () => {
    await say('शर्मा जी के लिए दो पत्ते डोलो 650');
    expect(mem.recall().customer).toBe('शर्मा जी');
    const id = mem.context().id;
    await say('नकद');
    await say('हाँ');
    expect(store.getState().bills.at(-1)!.payment).toBe('cash');
    expect(mem.context().id).not.toBe(id);
    expect(mem.recall().customer).toBeNull();
    const done = mem.context().lastDone;
    expect(done?.kind === 'activity' && store.getState().activity.find((a) => a.id === done.id)?.undo?.kind).toBe('bill');
  });
  describe('after a bill is saved, its customer and medicine can be asked about but not written to', () => {
    const sell = async () => { await say('गुप्ता जी के लिए मोंटेयर 10 का एक पत्ता'); await say('ये बिल उनके उधार खाते में डाल दो'); await say('हाँ'); };
    const state = () => { const s = store.getState(); return JSON.stringify([s.ledger.length, s.customers.length, s.openBill, s.orders.length, s.demand.length]); };
    it('"what do they owe now" is about them', async () => {
      await sell();
      expect(store.getState().bills.at(-1)!.payment).toBe('udhaar');
      expect((await say('अब उनका टोटल उधार कितना हो गया')).text).toMatch(/^गुप्ता जी का/);
      expect((await say('ab unka total udhaar kitna ho gaya')).text).toMatch(/^गुप्ता जी का/);
    });
    it.each(['इनका 200 उधार लिख दो', 'unhone 200 de diye', 'इनके खाते में 100 और लिखो'])('"%s" does not find them', async (line) => {
      await sell();
      const before = state();
      const r = await say(line);
      expect(r.text).not.toContain('गुप्ता');
      await say('हाँ');
      await say('हाँ');
      expect(state()).toBe(before);
    });
    it('asking about them does not bring them back for writing, nor onto the next bill', async () => {
      await sell();
      await say('अब उनका टोटल उधार कितना हो गया');
      const before = state();
      expect((await say('इनका 200 उधार लिख दो')).text).not.toContain('गुप्ता');
      await say('हाँ');
      expect(state()).toBe(before);
      await say('दो पत्ते डोलो 650');
      expect((await say('उधार')).text).not.toContain('गुप्ता');
    });
    it('"order it" asks how many of the medicine just sold; "give two of it" adds nothing', async () => {
      await sell();
      expect((await say('इसे ऑर्डर में डाल दो')).text).toContain('मोंटेयर 10');
      conv.cancelPending();
      await say('इसके दो पत्ते दे दो');
      expect(store.getState().openBill).toEqual([]);
    });
    it('the next bill, once started, ends even the asking', async () => {
      await sell();
      await say('दो पत्ते डोलो 650');
      expect((await say('उनका कितना बाकी है')).text).not.toContain('गुप्ता');
    });
    it('"अगला ग्राहक" ends even the asking', async () => {
      await sell();
      await say('अगला ग्राहक');
      expect((await say('उनका कितना बाकी है')).text).not.toContain('गुप्ता');
    });
    it('a bill cancelled leaves nobody to ask about', async () => {
      await say('गुप्ता जी के लिए मोंटेयर 10 का एक पत्ता');
      store.cancelBill();
      expect((await say('उनका कितना बाकी है')).text).not.toContain('गुप्ता');
    });
  });
  it('a bill cancelled by tap ends it, so "their credit" finds nobody', async () => {
    await say('शर्मा जी के लिए दो पत्ते डोलो 650');
    store.cancelBill();
    expect(mem.recall()).toEqual({ medicine: null, customer: null });
    const before = JSON.stringify([store.getState().ledger.length, store.getState().customers.map((c) => c.name)]);
    const r = await say('इनका दो सौ उधार लिख दो');
    expect(r.text).not.toContain('शर्मा');
    expect(r.text).toContain('किस ग्राहक');
    await say('हाँ');
    await say('हाँ');
    expect(JSON.stringify([store.getState().ledger.length, store.getState().customers.map((c) => c.name)])).toBe(before);
  });
  it('the first line of a bill does not end it: someone who asks their balance and then buys is one customer', async () => {
    await say('शर्मा जी का कितना बाकी है');
    await say('दो पत्ते डोलो 650');
    expect((await say('इनका 200 उधार लिख दो')).text).toContain('शर्मा जी, ₹200 उधार लिख दूं?');
  });
  it('a first bill line added after a yes is still "it"', async () => {
    expect((await say('पेन 40 एक पत्ता')).text).toContain('पैन 40?');
    await say('हाँ');
    expect((await say('इसका स्टॉक बताओ')).text).toMatch(/^पैन 40:/);
  });
  it('swapping the only medicine, or taking it off by tap, keeps the customer', async () => {
    await say('शर्मा जी के लिए दो पत्ते डोलो 650');
    await say('डोलो की जगह पैन 40');
    expect(mem.recall().customer).toBe('शर्मा जी');
    store.setBillQty('pan40', 0);
    expect(mem.recall().customer).toBe('शर्मा जी');
  });
  it('a demo shop built again ends it, even when nothing had been saved', async () => {
    await say('शर्मा जी का कितना बाकी है');
    store.resetDemo();
    expect(mem.recall().customer).toBeNull();
  });
  it('an entry saved in an earlier visit is not "what was just done" when the app loads', async () => {
    store.addCustomer('राहुल');
    await store.flush();
    vi.resetModules();
    const s2 = await import('../src/store/store');
    const m2 = await import('../src/voice/memory');
    await s2.init();
    expect(s2.getState().customers.some((c) => c.name === 'राहुल')).toBe(true);
    expect(m2.context().lastDone).toBeNull();
  });
  it('"नया बिल" after a bill was opened in a name drops the name there and then', async () => {
    await say('रमेश वर्मा का बिल बनाओ');
    await say('नया बिल');
    expect(store.getState().billFor ?? null).toBeNull();
  });
  it('a missed sale said after the panel closed is noted, and the named bill keeps its name', async () => {
    await say('रमेश वर्मा का बिल बनाओ');
    conv.endConversation();
    const missed = store.getState().demand.length;
    await say('ज़िंकोविट नहीं है');
    expect(store.getState().demand).toHaveLength(missed + 1);
    expect(store.getState().billFor).toBe('रमेश वर्मा');
  });
  it('the line that ends a context is not carried into the next one', async () => {
    await say('दो पत्ते डोलो 650');
    await say('नकद');
    await say('हाँ');
    expect(mem.context().said).toEqual([]);
  });
  it('ten minutes without a line ends it; nine do not', async () => {
    let now = 1_000_000;
    mem.setClock(() => now);
    await say('टेल्मा 40 कितना है');
    now += 9 * 60 * 1000;
    await say('डोलो 650 कितना है');
    expect(focus()).toEqual(['dolo650', 'telma40']);
    now += mem.IDLE_MS + 1;
    await say('लिमसी कितना है');
    expect(focus()).toEqual(['limcee']);
  });
  it('a shop that no longer has the medicine ends it', async () => {
    await say('टेल्मा 40 कितना है');
    store.startEmpty();
    expect(mem.recall().medicine).toBeNull();
  });
  it('the last three lines said are kept, and go with the context', async () => {
    for (const line of ['डोलो 650 कितना है', 'टेल्मा 40 कितना है', 'लिमसी कितना है', 'ओकासेट कितना है']) await say(line);
    expect(mem.context().said).toEqual(['टेल्मा 40 कितना है', 'लिमसी कितना है', 'ओकासेट कितना है']);
    mem.resetContext();
    expect(mem.context().said).toEqual([]);
  });
});

describe('pointing at a medicine after the panel has closed', () => {
  const billNow = () => store.getState().openBill.map((l) => `${l.medicineId} ${l.qty}`);
  const soft = () => { const s = store.getState(); return JSON.stringify([s.openBill, s.orders.length, s.demand.length, s.stockouts.length, s.batches.map((b) => b.qty)]); };
  it('a question about it is answered', async () => {
    await say('डोलो 650 कितना बचा है');
    conv.endConversation();
    expect((await say('इसका स्टॉक बताओ')).text).toMatch(/^डोलो 650:/);
  });
  it('an order with no quantity asks how many, naming it', async () => {
    await say('टेल्मा 40 कितना है');
    conv.endConversation();
    expect((await say('इसे ऑर्डर में डाल दो')).text).toContain('टेल्मा 40, कितने चाहिए?');
  });
  it('"इसे भेज दो" is about the order list again, and "इसे मिस नोट करो" asks with the medicine named', async () => {
    await say('ओकासेट कितना है');
    conv.endConversation();
    const before = soft();
    expect((await say('इसे भेज दो')).text).toContain('ऑर्डर');
    conv.cancelPending();
    const r = await say('इसे मिस नोट करो');
    expect(r.text).toContain('ओकासेट');
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['yes', 'no']);
    expect(soft()).toBe(before);
  });
  it.each(['इसके दो पत्ते दे दो', 'do it', 'इसे खत्म नोट करो और ऑर्डर में डाल दो', 'it is out of stock and order 20 strips of it', 'इसके बीस पत्ते ऑर्डर में डाल दो', 'order 20 strips of it', 'इसके दो पत्ते दे दो और टेल्मा 40 का स्टॉक बताओ'])('"%s" changes nothing: what "it" was may be stale', async (line) => {
    await say('ओकासेट कितना है');
    conv.endConversation();
    const before = soft();
    const r = await say(line);
    expect(soft()).toBe(before);
    expect(r.buttons.some((b) => b.intent.type === 'yes')).toBe(false);
    await say('हाँ');
    expect(soft()).toBe(before);
  });
  it('with the panel still open it is added at once, as before', async () => {
    await say('डोलो 650 कितना बचा है');
    await say('इसके दो पत्ते दे दो');
    expect(billNow()).toEqual(['dolo650 30']);
  });
  it('naming the medicine again makes "it" fresh', async () => {
    await say('डोलो 650 कितना बचा है');
    conv.endConversation();
    await say('डोलो 650 कितना बचा है');
    await say('इसके दो पत्ते दे दो');
    expect(billNow()).toEqual(['dolo650 30']);
  });
  it.each([['उसे तीन कर दो', 'dolo650 45'], ['make it 3', 'dolo650 45'], ['उसे एक कम कर दो', 'dolo650 15']])('a change to the bill ("%s") is still a change, not an addition', async (line, want) => {
    await say('दो पत्ते डोलो 650');
    conv.endConversation();
    await say(line);
    expect(billNow()).toEqual([want]);
  });
  it('"this is for gupta ji" still names the bill and adds nothing', async () => {
    await say('दो पत्ते डोलो 650');
    conv.endConversation();
    await say('this is for gupta ji');
    expect(billNow()).toEqual(['dolo650 30']);
    expect(store.getState().billFor).toBe('गुप्ता जी');
  });
  it('the app answering about it does not make "it" fresh: only the owner naming it does', async () => {
    await say('डोलो 650 कितना बचा है');
    conv.endConversation();
    await say('इसका स्टॉक बताओ');
    await say('इसे दे दो');
    expect(billNow()).toEqual([]);
  });
  it('a medicine the owner named and confirmed with a yes is fresh', async () => {
    await say('डोलो 650 कितना बचा है');
    conv.endConversation();
    await say('पेन 40 एक पत्ता');
    await say('हाँ');
    await say('इसे दे दो');
    expect(billNow()).toEqual(['pan40 30']);
  });
  it('what was just put on the bill after a "25 strips, right?" yes is what "it" means', async () => {
    await say('टेल्मा 40 कितना है');
    await say('डोलो 650 25 पत्ते');
    await say('हाँ');
    expect((await say('इसका स्टॉक बताओ')).text).toMatch(/^डोलो 650:/);
  });
  it('it is not filled into the answer to "which one?"', async () => {
    await say('डोलो 650 कितना बचा है');
    conv.endConversation();
    await say('क्रोसिन नहीं मिला');
    const missed = store.getState().demand.length;
    await say('इसका स्टॉक बताओ');
    await say('इसे दे दो');
    expect(store.getState().demand).toHaveLength(missed);
  });
});

describe('"they" is the customer being talked about', () => {
  it.each(['उन्होंने 250 रुपये लौटाए हैं जमा कर लो', 'unhone 250 rupaye de diye', 'उन्होंने 250 rupees pay कर दिए entry करो'])('"%s" after asking their balance is their payment, asked with their name', async (line) => {
    await say('शर्मा जी का कितना बाकी है');
    const ledger = store.getState().ledger.length;
    const r = await say(line);
    expect(r.text).toMatch(/शर्मा जी.*₹250.*जमा/);
    expect(store.getState().ledger).toHaveLength(ledger);
  });
  it('with nobody being talked about, "उन्होंने अभी ..." is never offered as a new customer', async () => {
    const customers = store.getState().customers.length;
    const r = await say('उन्होंने अभी एक हजार rupees वापस दिए हैं वो entry कर दो');
    expect(r.text).not.toContain('नया ग्राहक');
    await say('हाँ');
    await say('हाँ');
    expect(store.getState().customers).toHaveLength(customers);
  });
  it.each(['उसका 200 उधार लिख दो', 'unka bhi 200 udhaar likh do', 'इनका 200 उधार लिख दो'])('with nobody being talked about, "%s" asks which customer', async (line) => {
    const customers = store.getState().customers.length;
    expect((await say(line)).text).not.toContain('नया ग्राहक');
    await say('हाँ');
    expect(store.getState().customers).toHaveLength(customers);
  });
  it('"bill two strips for them" opens the bill in their name', async () => {
    await say('रमेश वर्मा का उधार कितना है');
    await say('उनके लिए Glycomet GP 1 की two strips bill करो');
    expect(store.getState().openBill.map((l) => `${l.medicineId} ${l.qty}`)).toEqual(['glycometgp1 30']);
    expect(store.getState().billFor).toBe('रमेश वर्मा');
  });
  it('after their bill is saved, "bill two strips for them" names nobody', async () => {
    await say('रमेश वर्मा के लिए दो पत्ते डोलो 650');
    await say('नकद');
    await say('हाँ');
    await say('उनके लिए Glycomet GP 1 की two strips bill करो');
    expect(store.getState().billFor ?? null).toBeNull();
  });
});

describe('who the bill is for is who is being talked about', () => {
  it('a bill named for another customer moves the focus to them', async () => {
    await say('शर्मा जी का कितना बाकी है');
    await say('दो पत्ते डोलो 650');
    await say('ये बिल गुप्ता जी का है');
    expect((await say('उनका कितना बाकी है')).text).toMatch(/^गुप्ता जी का/);
  });
  it('a bill named by tap does too', async () => {
    await say('शर्मा जी का कितना बाकी है');
    store.setBillFor('गुप्ता जी');
    expect(mem.recall().customer).toBe('गुप्ता जी');
  });
  it.each(['रद्द', 'रहने दो', 'नहीं रहने दो', 'rehne do', 'छोड़ो', 'cancel', 'leave it', 'रद्द कर दो'])('"%s" after the panel closed drops a named bill that has no medicines', async (line) => {
    await say('रमेश वर्मा का बिल बनाओ');
    conv.endConversation();
    await say(line);
    expect(store.getState().billFor ?? null).toBeNull();
  });
  it.each(['ऑर्डर रद्द करो', 'cancel the order', 'उधार छोड़ो', 'आज की सेल छोड़ो', 'रिमाइंडर रद्द करो', 'पता नहीं'])('"%s" after the panel closed is not about that bill', async (line) => {
    await say('रमेश वर्मा का बिल बनाओ');
    conv.endConversation();
    await say(line);
    expect(store.getState().billFor).toBe('रमेश वर्मा');
  });
});

describe('one spoken line with a medicine the shop is out of', () => {
  it('what went on the bill is what was done, not the missed-sale note made on the way', async () => {
    await say('दो पत्ते डोलो 650 और एक ज़िंकोविट');
    expect(mem.context().lastDone).toEqual({ kind: 'bill', lines: [{ medicineId: 'dolo650', qty: 2, unit: 'strip' }] });
  });
});

describe('a line that says cancel is a yes only to a question about cancelling', () => {
  it.each(['बिल रद्द कर दो', 'बिल रद्द करो', 'bill cancel karo', 'रद्द करो', 'रद्द कर दो', 'कैंसल कर दो', 'cancel karo', 'radd kar do', 'अच्छा रद्द कर दो'])('"%s" while "save the bill?" waits does not save it', async (line) => {
    await say('दो पत्ते डोलो 650');
    await say('नकद');
    const bills = store.getState().bills.length;
    await say(line);
    expect(store.getState().bills).toHaveLength(bills);
  });
  it.each(['रद्द कर दो', 'cancel karo', 'कैंसल करो'])('"%s" while a credit entry waits does not write it', async (line) => {
    await say('गुप्ता जी का सौ उधार लिख दो');
    const ledger = store.getState().ledger.length;
    await say(line);
    await say('हाँ');
    expect(store.getState().ledger).toHaveLength(ledger);
  });
  it('in English too', async () => {
    store.setLang('en');
    await say('two strips of Dolo 650');
    await say('cash');
    const bills = store.getState().bills.length;
    await say('ok cancel it');
    await say('yes cancel');
    expect(store.getState().bills).toHaveLength(bills);
  });
  it.each(['हाँ', 'हाँ रद्द कर दो', 'हाँ बिल रद्द कर दो', 'बिल रद्द कर दो', 'रद्द करो', 'haan bill cancel kar do'])('the cancel question itself is answered by "%s"', async (answer) => {
    await say('दो पत्ते डोलो 650');
    expect((await say('बिल रद्द कर दो')).text).toContain('बिल रद्द कर दूं?');
    await say(answer);
    expect(store.getState().openBill).toEqual([]);
  });
  it('"नया बिल" with a bill open: "हाँ बिल रद्द कर दो" starts the new one', async () => {
    await say('दो पत्ते डोलो 650');
    await say('नया बिल');
    const r = await say('हाँ बिल रद्द कर दो');
    expect(store.getState().openBill).toEqual([]);
    expect(r.text).toContain('नया बिल');
  });
});

describe('a missed sale noted with nothing billed beside it', () => {
  it('is what was done, and undo names it', async () => {
    await say('एक ज़िंकोविट');
    const done = mem.context().lastDone;
    expect(done?.kind).toBe('activity');
    expect((await say('क्या किया')).text).toContain('जिंकोविट');
  });
  it('said after a bill line, it does not leave that line as the thing to undo', async () => {
    await say('दो पत्ते डोलो 650');
    await say('एक ज़िंकोविट');
    expect((await say('गलत हो गया')).text).not.toContain('डोलो');
  });
});

describe('ten idle minutes also drop a question that was waiting', () => {
  it('a late yes, spoken or tapped, saves nothing', async () => {
    let now = 9_000_000;
    mem.setClock(() => now);
    await say('शर्मा जी का दो सौ उधार लिख दो');
    const ledger = store.getState().ledger.length;
    now += mem.IDLE_MS + 60_000;
    await say('हाँ');
    expect(store.getState().ledger).toHaveLength(ledger);
    await say('शर्मा जी का दो सौ उधार लिख दो');
    now += mem.IDLE_MS + 60_000;
    conv.tapPress({ type: 'yes' });
    expect(store.getState().ledger).toHaveLength(ledger);
  });
  it('a question waiting does not keep an old "it" alive', async () => {
    let now = 9_000_000;
    mem.setClock(() => now);
    await say('डोलो 650 कितना बचा है');
    await say('लिमसी मंगवाना है');
    now += 3 * mem.IDLE_MS;
    await say('इसे दे दो');
    expect(store.getState().openBill).toEqual([]);
  });
  it('an answer within ten minutes is still an answer', async () => {
    let now = 9_000_000;
    mem.setClock(() => now);
    await say('शर्मा जी का दो सौ उधार लिख दो');
    const ledger = store.getState().ledger.length;
    now += mem.IDLE_MS - 60_000;
    await say('हाँ');
    expect(store.getState().ledger).toHaveLength(ledger + 1);
  });
});
