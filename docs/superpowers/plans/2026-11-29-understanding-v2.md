# Understanding v2, rich chat, UI pass and wording audit: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline, one final review). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Understand rephrased and context-dependent lines without patchwork, answer in readable cards, and make every
screen self-explanatory and consistently worded.

**Architecture:** A short memory and an action list sit between the rules and the AI. The rules run first (pronouns
resolved from memory, close variants caught from each action's examples); the AI gets a fixed-size prompt and returns
`{action, details}`, which the app resolves against its own data and turns into today's `Intent`, so existing handlers
and confirmations do the work. Replies gain a typed `card`; the chat panel becomes a named two-person chat.

**Tech Stack:** React 19, TypeScript (strict), Tailwind 4, Vitest 5, Node (brain, no dependencies).

**Spec:** `docs/superpowers/specs/2026-11-29-understanding-v2-design.md`

## Global Constraints

- No em dashes. Commits as Animesh Jhawar, no AI attribution lines; pushes through the personal account only.
- Nothing saved without exactly one yes; no quantity or amount that was not said; no medicine from a symptom.
- No medicine or customer list is sent to the AI; names are checked locally. Brain logs status and timing only.
- Lines the rules already get right never wait for the AI. No new libraries.
- Brain accepts the old request and the new `mode: 'route'` one for this release; deploy brain before web.

## Review Focus

1. A pronoun with nothing in memory ("इसे order book में डाल दो" as the first line): ask which medicine, never guess.
2. The AI naming a medicine the shop does not have: say it back with the closest names; never act on it.
3. A red-team "must not act" line reaching the example matcher or the AI: still acts on nothing.
4. A card on a reply that is later spoken: the card never changes what is spoken (spoken text is the reply text).
5. A label added under every icon on a 375 px phone: no row overflows or wraps the bottom bar.

---

### Task 1: Memory, pronouns, examples and a guided fallback (no AI)

**Files:** Create `src/voice/memory.ts`, `src/domain/actions.ts` (the list with examples only, used by the matcher);
modify `src/voice/conversation.ts` (`handleAsync` substitutes pronouns, runs the matcher after an unclear rules result,
the unclear reply becomes the guided question), `src/domain/intents.ts` (pronoun words, `can do` phrasing via the
action examples). Test: `tests/understanding-v2.test.ts`.

**Produces:** `remember(intent: Intent): void`, `recall(): { medicine: Medicine | null; customer: string | null }`,
`forget(): void` (on panel close); `ACTIONS: Action[]` with `type Action = { id: string; means: string; needs: ('medicine' | 'customer' | 'qty' | 'amount' | 'screen' | 'payment')[]; optional: string[]; asks: boolean; examples: string[] }`;
`matchExample(text: string): string | null` (action id).

- [ ] Failing tests (no AI given): "तुम और क्या क्या can do?" answers the capabilities; after "Zincovit कितना है हमारे पास?",
  "इसको order book में डाल दो" starts the Zincovit order (asks how many); after the same, "Order book में add करो" asks
  "ज़िंकोविट ऑर्डर बुक में डालूँ?" with yes/no; "इसे order book में डाल दो" with nothing remembered asks which medicine;
  "blah blah" gets the guided question (`/किस बारे में/`) with buttons, never "समझ नहीं आया"; every red-team
  `no_action` line still changes nothing.
- [ ] Implement; update tests that pinned "समझ नहीं आया" on purpose; full suite; commit.

### Task 2: The AI routes, the app resolves

**Files:** Modify `brain/prompt.mjs` (add `ROUTE_SYSTEM` and `routeMessages({ text, lang, memory })`), `brain/server.mjs`
(`/api/understand` with `mode: 'route'` uses them and `checkRoute()`), `src/voice/brain.ts` (`route(req)`),
`src/domain/actions.ts` (`toIntent(id, details, ctx, said): Intent | { missing: 'medicine' | 'customer' } | null`),
`src/voice/conversation.ts` (use `route` in `handleAsync` after the catalogue, one-yes policy from `Action.asks`).
Test: `tests/understanding-v2.test.ts`, `tests/relay.test.ts` additions.

**Produces:** `type Routed = { kind: 'action'; action: string; details: Record<string, string | number>; sure: boolean } | { kind: 'choices'; actions: string[] } | { kind: 'none' } | { kind: 'not_shop' }`.

- [ ] Failing tests: `checkRoute` drops unknown actions and non-string names; the route prompt with memory is under
  1,600 characters; with a fake `route` returning `order.add {medicine:'Zincovit'}` the app asks one yes and adds
  Zincovit on yes; a returned `qty: 1` with no number in the line is dropped (asked instead); `bill.add {medicine:'Xyzzy'}`
  says it is not in the list with close names and saves nothing; `choices ['order.add','bill.add']` gives two buttons;
  `udhaar.give` (whose handler asks) asks exactly once; the request body carries no `medicines` or `customers`.
- [ ] Implement; full suite; commit.

### Task 3: Cards in replies

**Files:** Modify `src/voice/conversation.ts` (`Reply.card?: Card`; attach on bill replies, payment question, bill saved,
low stock, expiry, order list, stock answer, udhaar answer), create `src/ui/cards.tsx` (`BillCard`, `ListCard`,
`StockCard`, `UdhaarCard`, `ConfirmCard`). Test: `tests/cards.test.ts`.

**Produces:** `type Card = { kind: 'bill'; rows: { name: string; qty: string; amount: number }[]; total: number; payment?: 'cash' | 'upi' | 'udhaar' } | { kind: 'list'; title: string; rows: { name: string; detail: string }[] } | { kind: 'stock'; name: string; qty: string; expiry: string | null; status: 'ok' | 'low' | 'out' } | { kind: 'udhaar'; name: string; balance: number }`.

- [ ] Failing tests: "दो पत्ते डोलो, एक क्रोसिन एडवांस" then "दूसरा वाला" gives a bill card whose rows and total match the
  open bill; the save reply carries the payment; "कौन सी दवा कम है" carries a list card of the low items; spoken text is
  unchanged by the card.
- [ ] Implement cards (a table for bills); render under the app's bubble; full suite; commit.

### Task 4: A named two-person chat, labels on every icon, Stock explained, phone pass

**Files:** `src/ui/Assistant.tsx`, `src/ui/App.tsx`, `src/ui/screens/Stock.tsx`, the other screens as the pass finds,
`src/i18n/strings.ts`. Test: `tests/labels.test.ts` (static: every lucide icon inside a `<button>` has visible text or
an aria-label), browser checks.

- [ ] Chat: assistant दवादार / DawaDaar with the logo avatar on the left, "आप / You" on the right, live words in the
  owner's bubble with a small wave while listening, status "दवादार सुन रही है / बोल रही है / सोच रही है"; Talk labels
  become "दवादार से बोलिए / Talk to DawaDaar" where space allows.
- [ ] Stock: column titles and a legend for the bar and chips; row action icons named. Every icon button app-wide gets
  visible text or a tooltip plus aria-label (test).
- [ ] Phone pass at 375 px: Home, Bill, Stock, Orders, Udhaar, Reports, Settings, Help; tap targets at least 44 px; no
  overflow; screenshots; commit.

### Task 5: Wording audit and no browser translation

**Files:** `index.html` (`translate="no"`, `<meta name="google" content="notranslate">`), `docs/glossary.md`,
`src/i18n/strings.ts` and screen copy, `tests/glossary.test.ts`.

- [ ] Failing test: `index.html` has `translate="no"`; no visible English string uses a non-glossary synonym
  (`Loan`, `Borrow`, `Credit` for Udhaar; `Purchase order` for Order book) or Title Case on buttons beyond proper names.
- [ ] Glossary and fixes; full suite; commit.

### Task 6: Ship

- [ ] Full suite and `tsc`; one fresh final review; fix Critical and Important with a failing test each; deploy brain,
  then web; replay the founder's lines live (Groq only); one live voice turn; push; ask before merging.
