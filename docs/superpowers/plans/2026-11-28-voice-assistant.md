# Voice Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the push-to-talk voice bar with a tap-once, turn-taking voice assistant.

**Architecture:** `src/voice/session.ts` is a pure turn-taking loop with injected speech, listen, run and wait functions. `src/ui/assistant.ts` wires it to the real browser speech, the conversation manager and the UI store. `src/ui/Assistant.tsx` draws the floating button and the panel.

**Tech Stack:** React 19, TypeScript, Vitest, Web Speech API.

**Spec:** `docs/superpowers/specs/2026-11-28-voice-assistant-design.md`

## Global Constraints

- No em dashes anywhere. Commits as the repo-local author, no AI attribution lines.
- Hindi and English copy for every new string.
- Every existing tap path keeps working.

## Review Focus

1. A reply spoken while the mic is open: listen must start only after speak resolves (tested in Task 2).
2. Speech synthesis that never fires `onend` (a Chrome bug): speakAsync must resolve by a timeout (tested in Task 1).
3. A tap while listening: the in-flight listen result must be ignored, not run as a second turn (tested in Task 2).
4. Closing mid-question: the pending conversation question is dropped so a later line is not read as its answer (tested in Task 2).
5. Mic denied or no recognition: the panel falls back to typing and never loops on listen (tested in Task 2).

---

### Task 1: Speech helpers

**Files:** Modify `src/voice/speech.ts`; Test `tests/speech.test.ts`

**Interfaces produced:**
- `listenOnce(lang: Lang, onInterim: (t: string) => void): { done: Promise<ListenResult>; stop(): void }`: `continuous = false`, so it ends itself on silence; unsupported resolves `{ text: '', error: 'unsupported' }`.
- `speakAsync(text: string, lang: Lang): Promise<void>`: resolves on utterance end or error, at once when there is no voice, and in any case after `min(15000, 2000 + 90 * text.length)` ms.
- `beep(): void`: 120 ms tone through Web Audio; no-op without it.

- [ ] Tests: `listenOnce` unsupported resolves `{ text: '', error: 'unsupported' }`; `speakAsync` with no speechSynthesis resolves.
- [ ] Implement, run `npm test`, expect pass.

### Task 2: Session loop

**Files:** Create `src/voice/session.ts`; Test `tests/session.test.ts`

**Interfaces produced:**
- `type SessionStatus = 'closed' | 'speaking' | 'listening' | 'thinking' | 'typing' | 'done'`
- `type SessionDeps = { speak(text: string): Promise<void>; stopSpeaking(): void; listen(onInterim: (t: string) => void): { done: Promise<ListenResult>; stop(): void }; canListen(): boolean; run(text: string): Reply; expectsMore(r: Reply): boolean; greeting(): string; lang(): Lang; onStatus(s: SessionStatus): void; onTurn(who: 'me' | 'app', text: string): void; onInterim(t: string): void; onNotice(n: 'micDenied' | 'noNet' | 'noMic' | null): void; cancel(): void; wait(ms: number): Promise<void> }`
- `createSession(deps: SessionDeps): { open(): void; close(): void; input(run: () => Reply): Promise<void>; typing(): void; status(): SessionStatus }`
- `isStop(text: string): boolean`: true for a short line (3 words or fewer) that is a stop phrase: रुको, बस, बंद करो, बंद, बस करो, कुछ नहीं, ruko, bas, band karo, stop, close, that's all, nothing.
- Conversation `Reply` gains `again?: boolean`, set on replies that ask the person to say it again; `expectsMore(r) = getPending() !== null || r.buttons.length > 0 || r.again === true`.

Tests (fake speech records the order of speak and listen calls; real store and conversation for `run`):
- [ ] opens with the greeting, then listens (speak before listen, never overlapping)
- [ ] bills by voice across turns and closes when done: "दो पत्ते डोलो" → "नकद" → "हाँ" saves the bill, then status `done` and then `closed`
- [ ] stays in `done` (not closed) when the last reply has a share link, and closes only on close()
- [ ] a nav line ("रिपोर्ट दिखाओ") navigates and closes
- [ ] silence once re-prompts, twice closes
- [ ] "रुको" closes and drops the pending question
- [ ] close() mid-listen stops listening and speaking and cancels the pending question
- [ ] input() while listening ignores the in-flight listen result and runs the tap as the turn
- [ ] mic denied switches to `typing` with notice `micDenied` and stops listening
- [ ] no recognition opens straight into `typing`; typed lines run and stay in `typing`
- [ ] closes after 12 turns
- [ ] `isStop` true for "रुको", "बस", "stop", false for "बस स्टॉप वाली दवा दो पत्ते"

### Task 3: Assistant UI

**Files:** Create `src/ui/assistant.ts`, `src/ui/Assistant.tsx`; modify `src/ui/ui.ts` (add `showReply`, `turns`, `status`, `interim`; `say`/`tap` route through the session while it is open), `src/ui/App.tsx` (remove the right column and VoiceBar, mount Assistant), `src/i18n/strings.ts`; delete `src/ui/VoiceBar.tsx`.

- [ ] Browser check at 375 px and 1280 px: open, greeting, typed-hook turns through a bill, answer buttons, share link, close, notices; no console errors.
- [ ] Commit `Add the tap-once voice assistant`.

### Task 4: Ship

- [ ] README "Things to say" intro updated for tap-once. Full suite, final review subagent, fixes, push, Netlify deploy, https check.
