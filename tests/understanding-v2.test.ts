// Understanding v2 (spec docs/superpowers/specs/2026-11-29-understanding-v2-design.md): a short memory, pronouns,
// the action list's example phrases, and a question back instead of "समझ नहीं आया". The founder's lines from 29 Nov.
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

describe('the founder\'s lines', () => {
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
