# DawaDaar (दवादार)

**A voice-first point of sale for small Indian pharmacies.** The person at the counter talks, in Hindi, English or the
mix of the two, and DawaDaar bills, keeps the stock, the order book and the credit (उधार) ledger, and answers questions
like "डोलो कितना बचा है". When a medicine is not available, it records the missed sale, offers a same-salt substitute
and suggests an order, so "नहीं है" stops being a sale that silently disappears.

The name is the old title of the court official who kept the inkstand and wrote everything down.

## Try it

**https://dawadaar.up.railway.app** in Chrome or Edge (allow the microphone; typing works in every browser).

Or watch a three-minute day at the counter first: **https://www.youtube.com/watch?v=oQfJs5H5Xhw**

It opens on a demo shop, Balaji Medical Store: 40 medicines, a month of sales, 3 suppliers and 4 credit customers.
Your shop data stays in your own browser. Conversations (each line and the app's reply) are sent to the DawaDaar server to improve the app, unless you turn that off in settings. **More, Reset demo shop** starts it again.

Tap **दवादार से बोलिए** (on a computer, hold **Space**) and say:

| Say | What happens |
|---|---|
| दो पत्ते डोलो और एक क्रोसिन | Asks "क्रोसिन 650 या क्रोसिन एडवांस?" instead of guessing, then bills |
| क्रोसिन 650 एक पत्ता | Out of stock: notes the missed sale, offers Dolo 650 (same salt), offers to order it |
| Meftal Spas के 10 पत्ते आए | Not in the shop's list: finds it among 2.4 lakh real medicines, asks the supplier and expiry, then takes the stock in |
| पिछले 7 दिन में कितना धंधा हुआ? | Sales report for the week, with a chart |
| कितनी उधारी है | Who owes how much |

Nothing about money or stock is saved without a "हाँ". Say **बस** or tap ✕ to stop.

## Run it locally

You need Docker. No API keys and no `.env` are needed.

```bash
git clone https://github.com/AnimeshJhawar/DawaDaar.git
cd DawaDaar
docker compose up --build
```

Open **http://localhost:3000** in Chrome or Edge. The microphone works only on `localhost` or `https`.

Without keys, everything works: the rules understand speech on the device and the browser's own speech is used for
listening and speaking. To add the AI step and Sarvam voice, copy the example file, fill in any keys you have, and
start the optional relay too:

```bash
cp .env.example .env
docker compose --profile brain up --build
```

Without Docker (Node 20.19+ or 22.12+): `npm ci && npm run dev`, then open the address it prints. This runs the app
alone, without the relay.

## How it works

- **Rules first, on the device.** Everyday lines become actions instantly, for free and offline
  (`src/domain/`): medicine matching across Devanagari and Latin, Hindi number words (डेढ़ सौ), strips and loose
  tablets, look-alike detection. Each action runs as a short conversation that confirms, asks which one, or asks for
  what is missing (`src/voice/conversation.ts`).
- **AI only as a backup, with no shop data.** A line the rules cannot place goes to an open-source model through a
  small relay (`brain/`). The model gets the line and the app's list of actions, never the medicine or customer list.
  It picks an action; the app checks every name against its own list and still asks before saving.
- **Voice.** With a Sarvam key, the relay hears mixed Hindi-English speech (Saaras v4) and speaks replies (Bulbul v3).
  Without it, the browser's speech is used.
- **Safety.** It never turns a symptom into a medicine, never picks between look-alikes silently, never sells expired
  stock, and sells the batch that expires first.
- **Data.** Each shop's records stay on its device (IndexedDB). There is no account. Every saved record can be undone.

| Folder | What is in it |
|---|---|
| `src/domain/` | Pure logic: matching, numbers, intents, inventory, ledger, reports |
| `src/voice/` | The conversation, the voice session loop, speech |
| `src/store/` | App state, saved to IndexedDB, with undo |
| `src/ui/` | React screens |
| `brain/` | The optional relay: AI step and Sarvam voice. Holds the only keys |
| `public/catalogue/` | 2.4 lakh real Indian medicines, split into small files loaded only when needed |
| `tests/`, `evals/` | Tests and red-team evaluations |

[AGENTS.md](AGENTS.md) maps the code in detail: how a spoken line becomes an action, every guardrail with the code
that enforces it and the test that proves it.

## APIs and services

| Service | Used for | Needed? |
|---|---|---|
| Groq (open-source `gpt-oss-120b`), OpenRouter free models as backup | The AI step for unclear lines | Optional (`LLM_API_KEY`) |
| Sarvam AI (Saaras v4, Bulbul v3) | Hearing and speaking Hindi-English | Optional (`SARVAM_API_KEY`) |
| Browser Web Speech API | Speech when Sarvam is off | Built in |
| Railway | Hosting the live demo | Only for hosting |
| [A-Z Medicine Dataset of India](https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india) | The medicine catalogue | Bundled |

All keys stay in the relay and are listed in [.env.example](.env.example). Never commit a real `.env`.

## Tests

```bash
npm ci
npm test
```

About 1,550 tests (Vitest): the parser, the store, the conversation and the voice session, plus blind red-team counter
lines and a 2,000-line safety fuzz (money and stock never change without a yes). Red-team reports: `npm run
eval:redteam` and `npm run eval:redteam4`; every case is in [docs/test-cases.md](docs/test-cases.md).

## Deploying

The live demo runs as two Railway services from this repo: `web` (the root `Dockerfile`, with `BRAIN_URL` set to the
relay's address) and `brain` (the `brain/` folder, with the keys). See [docs/release-plan.md](docs/release-plan.md).

## Limits

- Voice needs an internet connection; taps and typing work offline.
- Accuracy on real counter noise and regional accents is not measured yet; the tests use text.
- One shop on one device: no sync, GST invoices, printing or barcode scanning yet.
- WhatsApp messages open prefilled; nothing is sent automatically.

## More

- [Roadmap to a market release](docs/release-plan.md)
- [Glossary of Hindi and English terms](docs/glossary.md)
- [QC report](docs/qc-report.md)

Medicine data: A-Z Medicine Dataset of India by Shudhanshu Singh, CC BY-SA 4.0 (prices as of November 2022, used only
to fill an empty MRP). The files in `public/catalogue` are derived from it and shared under the same licence.
