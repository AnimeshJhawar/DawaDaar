// A whole customer visit by voice (29 Nov): some medicines in stock, some out, one the shop never had, then the bill
// sent to the customer. Plus "what can you do" and odd single words.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
const say = (t: string) => conv.handleAsync(t, async () => ({ kind: 'not_shop' as const }));

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});

describe('a medicine in a multi-item line that the shop does not have is named, never dropped', () => {
  it('"... और एक meftal" says Meftal is not on the list', async () => {
    let r = await say('दो पत्ते डोलो, एक ज़िंकोविट और एक meftal');
    const all: string[] = [r.text];
    while (conv.getPending()) { r = await say('हाँ'); all.push(r.text); }
    expect(all.join(' ').toLowerCase()).toContain('meftal');
    expect(all.join(' ')).toMatch(/लिस्ट में नहीं/);
  });
});

describe('sending the bill to the customer', () => {
  it('"बिल भेज दो" after saving shares that bill, not the order list', async () => {
    await say('दो पत्ते डोलो');
    await say('नकद');
    await say('हाँ');
    const r = await say('बिल भेज दो');
    expect(r.share).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(r.share!)).toContain('Dolo 650');
    expect(r.text).not.toMatch(/Lakshmi|Shree Pharma/);
  });
  it('"व्हाट्सएप पर भेज दो" and "send the bill" do the same', async () => {
    await say('एक पत्ता पैन 40');
    await say('यूपीआई');
    await say('हाँ');
    expect(decodeURIComponent((await say('व्हाट्सएप पर भेज दो')).share ?? '')).toContain('Pan 40');
    store.setLang('en');
    expect(decodeURIComponent((await say('send the bill')).share ?? '')).toContain('Pan 40');
  });
  it('the order list is still the order list', async () => {
    expect((await say('ऑर्डर लिस्ट व्हाट्सएप पर भेज दो')).text).toMatch(/Lakshmi|Shree|Aastha|ऑर्डर/);
  });
});

describe('"what can you do"', () => {
  it.each(['तुम क्या क्या कर सकते हो', 'kya kya kar sakte ho', 'features batao', 'what can you do', 'how can you help me'])('"%s" lists what it does', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/बिल/);
    expect(r.text).toMatch(/उधार/);
    expect(r.text).toMatch(/हाँ/);
    expect(r.again).toBe(true);
  });
  it('in English mode the answer is English', async () => {
    store.setLang('en');
    const r = await say('what can you do');
    expect(r.text).toMatch(/bill/i);
    expect(r.text).toMatch(/credit/i); // English says Credit for उधार (founder, 29 Nov)
  });
});

describe('odd single words', () => {
  it.each(['दवा', 'medicine', 'पत्ता', 'goli'])('"%s" alone asks which medicine', async (w) => {
    const r = await say(w);
    expect(r.text).toMatch(/कौन सी दवा/);
    expect(r.again).toBe(true);
  });
  it('"हाँ हाँ हाँ" with nothing asked says there is no question', async () => {
    expect((await say('हाँ हाँ हाँ')).text).toContain('सवाल');
  });
});

describe('paying while a question waits (found on the Railway run, 29 Nov)', () => {
  it('"शर्मा जी के खाते में" during "ऑर्डर में डालूं?" settles the bill on udhaar and drops the question', async () => {
    await say('दो पत्ते डोलो');
    let r = await say('एक पत्ता क्रोसिन 650');
    for (let i = 0; i < 3 && !/ऑर्डर में डालूं/.test(r.text); i++) r = await say('नहीं');
    expect(r.text).toMatch(/ऑर्डर में डालूं/);
    r = await say('शर्मा जी के खाते में');
    expect(r.text).not.toMatch(/समझ नहीं/);
    expect(r.text).toMatch(/शर्मा जी के खाते में/);
    expect(r.text).toMatch(/बिल सेव कर दूं/);
    r = await say('हाँ');
    expect(store.getState().openBill).toEqual([]);
  });
  it('"नकद" during a yes/no question pays cash', async () => {
    await say('दो पत्ते डोलो');
    let r = await say('एक पत्ता क्रोसिन 650');
    for (let i = 0; i < 3 && !/ऑर्डर में डालूं/.test(r.text); i++) r = await say('नहीं');
    r = await say('नकद');
    expect(r.text).toMatch(/नकद/);
    expect(r.text).toMatch(/बिल सेव कर दूं/);
  });
  it('a name question still takes the words as a name', async () => {
    await say('दो पत्ते डोलो');
    await say('उधार');
    const r = await say('सुनीता दीदी');
    expect(r.text).toContain('सुनीता दीदी');
  });
});

describe('bills made by voice are marked (Home v3: "9 by voice")', () => {
  it('saved while a voice session is open: byVoice', async () => {
    conv.setVoiceSession(true);
    await say('दो पत्ते डोलो');
    await say('नकद');
    await say('हाँ');
    expect(store.getState().bills.at(-1)!.byVoice).toBe(true);
    conv.setVoiceSession(false);
  });
  it('saved with no voice session: not by voice', async () => {
    conv.setVoiceSession(false);
    await say('दो पत्ते डोलो');
    await say('नकद');
    await say('हाँ');
    expect(store.getState().bills.at(-1)!.byVoice).toBe(false);
  });
  it('older bills without the mark count as not voice', async () => {
    const { todayNumbers } = await import('../src/domain/today');
    const s = store.getState();
    const unmarked = { ...s, bills: s.bills.map(({ byVoice: _drop, ...b }) => b) };
    expect(todayNumbers(unmarked).byVoice).toBe(0);
  });
});
