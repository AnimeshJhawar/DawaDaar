# DawaDaar

*DawaDaar (दवादार): the keeper of medicines. Historically, the dawādār was the court official who kept the inkstand and wrote everything down. This app does that job at the pharmacy counter, by voice.*

**Healthcare access starts at the counter.** In India most medicine reaches people through a small neighbourhood chemist. When a patient asks for a medicine and the counter says "नहीं है", the patient goes without, and the shop never learns that it happened, so it happens again. DawaDaar is a voice-first point of sale for these pharmacies, in Hindi, English and the mix of the two that counters actually speak. The person at the counter talks; DawaDaar bills, records what was asked for and not available, offers a same-salt substitute, keeps the order book, the stock and the udhaar ledger, and answers questions like "डोलो कितना बचा है".

## Try it in 60 seconds

**https://dawadaar.up.railway.app** (open in **Chrome or Edge** and allow the microphone; typing works in every browser)

1. Type your name once (DawaDaar greets you by it: "नमस्ते Animesh! बताइए, आज मैं आपकी कैसे मदद कर सकती हूँ?"). Then tap **दवादार से बोलिए**, or on a computer hold **Space**, and say **"दो पत्ते डोलो, एक क्रोसिन"**. It asks "क्रोसिन 650 या क्रोसिन एडवांस?" instead of guessing.
2. Say **"क्रोसिन 650 एक पत्ता"**. Crocin 650 is out: the missed sale is recorded, a same-salt substitute is offered, and it asks to add Crocin 650 to the order book.
3. Say **"Zincovit कितना है हमारे पास?"**, then just **"Order book में add करो"**. It remembers what you were talking about: "जिंकोविट ऑर्डर बुक में डालूँ?"

It opens on a demo shop ("Balaji Medical Store") with 40 common medicines, a month of sales, suppliers and credit customers. **More, Reset demo shop** starts it again. Each visitor's data stays in their own browser, so two visitors never see each other's changes.

**For contributors and coding agents:** [AGENTS.md](AGENTS.md) maps the code, explains how a spoken line becomes an action, lists every guardrail with the code that enforces it and the test that proves it, and names every external API.

## What makes it different

1. **It records the medicine a patient did not get.** "नहीं है" becomes data: a missed-sale record, a same-salt substitute that is in stock, then a suggested order and a WhatsApp message to the supplier. A billing app only sees what was sold; this sees what was needed.
2. **It never prescribes.** A symptom ("बुखार वाली दवा") is never turned into a medicine, by the rules or by the AI. Look-alike medicines are never picked silently, expired stock is never sold, and nothing about money or stock is saved without a "yes".
3. **It knows how a pharmacy counter talks.** Strips and loose tablets (पत्ता / गोली), Hindi number words (डेढ़ सौ), Crocin 650 or Crocin Advance, oldest batch first, पांच vs पचास checked, and 2.4 lakh real Indian medicines for anything the shop does not stock.
4. **It holds a conversation, not a form.** It asks back instead of failing ("दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?"), remembers what was just discussed ("इसे", "इसको", "it"), asks "ऑर्डर बुक या बिल?" when "register" could mean either, reads back before saving, and speaks first with the day's summary.
5. **Rules on the phone first, AI only as a backup, and the AI never sees the shop's data.** Everyday lines are understood instantly on the device, for free, and work offline. Only a line the rules cannot place goes to an open-source model, with no medicine or customer list attached: the model picks one of the app's actions, and the app checks every name against its own list.
6. **The patient can speak too.** In Customer mode a patient holds the mic and asks for a medicine; the counter answers है / नहीं by voice, and every नहीं becomes a missed-sale record.

## Try it live

**https://dawadaar.up.railway.app**. On a phone, use "Add to Home screen" to install it; after the first load it works without internet (taps work offline; voice needs a connection, see Limits).

More: [demo script with timings](docs/demo-script.md), [QC report](docs/qc-report.md), [release plan](docs/release-plan.md), [pitch deck (PDF)](docs/deck/Dawadar-deck.pdf). Inside the app, the **मदद / Help** page has tap-to-try examples.

## APIs and services used

| What | Used for |
|---|---|
| Groq (`gpt-oss-120b`, then `gpt-oss-20b`, `qwen3.8-27b`), OpenRouter free models as backup | the AI step, only for lines the rules cannot place; it gets no shop data |
| Sarvam AI: Saaras v4 (speech to text, codemix) and Bulbul v3 (voice) | hearing Hindi-English mixed speech and speaking replies; Groq Whisper if Sarvam fails |
| The browser's Web Speech API | live words while you speak, and the full fallback for listening and speaking |
| Railway | hosting the live demo (web app and the `brain` relay) |
| A-Z Medicine Dataset of India (Kaggle, CC BY-SA 4.0) | the bundled catalogue of 2.4 lakh medicines |

All keys stay in the `brain` relay. `docker compose up` needs none of them: the rules, every screen and the browser's own speech work without keys (checked on 29 Nov: the app loads on port 3000; `/api/*` answers 502 without the brain, and the app falls back by itself).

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

Tap **दवादार से बोलिए** (or the saffron mic on a phone) once and just talk; on a computer, hold **Space** to talk. DawaDaar greets you, listens until you stop speaking, does the work, and answers out loud. If it needs something ("नकद या UPI?"), it listens again by itself; when the job is done it closes. Say **रुको** or tap ✕ to stop at any time. You can also tap the answer buttons, or tap **लिखें** to type.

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
| What was just discussed | (after "डोलो कितना बचा है") इसको order book में डाल दो | (after "how much dolo is left") add it to the order book |
| What it can do | तुम और क्या क्या can do? | what can you do |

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

Everyday lines are understood instantly by the rules above, on the device, for free. A line they cannot place is first matched against short example phrases kept with each action in one list (`src/domain/actions.ts`); only if that also fails, and no question is pending, does it go to a small relay (`brain/server.mjs`).

- **What the AI gets:** the line, the language, one or two names from what was just discussed, and the app's list of actions (one short line each). **No medicine list, no customer list, no sales.** The prompt is the same size however big the shop gets (about 600 tokens).
- **What it returns:** one action and the details as they were said (`{"action":"order.add","details":{"medicine":"Zincovit"}}`), two or three actions to choose between, "none", or "not shop work". It never writes a command for the app to run.
- **What the app does with it:** checks the action is on its list, checks every name against the shop's own list (a near miss is offered as "one of these?", never assumed), keeps a quantity only if that number was actually said, and asks once before saving anything. A symptom is never turned into a medicine.
- Lines that are not shop work (weather, cricket, jokes) are turned down politely. If the relay is off, slow or unsure, the app asks its own question back.

It is optional. `docker compose up` runs without it and without any key. To turn it on locally, put a free key in `.env` (see `.env.example`) and run `docker compose --profile brain up --build`. The hosted demo's web service proxies `/api/*` to the relay, a second Railway service. If Groq's free models are throttled, it falls back to OpenRouter's free models in order (set `BACKUP_*`, see `.env.example`).

Measured on the live relay on 29 Nov (`openai/gpt-oss-120b` on Groq's free plan, with `gpt-oss-20b`, `qwen3.8-27b` and OpenRouter's free models as fallbacks): "तुम और क्या क्या can do?" became the capabilities answer; "Order book में add करो" after Zincovit became the Zincovit order; "register में डाल दो इसको" came back as a choice between the order book and the bill; "zincovit ke paanch patte mangwa lo" kept the 5 that was said; "बुखार वाली दवा" (a symptom) and "जो कल बोला था वो कर दो" got no action; the weather was turned down. 0.5 to 0.9 s each.

### Listening and speaking: Sarvam, with the browser as the fallback

Counter speech mixes Hindi and English in one sentence. Chrome's own recognizer listens in one language at a time, and
in Hindi mode it writes English words in Devanagari ("टू स्ट्रिप्स", "ऐड करो"). So when brain has a Sarvam key:

- **Listening:** the app records until the speaker has finished (about 1.4 s of quiet, judged against the room's own
  noise), and brain sends the audio to Sarvam's Saaras v4 in `codemix` mode, with up to 50 of the shop's medicine
  names as spelling hints (never customers' names). It writes the way the shopkeeper talks: "Medical store में क्या-क्या stock पड़ा है?". If Sarvam
  fails, brain asks Groq Whisper with a mixed-language hint; if brain cannot be reached, Chrome's own words (shown live
  while you speak) are used.
- **Speaking:** replies are spoken with Sarvam's Bulbul v3 voice, streamed: brain passes the audio on as Sarvam makes
  it and the app starts playing before the clip is finished (each line is then cached), so the voice does not depend
  on the browser's speech engine. Without it, the browser voice speaks.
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
| Check | Command | Result |
|---|---|---|
| Malformed medicine names: every demo medicine with the damage a recognizer does (glued or dropped strength, joined words, swapped letters, wrong matra, a doubled or lost vowel), in a Hindi and an English sale line | `npm run eval:names` | 792 lines: 714 right, 76 asked "X?" or "X or Y?", 2 not understood, **0 billed as a different medicine** |
| Red-team round 3: 179 counter lines written blind by a fresh agent that never read the parser | `npm run eval:redteam` | rules alone 157/179, **0 unsafe** (every line that should change nothing changed nothing) |
| The same round's unclear lines through the live AI | `npm run eval:ai` (free Groq, no speech credit) | of the 43 lines the rules leave unclear, 41 land right; the other 2 end in a harmless read or a question back, nothing saved |
| Red-team round 4: 140 lines for sales by period, best sellers, the order book, a medicine's name alone, thanks and customer bills, judged on the reply the person gets | `npm run eval:redteam4` | 139/140, **0 unsafe** |
| Rounds 1 and 2 (290 lines) | part of `npm test` | at least 97% each, 0 unsafe |

Every case and its result: [docs/test-cases.md](docs/test-cases.md) (generated by `npm run eval:doc`), including a log of every existing test whose expectation was changed and why.



```bash
npm ci
npm test
```

About 1,250 tests (Vitest), including 290 red-team counter lines, 34 regression lines from real use (misheard English, Hinglish, everyday talk that is not shop work; written after the fixes, so not a measure) written blind (a second round written afterwards as a held-out check), a 2,000-line safety fuzz and the catalogue's guard against everyday words, over the domain, store and conversation: spoken-style lines in Devanagari, Latin and Hinglish, glued and hyphenated speech, look-alikes, number words, FEFO allocation, loose tablets, partial stock, undo (including refusing to undo a stock-in that has already been sold), the pending-question rules, the voice session's turn-taking (never listening while speaking, silence, stop words, taps mid-turn, mic denied), the AI's answers (unknown actions, invented numbers, names not on the list), a label on every icon button, and one word per thing in both languages ([docs/glossary.md](docs/glossary.md)).

## Limits

- Speech needs an internet connection: with brain's Sarvam key the audio goes to Sarvam (processed in India, not used for training, per Sarvam); without it, Chrome's Web Speech API sends it to Google's speech service. Offline, use taps or the typed command box.
- Recognition accuracy on real counter noise and regional accents has not been measured yet; the tests use typed text.
- One shop on one device. No sync, GST e-invoicing, Schedule H1 register, payments, printing or barcode scanning yet.
- WhatsApp messages open prefilled (the credit reminder opens the customer's own chat when a number is saved); nothing is sent automatically.
- Hindi, English and the mix of the two only; the next language is the next step, not a setting.
