# Voice v2: Hindi-English understanding, a real conversation, Sarvam voice

Date: 29 Nov 2026. Approved in chat by the founder ("Yes, build it"), after the diagnosis below.

## Why (measured on 29 Nov)

- 52 mixed Hindi-English commands: about 8 did the wrong thing. Cause: Chrome's Hindi recognizer writes English words in
  Devanagari (टू, फिफ्टी, हंड्रेड, ऐड, रिमूव, न्यू, सेल्स, समरी) and the rules only know Hindi in Devanagari and English in Latin.
- No command for "show all my stock" or "what is low"; "कितना माल पड़ा है" became a new medicine called "कितना पडा".
- 136 short everyday phrases: 21 matched a real brand ("light chali gayi" was Alight, "card lo" was Card).
- Chrome's speech on the founder's Mac is stuck (voices accepted, never start): no voice, and a 3 s wait per reply.
- The mic stops at the first pause (one-shot recognition), and the panel closes after any reply that asks nothing.
- Sarvam Saaras v4 `codemix` writes speech the Wispr Flow way ("Medical Store में क्या-क्या stock पड़ा है?"), 0.6 to 1 s;
  Bulbul v3 speaks a mixed reply clearly (round trip checked). Wispr Flow's own API needs organization approval.

## Goals

1. Mixed-language lines act correctly in both screen languages: Devanagari-written English words are read as English.
2. New commands: all stock (opens Stock and says the summary), low stock (names what is low or out), the day summary
   said as "summary", and "माल/स्टॉक आ गया N strips" as stock coming in (never a sale).
3. The medicine-name check only fires on a line that is just a name (plus strength, form or "है क्या"): no brand from
   everyday words.
4. A read-only AI reading (open a screen, a question) runs without "सही है?"; anything that saves still asks.
5. Conversation: after every reply the mic opens again; it waits for the speaker to finish (about 1.2 s of quiet), and
   closes quietly after silence, "बस/रुको", or ✕. A stuck browser voice is detected once and not waited on again.
6. Listening through brain: Sarvam Saaras v4 codemix with the shop's medicine names as key terms; Groq Whisper
   (mixed-language hint) when Sarvam fails; Chrome's recognizer when brain is unreachable.
7. Speaking through brain: Sarvam Bulbul v3; the browser voice when brain cannot.

## Non-goals

- Wispr Flow's API (needs approval); talking over the app while it speaks (echo); streaming transcription.

## Anti-goals

- A key reaches the browser; a transcript or reply text is logged; `docker compose up` stops working without keys
  (no keys means Chrome's recognizer and voice, as today); anything saved without a yes.

## Design

- `src/domain/intents.ts`: a Devanagari-English word map applied when a line is split (numbers, add, remove, new,
  sales, summary, payment, customer, medicine, return, rupees, balance, all, show, open, send, check, full, low stock);
  intents `ask.stockAll` with `kind: 'all' | 'low'`; stock-in phrases with माल/स्टॉक + आ गया.
- `src/domain/catalogue.ts`: a name-only lookup needs every word covered by the brand, a number, a unit or form, or an
  asking word; a single-word name that is a common English word needs medicine talk.
- `src/voice/conversation.ts`: replies for the new intents; AI readings run directly when read-only.
- `src/voice/session.ts` + `speech.ts`: listen again after every reply; continuous recognition with a quiet timer;
  a stuck voice is remembered for the session.
- `brain/server.mjs`: `POST /api/transcribe` (raw audio ≤ 2 MB, `?lang=&terms=`) and `POST /api/speak`
  (`{text, lang}` ≤ 600 chars, MP3 back, cached); `/health` says which are on. Keys stay in brain.
- `src/voice/cloud.ts`: records with MediaRecorder, ends on quiet (a pure, tested end-of-speech timer), Chrome's
  recognizer running alongside for live words and as the fallback text; plays brain's MP3.
- `nginx.conf.template`: `client_max_body_size 3m` and a 15 s read timeout for `/api/`.

## Approaches considered

1. Sarvam through brain, Whisper and Chrome as fallbacks (chosen): best measured code-mix output, keys stay server side.
2. Whisper only: free with the Groq key, but needs a prompt to write mixed script and slips into Urdu script.
3. Chrome only with better parsing: no new service, but no control over how mixed speech is written, and its voice is
   what broke on the founder's Mac.
