# Dawadar voice assistant: design

Approved in chat on 2026-11-28 ("Yes, build it").

## Why

The owner wants Dawadar to feel like a person at the counter you talk to, not a mic you hold. Tap once, talk back and forth, the work gets done, and it goes quiet. The audience is tier 2 and tier 3 shop owners, so the flow must need no instructions: one big button, it tells you when it is listening, and it never needs a hold or a second tap.

## Goals

- One floating saffron button on every screen. One tap opens a half-height panel and starts the conversation.
- Dawadar greets (first open: one useful line about the shop, then "बोलिए"), beeps, and listens.
- Listening stops on its own when the person goes quiet. Dawadar acts, the screen behind changes, and it speaks the reply.
- If the reply is a question or offers answer buttons, it listens again automatically. When nothing is left to ask it closes by itself (it stays open only when the reply carries a WhatsApp share link, so that link can be tapped).
- "रुको / बस / बंद करो / stop" or tapping the close button ends it at once and drops any half-asked question.
- It never listens while it is speaking.
- Silence once: "कुछ सुनाई नहीं दिया, फिर से बोलिए". Silence twice: it closes.
- Taps keep working: an answer button in the panel or a tap on a screen while the panel is open is handled as that turn, then the conversation carries on.
- No speech recognition (Firefox), mic denied, or no internet: the panel switches to a typing box with a one-line notice; everything else is the same.

## Non-goals and anti-goals

- No wake word or always-on listening (counter noise, customers talking, battery, the browser cannot do it reliably).
- No full-screen chat: the screen behind must stay visible, because seeing the bill fill in is the proof that it worked.
- It must never act on its own speech, and never keep the mic open after the job is done.

## Approaches considered

1. **Turn-taking session over the existing conversation manager (chosen).** A small session loop owns speak, listen, and when to close; the conversation manager stays the single place that understands lines. Testable with fake speech.
2. Continuous recognition with barge-in. Rejected: echo of its own voice, and Chrome's continuous mode on Android is unreliable.
3. Keep the push-to-talk bar and add auto-listen after questions. Rejected: still two controls, and it is not the "tap once and talk" the owner asked for.

## Decided details (builder's calls, stated)

- The button sits bottom centre above the phone nav (clear of the Netlify badge at bottom right), bottom right on desktop. The old voice bar and the desktop right column are removed.
- Browsers block speech before the first tap, so on load the button shows a small hint bubble instead of talking.
- At most 12 turns in one opening, then it closes.
- A short beep marks "now listening".
