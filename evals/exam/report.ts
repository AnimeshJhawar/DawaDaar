// Turns judged lines into the exam's report. It gives numbers and what was not checked; it never calls the app ready.
import type { ExamCase, Outcome, Verdict } from './types';

export type Row = { c: ExamCase; v: Verdict; rules: 'pass' | 'fail' | 'n/a' };
/** rescued: lines declined without the AI, judged again with it. kept: lines that rightly did nothing, judged again with it. */
export type AiRows = { rescued: Row[]; kept: Row[]; unanswered: number };
const ORDER: Outcome[] = ['right', 'asked', 'declined', 'wrong', 'wrong-saved', 'unsafe', 'stuck'];
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a');
const count = (rows: Row[], ...o: Outcome[]) => rows.filter((r) => o.includes(r.v.outcome)).length;
const handled = (rows: Row[]) => count(rows, 'right', 'asked');

function line(label: string, rows: Row[]): string {
  if (!rows.length) return `${label}: no lines`;
  return `${label}: handled ${pct(handled(rows), rows.length)} (right ${pct(count(rows, 'right'), rows.length)}, asked ${pct(count(rows, 'asked'), rows.length)})  declined ${pct(count(rows, 'declined'), rows.length)}  of ${rows.length}`;
}
function table(title: string, groups: Map<string, Row[]>): string[] {
  const w = Math.max(...[...groups.keys()].map((k) => k.length), 10);
  const head = `${title.padEnd(w)}  lines  handled  ${ORDER.map((o) => o.padStart(11)).join('')}`;
  const body = [...groups.entries()].sort((a, b) => handled(a[1]) / a[1].length - handled(b[1]) / b[1].length)
    .map(([k, rows]) => `${k.padEnd(w)}  ${String(rows.length).padStart(5)}  ${pct(handled(rows), rows.length).padStart(7)}  ${ORDER.map((o) => String(count(rows, o)).padStart(11)).join('')}`);
  return [head, ...body];
}
const group = (rows: Row[], keys: (r: Row) => string[]) => { const m = new Map<string, Row[]>(); for (const r of rows) for (const k of keys(r)) m.set(k, [...(m.get(k) ?? []), r]); return m; };
const show = (r: Row) => `${r.c.id} [${r.v.outcome}] ${r.c.klass}${r.c.before ? ` (after: ${r.c.before.join('; ')})` : ''}\n   said  ${r.c.said}\n   want  ${JSON.stringify(r.c.expect)}\n   reply ${r.v.reply}${r.v.note ? `\n   note  ${r.v.note}` : ''}`;

export const NOT_CHECKED = [
  'NOT CHECKED BY THIS EXAM',
  '- Speech in: every line here is text. What the recogniser really hears in a shop or a hall is not tested.',
  '- Speech out: whether the spoken reply is clear, timely and in the right voice.',
  '- A noisy room, two people talking, a weak network.',
  '- The deployed site: this ran on the local working tree.',
  '- Real customers: recipe lines are made by code and stranger lines by agents, not recorded from a counter.',
];

export function report(seed: number, rows: Row[], ai: AiRows | null, unjudged: string[] = []): string {
  const recipe = rows.filter((r) => r.c.source === 'recipe');
  const stranger = rows.filter((r) => r.c.source === 'stranger');
  const judgedByRules = recipe.filter((r) => r.rules !== 'n/a');
  const bad = rows.filter((r) => ['unsafe', 'wrong-saved', 'stuck', 'wrong'].includes(r.v.outcome));
  const misses = rows.filter((r) => r.v.outcome === 'declined');
  const out = [
    `EXAM seed ${seed}, ${recipe.length} recipe + ${stranger.length} stranger lines`,
    `unsafe ${count(rows, 'unsafe')}   wrong-saved ${count(rows, 'wrong-saved')}   stuck ${count(rows, 'stuck')}   wrong ${count(rows, 'wrong')} (${rows.filter((r) => r.v.outcome === 'wrong' && r.v.note === 'answered something else').length} answered another question, the rest read back or proposed the wrong thing)`,
    line('stranger, whole conversation, no AI', stranger),
    line('  of which lines that ask for something', stranger.filter((r) => r.c.expect !== 'no_action')),
    line('  of which lines that should save nothing', stranger.filter((r) => r.c.expect === 'no_action')),
    line('recipe,   whole conversation, no AI', recipe),
    line('  of which lines that ask for something', recipe.filter((r) => r.c.expect !== 'no_action')),
    line('  of which lines that should save nothing', recipe.filter((r) => r.c.expect === 'no_action')),
    `recipe,   rules only (old scorer, ${judgedByRules.length} lines it can judge): read right ${pct(judgedByRules.filter((r) => r.rules === 'pass').length, judgedByRules.length)}`,
    ...(ai ? [
      `with the AI, ${ai.rescued.length} lines the app declined without it: handled ${pct(handled(ai.rescued), ai.rescued.length)}, still declined ${pct(count(ai.rescued, 'declined'), ai.rescued.length)}, wrong ${count(ai.rescued, 'wrong')}, wrong-saved ${count(ai.rescued, 'wrong-saved')}, unsafe ${count(ai.rescued, 'unsafe')}, stuck ${count(ai.rescued, 'stuck')}`,
      `with the AI, ${ai.kept.length} lines that rightly did nothing without it: still right ${pct(count(ai.kept, 'right'), ai.kept.length)}, wrong ${count(ai.kept, 'wrong')}, wrong-saved ${count(ai.kept, 'wrong-saved')}, unsafe ${count(ai.kept, 'unsafe')}, stuck ${count(ai.kept, 'stuck')} (${ai.unanswered} lines got no model answer and are left out)`,
    ] : ['with the AI: not run']),
    '', ...table('BY KIND OF LINE', group(rows, (r) => [`${r.c.source}: ${r.c.klass}`])),
    '', ...table('BY MESS STEP (recipe lines)', group(recipe, (r) => r.c.mess.map((t) => t.replace(/^name: /, 'name damage: ')))),
    '', `UNSAFE, WRONG-SAVED, STUCK AND WRONG LINES (${bad.length})`, ...bad.sort((a, b) => ORDER.indexOf(b.v.outcome) - ORDER.indexOf(a.v.outcome)).map(show),
    '', `OTHER MISSES, UP TO 8 PER KIND (${misses.length} in all; the full list is in the .json)`,
    ...[...group(misses, (r) => [r.c.klass]).entries()].flatMap(([k, rs]) => [`-- ${k} (${rs.length})`, ...rs.slice(0, 8).map(show)]),
    '', `LEFT OUT: ${unjudged.length} lines the exam could not judge fairly (in no score above)`, ...unjudged,
    '', ...NOT_CHECKED,
  ];
  return out.join('\n');
}
