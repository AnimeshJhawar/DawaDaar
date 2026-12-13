// A missed sale said on its own ("someone wanted Crocin 650, we had none") offers a same-salt medicine that is in
// stock, as the bill does when it runs short. Nothing is billed without a yes; whether it was taken is kept.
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
  store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
});
const say = (t: string) => conv.handleAsync(t);
const lastDemand = () => store.getState().demand.at(-1)!;

describe('a plain missed sale offers the same salt', () => {
  it('names the miss, then asks before giving Dolo 650 for Crocin 650', async () => {
    const r = await say('someone wanted Crocin 650 but we had none');
    expect(r.text).toMatch(/^Crocin 650, noted as missed\. \d+ today\. Dolo 650 is in stock\. Give that instead\?$/);
    expect(lastDemand()).toMatchObject({ medicineId: 'crocin650' });
    expect(store.getState().openBill).toEqual([]);
  });
  it('a yes puts one strip of Dolo 650 on the bill and keeps that it was taken', async () => {
    await say('someone wanted Crocin 650 but we had none');
    await say('yes');
    expect(store.getState().openBill).toMatchObject([{ medicineId: 'dolo650', qty: 15 }]);
    expect(lastDemand().sub).toEqual({ medicineId: 'dolo650', taken: true });
  });
  it('a no bills nothing and keeps that it was not taken', async () => {
    await say('someone wanted Crocin 650 but we had none');
    await say('no');
    expect(store.getState().openBill).toEqual([]);
    expect(lastDemand().sub).toEqual({ medicineId: 'dolo650', taken: false });
  });
  it('Hindi', async () => {
    store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
    expect((await say('someone wanted Crocin 650 but we had none')).text).toMatch(/^क्रोसिन 650, मिस नोट किया। आज \d+ बार। डोलो 650 है, वो दे दूं\?$/);
  });
  it('with no same-salt medicine, it is the plain note as before', async () => {
    const r = await say('a customer just asked for thyronorm 50 and we didn\'t have it so he left');
    expect(r.text).toMatch(/^Thyronorm 50, noted as missed\. \d+ today\./);
    expect(r.text).not.toMatch(/instead/);
  });
});

describe('review: the yes is answered at once', () => {
  it('says the substitute was added, and asks nothing about the order book', async () => {
    await say('someone wanted Crocin 650 but we had none');
    expect((await say('yes')).text).toBe('Dolo 650 added to the bill.');
  });
});
