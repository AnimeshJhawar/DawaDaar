// Clear replies: "Bill: Dolo 650 2 strips" did not say what happened; a bare medicine name should
// ask what to do with it; "what can you do" should be a clear list.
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

describe('adding to the bill says so', () => {
  it('Hindi: "बिल में जोड़ा", the total, then "और कुछ?" before how it was paid', async () => {
    const r = await say('दो पत्ते डोलो');
    expect(r.text).toMatch(/^बिल में जोड़ा: डोलो 650 2 पत्ते। कुल ₹66। और कुछ\? बिल पूरा करना हो तो बताइए, पैसे कैसे मिले: नकद, UPI या उधार।$/);
    expect(r.buttons.map((b) => b.label)).toEqual(['नकद मिला', 'UPI से मिला', 'उधार में']);
  });
  it('English: "Added to the bill"', async () => {
    store.setLang('en');
    const r = await say('two strips dolo');
    expect(r.text).toMatch(/^Added to the bill: Dolo 650 2 strips\. Total ₹66\. Anything else\? To finish, say how they paid: cash, UPI or credit\.$/);
    expect(r.buttons.map((b) => b.label)).toEqual(['Paid cash', 'Paid by UPI', 'On credit']);
  });
  it('"कुल कितना हुआ" still reads the bill as it is', async () => {
    await say('दो पत्ते डोलो');
    expect((await say('कुल कितना हुआ')).text).toMatch(/^बिल: डोलो 650 2 पत्ते। कुल ₹66।/);
  });
});

describe('a bare medicine name asks what to do', () => {
  it('"डोलो" asks stock, bill, order book or missed, with buttons that voice can pick', async () => {
    const before = store.getState().openBill.length;
    const r = await say('डोलो');
    expect(r.text).toBe('डोलो 650: स्टॉक बताऊँ, बिल में जोड़ूँ, ऑर्डर बुक में डालूँ या मिस नोट करूँ?');
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['ask.stock', 'bill.add', 'order.add', 'demand']);
    expect(store.getState().openBill.length).toBe(before);
    const pick = await say('पहला');
    expect(pick.text).toMatch(/डोलो 650: \d+ पत्ते/);
  });
  it('a name with a quantity or a verb still bills', async () => {
    expect((await say('डोलो एक पत्ता')).text).toMatch(/^बिल में जोड़ा/);
  });
});

describe('"what can you do" is a clear list', () => {
  it('a short spoken line and a card with each job and an example', async () => {
    const r = await say('तुम और क्या क्या can do?');
    expect(r.text.length).toBeLessThan(140);
    expect(r.card?.kind).toBe('list');
    if (r.card?.kind === 'list') expect(r.card.rows.length).toBeGreaterThanOrEqual(7);
  });
});

describe('Hindi and English mixed, typed exactly as spoken', () => {
  it.each([
    ['Dolo ke 2 patte de do', /^बिल में जोड़ा: डोलो 650 2 पत्ते/],
    ['डोलो 650 का stock कितना है', /डोलो 650: \d+ पत्ते/],
    ['zincovit nahi hai', /जिंकोविट/],
    ['शर्मा जी का 200 udhaar likh do', /शर्मा जी, ₹200 उधार लिख दूं\?/],
    ['total udhaar kitna hai', /कुल ₹[\d,]+ उधार बाकी है/],
    ['order list dikhao', /ऑर्डर|भेज दूँ/],
  ])('"%s"', async (line, want) => {
    expect((await say(line)).text).toMatch(want);
  });
});
