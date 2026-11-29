# Medicine catalogue verifier: design

Date: 29 Nov 2026. Approved in chat by the founder ("Yes, build it"), with the dataset download approved separately.

## Why

Today a medicine name is only checked against the shop's own list (40 medicines in the demo). Nothing knows what a real medicine is, so:
- a real medicine the shop does not stock ("Augmentin 625") gets "समझ नहीं आया", and the missed sale is lost;
- a strength that does not exist ("Pantocid 50") cannot be told apart from one that exists but is not stocked ("Pantocid 20");
- a junk name ("एम वेरी क्रेजी अबाउट") can be saved as a new medicine from the form.

## Goals

1. **Voice:** a real medicine the shop does not stock is recognised: "ऑगमेंटिन 625 डुओ दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर मिस नोट करूँ?" Yes adds it to the shop's list (details from the catalogue, no stock) and records the missed sale through the existing "नहीं है" flow, which then offers to put it on the order.
2. **Voice:** a stocked brand at another strength says whether that strength exists: "पैंटोसिड 50 आती ही नहीं (20, 40, 80 आती है)। पैंटोसिड 40 है, एक पत्ता दे दूँ?"
3. **Form:** the new-medicine name is checked. Found: a line shows the real product (name, maker, salt, pack, MRP) and fills empty fields. Not found: a warning with up to 3 close real names to pick, and saving needs an explicit "यह नई दवा है" tick.

## Non-goals

- No change to billing, stock or the AI step. The AI stays limited to the shop's own list (a model invents plausible medicine names, so it cannot be the verifier).
- No Hindi names in the catalogue (the dataset is English). Hindi speech is matched through the existing transliteration.
- No price authority: catalogue MRPs are from Nov 2022 and only fill an empty field, editable.

## Anti-goals

- A normal Hindi word, chit-chat or a non-shop line is taken for a medicine. Every red-team "must not act" line and every non-shop line in the AI test must still get no catalogue hit.
- Anything is saved without a yes.
- The app stalls or breaks offline: a catalogue that cannot load means "no hit", and the form says the check could not run instead of blocking.
- First load gets heavier: the catalogue is fetched only when needed, never precached.

## Approaches

1. **Bundled catalogue, split by sound (chosen).** 241,925 medicines still sold, 132,361 brands, from the A-Z Medicine Dataset of India (CC BY-SA 4.0). One file per first consonant of the brand's sound skeleton (the same `skeleton()` the matcher uses, so "क्रोसिन" and "crocin" land in the same file). A lookup fetches one file of roughly 1 MB (about 150 KB compressed) and the browser caches it.
2. One file: 21 MB of JSON (2.7 MB compressed) to download and parse on a phone. Rejected.
3. Ask the AI whether a name is real. Rejected: it makes names up.

## Design

- `scripts/catalogue.py` builds `public/catalogue/<key>.json` from the CSV: `{ brand: [[label, form, unit, packSize, salt, mrp, makerIndex], ...] }` plus a `makers.json`. Label drops the form word ("Pantocid 20 Tablet" is "Pantocid 20").
- `src/domain/catalogue.ts` (pure, tested on a fixture):
  - `catalogueKey(word)`: the file a spoken or typed word belongs to.
  - `findInCatalogue(tokens, shards)`: the best brand hit for a line. A token counts only if it is 4+ letters, not a number or a known common word (the matcher's never-a-medicine list), its skeleton equals the brand's, and its word score is at least 0.85. A number after the brand picks the product ("augmentin 625"); otherwise the products are listed.
  - `lookupName(name, shards)` for the form: found product(s), or up to 3 close names.
- `src/voice/catalogueLoader.ts`: fetches and caches shards; any failure is an empty shard.
- `handleAsync` order for a line the rules miss: catalogue (a real but unstocked medicine) first, then the AI. The `notStocked` reply gains "आती ही नहीं" when the catalogue has no such strength.
- The service worker does not precache `catalogue/`; it is cached when first used.
- README credits the dataset (CC BY-SA 4.0); the catalogue files keep that licence.

## Left to the builder

Exact copy wording within the examples above; shard key details; how many products to list when no number is said (3).
