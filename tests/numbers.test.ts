import { describe, expect, it } from 'vitest';
import { readNumber } from '../src/domain/numbers';
import { normalize } from '../src/domain/match';

const read = (s: string) => readNumber(normalize(s).split(' '), 0);

describe('readNumber', () => {
  it.each([
    ['दो', 2, 1], ['डेढ़ सौ', 150, 2], ['ढाई सौ', 250, 2], ['साढ़े तीन सौ', 350, 3], ['दो हज़ार', 2000, 2],
    ['two hundred fifty', 250, 3], ['twenty', 20, 1], ['पचास', 50, 1], ['पच्चीस', 25, 1], ['35', 35, 1], ['३५', 35, 1],
    ['सौ', 100, 1], ['one hundred', 100, 2], ['ek sau bees', 120, 3], ['teen', 3, 1], ['डेढ़', 1.5, 1], ['1500', 1500, 1],
  ])('reads %s as %d using %d tokens', (text, value, len) => {
    expect(read(text)).toEqual({ value, len });
  });
  it('returns null for a non-number', () => {
    expect(read('डोलो')).toBeNull();
  });
});
