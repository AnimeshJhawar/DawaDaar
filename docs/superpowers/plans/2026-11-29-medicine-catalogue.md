# Medicine catalogue verifier: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline, one final review). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Recognise real medicines the shop does not stock, say whether a strength exists, and check new-medicine names, using a bundled catalogue of Indian medicines.

**Architecture:** A build script splits the dataset into small JSON files keyed by the first consonant of each brand's sound skeleton. A pure module matches a line or a typed name against loaded files; a loader fetches and caches files on demand. `handleAsync` consults the catalogue before the AI; the form consults it as the name is typed.

**Tech Stack:** Python 3 (build script, standard library only), TypeScript, React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-medicine-catalogue-design.md`

## Global Constraints

- No em dashes. Commits as Animesh Jhawar, no AI attribution lines.
- `docker compose up` still works with no keys; the catalogue is static files under `public/catalogue/`.
- Not precached by the service worker (`globPatterns` already excludes `.json`); runtime-cached when used.
- Catalogue hits need: token of 4+ Latin letters, not in the matcher's never-a-medicine list, skeleton equal to the brand's, word score >= 0.85.
- Every red-team "no_action" line and every non-shop line in `tests/brain-eval.test.ts` gets no catalogue hit.
- Nothing is saved without a yes; a load failure is "no hit".

## Review Focus

1. Common Hindi words (थोड़ा, जल्दी, बारिश, होमवर्क) or English filler matching a brand in a 132K-brand list (test over the corpora's no_action lines with the real shards).
2. A line the rules already understand never reaches the catalogue (it only runs on `unclear` without `notStocked`... except to enrich the `notStocked` reply).
3. Offline or a 404 shard: voice falls back to the AI/miss reply, the form says the check could not run and still saves.
4. Adding an unstocked medicine by voice creates one medicine, not a duplicate on a second yes.
5. A typed name with a strength ("Pantocid 20") in the form matches the product, not just the brand.

---

### Task 1: Catalogue files and pure lookup

**Files:** `scripts/catalogue.py` (shards + `makers.json`), `public/catalogue/*.json`, `src/domain/catalogue.ts`, `tests/catalogue.test.ts`, `tests/fixtures/catalogue/*.json` (tiny shards: pantocid, augmentin, crocin).

**Produces:**
- `type Product = { label: string; form: string; unit: 'strip' | 'bottle' | 'tube'; packSize: number; salt: string; mrp: number; maker: string }`
- `type Shard = Record<string, [string, string, string, number, string, number, number][]>`
- `catalogueKey(word: string): string | null` (first char of `skeleton(latin(normalize(word)))`, null if empty)
- `findInCatalogue(tokens: string[], get: (key: string) => Shard | undefined, makers: string[]): { brand: string; products: Product[]; picked: Product | null; said: string } | null`
- `lookupName(name: string, get, makers): { found: Product[]; close: string[] }`
- `strengthsOf(products: Product[]): number[]` (numbers in labels, else from the salt for one-salt products)

- [ ] Tests: "augmentin 625" picks Augmentin 625 Duo; "ऑगमेंटिन" finds the brand with no pick; "पैंटोसिड 50" has strengths [20, 40, 80] and no pick; corpora no_action lines and the eval's non-shop lines give null against the real shards; `lookupName('Pantocid 20')` finds Pantocid 20; `lookupName('Pantocd')` gives close ["Pantocid"]; junk "Very Crazy About" finds nothing.

### Task 2: Voice

**Files:** `src/voice/catalogueLoader.ts` (`loadShards(keys, fetchImpl?)`, cache, failures are empty), `src/voice/conversation.ts`, `tests/catalogue-voice.test.ts`.

- [ ] Tests (conversation with an injected catalogue): "augmentin 625 hai kya" asks "...लिस्ट में नहीं है। लिस्ट में जोड़कर मिस नोट करूँ?"; yes adds one medicine with the catalogue's salt, pack and MRP, records one demand, then offers the order; no adds nothing; the AI is not asked when the catalogue hits; with the catalogue failing the AI is asked as before; "पैंटोसिड 50" reply contains "आती ही नहीं" and "20, 40, 80".

### Task 3: Form

**Files:** `src/ui/forms/MedicineForm.tsx`, `src/i18n/strings.ts`.

- [ ] Browser check on the built app: typing "Pantocid 20" shows the real product and fills salt, pack 15, MRP 115; "Very Crazy" shows the warning and Save stays disabled until "यह नई दवा है" is ticked; offline shows "जाँच नहीं हो सकी" and Save works.

### Task 4: Ship

- [ ] README credit, QC report lines, full suite, final review (fresh reviewer), deploy Netlify, live check, push branch. Merge to main only with the founder's OK.
