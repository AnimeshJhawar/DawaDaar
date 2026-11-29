import { describe, expect, it } from 'vitest';
import { shouldReload } from '../src/ui/update';

describe('a new build reaches an open tab without losing work', () => {
  it('first moments after opening: reload', () => expect(shouldReload({ hadOldVersion: true, msSinceOpen: 5_000, busy: true })).toBe(true));
  it('later, with nothing in progress: reload', () => expect(shouldReload({ hadOldVersion: true, msSinceOpen: 3_600_000, busy: false })).toBe(true));
  it('later, with a bill open or the conversation on: wait', () => expect(shouldReload({ hadOldVersion: true, msSinceOpen: 3_600_000, busy: true })).toBe(false));
  it('a first visit never reloads', () => expect(shouldReload({ hadOldVersion: false, msSinceOpen: 1_000, busy: false })).toBe(false));
});
