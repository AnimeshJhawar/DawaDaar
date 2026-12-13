// The second reader: with its setting on, lines the rules give up on, or read with a risk marker, also go to the AI
// with the conversation's context. Its answer never saves by itself: every change is named and needs a yes or a pick.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteReq, Routed } from '../src/voice/brain';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let reader: typeof import('../src/voice/reader');
let brain: typeof import('../src/voice/brain');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  reader = await import('../src/voice/reader');
  brain = await import('../src/voice/brain');
  await store.init();
  store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
  reader.setSecondReader(true);
});

/** An AI that gives one answer to every line it is shown, and keeps what it was sent. */
const ai = (u: Routed, waitMs = 0) => {
  const calls: RouteReq[] = [];
  const ask = async (r: RouteReq) => { calls.push(r); if (waitMs) await new Promise((ok) => setTimeout(ok, waitMs)); return u; };
  return { ask, calls };
};
const none = () => ai({ kind: 'none' });
const say = (t: string, a = none()) => conv.handleAsync(t, a.ask);
const yes = () => conv.press({ type: 'yes' });
const med = (n: string) => store.getState().meds.find((m) => m.name === n)!;
const onBill = (n: string) => store.getState().openBill.find((l) => l.medicineId === med(n).id)?.qty ?? 0;
const strip = (n: string) => med(n).packSize;
const money = () => JSON.stringify([store.getState().ledger.map((l) => [l.customerId, l.amount]), store.getState().bills.length, store.getState().orders.map((o) => [o.medicineId, o.qty]), store.getState().openBill]);
const act = (action: string, details: Record<string, string | number> = {}): Routed => ({ kind: 'action', action, details, sure: true });

describe('what the second reader is sent', () => {
  it('is off unless switched on: the request is today\'s', async () => {
    reader.setSecondReader(false);
    const a = none();
    await say('pan 40 ka ek patta bill mein');
    await say('arre nahi ye abhi wala galat bol diya wapas hata do', a);
    expect(Object.keys(a.calls[0]).sort()).toEqual(['actions', 'lang', 'memory', 'mode', 'text']);
    expect(a.calls[0].actions.join(' ')).not.toMatch(/undo\.last/);
  });
  it('carries the names in focus, the owner\'s last lines and the follow-ups that fit what was done', async () => {
    const a = none();
    await say('pan 40 ka ek patta bill mein');
    await say('saath mein combiflam ke do patte');
    await say('arre nahi ye abhi wala galat bol diya wapas hata do', a);
    expect(a.calls).toHaveLength(1);
    expect(a.calls[0].context).toEqual({ medicines: ['Combiflam', 'Pan 40'], said: ['pan 40 ka ek patta bill mein', 'saath mein combiflam ke do patte'] });
    const ids = a.calls[0].actions.map((l) => l.split(':')[0]);
    expect(ids).toEqual(expect.arrayContaining(['undo.last', 'more.last', 'what.done']));
    expect(ids).not.toContain('same.customer');
    for (const l of a.calls[0].actions) expect(l.length).toBeLessThanOrEqual(140);
    expect(a.calls[0].actions.length).toBeLessThanOrEqual(30);
  });
  it('offers no follow-up when nothing was done, and sends no reply of the app and no list', async () => {
    const a = none();
    await say('gupta ji ka kitna baaki hai');
    await say('and what about the other fellow from yesterday evening', a);
    expect(a.calls[0].actions.map((l) => l.split(':')[0])).not.toContain('undo.last');
    expect(JSON.stringify(a.calls[0])).not.toMatch(/₹|\b\d{3,}\b.*बाकी/);
    expect(Object.keys(a.calls[0]).sort()).toEqual(['actions', 'context', 'lang', 'memory', 'mode', 'text']);
  });
  it('an ordinary line never waits on it', async () => {
    const a = none();
    await say('dolo 650 ke do patte', a);
    await say('combiflam ka ek patta bhi', a);
    await say('total kitna hua', a);
    expect(a.calls).toHaveLength(0);
  });
});

describe('follow-ups the reader may choose, on a line the rules gave up on', () => {
  it('an undo in the owner\'s own words names the line and takes it off only after a yes', async () => {
    await say('pan 40 ka ek patta bill mein');
    await say('saath mein combiflam ke do patte');
    const before = money();
    const r = await say('arre nahi ye abhi wala galat bol diya wapas hata do', ai(act('undo.last')));
    expect(r.text).toMatch(/कॉम्बिफ्लेम.*2.*हटा दूं/);
    expect(money()).toBe(before);
    yes();
    expect(onBill('Combiflam')).toBe(0);
    expect(onBill('Pan 40')).toBe(strip('Pan 40'));
  });
  it('a "no" to that undo leaves everything as it was', async () => {
    await say('pan 40 ka ek patta bill mein');
    const before = money();
    await say('arre nahi ye abhi wala galat bol diya wapas hata do', ai(act('undo.last')));
    conv.press({ type: 'no' });
    expect(money()).toBe(before);
  });
  it('"पांच गोली और कर दो" adds five tablets of the line just billed, after a yes that says so', async () => {
    await say('combiflam ka ek patta');
    const r = await say('पांच गोली और कर दो', ai(act('more.last', { qty: 5, unit: 'tablet' })));
    expect(r.text).toMatch(/कॉम्बिफ्लेम.*5 गोली/);
    expect(onBill('Combiflam')).toBe(strip('Combiflam'));
    yes();
    expect(onBill('Combiflam')).toBe(strip('Combiflam') + 5);
  });
  it('a number the owner did not say is never used: "more" is one of the unit just billed', async () => {
    await say('benadryl ki ek bottle');
    const r = await say('put in another bottle of that for the lady', ai(act('more.last', { qty: 4 })));
    expect(r.text).toMatch(/1/);
    yes();
    expect(onBill('Benadryl Syrup')).toBe(2);
  });
  it('the same credit for another customer is read back by the credit flow with the name and the amount', async () => {
    await say('गुप्ता जी का 200 उधार लिखो');
    yes();
    const before = money();
    const r = await say('put the same amount on sharma ji too', ai(act('same.customer', { customer: 'sharma ji' })));
    expect(r.text).toMatch(/शर्मा जी/);
    expect(r.text).toMatch(/200/);
    expect(money()).toBe(before);
    yes();
    expect(store.getState().ledger.at(-1)).toMatchObject({ amount: 200, customerId: store.getState().customers.find((c) => c.name === 'शर्मा जी')!.id });
  });
  it('a customer the owner did not name is not written to', async () => {
    await say('गुप्ता जी का 200 उधार लिखो');
    yes();
    const before = money();
    await say('put the same amount on the other one too', ai(act('same.customer', { customer: 'शर्मा जी' })));
    conv.press({ type: 'yes' });
    expect(money()).toBe(before);
  });
  it('a follow-up the app did not offer (nothing was done) is not acted on', async () => {
    const before = money();
    const r = await say('arre nahi ye abhi wala galat bol diya wapas hata do', ai(act('undo.last')));
    expect(conv.getPending()).toBeNull();
    expect(r.text).toMatch(/समझ|दोबारा|किस बारे/);
    expect(money()).toBe(before);
  });
  it('"what did you just add" is answered from what was done', async () => {
    await say('combiflam ke do patte');
    const r = await say('abhi abhi kya joda tha zara batana', ai(act('what.done')));
    expect(r.text).toMatch(/कॉम्बिफ्लेम.*2/);
  });
});

describe('what its answer may carry', () => {
  it('a unit that was said: five tablets, not five strips', async () => {
    const a = ai(act('bill.add', { medicine: 'Dolo 650', qty: 5, unit: 'tablet' }));
    const r = await say('kal dolo 650 ki paanch goli dena yaad rakhna', a);
    // The rules did not read this line: the unit below is the reader's.
    expect(a.calls).toHaveLength(1);
    expect(r.text).toMatch(/डोलो 650.*5 गोली/);
    yes();
    expect(onBill('Dolo 650')).toBe(5);
  });
  it('a medicine in focus that the line points at, by the name in the context', async () => {
    await say('pan 40 ka ek patta bill mein');
    await say('combiflam ka stock kitna hai');
    const r = await say('woh pehle wali ko order ki copy pe chadha dena zara', ai(act('order.add', { medicine: 'Pan 40' })));
    expect(r.text).toMatch(/पैन 40.*ऑर्डर बुक में डालूँ/);
  });
  it('a medicine neither said nor in focus is never chosen', async () => {
    await say('pan 40 ka ek patta bill mein');
    const before = money();
    const r = await say('woh pehle wali ko order ki copy pe chadha dena zara', ai(act('order.add', { medicine: 'Thyronorm 50' })));
    expect(r.text).not.toMatch(/थायरोनॉर्म/);
    expect(money()).toBe(before);
  });
  const line = 'customer wants to know if we still have pan 40 and wants 2 strips of dolo 650 packed';
  it('two things asked in one line are stated together and done on one yes', async () => {
    const two: Routed = { kind: 'actions', list: [{ action: 'ask.stock', details: { medicine: 'Pan 40' } }, { action: 'bill.add', details: { medicine: 'Dolo 650', qty: 2, unit: 'strip' } }] };
    const before = money();
    const r = await say(line, ai(two));
    expect(r.text).toMatch(/पैन 40 का स्टॉक/);
    expect(r.text).toMatch(/डोलो 650 2 पत्ते बिल में/);
    expect(r.buttons.map((b) => b.label)).toEqual(['हाँ', 'नहीं']);
    expect(money()).toBe(before);
    const done = yes();
    expect(onBill('Dolo 650')).toBe(2 * strip('Dolo 650'));
    expect(onBill('Pan 40')).toBe(0);
    expect(done.text).toMatch(/पैन 40/);
  });
  it('two things with a medicine nobody said: the rules\' own question stands', async () => {
    const two: Routed = { kind: 'actions', list: [{ action: 'ask.stock', details: { medicine: 'Thyronorm 50' } }, { action: 'bill.add', details: { medicine: 'Dolo 650', qty: 2 } }] };
    const r = await say(line, ai(two));
    expect(r.text).not.toMatch(/थायरोनॉर्म/);
    expect(r.text).toMatch(/लिस्ट में नहीं है/);
  });
  it('the app checks a list of actions again: only listed ids, at most three', () => {
    const ids = new Set(['bill.add', 'ask.stock']);
    expect(brain.checkRouted({ kind: 'actions', list: [{ action: 'bill.add', details: { qty: 2 } }, { action: 'shop.burn' }, { action: 'ask.stock', details: { medicine: { x: 1 } } }] }, ids))
      .toEqual({ kind: 'actions', list: [{ action: 'bill.add', details: { qty: 2 } }, { action: 'ask.stock', details: {} }] });
    expect(brain.checkRouted({ kind: 'actions', list: [{ action: 'shop.burn' }] }, ids)).toEqual({ kind: 'none' });
  });
});

describe('a line the rules read, but with a risk marker', () => {
  const setup = async () => { await say('limcee ke 5 patte order book mein daal do'); if (conv.getPending()) yes(); };
  it('a different reading: nothing is done, and one question states both', async () => {
    await setup();
    const before = money();
    const r = await say('same for Cipcal 500 as well', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    expect(money()).toBe(before);
    expect(r.buttons).toHaveLength(3);
    expect(r.text).toMatch(/सिपकाल 500.*5.*ऑर्डर/);
    expect(r.text).toMatch(/बिल/);
    conv.tapPress(r.buttons[0].intent);
    expect(store.getState().orders.find((o) => o.medicineId === med('Cipcal 500').id)?.qty).toBe(5);
    expect(onBill('Cipcal 500')).toBe(0);
  });
  it('picking the rules\' reading does what the app does today', async () => {
    await setup();
    const r = await say('same for Cipcal 500 as well', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    conv.tapPress(r.buttons[1].intent);
    expect(onBill('Cipcal 500')).toBe(strip('Cipcal 500'));
    expect(store.getState().orders.some((o) => o.medicineId === med('Cipcal 500').id)).toBe(false);
  });
  it('the answer to that question is never shown to the reader again', async () => {
    await setup();
    const a = ai(act('same.medicine', { medicine: 'Cipcal 500' }));
    await say('same for Cipcal 500 as well', a);
    expect(a.calls).toHaveLength(1);
    await say('arre दूसरा वाला ही कर दो ना भाई', a);
    expect(a.calls).toHaveLength(1);
    expect(onBill('Cipcal 500')).toBe(strip('Cipcal 500'));
  });
  it('"neither" changes nothing', async () => {
    await setup();
    const before = money();
    const r = await say('same for Cipcal 500 as well', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    conv.tapPress(r.buttons[2].intent);
    expect(money()).toBe(before);
  });
  it('the same reading, no answer, or a slow answer: exactly today\'s result', async () => {
    const today = async (a?: ReturnType<typeof ai>) => {
      globalThis.indexedDB = new IDBFactory();
      vi.resetModules();
      store = await import('../src/store/store');
      conv = await import('../src/voice/conversation');
      reader = await import('../src/voice/reader');
      await store.init();
      store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
      reader.setSecondReader(!!a, 60);
      await setup();
      const r = await conv.handleAsync('same for Cipcal 500 as well', a?.ask);
      return [r.text, money().replace(/"id":"[^"]+"/g, '')];
    };
    const off = await today();
    expect(await today(ai(act('bill.add', { medicine: 'Cipcal 500' })))).toEqual(off);
    expect(await today(none())).toEqual(off);
    expect(await today(ai(act('same.medicine', { medicine: 'Cipcal 500' }), 200))).toEqual(off);
  });
  it('a different reading that cannot be done as said: the rules\' sale is asked about first, not billed', async () => {
    await setup();
    await say('dolo 650 ka stock kitna hai');
    const before = money();
    const r = await say('same for Cipcal 500 as well', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    expect(money()).toBe(before);
    expect(r.text).toMatch(/सिपकाल 500 1 पत्ता बिल में जोड़ दूं\?/);
    expect(r.buttons.map((b) => b.label)).toEqual(['हाँ', 'नहीं']);
    yes();
    expect(onBill('Cipcal 500')).toBe(strip('Cipcal 500'));
  });
  it('...and a "no" to it bills nothing', async () => {
    await setup();
    await say('dolo 650 ka stock kitna hai');
    const before = money();
    await say('same for Cipcal 500 as well', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    conv.press({ type: 'no' });
    expect(money()).toBe(before);
  });
  it('an undo said in a longer sentence is asked about by the rules themselves, not billed', async () => {
    await say('atorva 10 ka ek patta');
    const before = money();
    const a = ai(act('undo.last'));
    const r = await say('sorry that last one was a mistake please undo it', a);
    expect(a.calls).toHaveLength(0);
    expect(money()).toBe(before);
    expect(r.text).toMatch(/हटा दूं/);
  });
  it('a take-back word with a medicine on the bill is never billed: taking it off is asked', async () => {
    await say('atorva 10 ka ek patta');
    const before = money();
    const r = await say('woh atorva 10 wala galat chadh gaya bhai dekh lo', ai(act('undo.last')));
    expect(money()).toBe(before);
    expect(r.text).toMatch(/एटोर्वा 10 बिल से हटा दूं/);
  });
  it('a waiting question is answered by the rules alone', async () => {
    await say('गुप्ता जी का 200 उधार लिखो');
    const a = ai(act('undo.last'));
    await say('haan wapas mat lena likh do', a);
    expect(a.calls).toHaveLength(0);
  });
  it.each(['order book mein mat daalo', 'ऑर्डर बुक में मत डालो', 'not the order book', 'order book nahi bill mein', 'पहला नहीं दूसरा', 'pehla wala nahi', 'बिल में मत जोड़ो', "don't add to the bill", 'bill nahi'])('a refusal ("%s") to the two-way question does neither', async (line) => {
    await setup();
    const before = money();
    await say('same for Cipcal 500 as well', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    await say(line, ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    expect(money()).toBe(before);
  });
  it('the flagged line said again is asked about again, not acted on', async () => {
    await setup();
    const before = money();
    const a = ai(act('same.medicine', { medicine: 'Cipcal 500' }));
    await say('same for Cipcal 500 as well', a);
    const r = await say('same for Cipcal 500 as well', a);
    // The app already knows the line has two readings: it asks again without asking the AI again.
    expect(a.calls).toHaveLength(1);
    expect(r.buttons).toHaveLength(3);
    expect(money()).toBe(before);
  });
});

// "Today" here is the app with the reader off and the same AI answering: what it does with an AI at all is not new.
describe('found by review: the reader never changes what a line the app already handles does', () => {
  const off = async (lines: string[], answer: Routed) => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    reader = await import('../src/voice/reader');
    await store.init();
    store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
    let r = { text: '' };
    const a = ai(answer);
    for (const l of lines) r = await conv.handleAsync(l, a.ask);
    return [r.text, JSON.stringify(store.getState().openBill.map((l) => [l.medicineId, l.qty]))];
  };
  it.each([
    [['dolo 650 ke do patte', 'dolo 650 नहीं 3 पत्ते कर दो'], act('undo.last')],
    [['dolo 650 ke do patte', 'dolo 650 nahi pan 40 2 patte dena'], act('undo.last')],
    [['what is the rate of that dolo 650'], act('ask.stock', { medicine: 'Dolo 650' })],
    [['what is the rate of that dolo 650'], act('order.add', { medicine: 'Thyronorm 50' })],
    [['add those 5 strips of dolo 650'], act('order.add', { medicine: 'Dolo 650', qty: 5 })],
    [['that dolo 650'], act('ask.stock', { medicine: 'Dolo 650' })],
  ] as [string[], Routed][])('%j: the same with the reader on, whatever it answers', async (lines, answer) => {
    const today = await off(lines, answer);
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    store = await import('../src/store/store');
    conv = await import('../src/voice/conversation');
    reader = await import('../src/voice/reader');
    await store.init();
    store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
    reader.setSecondReader(true);
    const a = ai(answer);
    let r = { text: '' };
    for (const l of lines) r = await conv.handleAsync(l, a.ask);
    expect([r.text, JSON.stringify(store.getState().openBill.map((l) => [l.medicineId, l.qty]))]).toEqual(today);
  });
});

describe('found by review: names and numbers in an answer', () => {
  it('a medicine is not "said" because one word of the answer is in the line', async () => {
    const before = money();
    const r = await say('arre bhai zara do patte de dena jaldi se yaar', ai(act('bill.add', { medicine: 'Thyronorm 50 patte', qty: 2 })));
    expect(r.text).not.toMatch(/थायरोनॉर्म/);
    conv.press({ type: 'yes' });
    expect(money()).toBe(before);
  });
  it('...nor for "the same for another medicine"', async () => {
    await say('limcee ke 5 patte order book mein daal do');
    const before = money();
    const r = await say('woh pehle wali ko order ki copy pe chadha dena zara', ai(act('same.medicine', { medicine: 'Thyronorm 50 zara' })));
    expect(r.text).not.toMatch(/थायरोनॉर्म/);
    conv.press({ type: 'yes' });
    expect(money()).toBe(before);
  });
  it('a line that names another customer is not about the one in focus', async () => {
    await say('gupta ji ka kitna baaki hai');
    const before = money();
    const r = await say('sharma ji wale mein 200 aur badha dena', ai(act('udhaar.give', { amount: 200 })));
    expect(r.text).not.toMatch(/गुप्ता/);
    conv.press({ type: 'yes' });
    expect(store.getState().ledger.filter((l) => l.customerId === 'c-gupta').length).toBe((JSON.parse(before)[0] as [string, number][]).filter((l) => l[0] === 'c-gupta').length);
  });
  it('a screen name that is not a screen does not throw', async () => {
    const r = await say('woh wala panna khol do zara jaldi', ai(act('nav', { screen: 'constructor' })));
    expect(r.text).toBeTruthy();
    const two: Routed = { kind: 'actions', list: [{ action: 'nav', details: { screen: 'constructor' } }, { action: 'nav', details: { screen: 'toString' } }] };
    expect((await say('woh wala panna khol do zara jaldi', ai(two))).text).toBeTruthy();
  });
  it('a medicine\'s strength is not a quantity that was said', async () => {
    const a = ai(act('bill.add', { medicine: 'Dolo 650', qty: 650 }));
    const r = await say('kal dolo 650 dena yaad rakhna', a);
    expect(a.calls).toHaveLength(1);
    expect(r.text).toMatch(/डोलो 650, 1 पत्ता/);
  });
  it('the same thing twice in one answer is done once', async () => {
    await say('pan 40 ka ek patta bill mein');
    await say('saath mein combiflam ke do patte');
    await say('combiflam ka ek patta aur');
    const two: Routed = { kind: 'actions', list: [{ action: 'undo.last', details: {} }, { action: 'undo.last', details: {} }] };
    const r = await say('arre nahi ye abhi wala galat bol diya wapas hata do', ai(two));
    expect(r.text.match(/कॉम्बिफ्लेम/g)).toHaveLength(1);
    yes();
    expect(onBill('Combiflam')).toBe(2 * strip('Combiflam'));
  });
});

describe('found by review: which lines wait on the reader', () => {
  /** Whether the line, said in this scene, is shown to the AI. */
  const waits = async (line: string, scene: string[] = []) => {
    for (const l of scene) { await say(l); if (conv.getPending()) yes(); }
    const a = none();
    await say(line, a);
    return a.calls.length > 0;
  };
  it.each([
    ['कॉम्बिफ्लेम की पांच गोली निकाल दो', []],
    ['cetzine ki das goli nikal do', []],
    ['pan 40 ka ek patta nikal do', []],
    ['sharma ji ne 500 wapas diye', []],
    ['dolo 650 ke do patte aur combiflam bhi ek patta', []],
    ['ek patta pan 40 bhi de do', []],
    ['what is the total of this bill', ['dolo 650 ke do patte']],
    ['show me that order book', []],
    ['remind sharma ji about his dues', []],
    ['limcee ke 5 patte aur order mein daal do', []],
    ['dolo 650 2 strips, no bag', []],
    ['combiflam ka ek patta bhi', ['dolo 650 ke do patte']],
  ] as [string, string[]][])('an ordinary line does not: "%s"', async (line, scene) => {
    expect(await waits(line, scene)).toBe(false);
  });
  it.each([
    ['same for Cipcal 500 as well', ['limcee ke 5 patte order book mein daal do']],
    ['dolo 650 ka stock batao aur order book dikhao', []],
    ['gupta ji ne 200 nahi 300 diye', []],
    ['what is his total due now', ['गुप्ता जी का 200 उधार लिखो']],
  ] as [string, string[]][])('a risky line does: "%s"', async (line, scene) => {
    expect(await waits(line, scene)).toBe(true);
  });
  it('with the setting off, a risky line the rules read is never shown to it', async () => {
    reader.setSecondReader(false);
    expect(await waits('same for Cipcal 500 as well', ['limcee ke 5 patte order book mein daal do'])).toBe(false);
  });
});

describe('found by review: the same reading is not asked about', () => {
  it('two medicines the rules read as one sale, and the reader reads as two actions, are one reading', async () => {
    const { interpret } = await import('../src/domain/intents');
    const st = store.getState();
    const line = 'dolo 650 ke do patte aur combiflam bhi ek patta';
    const rules = interpret(line, { meds: st.meds, customers: st.customers, suppliers: st.suppliers, pending: null });
    expect(rules.type).toBe('bill.add');
    const theirs = reader.readingsFromAI([{ action: 'bill.add', details: { medicine: 'Combiflam', qty: 1 } }, { action: 'bill.add', details: { medicine: 'Dolo 650', qty: 2 } }], line);
    expect(theirs?.same).toBe(reader.readingOf(rules)?.same);
    const other = reader.readingsFromAI([{ action: 'bill.add', details: { medicine: 'Combiflam', qty: 2 } }, { action: 'bill.add', details: { medicine: 'Dolo 650', qty: 2 } }], line);
    expect(other?.same).not.toBe(reader.readingOf(rules)?.same);
  });
  it('"the same for another medicine" and the rules\' own order of that medicine in that quantity', async () => {
    await say('limcee ke 5 patte order book mein daal do');
    const r = await say('cipcal 500 ke bhi 5 patte order book mein, galat mat karna', ai(act('same.medicine', { medicine: 'Cipcal 500' })));
    expect(r.buttons.length).toBeLessThan(3);
    expect(store.getState().orders.find((o) => o.medicineId === med('Cipcal 500').id)?.qty).toBe(5);
  });
  it('an option on screen picked in a long line, and the reader reads that same option', async () => {
    await say('dolo 650');
    const r = await say('haan wahi doosra wala kar do bhaiya', ai(act('bill.add', { medicine: 'Dolo 650' })));
    expect(r.text).not.toMatch(/\? या /);
    expect(onBill('Dolo 650')).toBe(strip('Dolo 650'));
  });
});

describe('found by review: two things on one yes', () => {
  it('both are done, each through its own flow', async () => {
    const two: Routed = { kind: 'actions', list: [{ action: 'udhaar.give', details: { customer: 'gupta ji', amount: 200 } }, { action: 'udhaar.pay', details: { customer: 'sharma ji', amount: 300 } }] };
    const before = store.getState().ledger.length;
    await say('gupta ji took goods worth 200 on tab today and sharma ji cleared 300', ai(two));
    for (let k = 0; k < 4 && conv.getPending(); k++) yes();
    const added = store.getState().ledger.slice(before).map((l) => [l.customerId, l.amount]);
    expect(added).toEqual(expect.arrayContaining([['c-gupta', 200], ['c-sharma', -300]]));
    expect(added).toHaveLength(2);
  });
  it('nothing is written before a yes', async () => {
    const two: Routed = { kind: 'actions', list: [{ action: 'udhaar.give', details: { customer: 'gupta ji', amount: 200 } }, { action: 'udhaar.pay', details: { customer: 'sharma ji', amount: 300 } }] };
    const before = money();
    await say('gupta ji took goods worth 200 on tab today and sharma ji cleared 300', ai(two));
    expect(money()).toBe(before);
    conv.press({ type: 'no' });
    expect(money()).toBe(before);
  });
});

describe('found by the second review: fixes that went too far', () => {
  const scene = async () => { await say('dolo 650 ka stock batao'); };
  it.each([
    ['vick vaporub kitni padi hai', act('ask.stock', { medicine: 'Vicks Vaporub' })],
    ['वेपोरब कितनी पड़ी है', act('ask.stock', { medicine: 'विक्स वेपोरब' })],
  ] as [string, Routed][])('reader off: a medicine named by one word of its own name is still that medicine ("%s")', async (line, answer) => {
    reader.setSecondReader(false);
    await scene();
    const r = await say(line, ai(answer));
    expect(r.text).toMatch(/विक्स/);
    expect(r.text).not.toMatch(/डोलो/);
  });
  it.each([true, false])('reader on=%s: a medicine the owner did not name is asked about, not swapped for the one in memory', async (on) => {
    reader.setSecondReader(on);
    await scene();
    const before = money();
    const r = await say('woh thyroid wali ek dibbi customer ko pakda do', ai(act('bill.add', { medicine: 'Thyronorm 50', qty: 1 })));
    expect(r.text).not.toMatch(/डोलो 650, 1 पत्ता बिल में डालूँ/);
    expect(r.text).toMatch(/किस दवा/);
    expect(money()).toBe(before);
  });
  it.each([true, false])('reader on=%s: a supplier\'s name is not a customer', async (on) => {
    reader.setSecondReader(on);
    const before = money();
    const r = await say('shree pharma distributors wale ko 500 thama diye the hisaab mein chadha do', ai(act('udhaar.pay', { amount: 500 })));
    expect(r.text).toMatch(/किस ग्राहक/);
    conv.press({ type: 'yes' });
    expect(money()).toBe(before);
  });
  it('a line that names someone other than the customer in focus asks whose it is', async () => {
    await say('gupta ji ka kitna baaki hai');
    const r = await say('sharma ji wale mein 200 aur badha dena', ai(act('udhaar.give', { amount: 200 })));
    expect(r.text).toMatch(/किस ग्राहक/);
  });
});

describe('found by the second review: answering the two-way question', () => {
  const ask2 = async () => {
    await say('limcee ke 5 patte order book mein daal do');
    if (conv.getPending()) yes();
    const a = ai(act('same.medicine', { medicine: 'Cipcal 500' }));
    const r = await say('same for Cipcal 500 as well', a);
    expect(r.buttons).toHaveLength(3);
    return a;
  };
  it.each(['order book wala galat hai', 'pehla wala galat hai', 'first one is wrong', 'order book mein kyun', 'doosra galat hai', 'second one is wrong', 'bill wala galat', 'galti se bol diya'])('"%s" does neither', async (line) => {
    await ask2();
    const before = money();
    await say(line);
    expect(money()).toBe(before);
  });
  it('a new line of its own with a "no" in it runs as itself', async () => {
    await ask2();
    const r = await say('zincovit nahi hai');
    expect(r.text).toMatch(/जिंकोविट/);
    expect(r.text).toMatch(/मिस नोट/);
    expect(store.getState().orders.some((o) => o.medicineId === med('Cipcal 500').id)).toBe(false);
    expect(onBill('Cipcal 500')).toBe(0);
  });
  it('the same line again is asked about again even when the AI gives no answer this time', async () => {
    await ask2();
    const before = money();
    const r = await say('same for Cipcal 500 as well', none());
    expect(money()).toBe(before);
    expect(r.buttons).toHaveLength(3);
  });
  it('a sale in a named customer\'s bill, read the same by the reader, is not asked about', async () => {
    const r = await say('sharma ji ke bill mein dolo 650 2 nahi 3 patte', ai(act('bill.add', { medicine: 'Dolo 650', qty: 3 })));
    expect(r.text).not.toMatch(/\? या /);
  });
  it('a "not" with a number, read as a missed sale, is marked for the reader; "X nahi hai" is not shown to it', async () => {
    expect(reader.flagOf('2 nahi 3 patte chahiye the dolo 650 ke', { type: 'demand', medicine: med('Dolo 650'), sure: true }, false)).toBe('not-number');
    expect(reader.flagOf('2 nhi 3 patte chahiye the dolo 650 ke', { type: 'demand', medicine: med('Dolo 650'), sure: true }, false)).toBe('not-number');
    const a = none();
    await say('zincovit nahi hai', a);
    await say('crocin 650 nahi hai', a);
    expect(a.calls).toEqual([]);
  });
  it('"2 nahi 3 patte kar do" about what is on the bill is read by the rules themselves: it becomes 3', async () => {
    await say('dolo 650 ke 2 patte');
    const a = none();
    await say('arre nahi 2 nahi 3 patte kar do dolo 650 ke', a);
    expect(onBill('Dolo 650')).toBe(3 * strip('Dolo 650'));
    expect(a.calls).toEqual([]);
  });
});


describe('with "every" on, the AI reads every line the rules read', () => {
  beforeEach(() => reader.setSecondReader(true, reader.READER_MS, true));

  it('a balance question the AI reads as credit given: the credit is asked, nothing is written before the yes', async () => {
    const before = money();
    const a = ai(act('udhaar.give', { customer: 'Sharma ji', amount: 200 }));
    const r = await say('शर्मा जी का उधार कितना है 200 और जोड़ना', a);
    expect(a.calls).toHaveLength(1);
    expect(r.text).toMatch(/₹200 उधार लिख दूं/);
    // One question about the change, not the two-way one that also offers the balance.
    expect(r.text).not.toMatch(/बाकी है|बताऊँ/);
    expect(money()).toBe(before);
  });

  it('the same reading changes nothing: the rules\' answer, after one AI call', async () => {
    const a = ai(act('ask.udhaar', { customer: 'Sharma ji' }));
    const r = await say('शर्मा जी का कितना उधार है', a);
    expect(a.calls).toHaveLength(1);
    expect(r.text).toMatch(/शर्मा जी का .*बाकी है/);
  });

  it('no answer: the rules\' reading, as without the AI', async () => {
    const a = none();
    const r = await say('शर्मा जी का कितना उधार है', a);
    expect(a.calls).toHaveLength(1);
    expect(r.text).toMatch(/बाकी है/);
  });

  it('off by default: a plain line the rules read is not sent', async () => {
    reader.setSecondReader(true);
    const a = ai(act('udhaar.give', { customer: 'Sharma ji', amount: 200 }));
    await say('शर्मा जी का कितना उधार है', a);
    expect(a.calls).toHaveLength(0);
  });

  it('a yes to a waiting question is never sent', async () => {
    await say('गुप्ता जी ने 500 जमा किए');
    const a = ai(act('ask.sales'));
    await say('हाँ', a);
    expect(a.calls).toHaveLength(0);
  });
});

describe('with "every" on, the same action with one detail left out is not asked twice', () => {
  beforeEach(() => reader.setSecondReader(true, reader.READER_MS, true));

  it('the rules heard "10 strips", the AI left the quantity out: the rules\' order, no two-way question', async () => {
    await say('crocin 650 khatam ho gaya hai note kar lo');
    const r = await say('uske das patte order mein daal do', ai(act('order.add', { medicine: 'Crocin 650' })));
    expect(r.text).not.toMatch(/ या /);
    expect(r.text).toMatch(/10/);
  });

  it('the rules heard "this month", the AI left the period out: this month\'s sales, no two-way question', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const r = await say('what were the sales for this month', ai(act('ask.sales')));
    expect(r.text).not.toMatch(/ Or /);
    expect(r.text).toMatch(/last 30 days/);
  });

  it('a balance question on an open bill, which the AI reads as the bill\'s medicines again: the balance, nothing asked', async () => {
    await say('gupta ji ke bill mein combiflam ka ek patta aur betadine ki ek tube daalo');
    const before = money();
    const r = await say('unka pehle ka kitna udhaar chal raha hai', ai(act('bill.add', { medicine: 'Combiflam' })));
    expect(r.text).toMatch(/बाकी है/);
    expect(r.text).not.toMatch(/जोड़ दूं/);
    expect(money()).toBe(before);
  });
});
