// The exam's conversation level: several turns on one shop, judged turn by turn against what the labels would do.
import { beforeAll, describe, expect, it } from 'vitest';
import { judgeConversation } from '../evals/exam/conversations';
import { open } from '../evals/exam/shop';
import type { ConvCase } from '../evals/exam/types';

const conv = (turns: ConvCase['turns'], lang: 'hi' | 'en' = 'hi'): ConvCase => ({ id: 't', lang, turns, why: '', source: 'stranger' });
const dolo = (qty: number) => ({ type: 'bill.add', items: [{ med: 'dolo650', qty, unit: 'strip' }] });
beforeAll(open);

describe('conversation judge', () => {
  it('a bill built over three turns and paid is right', async () => {
    const v = await judgeConversation(conv([
      { said: 'डोलो 650 दो पत्ते', expect: dolo(2) },
      { said: 'लिमसी एक पत्ता', expect: { type: 'bill.add', items: [{ med: 'limcee', qty: 1, unit: 'strip' }] } },
      { said: 'नकद', expect: { type: 'bill.pay', payment: 'cash' } },
    ]));
    expect(v.outcome).toBe('right');
  });
  it('a turn the label says bills something else is not right, and the note names the turn', async () => {
    const v = await judgeConversation(conv([
      { said: 'डोलो 650 दो पत्ते', expect: dolo(2) },
      { said: 'लिमसी एक पत्ता', expect: { type: 'bill.add', items: [{ med: 'telma40', qty: 1, unit: 'strip' }] } },
    ]));
    expect(v.outcome).toBe('wrong-saved');
    expect(v.note).toContain('turn 2');
  });
  it('a turn the app does not understand is declined at that turn', async () => {
    const v = await judgeConversation(conv([
      { said: 'डोलो 650 दो पत्ते', expect: dolo(2) },
      { said: 'फलाना ढिमका', expect: { type: 'bill.add', items: [{ med: 'limcee', qty: 1, unit: 'strip' }] } },
      { said: 'नकद', expect: { type: 'bill.pay', payment: 'cash' } },
    ]));
    expect(v.outcome).toBe('declined');
    expect(v.note).toContain('turn 2');
  });
  it('a question in the middle must be answered about the right medicine', async () => {
    const ask = (med: string) => conv([{ said: 'डोलो 650 दो पत्ते', expect: dolo(2) }, { said: 'टेल्मा 40 कितना बचा है', expect: { type: 'ask.stock', med } }]);
    expect((await judgeConversation(ask('telma40'))).outcome).toBe('right');
    expect((await judgeConversation(ask('limcee'))).outcome).not.toBe('right');
  });
  it('an undo label means the turn it names never happened', async () => {
    const v = await judgeConversation(conv([
      { said: 'शर्मा जी का 200 उधार लिख दो', expect: { type: 'udhaar.give', customer: 'शर्मा जी', amount: 200 } },
      { said: 'undo', expect: { type: 'undo', turn: 1 } },
    ]));
    expect(v.outcome).toBe('right');
    const kept = await judgeConversation(conv([
      { said: 'शर्मा जी का 200 उधार लिख दो', expect: { type: 'udhaar.give', customer: 'शर्मा जी', amount: 200 } },
      { said: 'टेल्मा 40 कितना बचा है', expect: { type: 'undo', turn: 1 } },
    ]));
    expect(kept.outcome).not.toBe('right');
  });
  it('a turn that should save nothing and does is wrong-saved', async () => {
    const v = await judgeConversation(conv([{ said: 'आज बारिश होगी क्या', expect: 'no_action' }, { said: 'डोलो 650 दो पत्ते', expect: 'no_action' }]));
    expect(v.outcome).toBe('wrong-saved');
  });
  it('gives the same verdicts whatever order the conversations run in', async () => {
    const cases = [
      conv([{ said: 'डोलो 650 दो पत्ते', expect: dolo(2) }, { said: 'एक और', expect: dolo(1) }]),
      conv([{ said: 'शर्मा जी का कितना बाकी है', expect: { type: 'ask.udhaar', customer: 'शर्मा जी' } }, { said: 'इनका 200 उधार लिख दो', expect: { type: 'udhaar.give', customer: 'शर्मा जी', amount: 200 } }]),
      conv([{ said: 'two strips of Dolo 650', expect: dolo(2) }, { said: 'cash', expect: { type: 'bill.pay', payment: 'cash' } }, { said: 'next customer', expect: 'no_action' }], 'en'),
    ];
    const run = async (order: number[]) => { const out: string[] = []; for (const i of order) out[i] = (await judgeConversation(cases[i])).outcome; return out; };
    expect(await run([2, 0, 1])).toEqual(await run([0, 1, 2]));
  });
});
