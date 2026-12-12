// The demo as it ran on the live site on 12 Dec, with the AI reading every line. The AI read "क्रोसिन 650 नहीं है"
// as "answer customer requests" when none were waiting, so the opening line became a two-way question. After the miss
// was then picked by a tap, "इसको लिख लेना" wrote the alternative (Dolo 650) instead of the medicine just missed.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteReq, Routed } from '../src/voice/brain';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let reader: typeof import('../src/voice/reader');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  reader = await import('../src/voice/reader');
  await store.init();
  store.resetDemo();
  store.setLang('hi');
  // As the live app runs it: every line also goes to the AI.
  reader.setSecondReader(true, 2500, true);
});

const ai = (u: Routed) => async (_r: RouteReq) => u;
const requests = ai({ kind: 'action', action: 'requests', details: {}, sure: true });
const none = ai({ kind: 'none' });
const crocinMisses = () => store.getState().demand.filter((d) => d.medicineId === 'crocin650').length;

describe('the live rehearsal', () => {
  it('with no customer request waiting, the AI\'s "customer requests" does not turn the miss into a question', async () => {
    const before = crocinMisses();
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', requests);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).not.toContain('ग्राहक के सवाल');
    expect(crocinMisses()).toBe(before + 1);
  });
  it('with a customer request waiting, both readings are still offered', async () => {
    store.addRequest('क्या डोलो 650 है', null);
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', requests);
    expect(r.buttons.map((b) => b.label).join(' / ')).toContain('ग्राहक के सवाल');
  });
  it('a miss picked by a tap is the one "इसको लिख लेना" writes, after the alternative went on the bill', async () => {
    store.addRequest('क्या डोलो 650 है', null);
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', requests);
    const miss = r.buttons.find((b) => b.label.includes('मिस नोट'))!;
    const alt = conv.tapPress(miss.intent);
    expect(alt.text).toContain('डोलो 650 है');
    await conv.handleAsync('हाँ', none);
    await conv.handleAsync('इसको लिख लेना', none);
    const open = store.getState().orders.filter((o) => o.status === 'open');
    expect(open.find((o) => o.medicineId === 'crocin650')?.supplierId).toBe('s-aastha');
    expect(open.some((o) => o.medicineId === 'dolo650')).toBe(false);
  });
});

describe('"<medicine> नहीं है" at the counter, as the AI read it on the live site', () => {
  const stockout = (medicine: string) => ai({ kind: 'action', action: 'stockout', details: { medicine }, sure: true });
  const noted = (id: string) => store.getState().demand.filter((d) => d.medicineId === id).length;
  it.each([
    ['क्रोसिन 650 नहीं है', 'crocin650', stockout('Crocin 650')],
    ['crocin 650 nahi hai', 'crocin650', stockout('Crocin 650')],
    ['डोलो 650 नहीं है', 'dolo650', requests],
    ['telma 40 nahi hai', 'telma40', requests],
    ['टेल्मा 40 नहीं है', 'telma40', requests],
  ])('"%s" notes the miss at once and asks nothing else', async (line, id, reading) => {
    const before = noted(id);
    const r = await conv.handleAsync(line, reading);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).not.toMatch(/नोट करूँ\?|ग्राहक के सवाल/);
    expect(noted(id)).toBe(before + 1);
  });
  it('a stock-out said of a medicine still in stock is still asked about', async () => {
    const r = await conv.handleAsync('डोलो 650 नहीं है', stockout('Dolo 650'));
    expect(r.text).toContain('स्टॉक खत्म नोट करूँ');
  });
});

describe('after the review', () => {
  it('an AI answer listing "customer requests" beside the miss, with none waiting, is the miss alone', async () => {
    const both = ai({ kind: 'actions', list: [{ action: 'demand', details: { medicine: 'Crocin 650' } }, { action: 'requests', details: {} }] } as Routed);
    const r = await conv.handleAsync('क्रोसिन 650 नहीं है', both);
    expect(r.text).toContain('मिस नोट किया');
    expect(r.text).not.toContain('ग्राहक के सवाल');
  });
  it('a medicine named after the miss is what "इसको लिख लेना" writes, even one that was on the bill before', async () => {
    await conv.handleAsync('डोलो 650 का एक पत्ता', none);
    await conv.handleAsync('क्रोसिन 650 नहीं है', none);
    await conv.handleAsync('नहीं', none);
    await conv.handleAsync('डोलो 650 कितना है', none);
    await conv.handleAsync('इसको लिख लेना', none);
    const open = store.getState().orders.filter((o) => o.status === 'open').map((o) => o.medicineId);
    expect(open).toContain('dolo650');
    expect(open).not.toContain('crocin650');
  });
});
