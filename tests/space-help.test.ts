import { describe, expect, it } from 'vitest';
import { SPACE_HELP, SPACE_SHORT } from '../src/ui/spaceHelp';

describe('the Space key is explained the way it works', () => {
  it('names all three presses, in both languages', () => {
    const en = SPACE_HELP.map((l) => `${l.keys} ${l.en}`).join(' | ');
    expect(en).toMatch(/Hold.*talk/);
    expect(en).toMatch(/twice.*keep listening/);
    expect(en).toMatch(/once.*stop/i);
    for (const l of SPACE_HELP) expect(l.hi.length).toBeGreaterThan(3);
  });
  it('the short hint never says just "press Space"', () => {
    expect(SPACE_SHORT.en).not.toMatch(/^or press Space$/);
    expect(SPACE_SHORT.en).toMatch(/Hold Space/);
  });
});
