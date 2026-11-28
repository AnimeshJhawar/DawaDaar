# Dawadar: voice-first pharmacy POS (design)

Date: 2026-11-28. Status: draft for approval.

## 1. Intent and why

Dawadar (दवादार, "keeper of medicines") is a point-of-sale and stock app for small pharmacies in Indian tier 2 and tier 3 towns, where the main task is done by speaking. Today the counter helper types into desktop billing software, writes on paper, or relies on memory. Our owner's field research (47 pharmacies in MP, Chhattisgarh and Rajasthan) found helpers have no time to learn software, work in Hindi, have unreliable internet, and only notice a stockout after a customer asks (owners estimate 5 to 6 missed requests a week).

The product goal: everything a helper does at the counter (bill a customer, receive stock, note a shortage, check a stock level, record udhaar) can be done by one spoken line in Hindi or English, with a tap path for every step.

It is entered in the Scaler x Wispr Flow "India Runs on Voice" hackathon, Round 2, theme Healthcare access. The brief: "The main task in your product is done by speaking. Think of something people in India do today by typing, tapping or filling forms, and make it work by voice." The owner wants a full working application, not only one flow.

## 2. Goals

1. Voice billing is the core: a multi-item bill from one or more spoken lines, priced from stock, stock deducted earliest-expiry first, payment mode spoken, bill shareable on WhatsApp.
2. Every feature below works end to end with real saved data, on phone and desktop, in Hindi and English.
3. The app opens straight into a stocked demo shop so a judge can try any feature within seconds.
4. Works offline after first load and installs to the home screen (PWA).
5. Starts with `docker compose up` on port 3000 with no keys and no `.env`; also live on Netlify.

## 3. Non-goals

GST e-invoice filing and GST breakup on the bill (MRP is shown as inclusive of taxes), Schedule H/H1 registers, real payments or UPI collection, multiple shops, staff logins, cloud sync between devices, printing, barcode scanning, bill-photo OCR.

## 4. Anti-goals (failure even if it "works")

- A wrong medicine or quantity saved silently. Every save is read back or shown, weak matches are confirmed, look-alikes are never picked silently.
- A judge opens the link and sees an empty or broken screen.
- Voice that only works for the builder's exact phrasing. Grammar must accept natural Hindi, Hinglish and English variants.
- Demand data polluted: a missed sale, a stock-out and a reorder stay separate records.

## 5. Constraints

- Hackathon rules: public GitHub repo, `docker-compose.yml` exposing the app on a port, starts without secret keys, about 300+ lines of own code written during the hackathon, YouTube demo up to 3 minutes, text-based pitch deck PDF. Submission closes 30 Nov 2026, 11:59 pm IST; judges test links until 2 Dec.
- Speech uses the browser's Web Speech API (recognition and synthesis). Recognition works in Chrome and Edge on desktop and Android, and partly in Safari; not in Firefox. Every voice action therefore has a tap equivalent, and an unsupported browser shows a one-line notice.
- Recognition needs a secure context (https or localhost) and, in Chrome, an internet connection; the rest of the app works offline.
- Commits are authored as Animesh Jhawar (GitHub noreply), with no AI attribution lines.

## 6. Approaches considered

1. Extend the existing plain-JavaScript prototype. Fastest start, but a full POS with many screens becomes hard to keep correct.
2. **Chosen:** rebuild as an installable offline web app (PWA) with all data on the device (IndexedDB). No server, no keys, no login; Docker and Netlify stay simple. Trade-off: no sync between a helper's phone and the owner's laptop.
3. Full stack with a server and database. Gives sync and staff accounts, but needs hosted infrastructure, more parts that can fail during judging, and server-side speech would need keys judges will not have.

The owner picked 2.

## 7. Features and voice grammar

One persistent voice bar on every screen (hold-to-talk mic, what was heard, the spoken and written reply, and answer buttons). The parser routes a line to the right intent regardless of the current screen. Examples are given in both languages; the parser accepts Devanagari and Latin script for Hindi, and Hinglish.

| Feature | Hindi example | English example | Result |
|---|---|---|---|
| Add to bill | दो पत्ते डोलो, एक क्रोसिन | two strips dolo and one crocin | Items added to the open bill at batch MRP |
| Remove from bill | क्रोसिन हटाओ | remove crocin | Line removed |
| Bill total | कुल कितना हुआ | what is the total | Total spoken |
| Finish bill | नकद / UPI से / शर्मा जी के खाते में | cash / UPI / put it on Sharma's account | Bill saved after a read-back yes; stock deducted earliest expiry first; offer WhatsApp share |
| Cancel bill | बिल रद्द करो | cancel the bill | Open bill cleared after yes |
| Missed sale | डोलो नहीं है | no dolo / dolo not available | Demand record |
| Out of stock in a bill | (automatic) | (automatic) | Demand record for the missing quantity, same-salt substitute in stock offered, then "ऑर्डर में डालूं?" (add to order book only on yes). Partial stock: "सिर्फ 2 हैं, 2 दे दूं?", the rest is a demand record |
| Stock-out | डोलो खत्म | dolo is finished | Stock-out record; if stock shows more than zero, ask whether to set it to zero |
| Stock in | लक्ष्मी ट्रेडर्स से पचास पत्ते डोलो आए, बैच AB12, एक्सपायरी मार्च 2027 | fifty strips of dolo from Lakshmi Traders, batch AB12, expiry March 2027 | New batch after read-back; missing supplier or expiry is asked; batch may be skipped ("बैच बाद में"); closes the matching open order line |
| Order | डोलो बीस पत्ते मंगवाने हैं | order twenty strips of dolo | Order book line (quantity change asks old vs new) |
| Order list | आज की लिस्ट / ऑर्डर लिस्ट | order list | Read per supplier, share on WhatsApp, mark sent only after a yes |
| Stock question | डोलो कितना बचा है | how much dolo is left | Spoken stock and nearest expiry |
| Sales question | आज की सेल कितनी हुई | today's sales | Spoken total and bill count |
| Expiry question | क्या एक्सपायर होने वाला है | what is expiring | Batches expiring within 60 days |
| Substitute question | डोलो का कोई और है | substitute for dolo | Same-salt medicines in stock |
| Udhaar given | शर्मा जी का दो सौ उधार | Sharma owes two hundred | Ledger entry after yes |
| Udhaar paid | शर्मा जी ने सौ दिए | Sharma paid one hundred | Ledger entry after yes |
| Udhaar question | शर्मा जी का कितना बाकी | how much does Sharma owe | Spoken balance |
| Navigate | स्टॉक दिखाओ / ऑर्डर दिखाओ | show stock / show orders | Opens the screen |
| Customer refill | (customer screen voice note) | (same) | Request answered per medicine with है / नहीं; each नहीं is a demand record |
| Undo | (activity list button) | (same) | Reverts the record |

Rules carried over from the tested prototype: matching only against the shop's medicine list (Latin and Devanagari names, generic salt names, sound-alike skeleton plus edit distance); a weak match asks "डोलो 650?" first; when a question is pending only its answers are accepted; two medicines in one line are handled in turn.

Number rules (settled after review):
- Numbers are parsed as words or digits in Hindi and English up to lakhs, including compounds (डेढ़ सौ, ढाई सौ, साढ़े तीन सौ, दो हज़ार, two hundred fifty).
- In bill, order and stock-in lines, a number counts as a quantity when it sits directly before a unit word or directly before a medicine name ("एक क्रोसिन"). No number means quantity 1 in a bill; stock-in and order lines without a quantity ask for it.
- A number belongs to a medicine name when it is that medicine's variant (650, 10, LC); after "बैच/batch" it is a batch code; after "एक्सपायरी/expiry" it is a month and year; after a person's name in udhaar lines it is a rupee amount.
- Saying "हटाओ/remove" or a payment word never adds an item.

## 7a. Decisions settled after review (builder's calls, for the owner to check)

1. Units and loose tablets: stock is kept in the smallest sellable unit. Strip medicines have a pack size (tablets per strip, usually 10, 15 or 20) and can be sold by strip (पत्ता) or loose tablet (गोली); MRP is per strip and the per-tablet price is MRP divided by pack size. Bottles and tubes are sold whole. Boxes are not a sales unit.
2. Creating things: suppliers and udhaar customers can be created by voice with a confirm ("नया ग्राहक शर्मा जी, जोड़ दूं?"). A new medicine is added on a tap form (name, Hindi name, salt, unit, pack size, MRP, reorder level); if a spoken stock-in names an unknown medicine, the app offers to open that form pre-filled. "Start empty" keeps the medicine catalogue's add form available so an empty shop is usable.
3. Out-of-stock lines in a bill create a demand record only; the order book line needs a spoken or tapped yes, with the medicine's reorder level as the suggested quantity.
4. MRP on stock-in: copied from the medicine's latest MRP and included in the read-back; the helper can override by saying "MRP पैंतीस". Purchase cost is not recorded.
5. Build order, so each layer ships working before the next starts: (1) app shell, language switch, demo seed, voice bar and billing with stock deduction, Docker and Netlify; (2) stock-in, stock screen, add medicine; (3) order book and demand; (4) questions and udhaar; (5) insights; (6) customer refill and activity polish. The pitch deck and demo script are separate deliverables after the build; the README is part of the build.

## 8. Screens

Mobile: bottom navigation; desktop (wide screens): left sidebar and a two-column layout where the bill or list sits beside the voice panel.

1. Home: today's sales, bills, missed requests, low stock and near-expiry counts; quick actions (New bill, Stock in, Order book); recent activity.
2. Bill (core): open bill lines with quantity, MRP and amount, editable by tap; payment buttons; recent bills with WhatsApp share.
3. Stock: searchable medicine list with stock, nearest expiry, low and near-expiry filters; medicine detail with batches; Stock-in form.
4. Orders: order book grouped by supplier with share and mark-sent; missed-demand counts per medicine.
5. Udhaar: customers with balances, ledger per customer, WhatsApp reminder.
6. Insights: today and 7-day sales chart, top sellers, most-missed medicines.
7. More: activity log with undo, customer refill requests, language switch, reset demo data or start empty.

Customer refill mode stays a separate screen reachable from More, as in the prototype.

## 9. Language

A हिंदी / English switch changes all screen text, the recognition language (hi-IN or en-IN) and the reply voice. The parser accepts both languages in either mode. Replies are one short sentence in the selected language. If no voice exists for the language, replies are text only.

## 10. Data (IndexedDB, versioned)

- medicines: id, name, nameHi, salt, unit (strip, bottle, tube), packSize (tablets per strip; 1 otherwise), mrp (per strip or piece), reorderLevel (in strips or pieces), defaultSupplierId, aliases.
- batches: id, medicineId, batchNo, expiry (month), qty (in tablets for strip medicines, pieces otherwise), mrp, supplierId, receivedAt.
- bills: id, time, lines (medicineId, batchId, qty, mrp, amount), total, payment (cash, upi, udhaar), customerId.
- demand, stockouts, orders (medicineId, qty, supplierId, status open, sent, received), suppliers, customers, ledger, requests, activity (with undo data).

Demo seed: "Balaji Medical Store" with about 40 common medicines (brand, Hindi name, salt), 1 to 3 batches each (some low, some expiring within 60 days), 3 suppliers, 7 days of past bills, 4 udhaar customers, a few missed requests. Seeded on first run; "reset demo" and "start empty" in More.

## 11. Look

My call: deep pharmacy green (#0B6E4F) for trust, saffron accent (#F2A33A) for the mic and primary actions, warm off-white background, dark mode supported. Font: Mukta (one family covering Devanagari and Latin), bundled so it works offline. Large touch targets, 18px minimum body text. The pitch deck uses the same palette and font.

## 12. Tech

Vite, React and TypeScript; Tailwind CSS; a small store over IndexedDB; vite-plugin-pwa for offline and install; Vitest for the parser and store logic. Docker: multi-stage build (Node build, nginx serving the build with SPA fallback) on port 3000. Netlify: deploy the build folder with an SPA redirect. The existing parser is ported to TypeScript and extended for English and the new intents.

## 13. Verification

- Unit tests: parser (Hindi Devanagari, Hinglish, English, every intent above, number words, units, ambiguity, multi-medicine) and store logic (earliest-expiry deduction across batches, out-of-stock path, undo for each record type, quantity replace).
- In-browser runs of every flow through a test hook, on phone and desktop widths, in both languages, with no console errors.
- Fresh clone from GitHub, `docker compose up --build`, page and assets served on port 3000.
- Netlify live link checked over https in a real browser.
- Not verifiable by the builder: real microphone accuracy in a noisy shop; the owner tests this while recording the demo.

## 14. Left to the builder

Component structure, exact layouts within the screen list above, chart implementation, exact demo medicine list and prices (realistic Indian MRPs), wording of replies within the rules above.
