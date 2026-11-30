// Rich chat cards (spec Part C): the voice says the short line, the card shows the detail. The card never changes
// what is spoken.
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

describe('the order list card', () => {
  it('groups the medicines under each supplier, and the line says only how many', async () => {
    store.setLang('en');
    const r = await say('order list');
    const open = store.getState().orders.filter((o) => o.status === 'open');
    const sups = new Set(open.map((o) => o.supplierId));
    expect(r.text).toMatch(new RegExp(`^${open.length} medicines in the order book, from ${sups.size} suppliers\\.`));
    expect(r.text).not.toContain('Lakshmi');
    expect(r.text).toMatch(/Shall I send each supplier their list\?$/);
    expect(r.card?.kind).toBe('list');
    if (r.card?.kind !== 'list') return;
    const groups = r.card.rows.map((x) => x.group);
    expect(new Set(groups).size).toBe(sups.size);
    expect(groups.every((g, i) => i === 0 || g === groups[i - 1] || !groups.slice(0, i).includes(g))).toBe(true);
    expect(r.card.rows.find((x) => x.name === 'Zincovit')).toMatchObject({ group: 'Lakshmi Traders', detail: '10 strips' });
  });
  it('says it in Hindi too', async () => {
    const r = await say('ऑर्डर लिस्ट');
    expect(r.text).toMatch(/^ऑर्डर बुक में \d+ दवाएं हैं, \d+ सप्लायर से।/);
    expect(r.text).not.toContain('लक्ष्मी');
  });
});

describe('sending the order book', () => {
  const msg = (link?: string) => decodeURIComponent((link ?? '').split('?text=')[1] ?? '');
  const statusOf = (sup: string) => store.getState().orders.filter((o) => o.supplierId === sup).map((o) => o.status);
  it('sends each supplier their own list, to their saved number, one at a time', async () => {
    store.setLang('en');
    expect((await say('order list')).text).toMatch(/Shall I send each supplier their list\?$/);
    const a = await say('yes');
    expect(a.share).toMatch(/^https:\/\/wa\.me\/919893407215\?text=/);
    expect(msg(a.share)).toMatch(/^Namaste Lakshmi Traders,\nBalaji Medical Store ka order:\n- Zincovit 10 strips\n- Thyronorm 50 5 bottles\nDhanyavaad\./);
    expect(msg(a.share)).not.toContain('Pan 40');
    expect(a.text).toMatch(/^1 of 3: Lakshmi Traders, 2 medicines\./);
    expect(a.card).toMatchObject({ kind: 'list', title: 'Lakshmi Traders' });
    const b = await say('yes');
    expect(store.getState().orders.filter((o) => o.supplierId === 's-lakshmi' && o.status === 'open')).toHaveLength(0);
    expect(b.share).toMatch(/^https:\/\/wa\.me\/917000948123\?text=/);
    expect(msg(b.share)).toContain('- Pan 40 6 strips');
    const c = await say('no');
    expect(statusOf('s-shree')).toContain('open');
    expect(c.share).toMatch(/^https:\/\/wa\.me\/918120654739\?text=/);
    const d = await say('yes');
    expect(d.share).toBeUndefined();
    expect(d.text).toMatch(/Sent to 2 of 3 suppliers\./);
    expect(d.nav).toBe('orders');
  });
  it('a supplier with no number saved still gets the message, picked in WhatsApp', async () => {
    const { supplierOrderLink } = await import('../src/voice/say');
    const m = store.getState().meds.find((x) => x.id === 'dolo650')!;
    expect(supplierOrderLink({ name: 'Mehta', phone: null }, [{ m, qty: 2 }], 'Balaji Medical Store')).toMatch(/^https:\/\/wa\.me\/\?text=Namaste%20Mehta/);
  });
  it('the message stays in the supplier\'s words when the app is in Hindi', async () => {
    await say('ऑर्डर लिस्ट');
    const a = await say('हाँ');
    expect(msg(a.share)).toContain('- Zincovit 10 strips');
    expect(a.text).toMatch(/^1\/3: Lakshmi Traders, 2 दवाएं।/);
  });
});

describe('a bill card', () => {
  it('the bill so far is a table whose rows and total match the open bill', async () => {
    await say('दो पत्ते डोलो');
    const r = await say('एक पत्ता क्रोसिन एडवांस');
    const card = r.card;
    expect(card?.kind).toBe('bill');
    if (card?.kind !== 'bill') return;
    const priced = store.priceOpenBill();
    expect(card.rows).toHaveLength(priced.lines.length);
    expect(card.rows.map((x) => x.amount)).toEqual(priced.lines.map((l) => l.amount));
    expect(card.total).toBe(priced.total);
    expect(card.rows[0].qty).toMatch(/पत्ते/);
    // The voice still says the same short line.
    expect(r.text).toMatch(/^बिल में जोड़ा: .+। कुल ₹/);
  });
  it('the payment question and the saved bill carry the payment', async () => {
    await say('दो पत्ते डोलो');
    const q = await say('नकद');
    expect(q.card).toMatchObject({ kind: 'bill', payment: 'cash' });
    const saved = conv.press({ type: 'yes' });
    expect(saved.text).toMatch(/बिल सेव हुआ/);
    expect(saved.card).toMatchObject({ kind: 'bill', payment: 'cash' });
    if (saved.card?.kind === 'bill') expect(saved.card.total).toBe(store.getState().bills.at(-1)!.total);
  });
});

describe('list, stock and udhaar cards', () => {
  it('"कौन सी दवा कम है" carries a list of the low and out items', async () => {
    const r = await say('कौन सी दवा कम है');
    expect(r.card?.kind).toBe('list');
    if (r.card?.kind !== 'list') return;
    expect(r.card.rows.length).toBeGreaterThan(0);
    expect(r.card.rows.some((x) => /खत्म|कम/.test(x.detail))).toBe(true);
  });
  it('a stock question carries a stock card with the status', async () => {
    const r = await say('डोलो कितना बचा है');
    expect(r.card).toMatchObject({ kind: 'stock', status: 'ok' });
    const z = await say('Zincovit कितना है');
    expect(z.card).toMatchObject({ kind: 'stock', status: 'out' });
  });
  it('an udhaar question carries the balance', async () => {
    const r = await say('शर्मा जी का कितना बाकी है');
    expect(r.card?.kind).toBe('udhaar');
    if (r.card?.kind === 'udhaar') expect(r.text).toContain(new Intl.NumberFormat('en-IN').format(r.card.balance));
  });
  it('the order list and expiry answers carry lists', async () => {
    expect((await say('क्या एक्सपायर होने वाला है')).card?.kind).toBe('list');
    expect((await say('ऑर्डर लिस्ट')).card?.kind).toBe('list');
  });
});
