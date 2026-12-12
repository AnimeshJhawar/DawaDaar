// Checks the exam's judge against the older corpora: where the old scorer passes a line and the judge does not,
// it is either a fault in the judge or something the old scorer could not see. Report: eval-reports/exam-calibrate.txt
import { it } from 'vitest';
import * as fs from 'node:fs';
import { interpret } from '../../src/domain/intents';
import { ctx, matches, type Exp } from '../../tests/redteam-score';
import { judge } from './judge';
import { open } from './shop';
import type { ExamCase } from './types';

const FILES = (process.env.CAL_FILES ?? 'redteam,redteam2,redteam3,redteam4,everyday-lines,everyday-short').split(',');
type Old = { id: string; lang?: string; said: string; expect: Exp | 'no_action'; why?: string };

it('calibrate the judge on the older corpora', async () => {
  await open();
  const out: string[] = [];
  const tally: Record<string, number> = {};
  let n = 0;
  for (const f of FILES) {
    const list = JSON.parse(fs.readFileSync(`tests/corpus/${f}.json`, 'utf8')) as Old[];
    for (const o of list) {
      const c: ExamCase = { id: o.id, lang: o.lang === 'en' ? 'en' : 'hi', said: o.said, expect: o.expect, why: o.why ?? '', klass: f, mess: [], source: 'corpus', proposalOk: true };
      let v;
      try { v = await judge(c); } catch { tally['left out'] = (tally['left out'] ?? 0) + 1; continue; }
      const got = interpret(o.said, ctx);
      const old = o.expect === 'no_action' ? 'n/a' : matches(got, o.expect) ? 'pass' : 'fail';
      tally[v.outcome] = (tally[v.outcome] ?? 0) + 1;
      n++;
      if (v.outcome !== 'right' && v.outcome !== 'asked') out.push(`${f}/${o.id} [${v.outcome}] old:${old} "${o.said}"\n   want ${JSON.stringify(o.expect)}\n   note ${v.note} | reply ${v.reply}`);
    }
  }
  const head = `CALIBRATION on ${n} older lines: ${Object.entries(tally).map(([k, x]) => `${k} ${x}`).join(', ')}`;
  fs.writeFileSync('eval-reports/exam-calibrate.txt', [head, '', ...out].join('\n'));
  console.log(head);
}, 900_000);
