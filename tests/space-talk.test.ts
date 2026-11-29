// Space on a PC (founder, 29 Nov): hold to talk, double-press for hands-free; never while typing in a field.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSpaceTalk } from '../src/ui/spaceTalk';

type Status = 'closed' | 'listening' | 'speaking' | 'thinking' | 'done' | 'typing';
let status: Status;
let calls: string[];
const session = { status: () => status, open: (o: { greet: boolean }) => calls.push(`open:${o.greet}`), hold: () => calls.push('hold'), release: () => calls.push('release'), close: () => calls.push('close') };
const ev = (key: string, target: unknown = { tagName: 'BODY' }, repeat = false) => { const e = { key, code: key === ' ' ? 'Space' : key, target, repeat, prevented: false, preventDefault() { e.prevented = true; } }; return e; };
const press = (t: ReturnType<typeof createSpaceTalk>, ms: number, target?: unknown) => { const d = ev(' ', target); t.keydown(d as never); vi.advanceTimersByTime(ms); const u = ev(' ', target); t.keyup(u as never); return { d, u }; };

beforeEach(() => { vi.useFakeTimers(); status = 'closed'; calls = []; });
afterEach(() => vi.useRealTimers());

describe('Space bar talk', () => {
  it('held past 250 ms: hold, then release on key up', () => {
    const t = createSpaceTalk(session);
    press(t, 300);
    expect(calls).toEqual(['hold', 'release']);
  });
  it('two short presses within 400 ms: hands-free, no greeting, nothing else', () => {
    const t = createSpaceTalk(session);
    press(t, 80);
    vi.advanceTimersByTime(150);
    press(t, 80);
    vi.advanceTimersByTime(1000);
    expect(calls).toEqual(['open:false']);
  });
  it('one short press while a session is open closes it after 400 ms', () => {
    status = 'listening';
    const t = createSpaceTalk(session);
    press(t, 80);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(450);
    expect(calls).toEqual(['close']);
  });
  it('one short press while closed does nothing', () => {
    const t = createSpaceTalk(session);
    press(t, 80);
    vi.advanceTimersByTime(1000);
    expect(calls).toEqual([]);
  });
  it.each([[{ tagName: 'INPUT' }], [{ tagName: 'TEXTAREA' }], [{ tagName: 'SELECT' }], [{ tagName: 'DIV', isContentEditable: true }]])('typing in %o: nothing, and the space is typed', (target) => {
    const t = createSpaceTalk(session);
    const { d } = press(t, 300, target);
    expect(calls).toEqual([]);
    expect(d.prevented).toBe(false);
  });
  it('on a focused button the space does not also click it', () => {
    const t = createSpaceTalk(session);
    const { d, u } = press(t, 300, { tagName: 'BUTTON' });
    expect(d.prevented && u.prevented).toBe(true);
    expect(calls).toEqual(['hold', 'release']);
  });
  it('auto-repeat while held is ignored', () => {
    const t = createSpaceTalk(session);
    t.keydown(ev(' ') as never);
    vi.advanceTimersByTime(300);
    t.keydown(ev(' ', undefined, true) as never);
    t.keydown(ev(' ', undefined, true) as never);
    t.keyup(ev(' ') as never);
    expect(calls).toEqual(['hold', 'release']);
  });
  it('Escape closes an open session', () => {
    status = 'speaking';
    const t = createSpaceTalk(session);
    t.keydown(ev('Escape') as never);
    expect(calls).toEqual(['close']);
  });
});
