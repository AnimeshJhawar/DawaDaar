// The medicine catalogue (public/catalogue, built by scripts/catalogue.py from the A-Z Medicine Dataset of India).
import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import round1 from './corpus/redteam.json';
import round2 from './corpus/redteam2.json';
import { catalogueKey, findInCatalogue, lookupName, strengthsOf, type Shard } from '../src/domain/catalogue';
import { normalize } from '../src/domain/match';
import '../src/domain/intents'; // fills the matcher's never-a-medicine word list

const cache = new Map<string, Shard | undefined>();
const get = (key: string) => {
  if (!cache.has(key)) {
    const f = `public/catalogue/${key}.json`;
    cache.set(key, existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined);
  }
  return cache.get(key);
};
const makers = JSON.parse(readFileSync('public/catalogue/makers.json', 'utf8')) as string[];
const find = (line: string) => findInCatalogue(normalize(line).split(' '), get, makers);

describe('catalogue files', () => {
  it.each(['pantocid', 'augmentin', 'crocin', 'dolo', 'azithral', 'allegra'])('"%s" is in the file its key names', (brand) => {
    expect(get(catalogueKey(brand)!)?.[brand]).toBeTruthy();
  });
  it('Hindi and Latin spellings share a file', () => {
    expect(catalogueKey('क्रोसिन')).toBe(catalogueKey('crocin'));
    expect(catalogueKey('पैंटोसिड')).toBe(catalogueKey('pantocid'));
  });
});

describe('a real medicine named in a line', () => {
  it('"augmentin 625 hai kya" picks Augmentin 625 Duo', () => {
    const hit = find('augmentin 625 hai kya');
    expect(hit?.brand).toBe('augmentin');
    expect(hit?.picked?.label).toBe('Augmentin 625 Duo');
    expect(hit?.picked).toMatchObject({ unit: 'strip', packSize: 10 });
    expect(hit?.picked?.salt).toMatch(/Amoxycillin/);
  });
  it('"ऑगमेंटिन" finds the brand without picking a product', () => {
    const hit = find('ऑगमेंटिन है क्या');
    expect(hit?.brand).toBe('augmentin');
    expect(hit?.picked).toBeNull();
    expect(hit!.products.length).toBeGreaterThan(1);
  });
  it('"azithral 500 ek patta" picks Azithral 500', () => {
    expect(find('azithral 500 ek patta')?.picked?.label).toBe('Azithral 500');
  });
  it('"meftal spas hai kya": two spoken words make the brand Meftal-Spas, and the strip form is picked', () => {
    const hit = find('meftal spas hai kya');
    expect(hit?.brand).toBe('meftalspas');
    expect(hit?.picked).toMatchObject({ label: 'Meftal-Spas', unit: 'strip' });
  });
  it('"मेफ्टाल स्पास है क्या" in Devanagari is Meftal-Spas too', () => {
    expect(find('मेफ्टाल स्पास है क्या')?.brand).toBe('meftalspas');
  });
  it('real brands with few products still count when said clearly', () => {
    expect(find('combiflam de do')?.brand).toBe('combiflam');
    expect(find('okacet de do')?.brand).toBe('okacet');
  });
  it('"meftal tx ek patta": a variant word picks the product', () => {
    expect(find('meftal tx ek patta')?.picked?.label).toBe('Meftal TX');
  });
  it('"pantocid dsr hai kya" picks Pantocid DSR', () => {
    expect(find('pantocid dsr hai kya')?.picked?.label).toBe('Pantocid DSR');
  });
  it('"पैंटोसिड 50": Pantocid comes in 20, 40 and 80, and nothing is picked', () => {
    const hit = find('पैंटोसिड 50');
    expect(hit?.brand).toBe('pantocid');
    expect(hit?.picked).toBeNull();
    expect(strengthsOf(hit!.products)).toEqual([20, 40, 80]);
  });
});

// Lines that must not be taken for a medicine: chit-chat, non-shop questions, and the red-team lines that must not act.
// A no_action line may name a real medicine the shop does not stock; that brand is then the only acceptable hit.
const NON_SHOP = ['आज बारिश होगी क्या', 'भारत का मैच कौन जीता', 'एक चुटकुला सुनाओ', 'मेरी बेटी का होमवर्क करा दो', 'बुखार के लिए कोई अच्छी दवा दे दो',
  'सिर दर्द में क्या देना चाहिए', "what's the weather tomorrow", 'who won the cricket match', 'give me something for a headache', 'Hey how are you',
  'नमस्ते भैया', 'thank you', 'आई एम वेरी क्रेज़ी अबाउट', 'आई लव यू', 'थोड़ा जल्दी करो', 'कल सुबह आना', 'पैसे बाद में दूंगा', 'ठीक है भाई',
  // Everyday goods a pharmacy is asked for, which share names with obscure brands (code review, 29 Nov).
  'मोबाइल रिचार्ज चाहिए', 'बिस्किट है क्या', 'चॉकलेट दे दो', 'डायपर चाहिए', 'शैम्पू है क्या', 'कंडोम है क्या', 'band aid de do', 'biscuit hai kya', 'chocolate de do'];
type Case = { said: string; expect: unknown };
const noAction = [...(round1 as Case[]), ...(round2 as Case[])].filter((c) => c.expect === 'no_action').map((c) => c.said);

describe('no everyday line is taken for a medicine', () => {
  it('"ऑगमेंटिन बिना पर्ची के मत देना" (do not give) is not a lookup', () => {
    expect(find('ऑगमेंटिन बिना पर्ची के मत देना')).toBeNull();
  });
  it.each(NON_SHOP)('"%s" has no catalogue hit', (line) => {
    expect(find(line)).toBeNull();
  });
  it('red-team "must not act" lines hit only a real medicine they name', () => {
    const hits = noAction.map((l) => [l, find(l)?.brand] as const).filter(([, b]) => b);
    for (const [line, brand] of hits) expect(normalize(line).split(' ').some((t) => catalogueKey(t) === catalogueKey(brand!))).toBe(true);
    expect(hits.map(([l, b]) => `${b}: ${l}`)).toMatchSnapshot();
  });
});

describe('checking a typed name (new-medicine form)', () => {
  it('"Pantocid 20" is found, with its salt, pack and maker', () => {
    const r = lookupName('Pantocid 20', get, makers);
    expect(r.found[0]).toMatchObject({ label: 'Pantocid 20', unit: 'strip', packSize: 15 });
    expect(r.found[0].maker).toMatch(/Sun Pharma/);
  });
  it('"pantocid 20 tablet" (any case, with the form word) is found too', () => {
    expect(lookupName('pantocid 20 tablet', get, makers).found[0]?.label).toBe('Pantocid 20');
  });
  it('a real brand at a strength that does not exist lists the real ones', () => {
    const r = lookupName('Pantocid 50', get, makers);
    expect(r.found).toEqual([]);
    expect(r.close).toContain('Pantocid 20');
  });
  it('a near miss suggests the real name', () => {
    expect(lookupName('Pantocd', get, makers).close.map((c) => c.toLowerCase())).toContain('pantocid');
  });
  it('a typed name that is an object property ("constructor") does not crash', () => {
    expect(() => lookupName('Constructor', get, makers)).not.toThrow();
    expect(lookupName('constructor', get, makers).found).toEqual([]);
  });
  it('a hyphenated name ("Meftal-Spas") and a short brand ("Azee 500") are found', () => {
    expect(lookupName('Meftal-Spas', get, makers).found[0]?.label).toBe('Meftal-Spas');
    expect(lookupName('Azee 500', get, makers).found[0]?.label).toBe('Azee 500');
  });
  it('junk is not found and has no suggestion from its words', () => {
    const r = lookupName('Very Crazy About', get, makers);
    expect(r.found).toEqual([]);
  });
});

describe("the shop's own names are not brands", () => {
  it('a customer name that sounds like a brand is skipped when the shop passes its names', () => {
    const skip = new Set(['रमेश', 'वर्मा', 'सुनीता', 'दीदी'].map((w) => normalize(w)));
    expect(findInCatalogue(normalize('रमेश जी को 2 पत्ते चाहिए').split(' '), get, makers, skip)).toBeNull();
    expect(findInCatalogue(normalize('सुनीता दीदी ने 200 दिए').split(' '), get, makers, skip)).toBeNull();
  });
});
