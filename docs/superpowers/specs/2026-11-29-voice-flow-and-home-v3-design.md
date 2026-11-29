# Voice flow, Space-bar talk, conversational speech and Home v3

Date: 29 Nov 2026. Talked through with the founder in chat; approaches picked by him. Deadline 30 Nov 2026, 11:59 pm IST.
The understanding rebuild (fewer hard-coded word lists) is a separate project, done after submission.

## Why

- The founder's spoken day summary sounds like a report read aloud: "माँगी गईं पर नहीं थीं: जिंकोविट (1 बार), क्रोसिन 650
  (1 बार)। जल्दी एक्सपायर: 5 बैच, सबसे पहले डोलो 650 (12/2026)।" No pauses, brackets and dates spoken as written.
  He wants it to talk like a person: short sentences, pauses, a question at the end.
- On a PC he wants voice on the keyboard: hold Space to talk, double-press to keep it on.
- When voice opens a screen, the screen should answer and the panel should get out of the way.
- He designed Home v3 in Claude Design ("DawaDaar Home v3", frames 3a to 3d): white-first, orange only for voice,
  voice visible everywhere but not a banner. The current Home (big green hero, six cards, the three "why" cards) is
  what that design replaces.

## Goals

1. **Conversational speech (approach 1, picked by the founder).** One speaking layer turns any reply into how a person
   says it, and reply wording is rewritten as short natural sentences. Spoken sentence by sentence with a short pause
   between them. Numbers and names stay exact; no AI rewrites what is said.
2. **Voice sessions.** A tap or Space opens a session; it stays open while there is work and listens again after each
   reply (as today); silence, "बस/रुको", Esc or ✕ ends it. Never always-listening.
3. **Space bar (desktop).** Hold Space: talk while held, the turn ends the moment it is released (no waiting for
   quiet). Double-press Space: hands-free session; a single Space press while it is open ends it. Space never does
   this while the focus is in a text field.
4. **The screen answers.** When a reply opens a screen, the panel shrinks to a slim bar (status, the last line said,
   the mic) so the screen is visible; tapping the bar opens it again.
5. **Home v3, built as designed**, phone and desktop, light (default) and dark, in the app's existing tokens.

## Non-goals

- The understanding rebuild; new commands; wake words or always-on listening; talking over the app while it speaks.
- New colours or fonts beyond the design; changes to screens other than Home and the shared shell (menus, header).

## Anti-goals

- A spoken number, amount or name differs from what is shown or stored.
- Space typed into the search box or a form starts listening, or pressing Space on a focused button both clicks it and
  starts talking.
- The panel hides a question that is waiting for an answer.
- The page gets heavier to load on a slow phone (no new fonts, images or libraries).

## Approaches considered (conversational speech)

1. **A speaking layer plus rewritten replies, with pauses (picked).** Exact, no added delay or cost, fixes every reply.
2. AI rephrasing of every reply: most natural, but about 1 s and quota per reply, and it can change a number.
3. Hand-tuning each reply separately: the patchwork the founder asked to avoid.

## Design

### 1. Speaking layer (`src/voice/spoken.ts`, pure, tested)

- `spoken(text, lang)`: month dates "12/2026" become "दिसंबर 2026" / "December 2026"; a bracketed part becomes a
  comma clause; quotes are dropped and ₹ is said as रुपये / rupees (moved here from `speech.ts`'s `forSpeech`);
  "x2" / "×2" become "दो" / "two". Used by both voices (Sarvam through `cloud.ts`, the browser through `speech.ts`).
- `list(items, lang)`: "A, B और C" / "A, B and C". Reply builders use it instead of joining with commas.
- Pauses: a reply is spoken one sentence at a time with about 350 ms between sentences, for both voices
  (`cloud.ts` stops merging sentences into 500-character pieces; one request per sentence, the next fetched while
  one plays, as now).
- Rewritten replies, in the same voice in Hindi and English: the day summary (example below), low stock, expiry,
  the order list, missed-sale and udhaar answers. Display text is the same text (no separate "spoken" copy), so what is
  shown is what is said. Every rewritten reply keeps every number and name of the old one (a test per reply); tests that
  pin the old wording are updated on purpose, not kept.
  - Summary: "आज 11 बिल बने, कुल ₹3,184 की सेल हुई। दो दवाएं ग्राहकों ने माँगीं जो हमारे पास नहीं थीं: जिंकोविट और
    क्रोसिन 650। डोलो 650 का एक बैच दिसंबर में एक्सपायर होगा। उधार में ₹2,345 बाकी है, सबसे ज़्यादा रमेश वर्मा
    जी का। ऑर्डर लिस्ट सप्लायर को भेज दूँ?"

### 2. Sessions and the Space bar (`src/ui/spaceTalk.ts`, `src/voice/session.ts`)

- Session gains `open({ greet: false })` (start listening at once) and a push-to-talk turn whose end is the key release,
  not the quiet timer (`stop()` on release; the existing `talk()` already ends a listen and uses what was said).
- Key handling: ignore Space when `event.target` is an input, textarea, select or contenteditable; otherwise
  preventDefault (so a focused button is not clicked). Hold = keydown held past 250 ms; double-press = two releases
  within 400 ms. Esc closes the session. The "Space" hint shows on the Talk button in the desktop menu, which only
  exists at the desktop (lg) layout.
- Exact behaviour (builder check, settled):
  - Hold while closed: open with no greeting and listen at once; release ends the turn and uses what was said.
  - Hold while the app is speaking: stop the speech and listen; while thinking: wait, then listen.
  - Hold while a hands-free session is open: the same as above, within that session.
  - Double-press while closed: open hands-free with no greeting (a beep, then listening). The first short press is
    not acted on until 400 ms pass without a second one, so nothing starts and stops in between.
  - A single short press while a session is open: close it. A single short press while closed: nothing (a stray tap of
    the space bar must not start the microphone).
  - Tapping the Talk button or the phone mic keeps today's behaviour, including the greeting.

### 3. Panel that steps aside (`src/ui/Assistant.tsx`, `src/ui/ui.ts`)

- UI state gains `compact`: true when the latest reply opened a screen and is not waiting for an answer; false on the
  next turn, a tap on the bar, or any reply with buttons or a pending question.
- Compact bar: one line (status dot, the last thing said, the mic button), bottom-centre on phone above the tab bar,
  bottom-right on desktop.
- After a saved change (a reply that added an undoable activity), the panel, full or compact, shows "Saved" with Undo
  (the existing undo of that activity) until the next turn starts.
- A reply that arrives while compact and has buttons or a pending question opens the panel by itself.

### 4. Home v3 (`src/ui/screens/Home.tsx`, `src/ui/App.tsx`)

From the design (3a desktop light, 3b desktop dark, 3c phone light, 3d phone dark). Frames captured from Claude Design
are in `docs/design/home-v3/` (3a, 3b, and 3c with 3d side by side); build to them.
- **Desktop shell:** left menu with an orange "Talk" button (Space hint) on top, then Home, Bill, Stock (red count of
  low and out), Orders, Udhaar, Insights; Help at the bottom. Header: greeting with the owner's name and date, a search
  box, Hindi/English switch, theme, avatar.
- **Phone shell:** bottom bar Home, Bill, a raised orange mic in the middle, Stock, Udhaar. More (Settings) and Help
  move into the avatar menu in the header.
- **Home body:** a slim "Tap and talk" strip (mic, one line, three example phrases to tap, "Hear summary"); a row of
  today's sales (vs yesterday), bills ("N by voice"), udhaar due (customers), missed sales, and "New bill"; "Needs
  attention" (low stock: Reorder, expiring: Review, missed sales: Add to order, open orders: Track); "Recent activity"
  (bills with a mic mark when made by voice, payment chip, amount). Phone shows the top three attention items with
  "See all".
- Removed from Home: the green hero, the six stat cards, the three "why" cards (WhyStrip), the demo banner moves to
  Help.
- Colour: white surfaces and soft grey borders; green only for the New bill button, the selected menu item and good
  numbers; orange only for voice; red, amber and blue only as small badges.
- **Bills made by voice:** `Bill` gains an optional `byVoice` flag: true when the bill is saved while a voice session is
  open (spoken, typed into the panel or tapped in it, since the conversation drove it). `voiceSession.ts` tells the
  conversation when a session opens and closes; `finishBill` reads it. Older bills have no flag and count as not voice.
- **Data for the numbers:** the owner's name is `OWNER.name` (`src/data/profile.ts`); "vs yesterday" compares today's
  sales with yesterday's bills in the store (the demo shop has a week of them) and is hidden when yesterday had none;
  "N by voice" counts today's bills with `byVoice`; udhaar due and customers come from the ledger; missed sales from
  today's demand. Empty values show 0 or "No bills yet", never a blank.
- **Attention actions are navigation only, no new commands:** Low stock "Reorder" opens Stock filtered to low and out;
  Expiring "Review" opens Stock filtered to expiring; Missed sales "Add to order" opens Orders (its suggestions list);
  Open orders "Track" opens Orders.

## Left to the builder

- Exact spacing, sizes and icon choices within the design; the search box's behaviour is the builder's call (proposed:
  Enter runs the text as a typed command through the same conversation, "/" focuses it).
- Pause length within 250 to 450 ms if 350 sounds wrong.

## Verification

- Unit tests: `spoken()` and `list()`; the rewritten summary keeps every number and name; Space handling (hold,
  release, double-press, ignored in inputs) with a fake session; compact state rules; `byVoice` set only by voice.
- Browser check on the local build at phone and desktop widths, light and dark, against the design screenshots.
- One live voice turn after deploy (Sarvam credit is limited).
