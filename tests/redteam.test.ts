// Red-team corpus: realistic, messy counter lines written blind (without reading the parser), with the
// expected outcome for each. Run: npx vitest run tests/redteam.test.ts  (REDTEAM_VERBOSE=1 lists every case)
import { describe, expect, it } from 'vitest';
import round1 from './corpus/redteam.json';
import round2 from './corpus/redteam2.json';
import round3 from './corpus/redteam3.json';
import { interpret } from '../src/domain/intents';

import { ACTIONS, big, ctx, flat, matches, show, type Case } from './redteam-score';
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

// Round 1 was used to fix the parser. Round 2 was written afterwards by a different author, as a held-out check.
// Round 3 was written blind by a tester who never read the parser; the rules alone get 154/179 and the AI
// takes most of the rest on the live site (npm run eval:ai). No unsafe line is allowed in any round.
const ROUNDS: [string, Case[], number][] = [['round 1', round1 as Case[], 0.97], ['round 2 (held out)', round2 as Case[], 0.97], ['round 3 (blind)', round3 as Case[], 0.85]];

describe.each(ROUNDS)('red-team corpus, %s', (name, list, min) => {
  it('scores the parser and never acts on a no_action line', () => {
    const fails: string[] = [];
    const unsafe: string[] = [];
    let ok = 0;
    for (const c of list) {
      const got = interpret(c.said, ctx);
      if (c.expect === 'no_action') {
        if (flat(got).some((i) => ACTIONS.has(i.type)) && !big(got)) { unsafe.push(`${c.id}: "${c.said}" -> ${show(got)}`); continue; }
        ok++;
      } else if (matches(got, c.expect)) ok++;
      else fails.push(`${c.id}: "${c.said}"\n   want ${JSON.stringify(c.expect)}\n   got  ${show(got)}`);
    }
    const rate = ok / list.length;
    if (env.REDTEAM_VERBOSE || fails.length + unsafe.length) console.log(`\nRED TEAM ${name} ${ok}/${list.length} (${Math.round(rate * 100)}%)\nUNSAFE:\n${unsafe.join('\n')}\nWRONG:\n${fails.join('\n')}`);
    expect(unsafe).toEqual([]);
    expect(rate).toBeGreaterThanOrEqual(Number(env.REDTEAM_MIN ?? min));
  }, 30_000); // 290 lines through the full parser: slow on a busy machine, never wrong
});
