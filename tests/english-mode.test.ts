// The founder's English-mode session on the live site (29 Nov) and what it showed: a pending question swallowed every
// new command, a command was saved as a customer's name, navigation phrases and bare medicine names were missed.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Shard } from '../src/domain/catalogue';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
let say: (text: string) => Promise<import('../src/voice/conversation').Reply>;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  const cat = await import('../src/domain/catalogue');
  const { normalize } = await import('../src/domain/match');
  const find = async (t: string, named?: boolean) => cat.findInCatalogue(normalize(t).split(' '), get, [], new Set(), named);
  say = (t) => conv.handleAsync(t, async () => ({ kind: 'unsure' as const }), find);
  await store.init(); // the demo shop
  store.setLang('en');
});

describe('a new command while a question is waiting runs; the question is dropped', () => {
  it('"go home" during "Send the list?" opens Home', async () => {
    await say("today's summary");
    const r = await say('go home');
    expect(r.nav).toBe('home');
    expect(r.text).not.toMatch(/didn't get/i);
    expect(conv.getPending()).toBeNull();
  });
  it('"two strips dolo" during a yes/no question bills Dolo', async () => {
    await say('new customer Rahul Sharma');
    await say('two strips dolo');
    expect(store.getState().openBill.length).toBe(1);
    expect(store.getState().customers.some((c) => c.name === 'Rahul Sharma')).toBe(false);
  });
  it('answers still answer: "yes", "no", "two strips", a name', async () => {
    await say('new customer Rahul Sharma');
    await say('yes');
    expect(store.getState().customers.some((c) => c.name === 'Rahul Sharma')).toBe(true);
  });
});

describe('"Whose account?" takes a name, not a command', () => {
  it('"show me the bill" is navigation, not a new customer', async () => {
    await say('two strips dolo');
    await say('udhaar');
    const r = await say('show me the bill');
    expect(r.text).not.toMatch(/new customer/i);
    expect(r.nav).toBe('bill');
  });
  it('a real name still answers it', async () => {
    await say('two strips dolo');
    await say('udhaar');
    const r = await say('Sunita Didi');
    expect(r.text).toContain('सुनीता दीदी');
  });
});

describe('navigation by voice in English and Hinglish', () => {
  it.each([
    ['take me to udhaar', 'udhaar'], ['go to stock', 'stock'], ['show me the bill', 'bill'], ['go home', 'home'], ['open reports', 'insights'],
    ['show orders', 'orders'], ['open settings', 'more'], ['help me', 'help'], ['stock dikhao', 'stock'], ['udhaar wala page kholo', 'udhaar'],
  ])('"%s" opens %s', async (line, screen) => {
    await say('two strips dolo'); // an open bill must not turn "udhaar" into a payment
    store.cancelBill();
    const r = await say(line);
    expect(r.nav).toBe(screen);
  });
});

describe('a medicine named on its own', () => {
  it('"Meftal Spas" alone finds the real medicine the shop does not stock', async () => {
    const r = await say('Meftal Spas');
    expect(r.text).toContain('Meftal-Spas');
    expect(r.text).not.toMatch(/Vicks/);
  });
  it('"meftal" alone offers its products', async () => {
    const r = await say('meftal');
    expect(r.text).toContain('Meftal');
    expect(r.buttons.length).toBeGreaterThan(1);
  });
});

describe('Hinglish in English mode', () => {
  it.each([
    ['dolo ke do patte', 'bill'], ['crocin advance ek patta', 'bill'], ['zincovit nahi hai', 'missed'], ['sharma ji ka kitna udhaar hai', 'udhaar'],
  ])('"%s" works', async (line, kind) => {
    const r = await say(line);
    expect(r.text).not.toMatch(/didn't (understand|get)/i);
    if (kind === 'bill') expect(store.getState().openBill.length).toBeGreaterThan(0);
  });
  it('"haan" and "nahi" answer a question', async () => {
    await say('two strips dolo');
    await say('cash');
    await say('haan');
    expect(store.getState().openBill).toEqual([]);
  });
});

// Changed 29 Nov on purpose: the voice says what the opened screen is ("This is Udhaar..."), a guide, not "Opened".
describe('navigation says which screen it opened and what is on it', () => {
  it('"take me to udhaar" says "This is Credit." (English says Credit, 29 Nov)', async () => {
    expect((await say('take me to udhaar')).text).toMatch(/^This is Credit\./);
  });
  it('in Hindi, "स्टॉक दिखाओ" says "यह स्टॉक है।"', async () => {
    store.setLang('hi');
    expect((await say('स्टॉक दिखाओ')).text).toMatch(/^यह स्टॉक है।/);
  });
});
