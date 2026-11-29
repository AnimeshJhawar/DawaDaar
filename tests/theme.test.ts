import { afterEach, describe, expect, it } from 'vitest';
import { loadThemePref, resolveTheme, saveThemePref } from '../src/ui/theme';

const realStorage = globalThis.localStorage;
afterEach(() => { Object.defineProperty(globalThis, 'localStorage', { value: realStorage, configurable: true }); });
const fakeStorage = (impl: Partial<Storage>) => Object.defineProperty(globalThis, 'localStorage', { value: impl, configurable: true });

describe('theme', () => {
  it('follows the phone unless the person picked one', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('remembers the choice', () => {
    const box: Record<string, string> = {};
    fakeStorage({ getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => { box[k] = v; } });
    saveThemePref('dark');
    expect(loadThemePref()).toBe('dark');
  });
  it('falls back to light (founder, 29 Nov: light is the default) when storage is empty, blocked or holds junk', () => {
    fakeStorage({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(loadThemePref()).toBe('light');
    expect(() => saveThemePref('light')).not.toThrow();
    fakeStorage({ getItem: () => 'purple' });
    expect(loadThemePref()).toBe('light');
  });
});
