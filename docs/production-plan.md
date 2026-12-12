# Production plan: from one demo counter to thousands of shops

Written 7 Dec 2026. Every claim about the code has a file and line; every outside fact has a source. This replaces the
"What a market release needs" list in `release-plan.md` with an order, a reason and a test for each step.

## Where it stands today

What works:
- **Voice billing, stock, orders, credit and missed requests.** Rules run on the device first, then the AI picks an action from a fixed list, and every name it returns is checked again against the shop's own lists (`src/voice/understanding.ts:23`).
- **First-expiry-first-out batches.** Stock is sold from the earliest expiry first, and expired stock is skipped (`src/domain/inventory.ts:6,20`).
- **A PWA that keeps working offline** (`vite.config.ts:9-38`).
- **About 800 test cases across 79 files**, plus red-team corpora and a 2,000-line safety fuzz.

What breaks the moment a real shop uses it:

| # | Problem | Where | Effect |
|---|---|---|---|
| 1 | A shop that starts from the demo and never presses "Start empty" is replaced by a fresh demo the next day | `src/store/store.ts:60-62`, `:68` | **All real data lost overnight** |
| 2 | No export, import or backup, and `navigator.storage.persist()` is never called | `src/ui/screens/More.tsx:68-82` | A cleared browser or a lost phone loses the shop's data |
| 3 | The bill number is `bills.length + 1`, and undo deletes the bill outright | `src/ui/bill/Invoice.tsx:39`, `src/store/store.ts:343` | Numbers shift, and there is no trace for an inspector or the GST |
| 4 | The shop name is fixed. There is no GSTIN, drug licence, address or HSN, and the only price is MRP | `src/data/seed.ts:61`, `src/domain/types.ts` | Not a legal invoice. No margin, no purchase price |
| 5 | The relay has no auth, and its limits are per IP and in memory: 25 AI lines and 120 voice calls a minute **for everyone** | `brain/server.mjs:9-19,373` | A few dozen shops saturate it, and anyone can use it as a free proxy to Sarvam and Groq |
| 6 | The whole shop is one IndexedDB value, copied whole on every change, with no migrations | `src/data/db.ts`, `src/store/store.ts:28-40` | Slower as history grows. A schema change can break old data |
| 7 | No CI, no lint, no error tracking, no error boundary | (no `.github/`) | Breakage reaches shops unseen |
| 8 | "No shop data to the AI" is true for the lists, but not for everything that leaves the device | `src/voice/conversation.ts:461-462`, `src/voice/cloud.ts:55-57` | The spoken line, the last customer's name, up to 50 medicine names (as hints to Sarvam) and the reply text all leave the device. That needs consent under the DPDP Act |

## The order, and why

### Phase 0. Safe for one real shop (about one week)

Nothing here needs a server. It is what the pilot at the family pharmacy needs before it starts.

- **Fix problem 1.** A shop with any bill made after the demo day, or any record the owner added, is never treated as a demo again. Add a first-run choice: "Try the demo shop" or "Set up my shop".
- **Shop settings:** name, address, phone, GSTIN (optional), drug licence numbers, and the bill footer.
- **Stable bill numbers.** Keep a counter per financial year (`2026-27/0001`). Undo marks a bill *cancelled* and puts the stock back; it never deletes the bill.
- **Backup:**
  - call `navigator.storage.persist()`
  - "Export a backup" to a file
  - "Restore" from a file
  - a weekly nudge to send the backup to the owner's own WhatsApp
- **Versioned state with migrations**, so a later change never breaks a shop's saved data.
- **An error boundary**, plus error reporting with the shop's data scrubbed (Sentry, or a `/api/error` on the relay).
- **CI on every push:** type check, the test suite and the build.

*Done when:* a shop used for 30 days keeps every bill, and a phone reset is recovered from a backup file.

### Phase 1. Accounts, sync and a relay that knows the shop (2 to 3 weeks)

- **Phone OTP login.** A shop has an owner and staff, and staff cannot delete or see reports.
- **A small API with Postgres** (Node on Railway, as `release-plan.md` proposes):
  - Each change already passes through the activity log (`src/store/store.ts:47`). Send those entries as an operation log, keyed by device, with a running number per device.
  - The server keeps the order and sends the entries to the shop's other devices.
  - Offline first: the device keeps working and sends what is waiting when it reconnects.
- **Store records one per row in IndexedDB** (bills, stock, ledger), not as one blob.
- **The relay:**
  - checks a shop token on every call
  - allows only the app's own origin (CORS)
  - limits per shop in Redis or Postgres, so limits survive a restart and work across copies
  - logs the cost per shop and per day
- **Pay for the AI provider.** The Groq free tier is about 30 requests a minute, shared by everyone.
- **Privacy, as the DPDP Rules need, with most duties in force from 13 May 2027** ([PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2190014)):
  - a consent screen in Hindi
  - a privacy policy that names Sarvam and the AI host
  - deleting a customer's data on request
  - a processor agreement with each shop
  - a breach process
  - Rewrite the "no shop data" lines in the README to say exactly what leaves the device.

*Done when:* two phones in one shop see the same bill within seconds, a shop restores itself after a reinstall by OTP, and a load test of 500 simulated shops stays under the provider limits.

### Phase 2. A legal chemist's bill and register (3 to 4 weeks)

- **Prices and tax:**
  - purchase rate (PTR), MRP, discount and margin on every batch
  - GST rate per item: most medicines are 5% and 36 life-saving drugs are nil since 22 Sep 2025 ([GST Council](https://gstcouncil.gov.in/sites/default/files/2025-09/press_release_press_information_bureau_0.pdf))
  - HSN 3003/3004. Up to ₹5 crore turnover, the HSN is needed only on B2B bills ([notification 78/2020](https://gstcouncil.gov.in/sites/default/files/2024-05/notfctn-78-central-tax-english-2020.pdf)).
  - E-invoicing is not needed for B2C chemists under ₹5 crore.
- **The invoice:** batch, expiry and manufacturer on each line, which Rule 65 needs for scheduled drugs. Also the tax split, and a cancelled stamp on cancelled bills.
- **A Schedule H1 register,** filled by voice ("doctor's name?") at the moment of sale:
  - It holds the prescriber, the patient, the drug and the quantity, and is kept 3 years ([NHSRC](https://nhsrcindia.org/sites/default/files/2021-07/Attachment%20A%2C%20Schedule%20H1%20register%20and%20NDPS%20Forms.pdf)).
  - Pregabalin moved to H1 from about 16 Nov 2026 ([PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2263975)), so this is a daily need.
  - Print page-numbered pages, because inspectors expect paper.
  - Mark H, H1 and X in the catalogue.
- **Returns and refunds** (a credit note), **near-expiry returns to the supplier**, **split payments** (cash plus UPI plus credit), and a **dynamic UPI QR** with the exact amount.
- **Printing:** a PDF shared through the phone's share sheet (free, no WhatsApp API cost), and a 58 mm Bluetooth thermal printer.
- **GST reports:** a sales register and an HSN summary in CSV for the shop's accountant, then a Tally export.

*Done when:* an accountant files a month's GSTR-1 from the export with no edits, and a mock inspection finds the H1 register complete.

### Phase 3. Setup in minutes, not days (2 to 3 weeks)

A new shop has 2,000 to 6,000 items. Typing them by voice one at a time is the biggest barrier to adoption.

- **Opening stock from CSV or Excel**, read back by voice.
- **A supplier bill photo or PDF into stock:** each line's medicine, batch, expiry, rate and quantity. The voice reads it back and the owner says yes. Marg already does this ([margcompusoft.com](https://margcompusoft.com/pharmacy-software.html)), so it is table stakes.
- **Barcode scanning** with the phone camera.
- **Fix the catalogue licence and freshness.**
  - Today it is a Kaggle scrape under CC BY-SA with 2022 prices (`src/domain/catalogue.ts:1-3`).
  - Build a refresh pipeline from NPPA ceiling prices ([Pharma Sahi Daam](https://nppaipdms.gov.in/NPPA/PharmaSahiDaam/searchMedicine)) and the Jan Aushadhi list (2,110 medicines), and let each shop's own purchases correct it.
  - Find substitutes by matching salt, strength and form.

### Phase 4. Voice that holds up at a busy counter (runs alongside the other phases)

- **Measure before tuning.**
  - Record real counter audio at the pilot shops, with consent.
  - Build a test set of about 1,000 lines.
  - Track word error, the right action, the right medicine and quantity, and how often the shop says no at the confirm step.
  - Sarvam publishes 11.8% word error on Hindi ([docs](https://docs.sarvam.ai/api/getting-started/models/saarika)), but there is no figure for noisy shops.
- **Cost per shop.**
  - Sarvam speech to text costs ₹0.49 a minute ([pricing](https://www.sarvam.ai/api-pricing)).
  - 100 bills a day at 10 seconds each is about 500 minutes a month, or about ₹250 a shop a month.
  - Cut the cost three ways:
    - cache the voice for fixed replies
    - send only the speech, not the silence
    - try AI4Bharat IndicConformer on the device (open licence, 22 languages, a 30M real-time model, [GitHub](https://github.com/AI4Bharat/IndicConformerASR))
- **Grow the rule corpus** from lines the AI had to handle, so fewer lines need the AI each week.
- **Make adding a language a table change.**
  - Today there are about 197 inline `L('hi','en')` calls plus `src/i18n/strings.ts`.
  - Move them to keyed strings before adding Marathi, Bengali or Tamil.

### Phase 5. Running it and getting it out

- **Operations:**
  - deploy automatically from GitHub, with a staging environment
  - uptime alerts on both services
  - security headers in nginx (CSP, HSTS)
  - Docker health checks
  - split the code: the main JS is 775 KB, including a 174 KB brand list
  - daily database backups
- **A Play Store listing** as a Trusted Web Activity, a Hindi onboarding video and a WhatsApp help number.
- **Measures for the pilot:**
  - share of bills made by voice
  - medicines asked for but not stocked, per week
  - shops still active after 30 days
  - support calls per shop

## The competition, checked 7 Dec 2026

| Product | What matters | Price |
|---|---|---|
| Nesayo ([nesayo.com](https://nesayo.com)) | **Already sells voice billing (beta) in Hindi, English and Hinglish with a confirm step**, plus an H1 log, a credit ledger, "sales lost to stock-outs" and expiry returns. A web app with data on its servers | Billing free; ₹249 and ₹549 a month |
| Marg ERP | About 1.75 lakh chemists. Has "Promise Order" (medicines asked for, not stocked), bill photo to stock, UPI QR (MargPay) and GST returns | ₹5,550 to ₹26,000 + GST, cloud ₹7,500 a year |
| GoFrugal, Vyapar | Desktop or app billing with batches, expiry and an H1 block | About ₹4,400 to ₹25,000 a year |

**What is left that is DawaDaar's own:**
- Voice is the whole product, not a beta add-on. It works with no keys and no network, and the data stays on the device unless the shop turns on sync.
- Missed requests drive the order list automatically, instead of sitting in a log.
- It reaches shops through the distributor's weekly route.

Phase 0 to Phase 2 is what reaches parity with Nesayo and Marg. The voice and offline lead only counts once the bill is legal.

## First two weeks, if starting tomorrow

1. Phase 0 in full: the demo fix, settings, bill numbers, backup, migrations, error reporting and CI.
2. Shop tokens, CORS and paid AI provider limits on the relay.
3. A pilot at one shop with written consent to record, to start the real-audio test set.
4. A design for the sync API and the H1 register, written and reviewed before any code.
