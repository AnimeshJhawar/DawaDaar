# Voice brain, brand and voice-first home: design

> **Revision 29 Nov (founder):** Railway runs on the founder's other, free account, so nothing that needs GBs of memory can run there. The model is no longer self-hosted: a tiny relay on Railway forwards hard lines to a free hosted open-source model (Groq by default, OpenAI-compatible, key held only by the relay). The founder also asked what is unique; the answer adds a spoken day summary ("Dawadar speaks first"). Sections below are updated to match.

Date: 29 Nov 2026. Deadline: submission 30 Nov 2026, 11:59 pm IST.

## Why

Dawadar works, but it reads as "a generic POS with a mic". Judges for "India Runs on Voice" must see in seconds:
1. the problem (a busy counter cannot type; missed sales and udhaar go unwritten),
2. that voice is how it is solved, and that it understands messy, everyday Hindi/Hinglish speech,
3. the guardrails (nothing is saved without a read-back and a "yes").

The founder also wants it usable by his father, a pharmacy owner, and wants a real brand.

## Goals

- **Understanding beyond fixed phrases.** Free speech the rules cannot parse goes to a small open-source LLM running on Railway, which turns it into a plain command. The rules and guardrails still decide what happens.
- **Polite rejection.** A line that is not shop work (weather, jokes, nonsense) is turned down clearly, not met with "say it again".
- **Brand.** The logo mark from the founder's image. Wordmark by language: English shows "Dawadar", Hindi shows "दवादार".
- **Dark and light themes** with a switch. Default follows the phone.
- **Shop name** moved out of the header: bottom-left of the sidebar on desktop, a small line under the logo on mobile.
- **Voice is the hero of Home**, with the problem, the voice answer and the guardrails visible on the first screen.

## Non-goals

- No LLM for every line. The rules stay first: instant, offline, free.
- No paid API. The repo runs with `docker compose up` and no keys; the AI step only turns on when a free key is configured.
- No accounts or cloud sync in this round.

## Anti-goals (a failure even if it "works")

- The LLM acts directly, or invents a medicine, a quantity or a price.
- The demo breaks or stalls when Railway is slow or down.
- The panel says "I didn't catch that" to something it heard perfectly.
- Hindi logo spelling is wrong. The source image reads "दवदार"; the app's name is "दवादार".

## Approaches considered

1. **Rules first, LLM as backup (chosen by the founder).** Instant for the common lines; the LLM only sees what the rules could not parse.
2. LLM for every line. Rejected: seconds of wait per line on CPU, small open models are weak in Hindi, and everything fails if the server does.
3. No LLM, only more rules. Rejected: does not show the understanding the founder wants.

Within approach 1, two ways for the LLM to hand back its answer:
- **a. The LLM rewrites the line into a plain command sentence the rules already understand** (my call). Example: "भैया वो बुखार वाली डोलो की दो पत्ती दे दो" becomes "दो पत्ते डोलो 650". The rules then parse it and every existing check (look-alikes, stock, expiry, big quantities, read-back, "yes") applies unchanged. The LLM cannot cause any action the rules would not.
- b. The LLM returns structured intent JSON. Rejected: a second path for actions that would need every guardrail duplicated.

## Design

### The brain relay (`brain/`)
- A tiny Node HTTP server with no dependencies (`node:http`, global `fetch`), one endpoint: `POST /api/understand`, plus `GET /health`.
- Request: `{ text, lang, medicines: string[], customers: string[] }`. Only names, no prices or stock.
- It calls an OpenAI-compatible chat API with a fixed prompt, JSON output and temperature 0. Settings come from env: `LLM_BASE_URL` (default `https://api.groq.com/openai/v1`), `LLM_API_KEY` (no default), `LLM_MODEL` (default chosen by measurement). The same code works against a local Ollama (`http://ollama:11434/v1`) for anyone who wants it fully offline.
- Three outcomes: `{ "kind": "command", "text": "<plain command>" }`, `{ "kind": "not_shop" }`, `{ "kind": "unsure" }`.
- It validates the JSON shape, caps text (300 chars in, 120 out), times out after 8 s, and returns `{ "kind": "unsure" }` on any failure, including a missing key. A small per-IP rate limit (20 lines a minute) protects the free key.
- Model chosen by measurement: about 30 messy lines (Hindi, Hinglish, English, and not-shop lines) run through the real relay; pick the model that turns the most into the right command and never makes a command out of a not-shop line. Numbers go in the QC report.
- If no key exists by the deadline, the app ships with the relay off and Home/Help make no AI claims.

### Wiring
- Docker Compose: `web` (nginx) always starts, no keys. A `brain` service runs under the compose profile `brain` and reads `LLM_API_KEY` from `.env`.
- nginx proxies `/api/` to `BRAIN_URL` (default `http://brain:8080`) through Docker's resolver, so nginx still starts when the brain is absent; the app then gets an error and falls back.
- Hosted: the app stays on Netlify (free). Railway (free account) runs only the relay. Netlify `_redirects` proxies `/api/*` to the relay's Railway URL, so the browser never sees the key or a cross-origin call.

### In the app
- `handle(text)` stays synchronous. When it returns the "didn't understand" reply (an `unclear` intent with no pending question), the session calls the brain instead of answering right away:
  - status shows "thinking" ("समझ रहा हूँ…" / "Understanding…");
  - `command`: the panel asks "समझा: <command>। सही है?" / "Understood: <command>. Is that right?" with Yes/No buttons. Only on "yes" does the command run through `handle()`, which then applies all its own checks and read-backs. "No" says "ठीक है, दोबारा बोलिए" and listens. If the rules still cannot parse the command, it counts as a normal miss. (My call: an AI-rewritten line always gets a yes first, because a clean medicine match is otherwise billed without a question, and a wrong pick by the model must never land silently.)
  - `not_shop`: "यह दुकान का काम नहीं लगता। दवा, स्टॉक, ऑर्डर या उधार के बारे में बोलिए।" and keep listening.
  - `unsure`, timeout, offline, or no brain: today's miss reply, unchanged.
- The brain is asked at most once per line, never while a question is pending (answers to questions stay rule-only), and never when the shop has no medicines.
- Spoken lines, typed lines and Help "try it" taps all take the same path, so a judge without a mic still sees the AI. (My call.)
- Every rule miss with no pending question goes to the brain first. Only an `unsure` answer (or no brain) counts toward the miss counter, so the second-miss Help buttons still appear after two real misses. A `not_shop` answer resets the counter. (My call.)
- The session's `run` dependency becomes `Reply | Promise<Reply>`; the generation guard already covers a close during the wait.

### Brand and themes
- Source image: the founder's logo sheet, attached in chat on 29 Nov (copied into `docs/brand/source.webp`).
- Crop the mark (cross, figure and leaf) from the founder's image into transparent PNGs (light-background and dark-background variants), and remake the PWA icons and favicon from it.
- Wordmark is live text in the app's font (Mukta): "Dawadar" in English, "दवादार" in Hindi.
- Theme switch (sun/moon) next to the language switch. Choices: phone default, light, dark; saved in localStorage with try/catch. The existing color tokens gain a `data-theme` override.
- Shop name: sidebar bottom-left with a shop icon (desktop); small line under the logo (mobile).

### Spoken day summary ("Dawadar speaks first")
- A new intent `brief` ("आज का हिसाब", "हिसाब सुनाओ", "दिन कैसा रहा", "today's summary", "how was today"), and a large button on Home that runs it.
- The reply is built from the shop's own data, in this order, skipping empty parts: today's sales and bill count; medicines customers asked for that were not in stock (top 3 by count); batches expiring soon (the same 60-day window as the Home card: count, and the nearest one); the total udhaar due and the biggest name.
- If there are open orders or missed medicines, it ends with "ऑर्डर लिस्ट भेज दूँ?" / "Send the order list?" as a yes/no question; yes runs the existing order-list flow.

### Voice-first Home
- Top of Home: a large "बोलिए" / "Talk" hero button, a second button "आज का हिसाब सुनिए" / "Hear today's summary", and two example lines, above the stat cards.
- Under it, a three-part strip, one line each:
  - Problem: a busy counter cannot stop to type, so missed sales and udhaar go unwritten.
  - Voice: say it the way you speak; Dawadar bills, records what you could not sell, orders it, and tells you how the day went.
  - Guardrails: it reads everything back; nothing is saved without your "yes"; it refuses expired stock and checks big quantities.
- The Help page gets the same three parts at the top, plus a "what it understands" note (rules first, AI for the rest).

### Mobile
Already phone-first (checked at 375 px). Re-check every changed screen at 375 px and 1280 px, in both themes and both languages.

## Constraints

- Commits as the founder, no AI attribution. No em dashes anywhere.
- All existing 252 tests keep passing; new behaviour gets tests first.
- The demo must work with the brain off.

## Left to the builder

- Exact prompt wording and example lines for the model.
- Rotating example lines on Home.
- Icon sizes beyond those the PWA manifest already lists.
