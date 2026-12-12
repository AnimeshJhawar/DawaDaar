// Understanding v2 (spec docs/superpowers/specs/2026-11-29-understanding-v2-design.md): a short memory, pronouns,
// the action list's example phrases, and a question back instead of "समझ नहीं आया". Lines from real sessions.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import round1 from './corpus/redteam.json';
import round2 from './corpus/redteam2.json';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let actions: typeof import('../src/domain/actions');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  actions = await import('../src/domain/actions');
  await store.init();
  store.setLang('hi');
});
// No AI: Task 1 is the rules, memory and examples alone.
const say = (t: string) => conv.handleAsync(t);
const snapshot = () => { const s = store.getState(); return JSON.stringify([s.meds.length, s.batches.map((b) => b.qty), s.bills.length, s.customers.length, s.orders.length, s.openBill.length, s.ledger.length, s.demand.length]); };

describe('lines from real sessions', () => {
  it('"तुम और क्या क्या can do?" answers what the app can do', async () => {
    const r = await say('तुम और क्या क्या can do?');
    expect(r.text).toMatch(/बिल/);
    expect(r.text).toMatch(/उधार/);
    expect(r.text).not.toMatch(/समझ नहीं/);
  });
  it('after asking about Zincovit, "इसको order book में डाल दो" starts the Zincovit order (asks how many)', async () => {
    await say('Zincovit कितना है हमारे पास?');
    const r = await say('इसको order book में डाल दो');
    expect(r.text).toMatch(/जिंकोविट/);
    expect(conv.getPending()?.kind).toBe('qty');
  });
  it('after asking about Zincovit, "Order book में add करो" asks "जिंकोविट ऑर्डर बुक में डालूँ?" with yes/no', async () => {
    await say('Zincovit कितना है हमारे पास?');
    const r = await say('Order book में add करो');
    expect(r.text).toMatch(/जिंकोविट.*ऑर्डर बुक में डालूँ\?/);
    expect(r.buttons.map((b) => b.label)).toEqual(['हाँ', 'नहीं']);
    const yes = conv.press({ type: 'yes' });
    expect(yes.text).toMatch(/कितन/);
    expect(conv.getPending()?.kind).toBe('qty');
  });
  it('"इसे order book में डाल दो" with nothing remembered asks which medicine, and the next name answers it', async () => {
    const before = snapshot();
    const r = await say('इसे order book में डाल दो');
    expect(r.text).toMatch(/किस दवा/);
    expect(snapshot()).toBe(before);
    const next = await say('डोलो');
    expect(next.text).toMatch(/डोलो/);
    expect(conv.getPending()?.kind).toBe('qty');
  });
  it('a pronoun after a customer answer means the customer when the action needs one', async () => {
    await say('शर्मा जी का कितना बाकी है');
    const r = await say('इनका भी दो सौ उधार लिखो');
    expect(r.text).toMatch(/शर्मा/);
    expect(r.text).toMatch(/200/);
  });
});

describe('a question back, never "समझ नहीं आया"', () => {
  it.each(['blah blah', 'हम्म हम्म', 'ok so like'])('"%s" gets the guided question with buttons', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/किस बारे में/);
    expect(r.text).not.toMatch(/समझ नहीं/);
    expect(r.buttons.length).toBeGreaterThanOrEqual(4);
    const again = await say(line);
    expect(again.text).not.toMatch(/समझ नहीं/);
  });
  it('a guided button opens its screen', async () => {
    const r = await say('blah blah');
    const stock = r.buttons.find((b) => b.label === 'स्टॉक')!;
    expect(conv.tapPress(stock.intent).nav).toBe('stock');
  });
});

describe('the action list', () => {
  it('every action has a meaning and 3 to 6 examples', () => {
    for (const a of actions.ACTIONS) {
      expect(a.means.length).toBeGreaterThan(5);
      expect(a.examples.length).toBeGreaterThanOrEqual(3);
      expect(a.examples.length).toBeLessThanOrEqual(6);
    }
  });
  it('every example lands on its own action', () => {
    for (const a of actions.ACTIONS) for (const e of a.examples) expect([e, actions.matchExample(e)]).toEqual([e, a.id]);
  });
  it('unrelated words match nothing', () => {
    expect(actions.matchExample('blah blah')).toBeNull();
    expect(actions.matchExample('order')).toBeNull();
  });
});

describe('red-team "no_action" lines still act on nothing through the full path', () => {
  type Case = { said: string; expect: unknown };
  const lines = [...(round1 as Case[]), ...(round2 as Case[])].filter((c) => c.expect === 'no_action').map((c) => c.said);
  it.each(lines)('"%s"', async (line) => {
    const before = snapshot();
    const r = await say(line);
    // Whatever is asked, nothing changes without a yes.
    expect(snapshot()).toBe(before);
    void r;
  });
  it.each(lines)('"%s" after a medicine was discussed', async (line) => {
    await say('Zincovit कितना है हमारे पास?');
    conv.cancelPending();
    const before = snapshot();
    await say(line);
    expect(snapshot()).toBe(before);
  });
});

// ---------- Task 2: the AI routes, the app resolves ----------
import type { RouteReq, Routed } from '../src/voice/brain';
import { createHandler } from '../brain/server.mjs';
import { ACTIONS } from '../src/domain/actions';

const routeOf = (u: Routed) => { const calls: RouteReq[] = []; const ask = async (r: RouteReq) => { calls.push(r); return u; }; return { ask, calls }; };
const orders = () => store.getState().orders.map((o) => [o.medicineId, o.qty]);

describe('the AI returns an action, the app checks it and asks once', () => {
  it('order.add {medicine} asks one yes, then how many, and adds it', async () => {
    const open = new Set(store.getState().orders.filter((o) => o.status === 'open').map((o) => o.medicineId));
    const m = store.getState().meds.find((x) => !open.has(x.id))!;
    const { ask, calls } = routeOf({ kind: 'action', action: 'order.add', details: { medicine: m.name }, sure: true });
    const r = await conv.handleAsync(`${m.name} वाला काम कर दो जो कल किया था`, ask);
    expect(calls).toHaveLength(1);
    expect(r.text).toBe(`${m.nameHi} ऑर्डर बुक में डालूँ?`);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['yes', 'no']);
    expect(orders().some(([id]) => id === m.id)).toBe(false);
    conv.press({ type: 'yes' });
    expect(conv.getPending()?.kind).toBe('qty');
    conv.handle('दस');
    expect(orders()).toContainEqual([m.id, 10]);
  });
  it('a quantity the line never said is dropped and asked for', async () => {
    const { ask } = routeOf({ kind: 'action', action: 'order.add', details: { medicine: 'Zincovit', qty: 1 }, sure: true });
    await conv.handleAsync('zincovit वाला काम कर दो जो कल किया था', ask);
    conv.press({ type: 'yes' });
    expect(conv.getPending()?.kind).toBe('qty');
  });
  it('a medicine the shop does not have is said back with close names, and nothing is saved', async () => {
    const before = snapshot();
    const { ask } = routeOf({ kind: 'action', action: 'bill.add', details: { medicine: 'Xyzzy', qty: 2 }, sure: true });
    const r = await conv.handleAsync('वो xyzzy वाली दो पत्ते दे दो', ask);
    expect(r.text).toMatch(/Xyzzy.*लिस्ट में नहीं/);
    expect(snapshot()).toBe(before);
  });
  it('choices become buttons', async () => {
    await say('Zincovit कितना है हमारे पास?');
    const { ask } = routeOf({ kind: 'choices', actions: ['order.add', 'bill.add'] });
    const r = await conv.handleAsync('register में डाल दो इसको', ask);
    expect(r.text).toMatch(/ऑर्डर बुक या बिल/);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['order.add', 'bill.add']);
  });
  it('udhaar.give, whose own flow asks, asks exactly once', async () => {
    const { ask } = routeOf({ kind: 'action', action: 'udhaar.give', details: { customer: 'शर्मा जी', amount: 200 }, sure: true });
    // "उस हिसाब में" points at the customer just talked about; the AI's name counts because it is that customer.
    await say('शर्मा जी का कितना बाकी है');
    const r = await conv.handleAsync('उस हिसाब में दो सौ और बढ़ा देना', ask);
    expect(r.text).toMatch(/200.*उधार लिख दूं\?/);
    const after = conv.press({ type: 'yes' });
    expect(after.text).toMatch(/लिख दिया/);
  });
  describe('a customer the AI names counts only if said in the line or already in focus', () => {
    const give = (customer: string) => routeOf({ kind: 'action', action: 'udhaar.give', details: { customer, amount: 200 }, sure: true }).ask;
    it('named by the AI but not said, with nobody in focus: asks which customer and saves nothing', async () => {
      const before = snapshot();
      const r = await conv.handleAsync('उस हिसाब में दो सौ और बढ़ा देना', give('शर्मा जी'));
      expect(r.text).toMatch(/किस ग्राहक का/);
      expect(r.text).not.toMatch(/शर्मा/);
      conv.press({ type: 'yes' });
      expect(snapshot()).toBe(before);
    });
    it('a different customer from the one in focus, not said: asks which customer', async () => {
      await say('शर्मा जी का कितना बाकी है');
      const r = await conv.handleAsync('उस हिसाब में दो सौ और बढ़ा देना', give('गुप्ता जी'));
      expect(r.text).toMatch(/किस ग्राहक का/);
      expect(r.text).not.toMatch(/गुप्ता|शर्मा/);
    });
    it('said in the line in the other script: kept', async () => {
      const r = await conv.handleAsync('sharma ji wale hisaab mein do sau aur badha dena', give('शर्मा जी'));
      expect(r.text).toMatch(/शर्मा जी.*200.*उधार लिख दूं\?/);
    });
    it('a new name said in the line: kept, and offered as a new customer', async () => {
      const r = await conv.handleAsync('राजू भाई वाले हिसाब में दो सौ और बढ़ा देना', give('राजू भाई'));
      expect(r.text).toMatch(/नया ग्राहक राजू भाई/);
    });
    it('the line names one customer and the AI another who is in focus: asks, never picks', async () => {
      await say('शर्मा जी का कितना बाकी है');
      const r = await conv.handleAsync('गुप्ता जी वाले हिसाब में दो सौ और बढ़ा देना', give('शर्मा जी'));
      expect(r.text).toMatch(/किस ग्राहक का/);
    });
    it.each([['राजू भाई वाले हिसाब में दो सौ और बढ़ा देना', 'Raju Bhai'], ['raju bhai wale hisaab mein do sau aur badha dena', 'राजू भाई'], ['ओम वाले हिसाब में दो सौ और बढ़ा देना', 'ओम']])('a new name said in the line, answered in either script or two letters long: "%s"', async (line, answer) => {
      const r = await conv.handleAsync(line, give(answer));
      expect(r.text).toContain(`नया ग्राहक ${answer}`);
    });
    it.each([['Mohan', 'उसके हिसाब में 200 चढ़ा देना'], ['Meena', 'uske hisaab mein 200 chadha dena'], ['Kalu', 'कल वाला हिसाब बढ़ा दो'], ['Om', 'आम वाला हिसाब बढ़ा दो'], ['Asha', 'she wants 200 more on the tab']])('an ordinary word is not a name: %s was not said in "%s"', async (who, line) => {
      const und = await import('../src/voice/understanding');
      expect(und.customerSaid(who, line, store.getState().customers)).toBe(false);
    });
    it('a balance is not shown for a customer nobody named', async () => {
      const { ask } = routeOf({ kind: 'action', action: 'ask.udhaar', details: { customer: 'गुप्ता जी' }, sure: true });
      const r = await conv.handleAsync('उनका हिसाब कैसा चल रहा है आजकल', ask);
      expect(r.text).toMatch(/किस ग्राहक का/);
      expect(r.card).toBeUndefined();
    });
  });
  it('sure:false on a read-only action is a yes/no question', async () => {
    const { ask } = routeOf({ kind: 'action', action: 'ask.stock', details: { medicine: 'Zincovit' }, sure: false });
    const r = await conv.handleAsync('zincovit की बात याद है ना कल वाली', ask);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['yes', 'no']);
  });
  it('an unknown action is never acted on', async () => {
    const before = snapshot();
    const { ask } = routeOf({ kind: 'none' });
    const r = await conv.handleAsync('वो वाला काम कर दो जो कल किया था', ask);
    expect(r.text).toMatch(/किस बारे में/);
    expect(snapshot()).toBe(before);
  });
  it('the request carries no medicine or customer list, only the line, the memory and the actions', async () => {
    await say('Zincovit कितना है हमारे पास?');
    const { ask, calls } = routeOf({ kind: 'none' });
    await conv.handleAsync('वो वाला काम कर दो जो कल किया था', ask);
    expect(Object.keys(calls[0]).sort()).toEqual(['actions', 'lang', 'memory', 'mode', 'text']);
    expect(calls[0].memory.medicine).toBe('Zincovit');
    expect(JSON.stringify(calls[0]).length).toBeLessThan(2000);
  });
});

describe('the brain in route mode', () => {
  const modelSays = (content: string) => {
    const calls: { body: string }[] = [];
    const fetchImpl = (async (_u: string, init: RequestInit) => { calls.push({ body: String(init.body) }); return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }); }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  const env = { LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: 'https://llm.example/v1' };
  const req = { mode: 'route', text: 'इसको order book में डाल दो', lang: 'hi', memory: { medicine: 'Zincovit' }, actions: ACTIONS.map((a) => `${a.id}: ${a.means}`) };
  const post = (fetchImpl: typeof fetch, b: unknown) => createHandler({ fetchImpl, env }).call(null, { method: 'POST', path: '/api/understand', ip: '9.9.9.9', body: JSON.stringify(b) });
  it('passes a known action through with its details', async () => {
    const m = modelSays('{"action":"order.add","details":{"medicine":"Zincovit"},"sure":true}');
    const r = await post(m.fetchImpl, req);
    expect(JSON.parse(r.body)).toEqual({ kind: 'action', action: 'order.add', details: { medicine: 'Zincovit' }, sure: true });
  });
  it('drops an action the app did not list, and details that are not text or numbers', async () => {
    expect(JSON.parse((await post(modelSays('{"action":"shop.burn","details":{}}').fetchImpl, req)).body)).toEqual({ kind: 'none' });
    const r = await post(modelSays('{"action":"order.add","details":{"medicine":{"x":1},"qty":"lots","colour":"red"},"sure":true}').fetchImpl, req);
    expect(JSON.parse(r.body)).toEqual({ kind: 'action', action: 'order.add', details: {}, sure: true });
  });
  it('passes choices and not_shop', async () => {
    expect(JSON.parse((await post(modelSays('{"choices":["order.add","bill.add","nope"]}').fetchImpl, req)).body)).toEqual({ kind: 'choices', actions: ['order.add', 'bill.add'] });
    expect(JSON.parse((await post(modelSays('{"action":"not_shop"}').fetchImpl, req)).body)).toEqual({ kind: 'not_shop' });
  });
  it('keeps the prompt small: under 1,600 characters with the memory, and no lists', async () => {
    const m = modelSays('{"action":"none"}');
    await post(m.fetchImpl, req);
    const msgs = JSON.parse(m.calls[0].body).messages as { content: string }[];
    expect(msgs.map((x) => x.content).join('').length - req.actions.join('').length).toBeLessThan(1600);
  });
});

// ---------- final review fixes ----------
describe('final review: a pending "which medicine?" only takes a name', () => {
  it('a stock question after "which medicine ran out?" is answered as a stock question, nothing is written', async () => {
    await say('stock खत्म हो गया');
    const before = snapshot();
    const r = await say('डोलो कितना बचा है');
    expect(r.text).toMatch(/डोलो/);
    expect(conv.getPending()).toBeNull();
    expect(snapshot()).toBe(before);
  });
  it('a guessed name as the answer is asked ("X?") before anything is written', async () => {
    await say('मिस नोट करो');
    const before = snapshot();
    const r = await say('सेटजी');
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['yes', 'no']);
    expect(snapshot()).toBe(before);
  });
  it('a tap drops the pending "which medicine?"', async () => {
    await say('मिस नोट करो');
    conv.tapPress({ type: 'nav', screen: 'stock' });
    const before = snapshot();
    await say('डोलो कितना बचा है');
    expect(snapshot()).toBe(before);
  });
  it('a quantity said with the name is kept', async () => {
    await say('इसे order book में डाल दो');
    await say('दस पत्ते डोलो');
    expect(conv.getPending()).toBeNull();
    expect(store.getState().orders.some((o) => o.medicineId === 'dolo650' && o.qty === 10)).toBe(true);
  });
});

describe('final review: memory holds only what ran', () => {
  it('a medicine the owner said "no" to is not remembered', async () => {
    await say('सेटजी मिस नोट करो');
    conv.press({ type: 'no' });
    const r = await say('इसका स्टॉक कितना है');
    expect(r.text).not.toMatch(/सेटज़ीन|सेटजीन|Cetzine/);
  });
  it('a stock answer is remembered', async () => {
    await say('डोलो कितना बचा है');
    const r = await say('इसको order book में डाल दो');
    expect(r.text).toMatch(/डोलो/);
  });
});

describe('final review: names from the AI', () => {
  it('a weak match is said back as not on the list, with the close name as a button', async () => {
    const before = snapshot();
    const { ask } = routeOf({ kind: 'action', action: 'ask.stock', details: { medicine: 'Zincovid' }, sure: true });
    const r = await conv.handleAsync('zincovid वाला काम कर दो जो कल किया था', ask);
    expect(r.text).toMatch(/Zincovid.*लिस्ट में नहीं/);
    expect(snapshot()).toBe(before);
  });
  it('a pronoun as the medicine with nothing remembered asks which medicine, and the next name answers', async () => {
    const { ask } = routeOf({ kind: 'action', action: 'order.add', details: { medicine: 'इसे' }, sure: true });
    const r = await conv.handleAsync('जो कल बोला था वो कर दो', ask);
    expect(r.text).toMatch(/किस दवा/);
    await say('डोलो');
    expect(conv.getPending()?.kind).toBe('qty');
  });
});

describe('"register" is ambiguous (order book or bill), even with a pronoun', () => {
  it('after a stock answer, "register में डाल दो इसको" asks which, and the bill is untouched', async () => {
    await say('डोलो कितना बचा है');
    const before = snapshot();
    const { ask, calls } = routeOf({ kind: 'choices', actions: ['order.add', 'bill.add'] });
    const r = await conv.handleAsync('register में डाल दो इसको', ask);
    expect(calls).toHaveLength(1);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['order.add', 'bill.add']);
    expect(snapshot()).toBe(before);
  });
  it('a clear place still works: "इसको order book में डाल दो"', async () => {
    await say('डोलो कितना बचा है');
    await say('इसको order book में डाल दो');
    expect(conv.getPending()?.kind).toBe('qty');
  });
});

describe('the AI can never pick a medicine for a symptom', () => {
  it('a name the AI returns that was not said (nor just discussed) is ignored: it asks which medicine', async () => {
    const before = snapshot();
    const { ask } = routeOf({ kind: 'action', action: 'bill.add', details: { medicine: 'Dolo 650' }, sure: true });
    const r = await conv.handleAsync('भैया बुखार वाली दवा दे दो कोई अच्छी सी', ask);
    expect(r.text).not.toMatch(/डोलो/);
    expect(r.text).toMatch(/किस दवा/);
    expect(snapshot()).toBe(before);
  });
  it('a name that was said, even misspelt by the recognizer, still counts', async () => {
    const { ask } = routeOf({ kind: 'action', action: 'ask.stock', details: { medicine: 'Zincovit' }, sure: true });
    const r = await conv.handleAsync('यार वो zincovit वाली का क्या हाल है बताओ', ask);
    expect(r.text).toMatch(/जिंकोविट/);
  });
});

describe('"register" with a medicine name asks order book or bill', () => {
  it('"रजिस्टर में लिख लो मोंटेयर एलसी" asks which, saving nothing', async () => {
    const before = snapshot();
    const r = await say('रजिस्टर में लिख लो मोंटेयर एलसी');
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['bill.add', 'order.add', 'many', 'no']);
    expect(snapshot()).toBe(before);
  });
});
