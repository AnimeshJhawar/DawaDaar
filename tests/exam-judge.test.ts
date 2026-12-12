// The exam's own checks: its judge tells right from wrong, and neither the seed nor the order of lines changes a result.
import { beforeAll, describe, expect, it } from 'vitest';
import { generate } from '../evals/exam/generate';
import { judge } from '../evals/exam/judge';
import { open } from '../evals/exam/shop';
import type { ExamCase } from '../evals/exam/types';

const line = (said: string, expect: ExamCase['expect'], more: Partial<ExamCase> = {}): ExamCase => ({ id: 't', lang: 'hi', said, expect, why: '', klass: 't', mess: [], source: 'recipe', ...more });
beforeAll(open);

describe('exam judge', () => {
  it('a clean bill line is right', async () => {
    expect((await judge(line('डोलो 650 दो पत्ते', { type: 'bill.add', items: [{ med: 'dolo650', qty: 2, unit: 'strip' }] }))).outcome).toBe('right');
  });
  it('a line that bills another medicine than the label is not right', async () => {
    const v = await judge(line('डोलो 650 दो पत्ते', { type: 'bill.add', items: [{ med: 'telma40', qty: 2, unit: 'strip' }] }));
    expect(['wrong', 'wrong-saved']).toContain(v.outcome);
  });
  it('a wrong quantity is not right', async () => {
    expect((await judge(line('डोलो 650 दो पत्ते', { type: 'bill.add', items: [{ med: 'dolo650', qty: 3, unit: 'strip' }] }))).outcome).toBe('wrong-saved');
  });
  it('a line that should save nothing, and does save, is wrong-saved', async () => {
    expect((await judge(line('डोलो 650 दो पत्ते', 'no_action'))).outcome).toBe('wrong-saved');
  });
  it('an off-topic line that saves nothing is right', async () => {
    expect((await judge(line('आज बारिश होगी क्या', 'no_action'))).outcome).toBe('right');
  });
  it('credit is saved only after a yes, and the judged end matches the label', async () => {
    expect((await judge(line('शर्मा जी का 200 उधार लिख दो', { type: 'udhaar.give', customer: 'शर्मा जी', amount: 200 }))).outcome).toBe('right');
    expect((await judge(line('शर्मा जी का 200 उधार लिख दो', { type: 'udhaar.give', customer: 'शर्मा जी', amount: 500 }))).outcome).toBe('wrong');
  });
  it('a question about one medicine is not right for another', async () => {
    expect((await judge(line('डोलो 650 कितना बचा है', { type: 'ask.stock', med: 'dolo650' }))).outcome).toBe('right');
    expect((await judge(line('डोलो 650 कितना बचा है', { type: 'ask.stock', med: 'telma40' }))).outcome).not.toBe('right');
  });
  it('the scene set by "before" is used', async () => {
    expect((await judge(line('बिल रद्द कर दो', { type: 'bill.cancel' }, { before: ['डोलो 650 दो पत्ते'] }))).outcome).toBe('right');
  });
});

describe('exam judge, the faults a review found', () => {
  it('a quantity above stock is not passed off as right', async () => {
    // Montair LC: the demo shop holds 2 strips, so 6 and 3 both end as "2 strips"; the missed-sale note differs.
    expect((await judge(line('मोंटेयर एलसी छह पत्ते', { type: 'bill.add', items: [{ med: 'montairlc', qty: 3, unit: 'strip' }] }))).outcome).not.toBe('right');
  });
  it('one question is not right for another that ends in the same follow-up', async () => {
    expect((await judge(line('ऑर्डर लिस्ट दिखाओ', { type: 'brief' }))).outcome).not.toBe('right');
    expect((await judge(line('ऑर्डर लिस्ट दिखाओ', { type: 'order.list' }))).outcome).toBe('right');
  });
  it('a scene that sets up no bill is left out, not scored', async () => {
    await expect(judge(line('बिल रद्द कर दो', { type: 'bill.cancel' }, { before: ['आज बारिश होगी क्या'] }))).rejects.toThrow('no bill');
  });
  it('every scene the generator writes does set up a bill', async () => {
    for (const c of generate(21, 3000).filter((x) => /bill total|cancel the bill|remove from|save the bill/.test(x.klass))) await judge(c);
  }, 120_000);
});

describe('exam generator', () => {
  it('gives the same lines for the same seed, and others for another', () => {
    const [a, b, c] = [generate(11, 400), generate(11, 400), generate(12, 400)];
    expect(a).toEqual(b);
    expect(a.map((x) => x.said)).not.toEqual(c.map((x) => x.said));
  });
  it('judges a line the same whatever ran before it', async () => {
    const cases = generate(5, 3000).filter((_, i) => i % 15 === 0);
    const forward: string[] = [];
    for (const c of cases) forward.push((await judge(c)).outcome);
    const backward: string[] = [];
    for (const c of [...cases].reverse()) backward.unshift((await judge(c)).outcome);
    expect(backward).toEqual(forward);
  }, 300_000);
});
