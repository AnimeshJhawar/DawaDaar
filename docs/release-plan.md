# From demo to a product a pharmacy can rely on

## How the demo works today (and why)

Anyone who opens the link gets their own demo shop, "Balaji Medical Store": 40 medicines, a month of bills, suppliers and credit customers. Everything they do is real. Bills take stock, the ledger changes, orders are created, and every action shows in the activity list with undo. All of it is saved in their own browser (IndexedDB), so it survives a reload, and "Reset demo shop" on the More screen starts over.

The shop's data never leaves the device; a small relay (`brain/`) holds the only keys:
- Two people testing at the same time never see each other's changes.
- Nothing can go down during a demo: everyday lines are understood on the device, with no network and no cost.
- Speech is Sarvam (Saaras v4 to hear, Bulbul v3 to speak, streamed); if Sarvam stops, Groq Whisper and then the browser's own speech take over.
- Unclear lines go to an open AI model on Groq (OpenRouter free models as backup), with no shop data; if it stops, the app asks a question back.
- `docker compose up` runs the app with no keys at all.

## Deploying on Railway (static app, today)

1. In Railway: New Project, then "Deploy from GitHub repo", then `AnimeshJhawar/dawadar`.
2. Railway finds the `Dockerfile` and builds it. It sets `$PORT`, which the image already listens on (tested). No variables are needed.
3. Under Settings, then Networking, click "Generate Domain". That gives an https link, which the microphone needs.
4. A Postgres database is not needed yet: the app stores data in the browser. Add it together with the sync service below.

## What a market release needs

**1. Accounts and cloud backup (the first must-have)**
- Phone-number login with OTP.
- A small API on Railway (Node + Postgres) that receives each shop's records and sends them to the shop's other devices.
- Sync design: every change is already an entry in the activity log. Send those entries to the server, keep the last write per record, and keep the app working offline.
- Without this, a lost or reset phone loses the shop's data.

**2. Pharmacy compliance**
- Proper GST invoices: GSTIN, HSN code, tax split, and the drug licence number on the bill.
- A Schedule H / H1 register (doctor, patient, quantity) where the law needs it.
- An optional prescription photo.

**3. Privacy**
- Consent, a privacy policy and data deletion, in line with India's DPDP Act 2023. Customer names and phone numbers are personal data.

**4. Voice that holds up at a busy counter**
- The rules are tested against 290 blind red-team lines (99%) and a safety fuzz. Keep growing that corpus from real counter recordings.
- The AI backup (open-source model via the relay) only rewrites lines the rules miss, and always asks for a yes. Measure it on real speech before relying on it.
- Test the browser's recognition against Sarvam Saaras or Bhashini on real counter audio, and pick by accuracy and cost per minute.
- The speech code is already isolated in `src/voice/speech.ts`.

**5. Getting the shop's data in**
- Import the medicine list and opening stock from a CSV or the distributor's catalogue, so the owner does not type 500 medicines.
- Barcode scanning for stock in.
- Photograph the distributor's invoice to fill in stock in (medicine, batch, expiry, MRP), read back and confirmed by voice. Not in this build: it needs a vision model and adds a dependency; voice stays the core.

**6. Counter hardware and payments**
- Bluetooth thermal printer receipts.
- A dynamic UPI QR on the bill.

**7. Running it**
- Error monitoring.
- Privacy-friendly usage analytics.
- Daily database backups.
- An uptime alert.

**8. Distribution**
- A Play Store listing, by wrapping the installable web app (Trusted Web Activity).
- Hindi onboarding: a 60-second video and a WhatsApp help number.
- The Help page in the app is the start of this.

**9. Pricing**
- Billing by voice stays free.
- Charge for cloud backup, multiple devices and GST invoices.

## Suggested order

Accounts and sync first, then GST invoices, data import, printing and UPI QR, then the store listing. The pilot with one shop (the founder's father) can start on the current version straight away, as long as the shop keeps a written backup until sync exists.
