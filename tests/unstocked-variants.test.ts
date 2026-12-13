// A stocked brand said with a variant the shop does not have is a different medicine: "Telma H" (with a diuretic) is
// not Telma 40, "Okacet L" (levocetirizine) is not Okacet, "Digene tablet" is not the syrup. Found on 12 Dec by saying
// real brands the demo shop does not stock: these were billed as the plain brand without asking, even with the AI on.
// The app now says the variant is not on the shop's list and offers what it has, on a yes.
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
});

const none = async (_r: RouteReq): Promise<Routed> => ({ kind: 'none' });
const bill = () => store.getState().openBill.map((l) => `${l.medicineId}x${l.qty}`).join(',');

describe('a stocked brand with a variant the shop does not have', () => {
  it.each([
    'Telma H ek patta do', 'टेल्मा एच का एक पत्ता दे दो', 'Okacet L ek patta do', 'ओकासेट एल का एक पत्ता दे दो', 'Allegra M ek patta do',
    'Telma 40 H ek patta do', 'Ecosprin 75 AV ek patta do', 'Glycomet 500 SR ek patta do', 'Ecosprin AV ek patta do', 'Shelcal HD ek patta do', 'Metrogyl DG ek patta do', 'Benadryl DR ek bottle do',
  ])('"%s" is not billed: the variant is said to be off the list', async (line) => {
    const r = await conv.handleAsync(line, none);
    expect(r.text).toContain('दुकान की लिस्ट में नहीं है');
    expect(bill()).toBe('');
  });
  it.each(['Digene tablet ek patta do', 'Volini spray de do', 'Betadine gargle de do', 'डाइजीन टैबलेट दे दो', 'Digene ki tablet de do', 'डाइजीन की टैबलेट दे दो', 'Volini ka spray de do', 'Volini wala spray de do'])('"%s", a form the shop does not have, is not billed', async (line) => {
    const r = await conv.handleAsync(line, none);
    expect(r.text).toContain('दुकान की लिस्ट में नहीं है');
    expect(bill()).toBe('');
  });
  it.each(['Atorva 20 ek patta do', 'एटोर्वा 20 का एक पत्ता दे दो', 'Amlokind 10 ka ek patta do'])('"%s", a strength the shop does not have with the count said after it, is not billed', async (line) => {
    const r = await conv.handleAsync(line, none);
    expect(r.text).toContain('दुकान की लिस्ट में नहीं है');
    expect(r.text).not.toMatch(/20 पत्ते|400 पत्ते/);
    expect(bill()).toBe('');
  });
  it.each([['Telma 40 H ek patta do', '"telma 40 h"'], ['Digene ki tablet de do', '"digene ki tablet"'], ['Telma H ek patta do', '"telma h"']])('"%s" names all of what was said: %s', async (line, said) => {
    expect((await conv.handleAsync(line, none)).text).toContain(said);
  });
  it('the offer of what the shop has bills it on a yes', async () => {
    const r = await conv.handleAsync('Telma H ek patta do', none);
    expect(r.text).toContain('टेल्मा 40 है');
    await conv.handleAsync('हाँ', none);
    expect(bill()).toBe('telma40x15');
  });
  it('with the AI reading every line and reading it as a Telma 40 sale, it is still not billed', async () => {
    reader.setSecondReader(true, 2500, true);
    await conv.handleAsync('Telma H ek patta do', async () => ({ kind: 'action', action: 'bill.add', details: { medicine: 'Telma 40', qty: 1 }, sure: true }));
    expect(bill()).toBe('');
  });
});

describe('variants and counts that are the shop\'s own still bill', () => {
  it.each([
    ['Montair LC ek patta do', 'montairlc'],
    ['montair l c ek patta do', 'montairlc'],
    ['Ascoril LS ek bottle do', 'ascorills'],
    ['Digene syrup ek bottle do', 'digene'],
    ['Volini gel de do', 'volini'],
    ['Dolo tablet ek patta do', 'dolo650'],
    ['Atorva 10 ek patta do', 'atorva10'],
    ['Atorva 10 ke 2 patte do', 'atorva10'],
    ['Combiflam 2 patte do', 'combiflam'],
    ['Crocin Advance ek patta do', 'crocinadv'],
    ['Glycomet GP 1 ka ek patta do', 'glycometgp1'],
    ['टेल्मा 40 का एक पत्ता दे दो', 'telma40'],
    ['Becosules 2 patte do', 'becosules'],
    ['Norflox TZ ek patta do', 'norfloxtz'],
    // Thyronorm is tablets in a bottle: "tablet" is its own form. "Augmentin 625 Duo" is how the 625 is sold.
    ['Thyronorm tablet ek bottle do', 'thyronorm50'],
    ['थायरोनॉर्म टैबलेट की एक बोतल दे दो', 'thyronorm50'],
    ['Augmentin Duo ek patta do', 'augmentin625'],
  ])('"%s" bills %s', async (line, id) => {
    await conv.handleAsync(line, none);
    expect(store.getState().openBill.map((l) => l.medicineId)).toEqual([id]);
  });
  it.each([
    // The salt's strength said after a name with no strength in it ("Cetzine" is cetirizine 10 mg), and pack sizes.
    'Cetzine 10 ka ek patta do', 'Okacet 10 ek patta do', 'Limcee 500 ke 10 patte aaye', 'Becosules 20 ke 5 patte aaye', 'Combiflam 20 ki ek strip do',
    // A range of strips: "five or six".
    'डोलो पांच छह पत्ते दे दो', 'Dolo paanch chhe patte do',
    // Typed "h" is "है".
    'dolo h kya', 'Telma h kya',
  ])('"%s" is never said to be off the list', async (line) => {
    const r = await conv.handleAsync(line, none);
    expect(r.text).not.toContain('लिस्ट में नहीं');
  });
  it('"Montair L" (the C dropped) still asks Montair 10 or Montair LC, and bills nothing', async () => {
    const r = await conv.handleAsync('Montair L ek patta do', none);
    expect(r.text).toContain('मोंटेयर 10');
    expect(r.text).toContain('मोंटेयर एलसी');
    expect(bill()).toBe('');
  });
});
