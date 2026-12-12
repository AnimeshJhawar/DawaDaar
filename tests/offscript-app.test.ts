// The replies a stranger gets for lines that used to fall to the generic menu.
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
  store.setLang('en');
});
const say = (t: string) => conv.handleAsync(t);
const stockOf = (id: string) => store.getState().batches.filter((b) => b.medicineId === id).reduce((n, b) => n + b.qty, 0);

describe('profit', () => {
  it('says plainly that purchase prices are not recorded, and gives today\'s sales instead', async () => {
    const r = await say("what's my profit today");
    expect(r.text).toMatch(/^I can't tell profit yet: purchase prices are not recorded\. Today's sales are ₹[\d,]+ from \d+ bills\.$/);
  });
  it('Hindi too', async () => {
    store.setLang('hi');
    expect((await say('aaj kitna munafa hua')).text).toMatch(/^मुनाफ़ा अभी नहीं बता सकता: खरीद के दाम दर्ज नहीं होते। आज ₹[\d,]+ की सेल हुई, \d+ बिल।$/);
  });
});

describe('deleting the last bill', () => {
  it('names the last saved bill and takes it back only on a yes: the bill goes and the stock returns', async () => {
    await say('two strips of dolo');
    await say('cash');
    await say('yes');
    const saved = store.getState().bills.length;
    const before = stockOf('dolo650');
    const r = await say('delete the last bill');
    expect(r.text).toMatch(/^Take back the last bill, ₹\d+ \(Dolo 650\)\? Its medicines go back to stock\.$/);
    expect(store.getState().bills.length).toBe(saved);
    const done = await say('yes');
    expect(done.text).toBe('Undone.');
    expect(store.getState().bills.length).toBe(saved - 1);
    expect(stockOf('dolo650')).toBe(before + 30);
  });
  it('a no keeps it', async () => {
    await say('two strips of dolo');
    await say('cash');
    await say('yes');
    const saved = store.getState().bills.length;
    await say('delete the last bill');
    await say('no');
    expect(store.getState().bills.length).toBe(saved);
  });
  it('with no bill saved here, it says where bills are, and changes nothing', async () => {
    const saved = store.getState().bills.length;
    const r = await say('delete the last bill');
    expect(r.text).toBe('No bill has been saved here to take back. Today\'s bills are on the Bill screen.');
    expect(store.getState().bills.length).toBe(saved);
  });
});

describe('printing', () => {
  it('says there is no printer set up and offers WhatsApp instead', async () => {
    const r = await say('print the bill');
    expect(r.text).toBe('Printing is not set up yet. I can send the bill on WhatsApp: say "send the bill".');
  });
  it('Hindi too', async () => {
    store.setLang('hi');
    expect((await say('bill print karo')).text).toBe('प्रिंट अभी चालू नहीं है। बिल व्हाट्सऐप पर भेज सकता हूँ: बोलिए "बिल भेज दो"।');
  });
});

describe('symptom reply, when neither the rules nor the AI read a medicine', () => {
  const EN = "I don't suggest medicines for symptoms; that is the doctor's or pharmacist's call. Say the medicine's name and I'll add it.";
  const HI = 'बीमारी सुनकर दवा मैं नहीं सुझाता, यह डॉक्टर या फ़ार्मासिस्ट तय करते हैं। दवा का नाम बोलिए, मैं जोड़ दूँगा।';
  for (const said of ['medicine for headache', 'what should i give for fever']) {
    it(`"${said}"`, async () => expect((await say(said)).text).toBe(EN));
  }
  for (const said of ['sir dard ki koi dawai do', 'सिर दर्द की दवा दो', 'bukhar mein kya dena chahiye', 'khansi ke liye kuch do', 'pet dard ki dawai', 'loose motion ki dawai']) {
    it(`"${said}" (Hindi), nothing billed`, async () => {
      store.setLang('hi');
      expect((await say(said)).text).toBe(HI);
      expect(store.getState().openBill).toEqual([]);
    });
  }
});

describe('review: which bill "the last bill" is', () => {
  it('when the newest bill was already taken back on screen, it says so and offers no older one', async () => {
    await say('two strips of dolo'); await say('cash'); await say('yes');
    await say('one strip of pan 40'); await say('cash'); await say('yes');
    const newest = [...store.getState().activity].reverse().find((a) => a.undo?.kind === 'bill')!;
    store.undo(newest.id);
    const r = await say('delete the last bill');
    expect(r.text).toBe('The last bill was already taken back.');
  });
  it('a bill saved on an earlier day is not taken back by voice', async () => {
    await say('two strips of dolo'); await say('cash'); await say('yes');
    const a = [...store.getState().activity].reverse().find((x) => x.undo?.kind === 'bill')!;
    a.at -= 2 * 86_400_000;
    const r = await say('delete the last bill');
    expect(r.text).toBe('No bill has been saved here to take back. Today\'s bills are on the Bill screen.');
  });
});

describe('review: symptom talk in the room still lets the mic go', () => {
  it('a third symptom line in a row ends the turn', async () => {
    await say('medicine for headache');
    await say('what should i give for fever');
    expect((await say('medicine for headache')).text).toBe('No problem. Tap the mic when you need me.');
  });
});
