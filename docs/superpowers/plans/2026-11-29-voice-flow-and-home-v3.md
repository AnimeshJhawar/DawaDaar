# Voice flow, Space-bar talk, conversational speech and Home v3: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline, one final review). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Speech that sounds like a person, voice on the space bar, a panel that steps aside, and the Home v3 design.

**Architecture:** A pure speaking layer formats every reply for the ear; both voices speak sentence by sentence with
pauses. Session gains a no-greeting open and a hold/release turn; a small key handler maps Space to them. UI state gains
a compact flag and the last saved activity. Home and the shell are rebuilt to the frames in `docs/design/home-v3/`.

**Tech Stack:** React 19, TypeScript (strict), Tailwind 4, Vitest 5 with fake-indexeddb, lucide-react icons.

**Spec:** `docs/superpowers/specs/2026-11-29-voice-flow-and-home-v3-design.md`

## Global Constraints

- No em dashes anywhere. Commits as Animesh Jhawar, no AI attribution lines; push through the personal account only.
- A spoken number, amount or name never differs from what is shown or stored.
- No new fonts, images or libraries. Light theme is the default; dark must keep working.
- Space never starts listening while focus is in an input, textarea, select or contenteditable.
- Sarvam credit is limited: one live voice turn after deploy, no more.

## Review Focus

1. Space on a focused button or link: it must not also click it (preventDefault outside text fields).
2. A hold released in under 250 ms: treated as a short press (closes an open session, nothing when closed), never a half-started turn.
3. A reply with buttons or a pending question arriving while the panel is compact: the panel must open fully.
4. `spoken()` changing digits that are not dates ("1/2 पत्ता", "₹3,184", "Dolo 650"): only `MM/YYYY` becomes a month.
5. Phone layout: the raised mic and the compact bar must not cover the last row of content or each other (safe area).

---

### Task 1: Speaking layer, pauses and rewritten replies

**Files:** Create `src/voice/spoken.ts`; modify `src/voice/speech.ts` (use `spoken`, pause between sentences),
`src/voice/cloud.ts` (`chunks` per sentence, pause between pieces), `src/voice/conversation.ts` (`brief`, the
`ask.stockAll` low reply, `ask.expiry`, `orderList`, udhaar answers use `list()` and short sentences). Test:
`tests/spoken.test.ts`; update tests that pin the old wording on purpose.

**Produces:** `spoken(text: string, lang: Lang): string`, `list(items: string[], lang: Lang): string`,
`export const PAUSE_MS = 350` (in `spoken.ts`).

- [ ] Failing tests: `spoken('डोलो 650 (12/2026)', 'hi')` is `'डोलो 650, दिसंबर 2026'`; `spoken('Dolo (12/2026)', 'en')`
  is `'Dolo, December 2026'`; `spoken('कुल ₹3,184। "Dolo 650"', 'hi')` is `'कुल रुपये 3,184। Dolo 650'`; `spoken('1/2 पत्ता', 'hi')`
  is unchanged; `list(['A','B','C'],'hi')` is `'A, B और C'`, `list(['A'],'en')` is `'A'`, `list(['A','B'],'en')` is `'A and B'`.
- [ ] Failing test: the demo shop's summary (`conv.handle('आज का हिसाब')`) contains no `(`, no `/20`, ends with `?`, and every
  number in the old summary for the same state (sales, bill count, udhaar total) appears in the new text; same for
  English. Low stock, expiry and order list replies: no brackets, and every medicine name the screen shows is said.
- [ ] Failing test: `cloud.chunks('पहला। दूसरा।')` is `['पहला।', 'दूसरा।']`; a fake player sees a gap of `PAUSE_MS` between
  pieces (fake timers); `speakAsync` waits `PAUSE_MS` between sentences.
- [ ] Implement; `forSpeech` in `speech.ts` becomes a call to `spoken` (one place); run `npx vitest run tests/spoken.test.ts`
  then the full suite; commit.

### Task 2: Session open without greeting, hold and release, and the Space key

**Files:** Modify `src/voice/session.ts`; create `src/ui/spaceTalk.ts`; wire it in `src/ui/voiceSession.ts` (or `App.tsx`
on mount). Test: `tests/space-talk.test.ts`, additions to `tests/session.test.ts`.

**Produces:** session `open(opts?: { greet?: boolean })` (default `true`), `hold()` (closed: open with no greeting and
listen; speaking: stop speech and listen; listening: nothing), `release()` (listening: `mic.stop()` so the turn uses what
was said). `createSpaceTalk(s: { status(): SessionStatus; open(o: { greet: boolean }): void; hold(): void; release(): void; close(): void }, opts?: { holdMs?: number; doubleMs?: number })`
returns `{ keydown(e: KeyboardEvent): void; keyup(e: KeyboardEvent): void }` with `holdMs = 250`, `doubleMs = 400`.

- [ ] Failing session tests: `open({ greet: false })` logs `listen` first with no `speak:`; `hold()` while speaking logs
  `stopSpeaking` then `listen`; `release()` while listening logs `stop`.
- [ ] Failing key tests (fake timers, plain objects for events with `key: ' '`, `target`, `repeat`, `preventDefault` spy):
  held 300 ms then released calls `hold` once then `release` once; two short presses within 400 ms call
  `open({ greet: false })` once and nothing else; one short press while open calls `close` after 400 ms; one short press
  while closed calls nothing; a target of `<input>` / `<textarea>` / contenteditable calls nothing and does not
  `preventDefault`; on a `<button>` target it does `preventDefault`; auto-repeat keydowns (`repeat: true`) are ignored;
  Escape calls `close` when open.
- [ ] Implement; full suite; commit.

### Task 3: Panel that steps aside, and "Saved" with Undo

**Files:** Modify `src/ui/ui.ts`, `src/ui/Assistant.tsx`. Test: `tests/panel.test.ts`.

**Produces:** in `ui.ts`, `export function compactAfter(r: Reply, pending: boolean): boolean` (true when `r.nav` is set,
`r.buttons` is empty, no share link and `!pending`); UI state fields `compact: boolean` and `saved: string | null`
(the id of the activity added by the last reply). `showReply` sets both; a new turn (`addTurn` with `who: 'me'`) clears
`saved` and `compact`; `expand()` clears `compact`.

- [ ] Failing tests: `compactAfter` for nav with no buttons is true; with buttons, a share link, or pending is false. After
  `showReply` of a reply that added an activity, `getUI().saved` is that activity's id; the next `addTurn({ who: 'me' })`
  clears it.
- [ ] Implement the compact bar (status dot, last app line, mic; tap expands) and the "Saved · Undo" chip (calls the
  existing `undo(id)`); browser check at 375 px and 1280 px that the bar sits above the tab bar and never covers a
  question; commit.

### Task 4: Bills made by voice

**Files:** Modify `src/domain/types.ts` (`Bill.byVoice?: boolean`), `src/store/store.ts` (`finishBill(payment,
customerId, byVoice = false)`), `src/voice/conversation.ts` (`setVoiceSession(open: boolean)`, read at line 708),
`src/ui/voiceSession.ts` (call it from `onStatus`: open when status leaves `closed`, closed on `closed`). Test:
additions to `tests/customer-visit.test.ts`.

- [ ] Failing tests: with `setVoiceSession(true)`, "दो पत्ते डोलो", "नकद", "हाँ" saves a bill with `byVoice: true`; with
  `false`, `byVoice` is false; an old bill without the field counts as not voice.
- [ ] Implement; full suite; commit.

### Task 5: Home v3 and the shell

**Files:** Modify `src/ui/App.tsx` (desktop menu with the orange Talk button and a `Space` hint at `lg`, Stock count
badge of low + out, Help at the bottom; header with greeting `OWNER.name` and date, search box, language switch, theme,
avatar menu holding Settings and Help; phone bottom bar Home, Bill, raised mic, Stock, Udhaar),
`src/ui/screens/Home.tsx` (rebuilt), `src/ui/screens/Help.tsx` (the demo banner moves here), `src/ui/ui.ts`
(`setScreen(screen, filter?: 'low' | 'out' | 'expiring')` and a `stockFilter` field), `src/ui/screens/Stock.tsx` (start
from `stockFilter`), `src/i18n/strings.ts`. Create `src/domain/today.ts`. Delete `src/ui/WhyStrip.tsx`. Test:
`tests/today.test.ts`.

**Produces:** `todayNumbers(s: AppState, now?: Date): { sales: number; bills: number; byVoice: number; vsYesterday: number | null; udhaarDue: number; udhaarCustomers: number; missed: number }`
(`vsYesterday` is the percent change, `null` when yesterday had no bills).

- [ ] Failing tests for `todayNumbers` on the demo shop and on an empty shop (all zero, `vsYesterday` null).
- [ ] Build Home to the frames: "Tap and talk" strip (mic, one line, three example phrases via `tryLine`, "Hear summary");
  numbers row with "New bill"; "Needs attention" (Low stock: Reorder opens Stock with `low`; Expiring: Review opens
  Stock with `expiring`; Missed sales: Add to order and Open orders: Track open Orders); "Recent activity" (bills,
  a mic mark when `byVoice`, payment chip, amount). Phone shows three attention rows and "See all". Search box: Enter runs
  the text through `say()`, "/" focuses it.
- [ ] Browser check light and dark at 375 px and 1280 px against `docs/design/home-v3/`; every button keeps the pointer
  cursor; full suite; commit.

### Task 6: Ship

- [ ] Full suite and `tsc`; one fresh final review of the branch (most capable model); fix Critical and Important with a
  failing test each; deploy brain and web to Railway; one live voice turn; push the branch; ask before merging.
