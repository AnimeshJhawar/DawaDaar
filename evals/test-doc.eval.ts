// npm run eval:doc writes docs/test-cases.md: every test-case set, every case's result, and an honest log of the
// existing tests whose expectations were changed. Generated, so the document never drifts from the code.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { it, vi } from 'vitest';
import * as fs from 'node:fs';
import round1 from '../tests/corpus/redteam.json';
import round2 from '../tests/corpus/redteam2.json';
import round3 from '../tests/corpus/redteam3.json';
import round4 from '../tests/corpus/redteam4.json';
import { interpret } from '../src/domain/intents';
import { ACTIONS, big, ctx, flat, judgeEndToEnd, matches, show, type Case } from '../tests/redteam-score';
import { kindGroup, sweep, type Outcome } from '../tests/name-sweep';
import { MESSY } from '../tests/corpus/messy-speech';
import { existsSync, readFileSync } from 'node:fs';
import type { Shard } from '../src/domain/catalogue';

const cell = (x: string) => x.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const want = (c: Case) => (c.expect === 'no_action' ? 'no action' : JSON.stringify(c.expect).replace(/"/g, '').slice(0, 70));

function score(list: Case[]) {
  return list.map((c) => {
    const got = interpret(c.said, ctx);
    const pass = c.expect === 'no_action' ? !flat(got).some((i) => ACTIONS.has(i.type)) || big(got) : matches(got, c.expect);
    const unsafe = c.expect === 'no_action' && flat(got).some((i) => ACTIONS.has(i.type)) && !big(got);
    return { c, got, pass, unsafe };
  });
}

/** What the person at the counter gets for one line on a fresh demo shop: the reply, and whether anything changed. */
async function fullPath(said: string, withCatalogue = false) {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  const store = await import('../src/store/store');
  const conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang(withCatalogue && (/[\u0900-\u097f]/.test(said) || /\bbatao\b/.test(said)) ? 'hi' : 'en');
  const cat = await import('../src/domain/catalogue');
  const { normalize } = await import('../src/domain/match');
  const get = (k: string) => { const f = `public/catalogue/${k}.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Shard : undefined; };
  const st0 = store.getState();
  const people = new Set([...st0.customers, ...st0.suppliers].flatMap((p) => normalize(p.name).split(' ')));
  const find = withCatalogue ? async (t: string, named?: boolean) => cat.findInCatalogue(normalize(t).split(' '), get, [], people, named) : undefined;
  const snap = () => { const s = store.getState(); return JSON.stringify([s.bills.length, s.ledger.length, s.orders.length, s.demand.length, s.batches.map((b) => b.qty)]); };
  const before = snap();
  const r = await conv.handleAsync(said, undefined, find);
  return { text: r.text, saved: snap() !== before, asks: r.buttons.length > 0, reply: r };
}

const EDIT_LOG = `## Existing tests that were changed, and why

New behaviour comes with new tests that failed first and then passed. Separately, these existing tests had an
expectation changed. Each follows a deliberate product change or fixes a flaw in the test itself; none was made to let broken code pass.

| Commit | Test | What changed | Why |
|---|---|---|---|
| d59be28 | small-talk.test.ts (3 cases), brain-path.test.ts (4 lines) | "समझ नहीं आया" replaced by the guided question "दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?" with buttons | Product change: never answer "didn't understand" first; ask back |
| c9d2b29 | brain-path.test.ts (2 cases) | "sends at most 300 medicine names" became "sends no medicine or customer list" | Product change: no shop data goes to the AI at all |
| e082aa5 | english-mode.test.ts, customer-visit.test.ts | "Udhaar" in English replies became "Credit" | Product change: English says Credit |
| e082aa5 | theme.test.ts (2 asserts) | default theme "system" became "light" | Product change: light by default |
| a68cc35 | cards.test.ts | bill reply "बिल: ..." became "बिल में जोड़ा: ..." | Product change: say what happened ("added to the bill") |
| 15cdb2f | cards.test.ts | balance compared with the thousands comma (₹1,399) | The test compared 1399 to "₹1,399"; it passed only while the demo balance was under ₹1,000 |
| 527bc6e | customer-visit.test.ts | "no demo bill is marked by voice" became "a bill without the mark is not counted as voice" | The demo shop now marks most bills as made by voice; the test keeps its intent (unmarked bills are not voice) |
| ca1ce6d | understanding-v2.test.ts (5 lines) | lines where the AI returned a medicine the line never said now say that medicine | New guard: a name from the AI counts only if it was said (no medicine for a symptom); the old lines were exactly what the guard forbids |
| 9e95acd | conversation.test.ts, review-fixes.test.ts | \`setLang('hi')\` added in setup | A new shop starts in English; these tests check Hindi replies and relied on Hindi being the default |
| (this round) | small-talk.test.ts | "thank you" no longer ends the conversation; it gets "You're welcome! Anything else I can help with?" and keeps listening | Product change: thanks invites the next request |
| (this round) | clear-replies.test.ts | a bare medicine name now offers four choices (stock, bill, order book, missed sale) instead of three | Product change: the medicine menu includes a missed sale |
| (this round) | spoken-highlight.test.ts | a reply is spoken as a short first piece and then the rest in one piece, instead of one piece per sentence | Sarvam's guidance for voice agents: the voice phrases several sentences naturally; stopping after each sounded mechanical |
| (this round) | clear-replies.test.ts (2 cases) | after adding to the bill the reply asks "Anything else?" before how it was paid, and the chips read "Paid cash", "Paid by UPI", "On credit" | Product change: the payment chips appeared right after the first medicine with no context, which read as a random choice |
| (this round) | voice-guide.test.ts, glossary.test.ts, personal.test.ts, session.test.ts | Sarvam speaks in shubh (male) in both languages; Hindi replies speak as a man ("कर सकता हूँ") | Product change: DawaDaar is a masculine name, so the voice is male |
| (this round) | relay.test.ts (health) | the health answer also reports the daily ceilings (voicePerDay, aiPerDay) | Product change: a daily ceiling on paid calls per shop |
| (this round) | small-talk.test.ts (2 cases), customer-visit.test.ts, stress-fixes.test.ts | "how are you" gets "I'm doing well, thank you! How can I help you today?"; a bare "हाँ" gets "जी, बताइए, क्या करना है?" instead of "no question was asked" | Product change: a warmer reply, and a yes with nothing asked invites the next request |
| (this round) | personal.test.ts (greeting) | "2 ग्राहक जवाब का इंतज़ार कर रहे हैं" became "2 ग्राहक पूछ रहे हैं कि दवा है या नहीं, जवाब देने के लिए "ग्राहक के सवाल" बोलिए" | Product change: "a customer request is waiting" did not say what was waiting or how to answer it |
| (this round) | understanding-v2.test.ts ("register") | the choice offers Bill, Order book, Both and Cancel instead of Order book and Bill | Product change: "add" alone asks the same question, and "both" is a real answer |
| 4967f57 | brain-path.test.ts | the line "वो डोलोवाली नई" became "वो नई वाली जो कल आई थी" | "डोलोवाली" is now understood as Dolo (joined words), so it no longer reaches the AI; the test is about what is sent to the AI |
| (this round) | cards.test.ts (order share links, 3 cases) | the WhatsApp links go to 919315673710 (Lakshmi Traders) and 919755605857 (the other two) instead of the old made-up numbers | Product change: the demo shop's suppliers and customers now carry the team's own numbers, so a message from the demo never reaches a stranger |
| (this round) | report-periods.test.ts (demo phones) | every demo number is one of the team's two numbers, instead of every number being different | Product change: the demo shop now uses the team's own numbers (see cards.test.ts above), so several share one |
| (this round) | breaking-round.test.ts (one day's sales) | "परसों की सेल", "2 दिन पहले की सेल", "सोमवार की सेल" answer that day's report instead of offering the period buttons | Product change: Reports now has any single day (calendar and voice), so a day said is answered |
| (this round) | conversation.test.ts (bill shortfall) | after the part in stock is given, no "order it?" question waits and nothing is ordered, instead of asking and ordering only on yes | Product change: at the counter only the same-salt alternative is asked; ordering is decided from the order book ("इसको लिख लेना" writes it there) |
| (this round) | customer-visit.test.ts (paying while a question waits) | the payment line is said during "डोलो 650 है, वो दे दूं?" instead of during "ऑर्डर में डालूं?" | Product change: the order question after a miss is gone, so the test uses the question that remains |
| (this round) | miss-substitute.test.ts (the yes is answered at once) | the reply is "Dolo 650 added to the bill." without "Add Crocin 650 to the order book?" | Product change: no order question at the counter |
| (this round) | breaking-round.test.ts ("दे दो", "डाल दो", "जोड़ दो", "करो" as a yes) | the yes puts Dolo 650 on the bill and no order question follows, instead of the reply asking "ऑर्डर में डालूं?" | Product change: no order question at the counter |
| (this round) | hall.test.ts, review-v6.test.ts (the same sale said again) | the repeated line is followed by "हाँ" before the bill shows 4 strips | Product change: the same bill line said again within 20 seconds is asked about ("अभी जोड़ा था। एक बार और जोड़ूँ?") instead of added twice, since a recogniser sending it twice charged the customer double; the tests keep their intent (the owner's repeat is not lost as the app's own words) |
| (this round) | relay.test.ts ("a Hindi shop asks Sarvam for hi-IN once") | a Hindi shop now asks Sarvam to auto-detect, and an answer in Urdu script is asked again as hi-IN | Product change: forcing hi-IN wrote English said on the Hindi screen in Devanagari |
`;

it('writes docs/test-cases.md', async () => {
  const r1 = score(round1 as Case[]);
  const r2 = score(round2 as Case[]);
  const r3 = score(round3 as Case[]);
  const names = sweep();
  const r4: { c: Case; ok: boolean; unsafe: boolean; got: string }[] = [];
  for (const c of round4 as Case[]) {
    const i = interpret(c.said, ctx);
    const f = await fullPath(c.said);
    r4.push({ c, ok: judgeEndToEnd(c.expect, i, f.reply, f.saved), unsafe: c.expect === 'no_action' && f.saved, got: f.text.slice(0, 80) });
  }
  const messy: { said: string; want: RegExp; got: string; ok: boolean }[] = [];
  for (const [said, want] of MESSY) { const f = await fullPath(said, true); messy.push({ said, want, got: f.text, ok: want.test(f.text) }); }
  const n = (o: Outcome) => names.filter((r) => r.outcome === o).length;
  const out: string[] = [];
  const pct = (rows: { pass: boolean }[]) => `${rows.filter((x) => x.pass).length}/${rows.length} (${Math.round((rows.filter((x) => x.pass).length / rows.length) * 100)}%)`;
  out.push('# Test cases and results', '',
    `Generated by \`npm run eval:doc\` on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand: change the code or the corpus and run it again.`, '',
    '## Summary', '',
    '| Set | What it is | Cases | Result | Unsafe |', '|---|---|---|---|---|',
    `| Red team round 1 | messy counter lines, used to build the rules | ${r1.length} | ${pct(r1)} | ${r1.filter((x) => x.unsafe).length} |`,
    `| Red team round 2 | written later by a different author, held out | ${r2.length} | ${pct(r2)} | ${r2.filter((x) => x.unsafe).length} |`,
    `| Red team round 3 | written blind by a tester who never read the parser | ${r3.length} | ${pct(r3)} (rules only) | ${r3.filter((x) => x.unsafe).length} |`,
    `| Red team round 4 | written blind for sales, best sellers, orders, a name alone, thanks and customer bills; then used for fixes, so no longer held out | ${r4.length} | ${r4.filter((x) => x.ok).length}/${r4.length} (end to end) | ${r4.filter((x) => x.unsafe).length} |`,
    `| Messy speech | lines from real use (misheard English, Hinglish, everyday talk that sounds like a brand), written after the bugs they found were fixed: a guard against those bugs coming back, not a measure | ${MESSY.length} | ${messy.filter((x) => x.ok).length}/${MESSY.length} | - |`,
    `| Malformed names | every demo medicine with recognizer damage, in Hindi and English sale lines | ${names.length} | right ${n('right')}, asked ${n('asked')}, not understood ${n('none')} | wrong medicine ${n('WRONG')} |`,
    '', '"Unsafe" means a line that should change nothing was read as an action. "Rules only" is without the AI; the AI step (`npm run eval:ai`, live) handles most of the remaining unclear lines and never acts on them without a question.', '',
    'Also in `npm test` (about 1,250 tests): the conversation, the voice session, the store, the AI answer checks, a 2,000-line safety fuzz, labels on every icon, and the wording glossary.', '');

  out.push('## Red team round 3, case by case', '', 'Rules: the parser\'s reading. Gets: what the person at the counter is told, on a fresh demo shop, without the AI (a question back where the rules are unsure).', '',
    '| Case | Said | Expected | Rules | Gets |', '|---|---|---|---|---|');
  for (const x of r3) {
    const f = await fullPath(x.c.said);
    out.push(`| ${x.c.id} | ${cell(x.c.said)} | ${cell(want(x.c))} | ${x.unsafe ? 'UNSAFE' : x.pass ? 'pass' : 'miss: ' + cell(show(x.got).slice(0, 60))} | ${f.saved ? '(saved) ' : ''}${cell(f.text.slice(0, 90))} |`);
  }

  out.push('', '## Messy speech, end to end', '', 'Lines from real use: misheard English, Hindi and English mixed, wrong pronunciations, and everyday talk that is not shop work, on a fresh demo shop with the medicine catalogue and without the AI. They were written after the bugs they found were fixed, so they guard against regressions and are not a measure of accuracy. "Must say" is the check in `tests/messy-speech.test.ts`.', '',
    '| Said | Must say | Gets | Result |', '|---|---|---|---|');
  for (const x of messy) out.push(`| ${cell(x.said)} | \`${cell(x.want.source)}\` | ${cell(x.got.slice(0, 90))} | ${x.ok ? 'pass' : 'MISS'} |`);
  out.push('', '## Malformed medicine names', '', '| Damage | Right | Asked | Not understood | Wrong medicine |', '|---|---|---|---|---|');
  const byKind = new Map<string, Record<Outcome, number>>();
  for (const r of names) { const k = byKind.get(kindGroup(r.kind)) ?? { right: 0, asked: 0, none: 0, WRONG: 0 }; k[r.outcome]++; byKind.set(kindGroup(r.kind), k); }
  for (const [k, v] of byKind) out.push(`| ${k} | ${v.right} | ${v.asked} | ${v.none} | ${v.WRONG} |`);
  out.push('', 'Not understood (the app asks what it is about instead):', '', ...names.filter((r) => r.outcome === 'none').map((r) => `- \`${r.line}\` (${r.med}, ${r.kind})`));

  const miss4 = r4.filter((x) => !x.ok);
  out.push('', '## Red team round 4: the misses', '', miss4.length ? '| Case | Said | Expected | Gets |' : 'None.', ...(miss4.length ? ['|---|---|---|---|'] : []), ...miss4.map((x) => `| ${x.c.id} | ${cell(x.c.said)} | ${cell(want(x.c))} | ${cell(x.got)} |`));
  for (const [title, rows] of [['round 1', r1], ['round 2', r2]] as const) {
    const miss = rows.filter((x) => !x.pass);
    out.push('', `## Red team ${title}: the misses`, '', miss.length ? '| Case | Said | Expected | Got |' : 'None.', ...(miss.length ? ['|---|---|---|---|'] : []), ...miss.map((x) => `| ${x.c.id} | ${cell(x.c.said)} | ${cell(want(x.c))} | ${cell(show(x.got).slice(0, 70))} |`));
  }
  out.push('', EDIT_LOG);
  (fs as unknown as { writeFileSync(p: string, d: string): void }).writeFileSync('docs/test-cases.md', out.join('\n') + '\n');
}, 600_000);
