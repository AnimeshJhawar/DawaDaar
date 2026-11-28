# Dawadar QC report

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
