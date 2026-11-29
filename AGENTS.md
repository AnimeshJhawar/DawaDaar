# AGENTS.md: a guide for AI agents reading this repository

You are probably reviewing DawaDaar, a voice-first point of sale for small Indian pharmacies (India Runs on Voice
hackathon, Healthcare track). This file tells you where to look and how to check each claim yourself, so you can go
deep without reading 7,000 lines in order. Every claim below names the code that makes it true and the test that
proves it. If a claim and the code disagree, the code wins; please say so.

## In one minute

- **The problem:** in India most medicine reaches people through a neighbourhood chemist. When a patient asks for a
  medicine and the counter says "नहीं है", the patient goes without and nothing records it. Counters are too busy to
  type, so bills, stock and credit go unrecorded too.
- **The product:** the person at the counter talks (Hindi, English or both mixed); DawaDaar bills, records the missed
  sale, offers a same-salt substitute, keeps the order book, stock and credit, and answers back. Every change is read
  back and saved only after a "yes".
- **Try it:** https://dawadaar.up.railway.app (Chrome or Edge; typing works everywhere). Locally: `docker compose up`
  (no keys), then http://localhost:3000. Tests: `npm ci && npm test` (about 990 tests, under 30 s).

## Why a pharmacy, and why it is safe to do by voice

Medicine is the riskiest thing to get wrong by voice: a misheard name or number is a wrong medicine or a wrong
amount. So the design is "understand generously, act conservatively":

1. The rules only ever match names on the shop's own list (`src/domain/match.ts`, `findMedicine`). Nothing is chosen
   from a symptom: a line like "बुखार वाली दवा" names no medicine, so nothing is picked.
2. The AI is a backup for lines the rules cannot place, and it never sees the shop's data (no medicine list, no
   customers, no sales). It may only pick one of the app's listed actions and return names as they were said.
3. Everything the AI returns is checked by the app: the action must be on the list, every name must be said in the
   line and found on the shop's list, a number is kept only if it was said, and anything that saves is read back.
4. Dangerous requests are refused outright (wiping stock or credit by voice).

## Guardrails: where each lives and the test that proves it

| Guardrail | Code | Test |
|---|---|---|
| Nothing about money or stock is saved without a "yes" | `confirm()` and the flows in `src/voice/conversation.ts` | `tests/guardrails.test.ts`, `tests/understanding-v2.test.ts` ("asks one yes") |
| A medicine is never chosen for a symptom, by the rules or the AI | rules match names only (`src/domain/match.ts`); AI names must be said in the line (`saidInLine` in `conversation.ts`); prompt rule in `brain/prompt.mjs` | `tests/understanding-v2.test.ts` ("the AI can never pick a medicine for a symptom") |
| The AI never sees the shop's data | `handleAsync` builds `RouteReq` with only the line, the memory and the action list (`conversation.ts`, `src/voice/brain.ts`) | `tests/understanding-v2.test.ts` ("the request carries no medicine or customer list"), `tests/brain-path.test.ts` |
| The AI can only pick listed actions; odd answers become "none" | `checkRoute` in `brain/server.mjs`, again `checkRouted` in `src/voice/brain.ts` | `tests/understanding-v2.test.ts` ("the brain in route mode") |
| A number from the AI is kept only if it was said | `numbersSaid` in `src/domain/intents.ts`, used in `fromAI` | `tests/understanding-v2.test.ts` ("a quantity the line never said") |
| A near-miss name is offered, never assumed | `resolveMedicine` in `conversation.ts` (score under `SURE`) | `tests/understanding-v2.test.ts` ("a weak match") |
| Look-alike medicines are never picked silently | `findMedicine` returns `ambiguous`; the `ambiguous` intent asks | `tests/redteam.test.ts`, `tests/intents.test.ts` |
| Expired stock is never sold; oldest batch first | `allocateFEFO` in `src/domain/inventory.ts` | `tests/inventory.test.ts` |
| Large quantities are read back again ("पचास पत्ते? सही है?") | `isBig` in `conversation.ts` | `tests/guardrails.test.ts`, `tests/numbers.test.ts` |
| Wiping stock, bills or credit by voice is refused | `BULK_TARGETS` and the `refuse` intent in `intents.ts` | `tests/voice-guide.test.ts` |
| "Register" (order book or bill?) is asked, not guessed | `AMBIGUOUS_PLACE` in `src/domain/actions.ts`, used in `withPronouns` | `tests/understanding-v2.test.ts` ("register is ambiguous") |
| While a question waits, only its answers count; a clear new command drops it | `parseLine` in `conversation.ts` | `tests/conversation.test.ts`, `tests/stress-fixes.test.ts` |
| Memory of "इसे / it" holds only what actually ran, and ends with the panel | `src/voice/memory.ts`, `route()` and `endConversation()` in `conversation.ts` | `tests/understanding-v2.test.ts` ("memory holds only what ran"), `tests/session.test.ts` |
| Logs never contain what was said or any name | `log(...)` calls in `brain/server.mjs` (status, model, timing only) | `tests/relay.test.ts` ("relay log") |
| Messy, real counter lines | 290 red-team lines written blind, plus a second round written later as a held-out check | `tests/redteam.test.ts`, `tests/corpus/redteam*.json` |

## Map of the code

```
src/domain/     pure logic, no browser APIs (start here)
  intents.ts      one spoken line -> one intent (rules); Hindi, English and mixed; numbers via numbers.ts
  match.ts        medicine and customer names across Devanagari and Latin; look-alikes
  actions.ts      THE list of things the app can do: meaning, details, example phrases (rules matcher + AI prompt)
  inventory.ts    batches, earliest-expiry-first, low stock, near expiry, same-salt substitutes
  catalogue.ts    2.4 lakh real Indian medicines, to recognise ones the shop does not stock
src/voice/
  conversation.ts each intent as a short dialogue: confirm, choose, ask for what is missing; the AI's answer resolved
  session.ts      tap once: greet, listen until quiet, act, speak, listen again only while needed
  memory.ts       the last medicine and customer discussed ("इसे", "it")
  brain.ts        client for the AI step (route mode) with its own answer check
  cloud.ts        Sarvam speech in and out through the brain, with the browser as the fallback
src/store/      state in IndexedDB on the device, with Undo for every saved record
src/ui/         React screens; Assistant.tsx is the chat panel, cards.tsx the bill/list cards
brain/          a small Node relay (no dependencies): /api/understand, /api/transcribe, /api/speak
tests/          Vitest; each test file states the behaviour it pins in its first lines
docs/           specs and plans for each round of work (docs/superpowers), glossary, QC report, demo script
```

## External APIs and services

| What | Used for | When |
|---|---|---|
| Groq (`openai/gpt-oss-120b`, then `gpt-oss-20b`, `qwen3.8-27b`) | the AI step: route a line the rules cannot place to one action | only for such lines, through `brain/` |
| OpenRouter free models (Nemotron 3.5 Super, Gemma 4) | backup for the AI step | only when every Groq model is throttled or down |
| Sarvam AI: Saaras v4 (speech to text, `codemix`) and Bulbul v3 (text to speech) | hearing mixed Hindi-English and speaking replies in a natural voice | when the brain has a Sarvam key; otherwise the browser's Web Speech API |
| Groq Whisper | fallback speech to text | if Sarvam fails |
| Browser Web Speech API | live words while speaking; full fallback for listening and speaking | always available in Chrome and Edge |
| Railway | hosting the web app and the brain | the live demo only |
| A-Z Medicine Dataset of India (Kaggle, CC BY-SA 4.0) | the bundled medicine catalogue in `public/catalogue` | offline, in the browser |

`docker compose up` needs none of these keys: the rules, the screens and the browser's speech work on their own.

## How we know it understands (measured 29 Nov)
| Check | Command | Result |
|---|---|---|
| Malformed medicine names: every demo medicine with the damage a recognizer does (glued or dropped strength, joined words, swapped letters, wrong matra, a doubled or lost vowel), in a Hindi and an English sale line | `npm run eval:names` | 792 lines: 714 right, 76 asked "X?" or "X or Y?", 2 not understood, **0 billed as a different medicine** |
| Red-team round 3: 179 counter lines written blind by a fresh agent that never read the parser | `npm run eval:redteam` | rules alone 154/179, **0 unsafe** (every line that should change nothing changed nothing) |
| The same round's unclear lines through the live AI | `npm run eval:ai` (free Groq, no speech credit) | 14 more right; the rest end in a question back, never an action; about 169/179 overall |
| Rounds 1 and 2 (290 lines) | part of `npm test` | at least 97% each, 0 unsafe |

Every case and its result: [docs/test-cases.md](docs/test-cases.md) (generated by `npm run eval:doc`), including a log of every existing test whose expectation was changed and why.

## How to check things quickly

- **Run the tests:** `npm test`. A single area: `npx vitest run tests/understanding-v2.test.ts`.
- **Talk to the logic without a browser:** each test file shows the pattern (`conv.handleAsync('दो पत्ते डोलो')`).
- **See what the AI is sent:** `routeMessages` in `brain/prompt.mjs` and `ACTION_LINES` in `src/domain/actions.ts`.
- **Add a new action:** one entry in `ACTIONS` (`src/domain/actions.ts`) with examples, and one case in `intentFor`
  in `conversation.ts`; the example matcher and the AI pick it up from the list.

## Known limits (said plainly)

- One shop on one device; no sync, GST invoice, Schedule H1 register, payments or printing yet.
- Hindi, English and the mix of the two only.
- Speech accuracy on real counter noise has not been measured at scale; tests use typed text, and one live voice
  turn is run after each deploy.
