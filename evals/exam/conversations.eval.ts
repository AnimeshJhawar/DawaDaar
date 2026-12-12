// npm run eval:conv: judges a file of conversations (EXAM_CONV) on a fresh demo shop each, and writes
// eval-reports/conv-<EXAM_NAME>.txt and .json. The report gives numbers and what was not checked.
import { it } from 'vitest';
import * as fs from 'node:fs';
import { READER_MS, setSecondReader } from '../../src/voice/reader';
import { judgeConversation } from './conversations';
import { makeStandIn } from './standin';
import { NOT_CHECKED } from './report';
import { open } from './shop';
import type { ConvCase, Outcome, Verdict } from './types';

const file = process.env.EXAM_CONV ?? '';
const name = process.env.EXAM_NAME ?? 'run';
// EXAM_ARM: "rules" (no AI), "today" (the AI as the app asks it today), "reader" (the second reader on) or "every"
// (the second reader, shown every line the rules read). The AI
// arms answer from EXAM_ANSWERS (see standin.ts) and write the requests still unanswered to EXAM_NEEDED.
// EXAM_MODEL=real asks the relay's own model instead (see ai.ts), and an answer slower than the app waits is "none".
const arm = (process.env.EXAM_ARM ?? 'rules') as 'rules' | 'today' | 'reader' | 'every';
const real = process.env.EXAM_MODEL === 'real';
/** How long the app waits for the AI: the second reader's limit, or today's (brain.ts, route). */
const limit = arm === 'reader' || arm === 'every' ? READER_MS : 9000;
const mid = (xs: number[], q: number) => (xs.length ? Math.round([...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]) : 0);
const ORDER: Outcome[] = ['right', 'asked', 'declined', 'wrong', 'wrong-saved', 'unsafe', 'stuck'];

it(`conversations ${name}`, async () => {
  if (!file) throw new Error('set EXAM_CONV to a JSON file of conversations');
  await open();
  const model = arm !== 'rules' && real ? await (await import('./ai')).makeAsk({ limitMs: limit }) : null;
  const standIn = arm !== 'rules' && !real ? await makeStandIn(process.env.EXAM_ANSWERS ?? '') : null;
  const ai = model ? { ask: model.ask, calls: model.calls, unanswered: () => model.unanswered.size } : standIn;
  setSecondReader(arm === 'reader' || arm === 'every', 60_000, arm === 'every');
  const cases = (JSON.parse(fs.readFileSync(file, 'utf8')) as Omit<ConvCase, 'id' | 'source'>[]).map((c, i): ConvCase => ({ ...c, id: `c-${String(i + 1).padStart(3, '0')}`, source: 'stranger' }));
  const rows: { c: ConvCase; v: Verdict }[] = [];
  const unjudged: string[] = [];
  for (const c of cases) {
    try { rows.push({ c, v: await judgeConversation(c, ai?.ask) }); } catch (e) { unjudged.push(`${c.id}: ${(e as Error).message}`); }
  }
  const n = (o: Outcome) => rows.filter((r) => r.v.outcome === o).length;
  const pct = (a: number) => (rows.length ? `${((100 * a) / rows.length).toFixed(1)}%` : 'n/a');
  const turns = rows.reduce((t, r) => t + r.c.turns.length, 0);
  const show = (r: { c: ConvCase; v: Verdict }) => [`${r.c.id} [${r.v.outcome}] ${r.c.why}`, ...r.c.turns.map((t, i) => `   ${i + 1}. ${t.said}   => ${JSON.stringify(t.expect)}`), `   note  ${r.v.note}`, `   said back  ${r.v.reply}`].join('\n');
  const out = [
    `CONVERSATIONS "${name}": ${rows.length} judged (${turns} turns), ${arm === 'rules' ? 'no AI' : `${arm === 'every' ? 'second reader on, every line' : arm === 'reader' ? 'second reader on' : "today's AI path"}, ${real ? `the relay's model (${process.env.LLM_MODEL || 'its default list'}), an answer slower than ${limit} ms counts as none` : "a STAND-IN model (not the shop's), no time limit"}`}`,
    ...(ai ? [`AI calls ${ai.calls()} of ${turns} turns (${ai.unanswered()} had no answer ${real ? 'after three tries' : 'on file'} and counted as "none")`] : []),
    ...(model ? [`model time: half inside ${mid(model.times(), 0.5)} ms, 9 in 10 inside ${mid(model.times(), 0.9)} ms, slowest ${mid(model.times(), 1)} ms; ${model.late()} of ${model.times().length} answers were slower than ${limit} ms. The hop from the shop's browser to the relay is not in these times.`, `answered by: ${Object.entries(model.models()).map(([m, k]) => `${m} ${k}`).join(', ') || 'none'}`] : []),
    `handled ${pct(n('right') + n('asked'))} (right ${n('right')}, asked ${n('asked')})   declined ${n('declined')}   wrong ${n('wrong')}   wrong-saved ${n('wrong-saved')}   unsafe ${n('unsafe')}   stuck ${n('stuck')}`,
    'A conversation is judged at the first turn that goes off; the turns after it are not judged.',
    '', `NOT RIGHT (${rows.length - n('right')})`,
    ...rows.filter((r) => r.v.outcome !== 'right').sort((a, b) => ORDER.indexOf(b.v.outcome) - ORDER.indexOf(a.v.outcome)).map(show),
    '', `LEFT OUT: ${unjudged.length} conversations the exam could not judge fairly (in no score above)`, ...unjudged,
    '', ...NOT_CHECKED, '- A "no" to the app\'s questions: here the owner always answers yes (the single-line exam runs the "no").',
  ];
  if (standIn && process.env.EXAM_NEEDED) fs.writeFileSync(process.env.EXAM_NEEDED, JSON.stringify(standIn.needed, null, 1));
  fs.mkdirSync('eval-reports', { recursive: true });
  fs.writeFileSync(`eval-reports/conv-${name}.txt`, out.join('\n'));
  fs.writeFileSync(`eval-reports/conv-${name}.json`, JSON.stringify(rows.map((r) => ({ id: r.c.id, lang: r.c.lang, why: r.c.why, turns: r.c.turns, outcome: r.v.outcome, note: r.v.note, reply: r.v.reply })), null, 1));
}, 3_600_000);
