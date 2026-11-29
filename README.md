# DawaDaar

*DawaDaar (दवादार): the keeper of medicines. Historically, the dawādār was the court official who kept the inkstand and wrote everything down. This app does that job at the pharmacy counter, by voice.*

A voice-first point of sale for small pharmacies in India, in Hindi and English. The person at the counter speaks one line and DawaDaar makes the bill, receives stock, notes what a customer asked for and did not get, keeps the order book and the udhaar (credit) ledger, and answers questions like "डोलो कितना बचा है". Every voice step also has a tap path.

Built for the India Runs on Voice hackathon (Scaler x Wispr Flow), Healthcare access theme.

**What makes it different from "speech to a database":**

1. **It records the sales you lose.** "नहीं है" becomes data: a missed-sale record, then a suggested order, then a WhatsApp message to the distributor. A billing app only sees what was sold.
2. **It knows how a pharmacy counter talks.** Strips and loose tablets (पत्ता / गोली), Hindi number words (डेढ़ सौ), look-alike medicines (Crocin 650 or Crocin Advance?), oldest batch first, expired stock refused, पांच vs पचास checked.
3. **It talks back, and speaks first.** It asks, reads back, and saves nothing without a "yes". One tap on "आज का हिसाब" reads the day: sales, what customers asked for and did not get, what is expiring, who owes udhaar, then offers to send the order list.

## Try it live

**https://dawadaar.up.railway.app**

Open it in Chrome or Edge and allow the microphone. It opens with a demo shop ("Balaji Medical Store") holding 40 common medicines, a week of sales, suppliers and udhaar customers. On a phone, use "Add to Home screen" to install it; after the first load it works without internet (taps work offline; voice recognition needs a connection, see Limits).

More: [demo script with timings](docs/demo-script.md), [QC report](docs/qc-report.md), [release plan](docs/release-plan.md), [pitch deck (PDF)](docs/deck/Dawadar-deck.pdf). Inside the app, the **मदद / Help** page has tap-to-try examples.

## Run it locally

```bash
docker compose up --build
```

Then open **http://localhost:3000** in Chrome or Edge and allow the microphone.

- No API keys and no `.env` file are needed.
- The microphone only works on `localhost` or `https`, so open it on the machine that runs Docker.
- Without Docker: `npm ci && npm run dev` (Node 20.19+ or 22.12+).
- On Railway (or any host that sets `$PORT`): deploy the repo; the Dockerfile listens on `$PORT`. The hosted demo runs two Railway services: `web` (this Dockerfile, with `BRAIN_URL` set to the relay's https address and `NGINX_RESOLVER=8.8.8.8`) and `brain` (the relay in `brain/`). See [docs/release-plan.md](docs/release-plan.md).

## Browser support

| Browser | Voice | Taps |
|---|---|---|
| Chrome, Edge (Android, Windows, Mac) | Yes | Yes |
| Safari (iPhone, Mac) | Varies by version | Yes |
| Firefox | No (no speech recognition) | Yes |

When voice is not available (or the microphone is blocked), the assistant panel says so and switches to a typing box that runs through the same parser as speech. Every screen also works by tapping.

## Things to say

Tap the saffron **बोलिए** button once and just talk. DawaDaar greets you, listens until you stop speaking, does the work, and answers out loud. If it needs something ("नकद या UPI?"), it listens again by itself; when the job is done it closes. Say **रुको** or tap ✕ to stop at any time. You can also tap the answer buttons, or tap **लिखें** to type.

| What | Hindi | English |
|---|---|---|
| Bill | दो पत्ते डोलो, एक क्रोसिन | two strips dolo and one crocin |
| Loose tablets | डोलो पाँच गोली | five tablets of dolo |
| Remove a line | क्रोसिन हटाओ | remove crocin |
| Total | कुल कितना हुआ | what is the total |
| Finish | नकद / UPI से / शर्मा जी के खाते में | cash / UPI / put it on Sharma's account |
| Missed sale | डोलो नहीं है | no dolo |
| Stock-out | पैन 40 खत्म | pan 40 is finished |
| Stock in | लक्ष्मी ट्रेडर्स से पचास पत्ते डोलो आए, बैच AB12, एक्सपायरी मार्च 2027 | fifty strips of dolo from Lakshmi Traders, batch AB12, expiry March 2027 |
| Order | डोलो बीस पत्ते मंगवाने हैं | order twenty strips of dolo |
| Order list | ऑर्डर लिस्ट | order list |
| Stock question | डोलो कितना बचा है | how much dolo is left |
| Sales | आज की सेल कितनी हुई | today's sales |
| Expiry | क्या एक्सपायर होने वाला है | what is expiring |
| Substitute | डोलो का कोई और है | substitute for dolo |
| Udhaar | शर्मा जी का दो सौ उधार / शर्मा जी ने सौ दिए | Sharma owes two hundred / Sharma paid one hundred |
| Balance | शर्मा जी का कितना बाकी | how much does Sharma owe |
| Go to a screen | स्टॉक दिखाओ / ग्राहक मोड खोलो | show stock / open customer mode |
| The day, spoken | आज का हिसाब | today's summary |
| Pick a shown option | पहला वाला / दूसरा / आखिरी / "Meftal TX वाला" | the first one / second option / last one |
| New customer | नया ग्राहक जोड़ो राहुल शर्मा | add new customer Rahul Sharma |
| New supplier | नया सप्लायर जोड़ो मेडप्लस | add new supplier Medplus |
| New medicine | नई दवा जोड़ो zerodol sp | add medicine zerodol sp |
| A medicine the shop doesn't stock | meftal spas hai kya | do you have meftal spas |

Things worth trying in the demo shop:

- **क्रोसिन दो पत्ते**: two look-alikes (Crocin 650 and Crocin Advance), so it asks which one instead of guessing.
- **क्रोसिन 650 एक पत्ता**: Crocin 650 is out of stock, so it records the missed sale and offers a same-salt substitute that is in stock, then asks whether to add it to the order book.
- **गुप्ता जी का डेढ़ सौ उधार**: Hindi number words are understood, including the fractional ones (डेढ़ सौ = 150, ढाई सौ = 250, साढ़े तीन सौ = 350).
- **Customer mode** (More, then Customer mode): a customer holds the mic and asks for a medicine; the shop taps "Start answering" and replies है / नहीं by voice. Every नहीं becomes a missed-sale record.
- **Everything by voice**: any options shown as buttons can be chosen by saying them ("पहला वाला", "दूसरा", "Meftal TX वाला"); a new command instead of a choice simply runs. Customers, suppliers and medicines can be added by voice, each read back and saved only on "हाँ".
- **Undo**: every saved record (bill, stock in, udhaar entry, order) appears in the activity list with an Undo button.

## How it works

```
src/domain/   pure logic, no browser APIs, fully unit tested
  match.ts       medicine matching across Devanagari and Latin: normalize, transliterate,
                 consonant skeleton plus edit distance, look-alike detection
  numbers.ts     Hindi and English number words (डेढ़ सौ, ढाई, साढ़े, सवा, hundred, lakh)
  intents.ts     one spoken line to one intent (or several, in order)
  inventory.ts   batches, earliest-expiry-first deduction, low stock, near expiry, substitutes
  ledger.ts, insights.ts
src/store/    app state, saved to IndexedDB on the device, with undo for every record
src/voice/    conversation.ts runs each intent as a short dialogue (confirm, choose, ask for
              what is missing); session.ts is the tap-once turn-taking loop (greet, listen
              until quiet, act, speak, listen again only while an answer is needed, never
              while speaking); speech.ts wraps the Web Speech API
src/ui/       React screens: Home, Bill, Stock, Orders, Udhaar, Insights, More, Customer
```

Safety rules the conversation follows:

- It only matches against the shop's own medicine list. A weak match asks "डोलो 650?" before doing anything.
- Look-alikes are never picked silently, even inside a multi-item line.
- Money and stock changes are read back and saved only after a yes (or a tap).
- Bills deduct stock from the batch that expires first. Expired batches are never sold.
- Missed sales, stock-outs and orders are separate records; one never creates another without asking.
- While a question is pending, only its answers are accepted.

All shop data stays on the device in IndexedDB. There is no account.

### Messy speech: rules first, AI only as a backup

Everyday lines are understood instantly by the rules above, on the device, for free. Only a line the rules cannot parse (and only when no question is pending) is sent to a small relay (`brain/server.mjs`), together with the shop's medicine and customer names. The relay asks an open-source model (by default on Groq's free tier, any OpenAI-compatible API works) to rewrite it into one plain command the rules already know, or to say it is not shop work.

- The app reads the AI's version back ("समझा: दो पत्ते डोलो 650। सही है?") and runs it only on "yes", through the same rules and guardrails.
- The model may only use names from the shop's list and is told never to pick a medicine from a symptom. DawaDaar does not prescribe.
- Lines that are not shop work (weather, cricket, jokes) are turned down politely.
- If the relay is off, slow (8 to 9 s), or unsure, the app answers exactly as it would without it.

It is optional. `docker compose up` runs without it and without any key. To turn it on locally, put a free key in `.env` (see `.env.example`) and run `docker compose --profile brain up --build`. The hosted demo's web service proxies `/api/*` to the relay, a second Railway service. If Groq's free models are throttled, it falls back to OpenRouter's free models in order (set `BACKUP_*`, see `.env.example`).

Measured on the live relay (`openai/gpt-oss-120b` on Groq's free plan, with `gpt-oss-20b` and `qwen3.8-27b` as fallbacks when a model is throttled): 30 of 30 messy Hindi, English and Hinglish lines right, no command ever made from a non-shop or symptom line, median under 1 s. See `docs/qc-report.md`.

### Listening and speaking: Sarvam, with the browser as the fallback

Counter speech mixes Hindi and English in one sentence. Chrome's own recognizer listens in one language at a time, and
in Hindi mode it writes English words in Devanagari ("टू स्ट्रिप्स", "ऐड करो"). So when brain has a Sarvam key:

- **Listening:** the app records until the speaker has finished (about 1.4 s of quiet, judged against the room's own
  noise), and brain sends the audio to Sarvam's Saaras v4 in `codemix` mode, with the shop's medicine and customer
  names as key terms. It writes the way the shopkeeper talks: "Medical store में क्या-क्या stock पड़ा है?". If Sarvam
  fails, brain asks Groq Whisper with a mixed-language hint; if brain cannot be reached, Chrome's own words (shown live
  while you speak) are used.
- **Speaking:** replies are spoken with Sarvam's Bulbul v3 voice (brain returns an MP3, cached per line), so the voice
  does not depend on the browser's speech engine. Without it, the browser voice speaks.
- **The conversation stays open:** after every reply the mic opens again for the next command; silence, "बस/रुको" or ✕
  ends it. The rules also read English words written in Devanagari, so Chrome's Hindi mode works too.

Keys stay in brain (`SARVAM_API_KEY`, optional). Without it, `docker compose up` uses the browser's speech as before.

### Real medicines: the catalogue verifier

The rules only know the shop's own list. A bundled catalogue of 241,925 real Indian medicines still on sale (132,361 brands) tells a real medicine the shop does not stock from a word that is not a medicine:

- "meftal spas hai kya": "Meftal-Spas दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर मिस नोट करूँ?" On yes it is added to the list with its real salt, pack size and MRP (no stock), the missed sale is noted, and it offers to order it.
- "पैंटोसिड 50": "पैंटोसिड 50 आती ही नहीं (20, 40, 80 आती है)। पैंटोसिड 40 है, एक पत्ता दे दूँ?"
- New-medicine form: a real name ("Pantocid 20") shows the product and fills salt, pack size and MRP; an unknown name ("Very Crazy About") needs an explicit "this is a new medicine" tick.

It is checked before the AI, only for lines that sound like medicine talk, and never for everyday words, symptoms, customer or supplier names, or "मत देना" lines. The catalogue is split into 248 small files by sound (`public/catalogue`, built by `scripts/catalogue.py`), fetched only when needed and cached for offline use; it is never part of the first load.

Data: [A-Z Medicine Dataset of India](https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india) by Shudhanshu Singh, CC BY-SA 4.0. Prices are as of November 2022 and only fill an empty MRP field. The files in `public/catalogue` are derived from it and shared under the same licence.

## Tests

```bash
npm ci
npm test
```

444 tests (Vitest), including 290 red-team counter lines written blind, a 2,000-line safety fuzz and the catalogue's guard against everyday words, over the domain, store and conversation: spoken-style lines in Devanagari, Latin and Hinglish, glued and hyphenated speech, look-alikes, number words, FEFO allocation, loose tablets, partial stock, undo (including refusing to undo a stock-in that has already been sold), the pending-question rules, and the voice session's turn-taking (never listening while speaking, silence, stop words, taps mid-turn, mic denied).

## Limits

- Speech needs an internet connection: with brain's Sarvam key the audio goes to Sarvam (processed in India, not used for training, per Sarvam); without it, Chrome's Web Speech API sends it to Google's speech service. Offline, use taps or the typed command box.
- Recognition accuracy on real counter noise and regional accents has not been measured yet; the tests use typed text.
- One shop on one device. No sync, GST e-invoicing, Schedule H register, payments, printing or barcode scanning yet.
- WhatsApp sharing opens a prefilled message; the person still presses send.
