// A full counter walkthrough as speech really came back on 30 Nov: misheard names, "दिनों" for "दिन", a line said while the
// payment chips wait, a reminder asked by voice. Each line is the transcript Sarvam returned in the live run.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Shard } from '../src/domain/catalogue';

const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let find: (t: string, named?: boolean) => Promise<import('../src/domain/catalogue').CatalogueHit | null>;
const say = (t: string) => conv.handleAsync(t, undefined, find);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  const cat = await import('../src/domain/catalogue');
  const { normalize } = await import('../src/domain/match');
  await store.init();
  store.setLang('hi');
  const s = store.getState();
  const people = new Set([...s.customers, ...s.suppliers].flatMap((p) => normalize(p.name).split(' ')));
  find = async (t, named) => cat.findInCatalogue(normalize(t).split(' '), get, [], people, named);
});

describe('a delivery said the way speech heard it', () => {
  it.each(['Meftals पास के 3 पत्ते आए।', 'मेफ्टल spas परते'])('"%s" finds Meftal-Spas in the catalogue', async (line) => {
    const r = await say(line);
    expect(r.text).toContain('Meftal-Spas');
    expect(r.openForm ?? null).toBeNull();
  });
  it('a name the catalogue cannot place asks for it again, and does not jump to the form', async () => {
    const r = await say('Xyzqv के 3 पत्ते आए');
    expect(r.openForm ?? null).toBeNull();
    expect(r.text).toMatch(/फिर से बोलिए/);
  });
});

describe('the payment chips do not catch another line', () => {
  it('"पिछले 7 दिनों में धंधा कैसा हुआ?" while the bill waits for payment answers the sales', async () => {
    await say('क्रोसिन 650 एक पत्ता'); await say('हाँ'); await say('हाँ');
    const r = await say('पिछले 7 दिनों में धंधा कैसा हुआ?');
    expect(r.text).toMatch(/पिछले 7 दिन में ₹[\d,]+ की सेल/);
  });
  it('"पिछले 7 दिनों में धंधा कैसा हुआ?" on its own answers the sales', async () => {
    expect((await say('पिछले 7 दिनों में धंधा कैसा हुआ?')).text).toMatch(/पिछले 7 दिन में ₹[\d,]+ की सेल/);
  });
});

describe('add asks even while a bill is open', () => {
  it('"Electral powder 5 add करो।" with Dolo already on the bill asks bill, order book or both', async () => {
    await say('डोलो 650 एक पत्ता दे दो');
    const r = await say('Electral powder 5 add करो।');
    expect(r.text).toMatch(/बिल में, ऑर्डर बुक में, या दोनों में\?/);
  });
});

describe('a reminder by voice', () => {
  it('"ठीक है, रमेश वर्मा को याद दिलाओ।" offers the WhatsApp reminder with the amount due', async () => {
    const r = await say('ठीक है, रमेश वर्मा को याद दिलाओ।');
    expect(r.text).toMatch(/रमेश वर्मा का ₹[\d,]+ बाकी है/);
    expect(r.share).toMatch(/^https:\/\/wa\.me\//);
    expect(decodeURIComponent(r.share!)).toMatch(/₹[\d,]+/);
  });
});

it('a line that only shares "में" with a chip ("उधार में") does not pick it', async () => {
  await say('क्रोसिन 650 एक पत्ता'); await say('हाँ'); await say('हाँ');
  const r = await say('बाहर बारिश में भीड़ कम है');
  expect(r.text).not.toMatch(/किसके खाते में/);
});

describe('a customer named on their own while a bill is open', () => {
  it('"रमेश वर्मा।" after a bill with no name puts the bill in his name', async () => {
    await say('डोलो 650 एक पत्ता दे दो');
    const r = await say('रमेश वर्मा।');
    expect(r.text).toContain('रमेश वर्मा');
    expect(r.text).not.toMatch(/किस बारे में/);
    expect(store.getState().billFor).toBe('रमेश वर्मा');
  });
  it('a name the shop does not know is not taken as the bill\'s customer', async () => {
    await say('डोलो 650 एक पत्ता दे दो');
    await say('क़ुतुबमीनार');
    expect(store.getState().billFor ?? null).toBeNull();
  });
});
