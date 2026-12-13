// The same line twice in a row: the recogniser sending it twice, or the owner saying it again because they were not
// sure it was heard. A repeated bill line is asked about, not added twice; a repeated missed sale is counted once.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T11:00:00'));
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.resetDemo();
  store.setLang('hi');
});
afterEach(() => { vi.useRealTimers(); });

const say = (t: string) => conv.handleAsync(t);
const later = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));
const onBill = (id: string) => store.getState().openBill.filter((l) => l.medicineId === id).reduce((n, l) => n + l.qty, 0);
const misses = (id: string) => store.getState().demand.filter((d) => d.medicineId === id).length;

describe('a bill line said twice in a row', () => {
  it('is asked about, not added twice', async () => {
    await say('Dolo 650 ek patta');
    later(2000);
    const r = await say('Dolo 650 ek patta');
    expect(r.text).toContain('अभी जोड़ा');
    expect(onBill('dolo650')).toBe(15);
  });
  it('a yes adds it again', async () => {
    await say('Dolo 650 ek patta');
    await say('Dolo 650 ek patta');
    const r = await say('हाँ');
    expect(onBill('dolo650')).toBe(30);
    expect(r.text).toContain('2 पत्ते');
  });
  it('a no keeps one', async () => {
    await say('Dolo 650 ek patta');
    await say('Dolo 650 ek patta');
    await say('नहीं');
    expect(onBill('dolo650')).toBe(15);
  });
  it('the same words in Hindi script count as the same line', async () => {
    await say('डोलो 650 एक पत्ता');
    const r = await say('डोलो 650 एक पत्ता');
    expect(r.text).toContain('अभी जोड़ा');
    expect(onBill('dolo650')).toBe(15);
  });
  it('two medicines on one line are both asked about', async () => {
    await say('Dolo 650 aur Pan 40 ek ek patta');
    const before = JSON.stringify(store.getState().openBill);
    const r = await say('Dolo 650 aur Pan 40 ek ek patta');
    expect(r.text).toContain('अभी जोड़ा');
    expect(JSON.stringify(store.getState().openBill)).toBe(before);
  });
  it('said again after half a minute, it is a new request and is added', async () => {
    await say('Dolo 650 ek patta');
    later(30_000);
    await say('Dolo 650 ek patta');
    expect(onBill('dolo650')).toBe(30);
  });
  it('with another line between, it is added', async () => {
    await say('Dolo 650 ek patta');
    await say('Pan 40 ek patta');
    await say('Dolo 650 ek patta');
    expect(onBill('dolo650')).toBe(30);
  });
  it('after the bill is saved, the next customer\'s same line is added', async () => {
    await say('Dolo 650 ek patta');
    await say('नकद');
    await say('हाँ');
    expect(store.getState().openBill).toEqual([]);
    await say('Dolo 650 ek patta');
    expect(onBill('dolo650')).toBe(15);
  });
});

describe('found in review', () => {
  it('a line that sets the quantity, said twice, is not asked about and stays at that quantity', async () => {
    await say('Dolo 650 ek patta');
    await say('teen patte kar do');
    const r = await say('teen patte kar do');
    expect(r.text).not.toContain('अभी जोड़ा');
    expect(onBill('dolo650')).toBe(45);
  });
  it('in English, "make it 3 strips" twice stays at 3 strips', async () => {
    store.setLang('en');
    await say('Dolo 650 one strip');
    await say('make it 3 strips');
    const r = await say('make it 3 strips');
    expect(r.text).not.toContain('Add it again');
    expect(onBill('dolo650')).toBe(45);
  });
  it('a yes to adding again goes through the stock check: short stock is said, and the shortfall is a miss', async () => {
    const stock = store.getState().batches.filter((b) => b.medicineId === 'pan40').reduce((n, b) => n + b.qty, 0);
    const strips = stock / 15;
    // More than half the stock: the first line fits, the second does not (3 strips in the demo: 2 and then 2).
    const half = Math.floor(strips / 2) + 1;
    const before = misses('pan40');
    await say(`Pan 40 ${half} patte`);
    await say(`Pan 40 ${half} patte`);
    const r = await say('हाँ');
    expect(r.text).not.toContain(`पैन 40 ${half * 2} पत्ते`);
    expect(r.text).toContain('सिर्फ');
    await say('हाँ');
    expect(misses('pan40')).toBe(before + 1);
    expect(onBill('pan40')).toBe(stock);
  });
  it('a line whose answer came too late (stale) is not taken for the line just done', async () => {
    const reader = await import('../src/voice/reader');
    reader.setSecondReader(true, 2500, true);
    let release!: () => void;
    const slow = () => new Promise<never>((res) => { release = () => res({ kind: 'none' } as never); });
    const first = conv.handleAsync('Dolo 650 ek patta', slow);
    await new Promise((r) => setTimeout(r, 0));
    store.addToBill('pan40', 15, 'strip');
    conv.cancelPending();
    release();
    await first;
    const r = await conv.handleAsync('Dolo 650 ek patta', async () => ({ kind: 'none' }) as never);
    expect(r.text).not.toContain('पैन 40');
    expect(onBill('pan40')).toBe(15);
  });
  it('a miss with an alternative offered, said twice, is one miss and the offer still waits', async () => {
    const before = misses('crocin650');
    const first = await say('Crocin 650 नहीं है');
    const r = await say('Crocin 650 नहीं है');
    expect(misses('crocin650')).toBe(before + 1);
    expect(r.text).toContain(first.text.split('।').filter(Boolean).pop()!.trim());
  });
  it('repeats do not stretch the window: said every 15 seconds, it counts again after 20', async () => {
    const before = misses('zincovit');
    for (let k = 0; k < 4; k++) { await say('Zincovit नहीं है'); later(15_000); }
    expect(misses('zincovit')).toBe(before + 2);
  });
  it('a miss undone with the Undo button is noted again when said again', async () => {
    const before = misses('zincovit');
    await say('Zincovit नहीं है');
    const act = store.getState().activity.find((a) => a.undo?.kind === 'remove' && a.undo.coll === 'demand')!;
    store.undo(act.id);
    expect(misses('zincovit')).toBe(before);
    await say('Zincovit नहीं है');
    expect(misses('zincovit')).toBe(before + 1);
  });
});

describe('a missed sale said twice in a row', () => {
  it('"Zincovit ek patta do" twice is one missed sale', async () => {
    const before = misses('zincovit');
    await say('Zincovit ek patta do');
    const r = await say('Zincovit ek patta do');
    expect(misses('zincovit')).toBe(before + 1);
    expect(r.text).toContain('पहले ही');
  });
  it('"Zincovit नहीं है" twice is one missed sale', async () => {
    const before = misses('zincovit');
    await say('Zincovit नहीं है');
    await say('Zincovit नहीं है');
    expect(misses('zincovit')).toBe(before + 1);
  });
  it('asked again after a minute, it is counted again', async () => {
    const before = misses('zincovit');
    await say('Zincovit नहीं है');
    later(70_000);
    await say('Zincovit नहीं है');
    expect(misses('zincovit')).toBe(before + 2);
  });
});

describe('repeats that are already asked each time are unchanged', () => {
  it('udhaar said twice, with a yes each time, is written twice', async () => {
    await say('Sunita ke khaate mein 200 likh do');
    await say('हाँ');
    await say('Sunita ke khaate mein 200 likh do');
    const r = await say('हाँ');
    expect(r.text).toContain('₹400');
  });
  it('a second "हाँ" with nothing waiting adds nothing', async () => {
    await say('Pan 40 ek patta');
    const before = JSON.stringify(store.getState().openBill);
    await say('हाँ');
    await say('हाँ');
    expect(JSON.stringify(store.getState().openBill)).toBe(before);
  });
});
