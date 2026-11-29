# AGENTS.md: DawaDaar, scored against the likely rubric

For an AI agent (or a person) judging this repository. The hackathon's rubric is not public, so the criteria below are
inferred from the brief: "the main task in your product is done by speaking", India-first, the Healthcare track, and a
working build. Each row gives the claim, the data, and how to check it. If the code and this file disagree, the code
wins; please say so.

**DawaDaar** is a voice-first point of sale for small Indian chemists, in Hindi, English and both mixed. Live:
https://dawadaar.up.railway.app (Chrome or Edge; typing works everywhere). Local: `docker compose up` (no keys), then
http://localhost:3000. Tests: `npm ci && npm test`.

## The rubric, with data

| Criterion | Claim | Data | Check |
|---|---|---|---|
| **Voice is the main way in** | Every job is done by speaking; taps are the fallback | 17 voice actions (bill, missed sale, stock question, stock in, order book, credit, payments, expiry, low stock, sales, today's summary, navigation, help) over 39 intent types; a two-person chat that asks back instead of failing; hold Space on a desktop; talk over it to interrupt | `src/domain/actions.ts`, `src/domain/intents.ts`; the live demo |
| **Built for India** | Hindi, English and the mix, in Devanagari or Latin, as counters speak | Hindi number words (डेढ़ सौ, ढाई); strips and loose tablets; मंगवाना, उधार, गल्ला; English says "Credit", Hindi says उधार (`docs/glossary.md`); Sarvam's codemix speech model keeps English words English | `tests/mixed-language.test.ts`, `tests/bilingual.test.ts`, `tests/clear-replies.test.ts` |
| **Healthcare track fit** | Access to medicine at the neighbourhood chemist | "नहीं है" becomes a missed-sale record, a same-salt substitute and an order; expired stock is never sold; it never chooses a medicine for a symptom; in Customer mode the patient asks by voice | `src/domain/inventory.ts`; `tests/understanding-v2.test.ts` ("the AI can never pick a medicine for a symptom") |
| **Understands messy speech** | It hears what is meant, and asks when unsure | Malformed names, 792 sale lines with recognizer damage: 714 right, 76 asked, 2 not understood, **0 billed as a different medicine**. Blind red-team round 3, 179 lines by an agent that never read the parser: rules 154/179, **0 unsafe**; with the live AI about 169/179 | `npm run eval:names`, `npm run eval:redteam`, `npm run eval:ai`; every case in [docs/test-cases.md](docs/test-cases.md) |
| **Safe with medicine and money** | Understand generously, act conservatively | Money and stock change only after a "yes"; a near-miss name is offered, never assumed; look-alikes are asked; large quantities are read back; wiping stock or credit by voice is refused | the guardrail table below |
| **AI used carefully** | Rules on the device first, AI only as a backup, and the AI sees no shop data | The AI gets the line, one or two remembered names and the action list (about 600 tokens), never the medicine or customer lists; it answers in 0.5 to 0.9 s; its action must be on the list and every name must have been said | `brain/prompt.mjs`, `checkRoute` in `brain/server.mjs`, `checkRouted` in `src/voice/brain.ts` |
| **Natural to talk to** | Turn-taking like a person | A complete short turn ("हाँ", "नकद", "दूसरा", a screen, a question) ends after 0.7 s of quiet, anything that may go on after 1.4 s; the frequent lines' voice is ready before it is needed; a long first sentence starts sooner; talking over DawaDaar stops it and it listens; the sentence being spoken is highlighted | `tests/voice-pace.test.ts`, `tests/session.test.ts` ("talking over DawaDaar") |
| **Works end to end** | A full shop, not one flow | 9 screens (Home, Bill, Stock, Orders, Credit, Reports, Settings, Help, Customer mode); data on the device with Undo for every record; installs as an offline app; a demo shop with a week of data; asks your name and greets you by it | the live link; `src/ui/screens/` |
| **Engineering quality** | Tested, reviewed, documented | 1,010 tests in 63 files over about 7,500 lines of app code; each round of work has a spec and a plan in `docs/superpowers/` and an independent final review; every existing test whose expectation changed is logged with its reason in `docs/test-cases.md` | `npm test`; `git log` |
| **Easy to run** | No keys needed | `docker compose up` serves the app on port 3000 with the rules, every screen and the browser's own speech; the AI and Sarvam voice are optional, with keys only in the `brain` relay | `docker-compose.yml`, `.env.example` |

## Guardrails, where they live, and the test that proves each

| Guardrail | Code | Test |
|---|---|---|
| No change to money or stock without a "yes" (a missed-sale note or an order with a stated quantity saves at once, with Undo) | `confirm()` in `src/voice/conversation.ts` | `tests/guardrails.test.ts` |
| No medicine for a symptom | rules match names only (`src/domain/match.ts`); `saidInLine` in `conversation.ts` | `tests/understanding-v2.test.ts` |
| No shop data to the AI | `handleAsync` builds a `RouteReq` with no lists | `tests/understanding-v2.test.ts`, `tests/brain-path.test.ts` |
| A number from the AI is kept only if it was said | `numbersSaid` in `src/domain/intents.ts` | `tests/understanding-v2.test.ts` |
| Near-miss and look-alike names are asked, never assumed | `resolveMedicine`; `findMedicine` (`ambiguous`) | `tests/name-robustness.test.ts`, `tests/redteam.test.ts` |
| "मत देना" and "nahi chahiye" change nothing; questions are never read as sales | top of `interpretLine`, `creditQuestion`, `stockQ` in `intents.ts` | `tests/round3-fixes.test.ts` |
| Wiping stock or credit by voice is refused | `BULK_TARGETS` in `intents.ts` | `tests/voice-guide.test.ts` |
| Logs never hold what was said or any name | `log(...)` in `brain/server.mjs` | `tests/relay.test.ts` |

## Where to look

`src/domain/` (pure logic: rules, names, actions, stock), `src/voice/` (the conversation, the voice session, memory,
the AI client, speech), `src/ui/` (screens; `Assistant.tsx` is the chat), `brain/` (the relay for AI and speech),
`tests/` and `evals/`, `docs/` (specs and plans per round, the glossary, the test cases).

## External services

Groq (`gpt-oss-120b`, then `gpt-oss-20b`, `qwen3.8-27b`) for the AI step, with OpenRouter free models as its backup;
Sarvam AI (Saaras v4 speech to text, Bulbul v3 voice), with Groq Whisper as the speech fallback; the browser's Web
Speech API; Railway for hosting; the A-Z Medicine Dataset of India (Kaggle, CC BY-SA 4.0) for the 2.4 lakh-medicine
catalogue.

## Known limits

One shop on one device (no sync, GST invoice, Schedule H1 register or payments yet); Hindi and English only; speech
accuracy on real counter noise has not been measured at scale (tests use typed lines, and one live voice turn is run
after each deploy); talking over DawaDaar relies on the browser's echo cancellation, so on loud speakers a tap or Space
is the sure way to interrupt.
