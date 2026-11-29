# Understanding v2: one list of actions, a short memory, and questions back

Date: 29 Nov 2026. Approach picked by the founder in chat: a blend of "actions + memory + questions" and "AI on every
unclear line": rules first for clear and close-variant lines, everything else to a fast AI with a small prompt, and
never "I didn't understand" as a first answer. AI quota is not a constraint (free models). Deadline 30 Nov, 11:59 pm IST.

## Why (from the founder's session on 29 Nov, brain logs and a replay)

- "तुम और क्या क्या can do?": the rules did not match, and the AI (Groq gpt-oss-120b, not Nemotron; Nemotron is only
  the backup) called it "not shop work".
- "Order book में add करो", said right after asking about Zincovit: no medicine in the line, so "समझ नहीं आया". The
  app has no memory of what was just discussed and cannot ask a question back.
- The AI today only rewrites a line into one of the app's fixed sentences (or not shop / unsure), with the whole
  medicine list in every prompt: about 1,310 tokens a call. Every new phrasing needs another word list.
- Measured with a short action list (about 265 tokens): both Groq models answered "help.can" for the first line and
  "order.add Zincovit" for the second, in 0.5 to 1 s. "register में डाल दो इसको" is genuinely ambiguous (order book
  or bill) and should be asked, not guessed. The model also invented a quantity nobody said.

## Goals

1. **One list of actions** (`src/domain/actions.ts`): each action the app can do is declared once: id, one-line meaning,
   its details (medicine, customer, supplier, quantity, amount, screen, payment), which are required, whether it only
   shows or changes something, a few example phrases, and how it becomes today's `Intent`. The existing handlers in
   `conversation.ts` (`press`) do the work unchanged.
2. **A short memory** (`src/voice/memory.ts`): the last medicine, customer, supplier, screen and action, updated after
   every reply. "इसे / इसको / उसे / this / it / same / वही" means the last medicine (or customer when the action needs
   one), in the rules and for the AI.
3. **Rules first, then the AI.** The rules run as today. Anything they cannot settle (unclear, a guess, or a needed
   detail missing) goes to the AI with a small, fixed-size prompt: the action list in one line each and the memory's
   one or two names. **No medicine or customer list is sent at all** (founder, 29 Nov): the AI returns names as they
   were said, and the app checks them itself against its own data, instantly, in the browser: the shop's list (already
   in memory from IndexedDB) and then the 2.4 lakh-medicine catalogue (cached files). So the prompt stays the same size
   however big the shop gets, and latency stays flat. The AI returns
   `{action, details, sure}` or `{choices: [two or three actions]}` or `{action: "none"}`; it never rewrites the line.
4. **Questions back, not "समझ नहीं आया".** After rules or AI:
   - an action with a required detail missing asks for it, offering the memory as the first answer
     ("किस दवा को ऑर्डर बुक में डालूँ? ज़िंकोविट?" with buttons);
   - two or three likely actions ask which ("रजिस्टर से मतलब ऑर्डर बुक या बिल?" with buttons);
   - a detail that names nothing in the shop is said back with the closest names;
   - only a line with no action at all and nothing shop-like gets a short "दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?"
     with those as buttons. Clearly unrelated lines (weather, cricket) are still politely declined.
5. **Close variants caught without the AI.** Each action's example phrases (data in the action list, not code
   branches) also feed a light matcher in the rules, so "can do", "क्या क्या कर सकती हो", "features" and
   "order book / register / मंगवाने की लिस्ट" land on their action directly.
6. **Speed.** Prompt under about 400 tokens; Groq gpt-oss-120b with low reasoning first, gpt-oss-20b next, then the
   OpenRouter backups (unchanged); 8 s budget as today. Anything that only shows something runs at once; anything that
   saves is read back and confirmed (unchanged).

## Non-goals

- Changing what any action does once understood; new actions beyond today's (capabilities help becomes an action).
- Removing the rules (they stay the fast lane and the offline path).

## Anti-goals

- Anything saved without a yes; a quantity or amount nobody said; a medicine guessed from a symptom.
- A key or the shopper's words in a log (brain logs stay status and timing only).
- Slower answers for lines the rules already get right (they never wait for the AI).

## Approaches considered

1. Actions + memory + questions, rules first and a small-prompt AI for the rest (picked, blended with 2).
2. AI on every line with rules removed: simplest to extend, but every line waits and nothing works if the AI is down.
3. More phrases in the rules: the patchwork the founder ruled out.

## Design

- `src/domain/actions.ts`: `ACTIONS: Action[]` and `toIntent(id, details, ctx) -> Intent | {missing: detail}`.
  Example entry: `{ id: 'order.add', means: 'add a medicine to the order book', details: { medicine: 'required', qty: 'optional' }, changes: true, examples: ['order book में डाल दो', 'मंगवाना है', 'register में add करो'] }`.
- `src/voice/memory.ts`: `remember(intent)`, `recall()`, pronoun words; reset when the panel closes.
- `src/domain/intents.ts`: pronouns resolve through memory; the example matcher runs before "unclear".
- `brain/prompt.mjs` + `brain/server.mjs`: a new compact prompt and answer check for `{action, details, sure}` /
  `{choices}` / `{action: 'none'}`; the old rewrite mode is removed.
- `src/voice/conversation.ts`: `handleAsync` uses the action list and memory to turn rules or AI output into an
  intent, a detail question, or a which-one question; the "समझ नहीं आया" replies become the guided question in goal 4.
- Tests: the founder's three lines; pronoun lines after a medicine; a missing detail asks; an ambiguous term asks;
  every action's examples land on it; the existing red-team "must not act" lines still never act; the AI answer check
  rejects unknown actions and invented details.

## Settled after the builder check (my calls; the founder may override)

1. **What reaches the AI:** what reaches it today (rules say unclear), plus rules results that are missing a required
   detail (for example the order book with no medicine). Rules results that are guesses (`sure: false`) stay with the
   rules, which already ask "X, सही है?". A line the rules get right never waits.
2. **Exactly one yes per change:** each action in the list says whether its handler already asks (order, payment,
   udhaar) or saves straight away. An AI result for an action that saves straight away is read back once ("ज़िंकोविट
   ऑर्डर बुक में डालूँ?"); for one that already asks, that question is the yes. Never two.
3. **Scope of the AI:** single-detail actions (one medicine, one customer, one amount, one screen). Several medicines
   in one line, and stock-in with batch and expiry, stay with the rules.
4. **Checking the AI's answer:** it returns names as text; the app resolves them against the shop's own lists with the
   existing matchers, and the memory's medicine is always among the medicines in the prompt. A quantity or amount is
   kept only if a number was actually said in the line; otherwise it is missing and asked. An unknown action or a
   name that resolves to nothing is never acted on: it becomes a question with the closest names.
5. **Unsure answers:** `sure: false` becomes a yes/no question ("ज़िंकोविट ऑर्डर बुक में डालूँ?"); `choices` become
   buttons ("ऑर्डर बुक या बिल?").
6. **The example matcher:** exact phrase match after the same normalising (and the Devanagari-English word map), never
   fuzzy similarity; it runs only when the rules say unclear, and every red-team "must not act" line still acts on
   nothing (test).
7. **Memory:** updated only by what actually ran (confirmed changes, read-only answers, executed taps); not by a
   declined or cancelled one or an unconfirmed guess. "इसे" means the last medicine when the action needs a medicine,
   the last customer when it needs a customer. Cleared when the panel closes.
8. **Rollout:** brain accepts both the old rewrite request and the new one (a `mode` field) for one release; brain is
   deployed before the web app, then the old mode is removed.

## Part B: the UI pass (founder, 29 Nov)

- **A name on every icon.** Every icon button gets a visible short label (or, where space is tight, a text label shown
  beside it), plus an accessible name; no icon-only controls.
- **Stock screen:** the "30 पत्ते" chips and the green bars get a column label and a one-line legend ("हरा: ठीक, नारंगी:
  कम, लाल: खत्म; रेखा: दोबारा मंगाने का स्तर"); status chips spelled out; the row action icons (sell, stock in,
  order) get their names.
- **The chat looks like two people talking.** The assistant is named after the company (दवादार / DawaDaar) with its
  logo as the avatar on the left; the owner is "आप / You" on the right; live words appear inside the owner's bubble
  while speaking, with a small listening wave; the status line says "दवादार सुन रही है / बोल रही है"; "Talk" labels
  become "दवादार से बोलिए / Talk to DawaDaar".
- **Phone pass, screen by screen** (Home, Bill, Stock, Orders, Udhaar, Reports, Settings, Help) at 375 px: tap targets
  at least 44 px, no cut-off text, labels under icons, the panel and bar never covering content.

## Part C: rich messages in the chat (founder, 29 Nov)

- A reply can carry a **card** next to its short spoken line; the voice says the short line, the card shows the detail.
  Kinds, each one small component (a new kind is one more component, nothing else changes):
  - **bill:** a table (medicine, quantity, amount), the total, the payment chip; shown for the bill so far, the
    payment question and "बिल सेव हुआ";
  - **confirm:** what will change, in one or two lines, with हाँ / नहीं (orders, udhaar, stock in, new records);
  - **list:** low stock, expiring, order list, missed sales (name and quantity or date per row);
  - **stock:** one medicine (quantity, nearest expiry, status);
  - **udhaar:** one customer (balance, last entry).
- Built in the app, not with a chat library: the chat kits (assistant-ui, Vercel AI Elements) are made for streaming
  AI text and would add weight on slow phones. Patterns followed (Google conversation design, Voiceflow's voice vs chat
  guidance): keep spoken replies short and put detail on screen, confirm before changing anything, ask for missing
  details, show what was heard, recover with a question rather than an error.

## Part D: wording and consistency audit

- **Browser translation off:** the page is marked Hindi, so Chrome auto-translates it and "उधार" came out as "Loan" in
  one place and "Borrow" in another (the app's own text never says either). The app has its own language switch, so
  the page is marked `translate="no"` (and the Google `notranslate` meta).
- **One word per thing, one case style:** an audit of every visible string in both languages: the same term for the
  same thing everywhere (Udhaar, Order book, Stock in, Missed sale), sentence case for buttons and titles in English,
  no mixed scripts by accident, the assistant's name and pronouns consistent (दवादार, female voice). Output: a fixed
  glossary in `docs/glossary.md` and a test that flags a string using a non-glossary synonym.

## Left to the builder

- The exact wording of questions, within the examples above; how many example phrases per action (3 to 6).
- How "sounds like the line" picks medicines for the prompt (the existing fuzzy matcher, top 8).

## Verification

- Unit tests above, the full suite, and a replay of the founder's session lines with the real AI (Groq is free).
- One live voice turn after deploy (Sarvam credit is limited).
