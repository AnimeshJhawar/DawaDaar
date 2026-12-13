import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The screen's language is for the screen. The assistant answers in the language it was just spoken to in, the way a
// helper at the counter would; a line with nothing to tell (a name, a number) keeps the last one.
type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
const HINDI = /[ऀ-ॿ]/;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
});

describe('the reply is in the language of the line', () => {
  it('English said on a Hindi screen is answered in English, and the screen stays Hindi', async () => {
    store.setLang('hi');
    const r = await conv.handleAsync('two strips of dolo');
    expect(r.text).not.toMatch(HINDI);
    expect(store.getState().lang).toBe('hi');
  });
  it.each(['Dolo 650 hai kya', 'डोलो है?', 'Crocin 650 nahi hai, lekin Dolo 650 de diya'])('Hindi or Hinglish ("%s") on an English screen is answered in Hindi', async (t) => {
    store.setLang('en');
    const r = await conv.handleAsync(t);
    expect(r.text).toMatch(HINDI);
    expect(store.getState().lang).toBe('en');
  });
  it('a line with nothing to tell keeps the language of the last reply', async () => {
    store.setLang('hi');
    await conv.handleAsync('how much dolo is left');
    const r = await conv.handleAsync('Crocin 650');
    expect(r.text).not.toMatch(HINDI);
  });
  it('with nothing said yet, the screen language is used', async () => {
    store.setLang('hi');
    const r = await conv.handleAsync('Dolo 650');
    expect(r.text).toMatch(HINDI);
  });
  it('a question answered in another language is asked again in it', async () => {
    store.setLang('hi');
    const r1 = await conv.handleAsync('Crocin 650 nahi hai, isko order book mein likh lo');
    expect(r1.text).toMatch(HINDI);
    const r2 = await conv.handleAsync('how many strips did you say');
    expect(r2.text).not.toMatch(/ऑर्डर बुक में डाल/);
  });
});

describe('asking for a language', () => {
  it('"Hindi mein baat kijiye" keeps the replies in Hindi even for English lines, and the screen stays English', async () => {
    store.setLang('en');
    const r = await conv.handleAsync('Hindi mein baat kijiye');
    expect(r.text).toMatch(/हिंदी/);
    expect(store.getState().lang).toBe('en');
    expect(await conv.handleAsync('two strips of dolo').then((x) => x.text)).toMatch(HINDI);
  });
  it('"please speak in English" then holds until asked again', async () => {
    store.setLang('hi');
    await conv.handleAsync('please speak in English');
    expect(await conv.handleAsync('Dolo 650 hai kya').then((x) => x.text)).not.toMatch(HINDI);
    await conv.handleAsync('हिंदी में बात कीजिए');
    expect(await conv.handleAsync('how much dolo is left').then((x) => x.text)).toMatch(HINDI);
  });
});

describe('which language a line is in', () => {
  it.each([
    ['two strips of dolo', 'en'], ['how much crocin is left', 'en'], ['please add one dolo', 'en'],
    ['Dolo 650 hai kya', 'hi'], ['डोलो दे दो', 'hi'], ['crocin nahi hai likh lo', 'hi'], ['Dolo 650 का 2 strip', 'hi'],
    ['Dolo 650', null], ['2', null], ['ok', null], ['yes', null], ['Crocin 650 do', null], ['give me the crocin', 'en'], ['he wants two dolo', 'en'], ['customer will come back, keep it for a while', 'en'],
  ])('"%s" is %s', async (t, want) => {
    const say = await import('../src/voice/say');
    expect(say.lineLang(t)).toBe(want);
  });
});
