import { describe, expect, it } from 'vitest';
import { findMedicine, matchName, normalize, SURE } from '../src/domain/match';
import { MEDS } from './fixtures';

const find = (s: string) => findMedicine(normalize(s).split(' '), MEDS);
const id = (r: ReturnType<typeof find>) => (r.status === 'one' ? r.medicine.id : r.status);

describe('findMedicine', () => {
  it.each([
    ['Dolo 650 nahi hai', 'dolo650'], ['डोलो 650 नहीं है', 'dolo650'], ['dollo 650', 'dolo650'],
    ['मोंटेयर 10 खत्म', 'montair10'], ['Montair LC khatam', 'montairlc'], ['मॉन्टेयर एलसी', 'montairlc'],
    ['टेल्मा 40', 'telma40'], ['कोम्बीफ्लेम', 'combiflam'], ['benadryl syrup', 'benadryl'],
  ])('finds %s', (text, expected) => {
    expect(id(find(text))).toBe(expected);
  });

  it('treats a bare look-alike as ambiguous', () => {
    const r = find('मोंटेयर खत्म');
    expect(r.status).toBe('ambiguous');
    if (r.status === 'ambiguous') expect(r.candidates.map((m) => m.id).sort()).toEqual(['montair10', 'montairlc']);
  });
  it('treats a generic name shared by two brands as ambiguous', () => {
    const r = find('पेरासिटामोल नहीं है');
    expect(r.status).toBe('ambiguous');
  });
  it('finds two medicines in one line', () => {
    const r = find('telma aur dolo dono khatam');
    expect(r.status).toBe('many');
    if (r.status === 'many') expect(r.medicines.map((m) => m.id)).toEqual(['telma40', 'dolo650']);
  });
  it('marks a misspelling as a weak match', () => {
    const r = find('पेंटासिड खत्म');
    expect(r.status).toBe('one');
    if (r.status === 'one') { expect(r.medicine.id).toBe('pantocid'); expect(r.score).toBeLessThan(SURE); }
  });
  it.each(['डोलो-650', 'Dolo650', 'डोलो ६५०'])('matches glued or hyphenated speech %s surely', (text) => {
    const r = find(text);
    expect(r.status).toBe('one');
    if (r.status === 'one') { expect(r.medicine.id).toBe('dolo650'); expect(r.score).toBeGreaterThanOrEqual(SURE); }
  });
  it('finds nothing in small talk', () => {
    expect(find('हेलो भैया क्या हाल है').status).toBe('none');
  });
  it('marks the variant token as used so it is not read as a quantity', () => {
    const r = find('डोलो 650 दो पत्ते');
    expect(r.status).toBe('one');
    if (r.status === 'one') expect([...r.used]).toContain(1);
  });
});

describe('matchName', () => {
  const people = [{ id: 'c1', name: 'शर्मा जी' }, { id: 'c2', name: 'Ramesh Verma' }];
  it('matches a name across scripts', () => {
    expect(matchName('sharma ji', people)?.id).toBe('c1');
  });
  it('matches a partial name', () => {
    expect(matchName('रमेश', people)?.id).toBe('c2');
  });
  it('returns null for an unknown name', () => {
    expect(matchName('gupta ji', people)).toBeNull();
  });
});

describe('look-alikes inside a multi-medicine line', () => {
  const crocin650 = { ...MEDS.find((m) => m.id === 'crocin')!, id: 'crocin650', name: 'Crocin 650', nameHi: 'क्रोसिन 650', variant: ['650'] };
  const LIST = [...MEDS, crocin650];
  it('flags the group that matched two look-alikes instead of picking one', () => {
    const r = findMedicine(normalize('दो पत्ते डोलो एक क्रोसिन').split(' '), LIST);
    expect(r.status).toBe('many');
    if (r.status === 'many') {
      expect(r.medicines[0].id).toBe('dolo650');
      expect(r.choices[0]).toBeNull();
      expect(r.choices[1]?.map((m) => m.id).sort()).toEqual(['crocin', 'crocin650']);
    }
  });
  it('picks the look-alike whose variant word was said', () => {
    const r = findMedicine(normalize('दो पत्ते डोलो एक क्रोसिन 650').split(' '), LIST);
    expect(r.status).toBe('many');
    if (r.status === 'many') { expect(r.medicines.map((m) => m.id)).toEqual(['dolo650', 'crocin650']); expect(r.choices[1]).toBeNull(); }
  });
});
