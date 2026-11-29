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
   detail missing) goes to the AI with a small prompt: the action list in one line each, the few medicines and
   customers that sound like the line (not the whole list), and the memory. The AI returns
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

## Left to the builder

- The exact wording of questions, within the examples above; how many example phrases per action (3 to 6).
- How "sounds like the line" picks medicines for the prompt (the existing fuzzy matcher, top 8).

## Verification

- Unit tests above, the full suite, and a replay of the founder's session lines with the real AI (Groq is free).
- One live voice turn after deploy (Sarvam credit is limited).
