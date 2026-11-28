# Dawadar

*Dawadar (दवादार): the keeper of medicines. Historically, the dawādār was the court official who kept the inkstand and wrote everything down. This app does that job at the pharmacy counter, by voice.*

A voice-first stock book for small pharmacies in India. The counter helper speaks one line in Hindi, and Dawadar remembers every medicine a customer asked for and did not get, keeps the reorder list, and lets customers ask by voice note whether their medicine is in stock.

Built for the India Runs on Voice hackathon (Scaler x Wispr Flow), Healthcare access theme.

## Try it live

**https://animeshjhawar.github.io/dawadar/** (open in Google Chrome and allow the microphone).

## Run it locally

```bash
docker compose up --build
```

Then open **http://localhost:3000 in Google Chrome** and allow the microphone.

- No API keys and no `.env` file are needed.
- Speech uses the browser's built-in Web Speech API, which works best in Chrome. Other browsers fall back to tapping.
- The microphone only works on `localhost` or `https`, so open it on the same machine that runs Docker.

## Try saying (hold the mic, speak, release)

| Say | What happens |
|---|---|
| डोलो 650 नहीं है | A missed sale (demand) is recorded |
| मोंटेयर 10 खत्म, दो स्ट्रिप मंगवाने हैं | A stock-out is recorded, then the reorder is read back for a yes |
| मोंटेयर खत्म | Two look-alikes match, so it asks "मोंटेयर 10 या मोंटेयर एलसी?" |
| पेरासिटामोल नहीं है | Generic name: asks "डोलो 650 या क्रोसिन एडवांस?" |
| telma aur dolo dono khatam | Two medicines in one line, handled one at a time |
| आज की लिस्ट | Reads the reorder list, most-asked first, then offers to send it on WhatsApp |

Switch to **ग्राहक** (Customer) at the top to send a refill request as a voice note, then back to **हेल्पर** and open the **ग्राहक** tab to answer it by saying "है" or "नहीं".

Every voice step also has a tap equivalent. If you cannot use a microphone, open "टेस्ट: बोलने की जगह लिखें" and type the Hindi line instead.

## How it works

- `parser.js` turns one spoken line into an action. The browser returns Hindi in Devanagari, so it matches against both Devanagari and Latin medicine names using a consonant skeleton plus edit distance, and only against the shop's list. A number counts as a quantity only when a unit follows it, so "भेज दो" is never "send 2".
- `app.js` keeps three separate records: **demand** (asked and not available), **stock-out** and **reorder**. One never creates another automatically. Every saved record appears in the **आज** activity list with undo.
- Safety rules: a weak name match asks "डोलो 650?" before saving, look-alikes are never picked silently, a changed quantity says the old and new value before replacing it, and the list is marked sent only after the helper confirms.
- Data stays in the browser (localStorage). Nothing is sent to a server.

## Tests

```bash
node test.js
```

41 spoken-style lines in Devanagari and Latin script, covering missed sales, reorders, look-alikes, generic names, two medicines in one line, and answers to pending questions. Needs Node 18 or later.

## Limits

- Recognition accuracy on real counter noise and regional accents is not yet measured; the tests use typed text.
- The medicine list is a fixed seed of 12 common brands for the prototype.
- Web Speech API recognition in Chrome sends audio to Google's speech service. The speech code is isolated so it can be swapped for Sarvam (Saaras and Bulbul) or Bhashini.
