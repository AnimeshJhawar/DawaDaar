# DawaDaar QC report

## Round 2: 29 Nov 2026 (branch `feat/brain-brand`)

**What was added:** brand and light/dark themes, a voice-first Home, the spoken day summary ("आज का हिसाब"), and the AI backup for lines the rules miss (off until a key is set on the relay).

**Automated:** 557 Vitest tests pass (`npm test`), TypeScript strict and clean. They include:
- **Red-team corpora:** 290 realistic counter lines written blind by a separate agent that never read the parser, each with the expected outcome (`tests/corpus/`).
- **Safety fuzz:** 2,000 random counter-like lines. Money and stock never change without a "yes", nothing throws, and the bill only ever holds the shop's own medicines (`tests/fuzz.test.ts`).

| Red-team set | Before fixes | After fixes | Lines that must not act but did |
|---|---|---|---|
| Round 1 (165 lines, used to fix the parser) | 112 (68%) | 163 (99%) | 11, now 0 |
| Round 2 (125 lines, written later and measured before any change) | 106 (85%) | 124 (99%) | 2, now 0 |

The honest generalisation number is the 85% first pass on round 2. The rest are now regression tests.

**Bugs found and fixed this round** (each with a test that failed first):
1. **A strength merged with the quantity.** "Telma 40 two strips" billed 42 strips; "टेल्मा 80 एक पत्ता" billed Telma 40 x 81.
2. **"दो" after a verb.** In "डाल दो" it means "give", not 2: "शर्मा जी के खाते में डाल दो" wrote ₹2 of credit.
3. **A customer's name read as a supplier.** "शर्मा" fuzzy-matched "Pharma", so "शर्मा जी को दो पत्ते डोलो दे दो" became an order.
4. **Common words matched medicines.** Number words and verbs fuzzy-matched medicines: "पौने" was Pan 40 and "डाल" was Dolo.
5. **Products the shop doesn't stock were sold as its own.** Telma 80, Pan D, Dolo 250 syrup, Glycomet GP 2 and Becosules Z were billed as the shop's medicine.
6. **Statements and questions became sales.** "मत देना", advice questions, chit-chat and "कल ... आएगी" were billed; "खत्म तो नहीं हुई ना" was recorded as a stock-out.
7. **A person's account became the day summary.** "शर्मा जी का हिसाब" read out the whole shop's summary instead of Sharma ji's balance.
8. **A late AI answer could act on a turn that had moved on.** If the AI answered after a tap or after the panel closed, it could leave a hidden yes/no question behind (code review).
9. **The assistant stalled after an interruption.** When a new spoken reply cut off the previous one, the assistant stayed in "speaking" for up to 15 s.
10. **Many everyday phrasings were missing.** Missed-sale, order, udhaar, payment, packet, capsule, regional (दुगो, बे) and expiry/batch phrasings (year first, "टीएन 4410").

**Left as they are, on purpose:**
- "डोलो एक पत्ता और दो गोली" (a strip plus loose tablets of the same medicine) bills only the strip.
- "विक्स निकाल दो" can mean "hand me a Vicks", so it bills Vicks rather than removing it.
- "दोनों के दो दो पत्ते डोलो और सिनारेस्ट" (two of each) gives the second medicine one strip.

**In the browser** (production build, scripted speech stand-in, phone and desktop):
- The look-alike bill, the day summary from the Home button through to the order list, a missed line falling back in under half a second, and "रुको".
- Dark and light themes, Hindi and English, and the Help and More screens.
- The microphone was never open while DawaDaar spoke.

**Docker:**
- `docker compose up` works with no keys, and `/api` answers at once with no AI.
- A plain `docker run` returns 503 in milliseconds.
- `--profile brain` starts the relay (AI off without a key).

**Railway and the AI step (29 Nov, live relay, Groq free plan):**
- `/health` reports `ai: true`, model `openai/gpt-oss-120b`, with `openai/gpt-oss-20b` and `qwen/qwen3.8-27b` as fallbacks when Groq throttles a model (the free plan allows about 8,000 tokens a minute per model, roughly 6 AI lines a minute each).
- 30 messy lines (`tests/brain-eval.test.ts`, Hindi, English, Hinglish, non-shop and symptom lines): **30/30 right**, **0 commands** made from a non-shop or symptom line, median 965 ms, slowest 1.9 s. The rules alone get 15 of these 30.
- The first run scored 17/30: every miss was Groq refusing for the per-minute limit, which the fallback models now absorb.
- The demo line "एलेग्रा वाला माल दस पत्ता कम पड़ जाएगा, बोल देना लक्ष्मी को" becomes "एलेग्रा 120 दस पत्ते मंगवाने हैं", which the rules read as an order for 10 strips of Allegra 120.

**Medicine catalogue verifier (29 Nov):**
- 241,925 medicines still on sale from the A-Z Medicine Dataset of India (CC BY-SA 4.0), in 248 files; a lookup fetches one or two files of about 40 KB compressed (the largest is about 130 KB).
- Guard against everyday words: brand names include "Water", "Match", "Dard", "Deng" (देंगे), "Serap" (सिरप), "Ramsho" (रमेश). Tested: 18 non-shop lines and every red-team "must not act" line; the only hits are real medicines those lines name (Telma 80, Montair FX, Betnovate and the like), which get a question, never an action.
- Bugs found while building it, fixed with tests: "pantocid 50" (Latin letters, as Hindi recognition often writes brand names) billed Digene x 50 because Digene's word "antacid" sounded close; "ऑ" was dropped in transliteration, so "ऑगमेंटिन" matched an obscure brand.
- In the browser (production build): "meftal spas hai kya" through to adding Meftal-Spas, noting the miss and ordering 10 strips; "पैंटोसिड 50" lists 20, 40, 80; the form fills Pantocid 20 (Pantoprazole 20mg, 15 per strip, ₹115) and holds Save for "Very Crazy About" until ticked.

**Voice stress test (29 Nov, live build, Chrome):**
- 38 whole conversations driven only by voice: a speech stand-in "hears" scripted lines and the real assistant loop runs (greet, listen, act, read back, yes/no, options, close). Covered: bills with look-alikes, cash/UPI/udhaar, loose tablets, removing and cancelling, choosing shown options by voice ("पहला वाला", "तीसरा", "Meftal TX वाला"), new customer/supplier/medicine by voice, udhaar given/asked/paid, stock in with spoken batch and expiry, stock questions, stock-out, missed sale, orders, order list, day summary, the AI on non-shop and messy lines, wrong strength, the 50-strip check, navigation, stop word, silence, small talk. The mic was never open while the assistant spoke (0 overlaps).
- Bugs it found, each fixed with a test that failed first:
  - **Money to the wrong person:** a spoken name matched any customer sharing one word, so "राहुल शर्मा को तीन सौ उधार" would have gone to Sharma ji. Now every spoken word must match.
  - **A bill inherited the last bill's customer:** after Sharma ji's credit bill, the next "उधार" went to Sharma ji. Now each bill starts with no customer.
  - "राहुल" matched Electral through its salt word "oral" (two-consonant words now need a close match).
  - "हाँ" to "किसके खाते में?" was saved as a customer named "हां".
  - A customer named in the bill line ("शर्मा जी को दो पत्ते टेल्मा") was asked for again at "उधार".
  - "बोल देना लक्ष्मी को" (tell the supplier) was not an order; a spoken batch "डी एक सौ" was saved as "डीएकसौ" (now D100); "नई दवा जोड़नी है" took "जोड़नी" as the name; "मेफ्टाल स्पास" was taken as Meftal 500 already on the list; a speaking error could leave the assistant stuck on "बोल रहा हूँ".
- Real speech recognition: one line spoken by the Mac's Hindi voice went through Chrome's real recognizer (a test browser whose microphone is an audio file). "डोलो कितना बचा है" was heard as "डालो कितने बच्चे हैं" and still answered correctly ("डोलो 650: 77 पत्ते"). Further automated runs were unreliable (the test microphone's timing), and a speaker-to-mic test on the same laptop is blocked by Chrome's echo cancellation.

**Broken names, mixed language, English mode (29 Nov, later):**
- Blind corpus of 140 misheard, misspelled and slang medicine lines plus traps (`tests/corpus/broken-names.json`): first pass **122/140 (87%), 9 acted when they should not**; after fixes **136/140, 0 unsafe**. Fixed: strengths said as words ("पांच सौ", "six fifty") taken as the quantity, a quantity read as a variant ("glycomet एक पत्ता" was GP 1), "zinc o vit", people taken for medicines ("Thelma aunty"), everyday words acting on a fuzzy match ("loser", "okay set", "electoral", "पान") now ask first, "डालो इसको थैली में", "और कुछ नहीं", "nikalo" with a quantity.
- 47 Hindi, English, Hinglish and slang lines give the same intent in both screen languages (`tests/bilingual.test.ts`); yes in nine forms works in both.
- English mode (from a hands-on review session): a waiting question no longer swallows new commands, navigation phrases, bare medicine names, quotes never spoken ("650 inches"), a natural Google English voice.
- Voice runs on the live build in Chrome (speech stand-in, real assistant loop): 22 English-mode and 16 mixed conversations; the last run found and fixed "dolo six fifty do patta" billed as 6 strips and "customer was asking ... we ran out" recorded as a stock-out.
- AI reliability: answers to identical lines are kept 30 minutes; a server error tries the next model; an optional second provider (Gemini free tier) answers when all three Groq models fail. 919 of 1,000 requests were left on the main model today.

**Not verified:**
- Real microphone accuracy on a phone.
- iOS Safari.

## Round 1

Date: 28 Nov 2026. Branch `feat/voice-pos`. Live build: https://dawadar.netlify.app (same commit as the repo).

## How it was tested

- **Automated:** 252 Vitest tests (`npm test`) over the parser, matching, numbers, stock, billing, undo, the conversation flows, the voice session's turn-taking and the counter guardrails. TypeScript is strict and clean (`npx tsc --noEmit`).
- **In the browser:** the production build (no hot reload) at 375 px (phone) and 1280 px (desktop), in Hindi and English. Real speech recognition was replaced by a scripted stand-in that "hears" queued lines, so the real assistant loop (greet, listen, act, speak, listen again, close) ran end to end. Speech output was silenced so it could be timed.
- **Two independent code reviews** (a fresh reviewer, read-only). Every Critical and Important finding was fixed with a test that failed first.

## Results

| Area | Checks | Result |
|---|---|---|
| Every screen draws (Home, Bill, Stock, Orders, Udhaar, Insights, More, Customer, Help) | 9 screens x 2 languages x 3 widths | Pass, no horizontal scroll, nothing overflowing at 375 px |
| Help page "try it" examples | 17 lines x 2 languages, each run through the real assistant | Pass after fixing "show reports" |
| Voice: bill with a look-alike question, pay cash | Crocin 650 vs Advance asked, answered by voice, ₹94 saved | Pass |
| Voice: out of stock, substitute, order offer, pay UPI | Missed sale recorded, Dolo given, Crocin 650 added to orders | Pass |
| Voice: stock in with batch and expiry | Read back, saved on yes, stock 2 to 22 strips | Pass |
| Voice: order list, WhatsApp, mark sent | Waits for the WhatsApp tap, marks sent on yes | Pass after fix |
| Voice: udhaar given, balance | ₹450 to ₹650 after yes | Pass |
| Voice: "रिपोर्ट दिखाओ" | Opens reports, panel closes by itself | Pass |
| "रुको" mid-question, silence twice | Closes and drops the question | Pass |
| Tap during listening | The tap becomes the turn, no double turn | Pass |
| Customer request answered with the assistant open | Spoken through the assistant, answer recorded, mic never open while speaking | Pass after fix |
| Mic denied / no internet | Notice plus typing box; full bill by typing and taps | Pass |
| Never listens while speaking | Counted on every recognition start across all runs | 0 overlaps |
| Taps: bill (+, -, pay, save), undo bill | 6 checks | Pass |
| Stock-in form refuses expired month, saves a valid one | 2 checks | Pass |
| New medicine form opens stock-in for it | 1 check | Pass |
| Orders: plus, remove, undo, mark sent | 4 checks | Pass |
| Udhaar: give, paid, reminder link, undo | 4 checks | Pass |
| Data survives a reload | 7 record counts compared | Pass |
| Empty shop | All screens; voice explains no medicines yet | Pass after fix |
| Offline (server stopped) | Loads from cache with the Hindi font; bill by typing and taps | Pass |
| Returning visitor gets the new version | Old cached build replaced on open | Pass after fix |
| Docker: fresh clone from GitHub, `docker compose up --build` | Pages, service worker, manifest, icons on :3000 | Pass |
| Railway-style `PORT` | Container listens on the given port (tested 7777) | Pass |
| Hosted link over https | Secure context, recognition available, spoken stock question answered | Pass |

## Bugs found and fixed during QC

1. "show reports" (plural) was not understood. Fixed, with tests.
2. The order list with every order already sent began with a stray "।" and "sent" an empty list. Now it says there is no open order and names the missed medicines.
3. After "tap the WhatsApp button", the assistant listened to the silence while the owner was in WhatsApp, then closed and lost the "sent?" question. It now waits for the tap.
4. In an empty shop, "दो पत्ते डोलो" got "your voice was not clear". It now says no medicines are added yet and opens the add-medicine form.
5. "रद्द" could not back out of a yes/no question. It now means no ("हाँ रद्द करो" stays a yes).
6. A "try it" tap while a question was pending was swallowed. A tap now drops the old question and runs.
7. A returning visitor kept seeing the previous build until a second visit. A new version now loads straight away if it arrives in the first 20 seconds.
8. Small talk ("Hey, how are you", "नमस्ते", "thank you", "who are you") got "I didn't catch that". It now gets a friendly answer with an example from the shop's own medicines and keeps listening. A line it cannot understand no longer blames the voice; the second miss offers Help and Medicine list buttons inside the panel instead of pointing at a list hidden behind it.

From the two code reviews (all fixed with tests that failed first):
- The wrong look-alike was billed in two-group lines.
- An undo blanked the screens.
- The read-back total differed from the saved total.
- A ₹0 bill could be saved after stock vanished.
- Taps were swallowed during questions.
- Accidental suppliers were created.
- Replies spoke over the open mic.
- Stale buttons carried into the next opening.
- The turn cap left a question behind.
- "cancel" closed everything.
- The mic opened during long speech.

## Not verified here (needs a real phone)

- Real speech-to-text accuracy in a noisy shop, and regional accents.
- Hindi speech output quality, and whether the phone's speaker leaks into its own mic on Android.
- iOS Safari (recognition support varies by version).
- One real spoken bill on the hosted link from a phone: please do this once before recording the demo.
