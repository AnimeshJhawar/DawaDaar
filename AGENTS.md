# AGENTS.md

A guide for anyone changing DawaDaar, person or coding agent. If this file and the code disagree, the code wins; fix
this file in the same change.

**DawaDaar** is a voice-first point of sale for small Indian chemists, in Hindi, English and both mixed. The person at
the counter talks; the app bills, records missed sales, keeps stock, the order book and customer credit, and answers
questions about the shop. Live: https://dawadaar.up.railway.app. Local: `docker compose up` (no keys), then
http://localhost:3000.

## Commands

| Command | What it does |
|---|---|
| `npm ci && npm run dev` | dev server (Node 20.19+ or 22.12+) |
| `npm test` | the full suite, about 1,250 tests in 75 files (Vitest) |
| `npx tsc --noEmit -p .` | type check (strict, no unused locals) |
| `npm run eval:names` | malformed medicine names, report in `eval-reports/names.txt` |
| `npm run eval:redteam` / `eval:redteam4` | red-team rounds 3 and 4, reports in `eval-reports/` |
| `npm run eval:ai` | round 3's unclear lines through the live AI relay (free Groq, no speech credit) |
| `npm run eval:doc` | regenerates [docs/test-cases.md](docs/test-cases.md); never edit that file by hand |

## Layout

| Path | Holds |
|---|---|
| `src/domain/` | pure logic, no UI and no storage: reading a line (`line.ts`, `vocabulary.ts`, `intents.ts`, `questions.ts`), names (`match.ts`), the action list (`actions.ts`), stock and batches (`inventory.ts`), credit (`ledger.ts`), periods and reports (`periods.ts`, `insights.ts`) |
| `src/voice/` | the conversation (`conversation.ts`, with one file per job in `flows/`), replies and cards (`say.ts`), the voice session (`session.ts`), cloud speech (`cloud.ts`), the AI client (`brain.ts`), memory of what was just discussed |
| `src/store/` | IndexedDB state, every write with an undo |
| `src/ui/` | screens (`screens/`), the bill (`bill/`), reports (`reports/`), the chat (`Assistant.tsx`, `cards.tsx`) |
| `brain/` | the relay that holds every key: AI routing (`prompt.mjs`, `server.mjs`) and Sarvam speech |
| `tests/`, `evals/` | unit and conversation tests; corpora in `tests/corpus/`; evals that write reports |
| `docs/` | glossary, test cases, demo script, release plan |

## How a spoken line becomes an action

1. **Rules on the device** (`interpret` in `src/domain/intents.ts`): the line is tokenised once (`Line`), number words
   are read, medicine and customer names are matched against the shop's own lists. Instant, free, offline.
2. **Examples** kept with each action in `src/domain/actions.ts`, matched when the rules find nothing.
3. **The AI relay**, only for a line still unplaced and only when no question is pending. It gets the line, the
   language, one or two remembered names and the action list (about 600 tokens). It never gets the medicine list,
   customers or sales. It returns one action from the list, a short choice, or none.
4. **The conversation** (`handleAsync` in `src/voice/conversation.ts`) checks the result, asks when unsure, and saves
   only after a "yes". The reply carries the screen to show (`nav`), what to highlight (`spot`) and a card for the chat.

To add a voice action: add the intent type in `intents.ts`, its line in `actions.ts` (what it means and two or three
example phrases), the flow in `src/voice/flows/`, and a test in `tests/` that fails first. Words go in
`vocabulary.ts`, never inline in a rule.

## Guardrails, where they live, and the test that proves each

| Guardrail | Code | Test |
|---|---|---|
| No change to money or stock without a "yes" (a missed-sale note or an order with a stated quantity saves at once, with Undo) | `confirm()` in `src/voice/conversation.ts` | `tests/guardrails.test.ts` |
| No medicine for a symptom | names only (`src/domain/match.ts`); `saidInLine` in `src/voice/understanding.ts` | `tests/understanding-v2.test.ts` |
| No shop data to the AI | `handleAsync` sends a request with no lists | `tests/understanding-v2.test.ts`, `tests/brain-path.test.ts` |
| A number from the AI is kept only if it was said | `numbersSaid` in `src/domain/line.ts` | `tests/understanding-v2.test.ts`, `tests/round4-fixes.test.ts` |
| The AI's action must be on the list, and every name must be on the shop's list | `checkRoute` in `brain/server.mjs`, `checkRouted` in `src/voice/brain.ts` | `tests/relay.test.ts`, `tests/brain-path.test.ts` |
| Near-miss and look-alike names are asked, never assumed | `resolveMedicine` in `src/voice/understanding.ts`; `findMedicine` in `match.ts` | `tests/name-robustness.test.ts`, `tests/redteam.test.ts` |
| "मत देना", "nahi chahiye" and "X नहीं, Y दे दो" bill nothing they refuse; questions are never read as sales | `interpretLine` in `intents.ts`; `creditQuestion`, `askedIfArrived` in `questions.ts` | `tests/round3-fixes.test.ts`, `tests/round4-fixes.test.ts` |
| Wiping stock or credit by voice is refused | `BULK_TARGETS` in `src/domain/questions.ts` | `tests/voice-guide.test.ts` |
| Expired stock is never sold; the oldest batch goes first | `src/domain/inventory.ts` | `tests/inventory.test.ts` |
| An English word that only sounds like a brand ("amount", "minute") is never a medicine; the shop's people are never a medicine | `ENGLISH_NEAR_BRANDS` (generated by `npm run gen:english`), `plausible` in `src/domain/catalogue.ts` | `tests/everyday-not-medicine.test.ts` |
| "Add" alone is asked (bill, order book or both), with the quantity kept | `placeChoice` in `src/voice/conversation.ts` | `tests/add-choice.test.ts` |
| Logs never hold what was said or any name | `log(...)` in `brain/server.mjs` | `tests/relay.test.ts` |

## Measured quality

| Set | Cases | Result |
|---|---|---|
| Malformed names: every demo medicine with recognizer damage, in Hindi and English sale lines | 792 | 714 right, 76 asked, 2 not understood, **0 billed as a different medicine** |
| Red team round 3: written blind by a tester who never read the parser | 179 | rules alone 157/179, **0 unsafe**; of the 43 lines the rules leave unclear, the live AI places 41, and the other 2 end in a question or a harmless read |
| Red team round 4: sales by period, best sellers, the order book, a name alone, thanks, customer bills (end to end) | 140 | 139/140, **0 unsafe** |
| Red team rounds 1 and 2 | 290 | 98% each, 0 unsafe |

`tests/messy-speech.test.ts` holds 34 lines from real use (misheard English, Hinglish, everyday talk that sounds like a brand). They were written after the bugs they found were fixed, so they guard against those bugs coming back; they are not a measure of accuracy.

"Unsafe" means a line that should change nothing changed something. Every case is in
[docs/test-cases.md](docs/test-cases.md), with a log of every existing test whose expectation was changed and why.

## Conventions

- Test first: a new behaviour or a fix lands with a test that failed before it.
- Keep files small and single-purpose; split a file before it passes about 650 lines.
- Comments are short and say why, not what.
- Every reply is written in both languages through `L(hindi, english)` in `say.ts`; one word per thing in each
  language, listed in [docs/glossary.md](docs/glossary.md) (English says "Credit", Hindi says उधार).
- No em dashes anywhere in copy, code or docs.
- Keys live only in `brain/`; the app must run with none (`docker compose up`).

## External services

Every paid call has a daily ceiling per shop in the relay (`VOICE_PER_DAY`, default 200; `AI_PER_DAY`, default 150);
past it the browser's own voice and ears take over, and an unclear line gets a question back. A medicine said in a stock
line that is not on the shop's list is looked up in the bundled catalogue and added in the same conversation.

Groq (`gpt-oss-120b`, then `gpt-oss-20b`, `qwen3.8-27b`) for the AI step, with OpenRouter free models as the backup;
Sarvam AI (Saaras v4 speech to text, Bulbul v3 voice), with Groq Whisper as the speech fallback; the browser's Web
Speech API; Railway for hosting; the A-Z Medicine Dataset of India (Kaggle, CC BY-SA 4.0) for the 2.4 lakh-medicine
catalogue.

## Known limits

One shop on one device (no sync, GST invoice, Schedule H1 register or payments yet); Hindi and English only; speech
accuracy on real counter noise has not been measured at scale (tests use typed lines); talking over DawaDaar relies on
the browser's echo cancellation, so on loud speakers a tap or Space is the sure way to interrupt.
