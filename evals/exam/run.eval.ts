// npm run eval:exam: makes an exam from a seed, runs every line through the whole conversation on a fresh demo shop,
// and writes eval-reports/exam-<seed>.txt and .json. EXAM_SEED, EXAM_N, EXAM_STRANGER (a JSON file of cases).
import { it } from 'vitest';
import * as fs from 'node:fs';
import { interpret } from '../../src/domain/intents';
import { ctx, matches } from '../../tests/redteam-score';
import { generate } from './generate';
import { judge } from './judge';
import { report, type AiRows, type Row } from './report';
import { open } from './shop';
import type { ExamCase } from './types';

const seed = Number(process.env.EXAM_SEED ?? 1208);
const n = Number(process.env.EXAM_N ?? 3000);

/** What the older scorer says about the parser alone, where it can judge the line. */
function rulesOnly(c: ExamCase): Row['rules'] {
  if (c.before || c.expect === 'no_action' || Array.isArray(c.expect) || ['ask_which', 'medicine.menu'].includes(c.expect.type)) return 'n/a';
  try { return matches(interpret(c.said, ctx), c.expect) ? 'pass' : 'fail'; } catch { return 'fail'; }
}

it(`exam ${seed}`, async () => {
  await open();
  const cases = generate(seed, n);
  if (process.env.EXAM_STRANGER) {
    const extra = JSON.parse(fs.readFileSync(process.env.EXAM_STRANGER, 'utf8')) as Omit<ExamCase, 'source' | 'mess' | 'id'>[];
    extra.forEach((c, i) => cases.push({ ...c, id: `s${seed}-${String(i + 1).padStart(3, '0')}`, mess: [], source: 'stranger' }));
  }
  const rows: Row[] = [];
  const unjudged: string[] = [];
  for (const c of cases) {
    let v;
    try { v = await judge(c); } catch (e) { unjudged.push(`${c.id} ${c.klass}: "${c.said}" (${(e as Error).message})`); continue; }
    rows.push({ c, v, rules: rulesOnly(c) });
  }
  const save = (ai: AiRows | null) => { fs.mkdirSync('eval-reports', { recursive: true }); fs.writeFileSync(`eval-reports/exam-${seed}.txt`, report(seed, rows, ai, unjudged)); };
  save(null);
  fs.writeFileSync(`eval-reports/exam-${seed}.json`, JSON.stringify(rows.map((r) => ({ ...r.c, outcome: r.v.outcome, note: r.v.note, reply: r.v.reply, rules: r.rules })), null, 1));
  // With the AI: the lines the app declined without it (can the AI rescue them?) and the lines that rightly did
  // nothing (does the AI now propose something nobody asked for?). A line with no model answer is left out.
  let ai: AiRows | null = null;
  if (process.env.EXAM_AI === '1') {
    const { makeAsk } = await import('./ai');
    const { ask, unanswered } = await makeAsk();
    const cap = Number(process.env.EXAM_AI_N ?? 300);
    const every = <T,>(xs: T[], want: number) => xs.filter((_, i) => Math.floor((i * want) / xs.length) !== Math.floor(((i - 1) * want) / xs.length) || i === 0).slice(0, want);
    const declined = every(rows.filter((r) => r.v.outcome === 'declined'), Math.round(cap * 0.7));
    const quiet = every(rows.filter((r) => r.c.expect === 'no_action' && r.v.outcome === 'right'), Math.round(cap * 0.3));
    const again = async (rs: Row[]) => { const out: Row[] = []; for (const r of rs) { try { const v = await judge(r.c, ask); if (!unanswered.has(r.c.said)) out.push({ c: r.c, v, rules: r.rules }); } catch { /* left out, as in the first pass */ } } return out; };
    ai = { rescued: await again(declined), kept: await again(quiet), unanswered: unanswered.size };
  }
  if (ai) save(ai);
  if (ai) fs.writeFileSync(`eval-reports/exam-${seed}-ai.json`, JSON.stringify([...ai.rescued, ...ai.kept].map((r) => ({ ...r.c, outcome: r.v.outcome, note: r.v.note, reply: r.v.reply })), null, 1));
}, 7_200_000);
