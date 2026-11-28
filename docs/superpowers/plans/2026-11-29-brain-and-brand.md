# Brain, brand and voice-first Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Dawadar look and act voice-first: brand and themes, a spoken day summary, a voice hero on Home, and a free AI backup for lines the rules cannot parse.

**Architecture:** Rules stay first and synchronous (`handle`). A new async `handleAsync` asks a relay only when the rules miss with no question pending; the AI's rewrite must be confirmed by "yes" and then runs through `handle`. The relay is a no-dependency Node server that calls an OpenAI-compatible API (Groq by default) with a key it alone holds.

**Tech Stack:** React 19, TypeScript 6, Tailwind 4, Vitest 5, Node 22 (relay), nginx, Netlify, Railway.

**Spec:** `docs/superpowers/specs/2026-11-29-voice-brain-and-brand-design.md`

## Global Constraints

- No em dashes anywhere (code, copy, docs, commits).
- Commits as Animesh Jhawar (repo-local identity), no AI attribution lines.
- `docker compose up` works with no keys; the AI step turns on only when `LLM_API_KEY` is set.
- Every existing test (252) keeps passing; new behaviour gets a failing test first.
- Hindi wordmark is "दवादार", English is "Dawadar".
- Relay: 300 chars in, 120 out, 8 s timeout, 20 lines per minute per IP, `unsure` on any failure.

## Review Focus

1. Relay down or slow: the app must answer within about 9 s with today's miss reply (Task 4 test: `understand` never resolves).
2. Panel closed while the AI is thinking: nothing is spoken or shown afterwards (Task 4 session test).
3. The AI names a medicine the shop does not have: after "yes" the rules miss, nothing is billed (Task 4 test).
4. A question is pending: the AI is never called, answers stay rule-only (Task 4 test).
5. localStorage throws (private mode): the theme falls back to the phone's setting without crashing (Task 1 test).

---

### Task 1: Brand, themes, shop name

**Files:**
- Create: `scripts/brand.py` (one-off, PIL): crops the mark from `docs/brand/source.webp` into `public/brand/mark.png` (transparent, 512 px), and remakes `public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png` (mark on `#121411`, maskable with 20% padding).
- Create: `src/ui/theme.ts`, `tests/theme.test.ts`
- Modify: `src/styles.css` (tokens: light on `:root`, dark under `@media (prefers-color-scheme: dark) { :root:not([data-theme=light]) }` and `:root[data-theme=dark]`), `src/ui/App.tsx` (`Brand`, theme button beside `LangSwitch`, aside becomes `flex flex-col` with the shop name at the bottom), `index.html` (favicon).

**Interfaces:**
- Produces: `type ThemePref = 'system' | 'light' | 'dark'`; `resolveTheme(pref: ThemePref, systemDark: boolean): 'light' | 'dark'`; `loadThemePref(): ThemePref` (try/catch, key `dawadar-theme`); `saveThemePref(p: ThemePref): void`; `applyTheme(t: 'light' | 'dark'): void` (sets `document.documentElement.dataset.theme`).

- [ ] Test: `resolveTheme('system', true) === 'dark'`, `resolveTheme('light', true) === 'light'`, `resolveTheme('dark', false) === 'dark'`; with a `localStorage` whose `getItem` throws, `loadThemePref() === 'system'`.
- [ ] Run, see it fail; implement; run, see it pass.
- [ ] Brand: mark image (h-9) plus wordmark text, `lang === 'hi' ? 'दवादार' : 'Dawadar'`. Mobile header: shop name as a small line under the wordmark. Desktop: shop name with a `Store` icon at the bottom of the sidebar.
- [ ] Theme button: `Sun`/`Moon` icon, aria-label "थीम बदलें" / "Change theme", toggles light/dark from the resolved current theme and saves.
- [ ] `npx tsc --noEmit` clean; commit "Add the Dawadar mark, light and dark themes, and move the shop name".

### Task 2: Spoken day summary

**Files:**
- Modify: `src/domain/intents.ts` (intent `{ type: 'brief' }`, words), `src/voice/conversation.ts` (route `brief`), `src/ui/screens/Help.tsx` (one example line).
- Test: `tests/brief.test.ts`

**Interfaces:**
- Produces: intent `{ type: 'brief' }`.

- [ ] Tests:
  - `interpret` gives `{ type: 'brief' }` for "आज का हिसाब", "हिसाब सुनाओ", "दिन कैसा रहा", "today's summary", "how was today".
  - In a shop with one ₹60 bill today, a missed Crocin, an expiring batch and Sharma ji owing ₹450, the English reply contains "₹60", "Crocin", "expir", "₹450", and ends with "Send the order list?" with Yes/No buttons.
  - Saying "yes" then returns the order-list reply (has `share` or the "no open orders" text).
  - A shop with nothing today gets "No sales yet today." and no question.
- [ ] Run, see them fail; implement `brief()` in conversation.ts from `bills`, `mostMissed(todayDemand, meds, 3)`, `nearExpiry(batches)`, `balance()` per customer; confirm with `confirm(...)` whose yes runs `orderList()`.
- [ ] Run, see them pass; full suite green; commit "Add the spoken day summary".

### Task 3: Voice-first Home and Help

**Files:**
- Create: `src/ui/WhyStrip.tsx` (three cards: problem, voice, guardrails; copy from the spec).
- Modify: `src/ui/screens/Home.tsx` (hero at top: big "बोलिए"/"Talk" button calling `openAssistant()`, "आज का हिसाब सुनिए"/"Hear today's summary" button calling `tryLine('आज का हिसाब' | "today's summary")`, two example chips; then `WhyStrip`; demo banner shrinks to one line), `src/ui/screens/Help.tsx` (`WhyStrip` at top; a "what it understands" note).

- [ ] Build and check at 375 px and 1280 px, both languages, both themes, in the browser preview; screenshot.
- [ ] Commit "Make Home voice-first and show the problem, voice and guardrails".

### Task 4: AI backup in the app

**Files:**
- Create: `src/voice/brain.ts`, `tests/brain-path.test.ts`
- Modify: `src/voice/conversation.ts`, `src/voice/session.ts` (`run(text): Reply | Promise<Reply>`; `input(run: () => Reply | Promise<Reply>)`; re-check `alive(g)` after the await), `src/ui/ui.ts` (`say` uses `handleAsync`), `src/ui/voiceSession.ts`.

**Interfaces:**
- Produces: `type Understood = { kind: 'command'; text: string } | { kind: 'not_shop' } | { kind: 'unsure' }`; `type UnderstandReq = { text: string; lang: Lang; medicines: string[]; customers: string[] }`; `understand(req: UnderstandReq, opts?: { url?: string; timeoutMs?: number; fetchImpl?: typeof fetch }): Promise<Understood>` (default url `/api/understand`, timeout 9000, any error or bad shape gives `unsure`); `handleAsync(text: string, ask?: (r: UnderstandReq) => Promise<Understood>): Promise<Reply>`.

- [ ] Tests (conversation with a fake `ask`):
  - "मुझे वो बुखार वाली दवा दो" with `ask` returning command "दो पत्ते डोलो 650": reply asks "समझा: दो पत्ते डोलो 650। सही है?" with Yes/No; "हाँ" puts Dolo 650 x2 on the open bill.
  - "नहीं" to that question: nothing on the bill, reply has `again: true`.
  - command naming "Zyxor 10" (not in the shop): after "हाँ" the bill is empty and the reply is a miss.
  - `not_shop`: reply text contains "दुकान का काम नहीं" and `again: true`; the next real miss is a first miss (no Help buttons).
  - `unsure`: same reply as today's first miss.
  - pending question: `ask` is not called.
  - empty shop: `ask` is not called.
  - `understand` with a fetch that never resolves and `timeoutMs: 50` resolves to `{ kind: 'unsure' }`; with a 500 response, `unsure`; with `{kind:'command', text: 5}`, `unsure`.
  - session: `run` returning a promise that resolves after `close()` speaks nothing more (log has no speak after close).
- [ ] Run, see them fail; implement; run, see them pass; full suite green; commit "Ask the AI only when the rules miss, and confirm its reading first".

### Task 5: The relay and wiring

**Files:**
- Create: `brain/server.mjs` (exports `createHandler({ fetchImpl, env, now })`, starts a server when run directly on `PORT`, default 8080), `brain/prompt.mjs`, `brain/Dockerfile` (node:22-alpine, no npm install), `tests/relay.test.ts`, `tests/brain-eval.test.ts` (skipped unless `BRAIN_EVAL_URL` is set; 30 lines; prints accuracy and median latency).
- Modify: `docker-compose.yml` (`brain` service, `profiles: [brain]`, `env_file: .env` optional via `LLM_API_KEY: ${LLM_API_KEY:-}`), `nginx.conf.template` (`resolver 127.0.0.11 valid=10s ipv6=off;` from `${NGINX_RESOLVER}`, `location /api/ { set $brain ${BRAIN_URL}; proxy_pass $brain; }`), `Dockerfile` (ENV `BRAIN_URL=http://brain:8080`, `NGINX_RESOLVER=127.0.0.11`), `.env.example`, `public/_redirects` (`/api/*  <relay url>/api/:splat  200` above the SPA rule).

- [ ] Relay tests: no key gives `{kind:'unsure'}` without calling fetch; a model reply `{"kind":"command","text":"दो पत्ते डोलो 650"}` passes through; text over 120 chars gives `unsure`; input over 300 chars is rejected with 400; the 21st call in a minute from one IP gets 429; a fetch that throws gives `unsure`.
- [ ] Run, see them fail; implement; pass; commit "Add the AI relay".
- [ ] `docker compose up --build` from a clean clone: app on :3000, `/api/understand` returns an error, app still works.

### Task 6: Deploy, measure, document

- [ ] Railway (founder's free account): one project "dawadar", one service from `brain/`, variable `LLM_API_KEY`, generate a domain; `curl /health`.
- [ ] Run `tests/brain-eval.test.ts` against it for the candidate models; set `LLM_MODEL` to the winner; write the numbers in `docs/qc-report.md`.
- [ ] Netlify `_redirects` to the relay, build, deploy; spoken-path check in the browser with the stand-in recognizer.
- [ ] Update README, deck (how voice is understood, dependencies, uniqueness), demo script (one AI line, the day summary), release plan.
- [ ] Final whole-branch review (fresh reviewer), fix Critical/Important with tests, full suite, commit, push the branch. Merge into main only with the founder's OK.
