# Dawadar Voice-First Pharmacy POS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Dawadar as an installable, offline, bilingual (Hindi/English) voice-first pharmacy POS where billing, stock-in, orders, questions and udhaar all work by one spoken line, with a tap path for every step.

**Architecture:** Pure TypeScript domain modules (numbers, matching, intents, inventory, ledger, insights) hold all logic and are unit tested. A small store keeps the whole app state in memory, persists it to IndexedDB, and exposes actions with undo. A conversation manager turns parsed intents into store actions, spoken replies and pending questions. React screens and one persistent voice bar sit on top. No server.

**Tech Stack:** Vite 8.3.8, React 19.3.1, TypeScript 6.0.3, Tailwind CSS 4.3.5 (`@tailwindcss/vite` 4.3.5), vite-plugin-pwa 2.0.0, idb 8.0.4, @fontsource/mukta 5.3.0, lucide-react 1.73.0, Vitest 5.1.0, fake-indexeddb 6.2.8, nginx 1.27-alpine, node 22-alpine (build stage).

**Spec:** `docs/superpowers/specs/2026-11-28-dawadar-pos-design.md`

## Global Constraints

- Pin every dependency to the exact versions above (no `^`).
- Repo: `/Users/admin/workspace/dawadar`. Commit author is the repo-local identity already set (Animesh Jhawar, GitHub noreply). Commit messages carry no AI attribution or co-author lines.
- No em dashes anywhere (code comments, UI copy, README, commit messages).
- App must start with `docker compose up --build` on port 3000 with no keys and no `.env`.
- Colours: green `#0B6E4F`, saffron `#F2A33A`, background `#F7F5F0` (light), dark mode supported. Font: Mukta, bundled. Body text at least 18px, touch targets at least 44px.
- Every voice action has a tap equivalent; every save is read back or shown; weak matches are confirmed; look-alikes are never picked silently.
- Demand, stock-out and reorder are separate record types; none creates another without a yes.
- Speech: Web Speech API only. Recognition language `hi-IN` in Hindi mode and `en-IN` in English mode; the parser accepts both languages in either mode.
- Stock quantities are stored in base units: tablets for strip medicines, pieces otherwise. MRP is per strip or piece.

## Review Focus

1. Speech output with glued or hyphenated tokens and mixed digits ("डोलो-650", "Dolo650", "डोलो ६५०") should still match Dolo 650. Test in Task 2.
2. Mic permission denied, or a browser without SpeechRecognition (Firefox, some Safari): the app stays fully usable by tap and shows a one-line notice. Test in Task 7.
3. Switching screen or language while a question is pending: the pending question stays answerable or is cleanly cancelled, never answered by an unrelated line. Test in Task 6.
4. Undoing a stock-in after part of that batch was sold must not make stock negative: undo is refused with a spoken reason. Test in Task 5.
5. IndexedDB unavailable (private browsing): the app falls back to memory with a notice and every flow still works for the session. Test in Task 5.

---

## File Structure

```
index.html                     Vite entry
vite.config.ts                 React, Tailwind, PWA plugin, Vitest config
src/main.tsx                   mounts <App/>
src/styles.css                 Tailwind import, Mukta, colour tokens, dark mode
src/domain/types.ts            all shared types
src/domain/numbers.ts          Hindi/English number words and compounds
src/domain/match.ts            normalize, toLatin, skeleton, findMedicine, matchName
src/domain/intents.ts          interpret(): text -> Intent
src/domain/inventory.ts        stock, FEFO deduction, low stock, near expiry, substitutes
src/domain/ledger.ts           udhaar balances
src/domain/insights.ts         sales by day, top sellers, most missed
src/data/seed.ts               demo shop "Balaji Medical Store"
src/data/db.ts                 IndexedDB load/save with memory fallback
src/store/store.ts             AppState, actions, undo, subscribe
src/voice/speech.ts            listen/speak wrappers, capability checks
src/voice/conversation.ts      intent -> actions, replies, pending questions
src/i18n/strings.ts            UI strings in hi and en
src/ui/App.tsx                 layout: sidebar (desktop), bottom nav (mobile)
src/ui/VoiceBar.tsx            persistent mic, heard text, reply, answer buttons
src/ui/screens/{Home,Bill,Stock,Orders,Udhaar,Insights,More,Customer}.tsx
src/ui/forms/{MedicineForm,StockInForm}.tsx
tests/*.test.ts                Vitest suites
Dockerfile, nginx.conf, docker-compose.yml, public/_redirects
```

The old prototype files (`index.html` as written, `app.js`, `parser.js`, `test.js`) are replaced; their 41 test lines are ported into Tasks 2 and 4.

---

### Task 1: Scaffold, look, Docker and Netlify shell

**Files:**
- Delete: `app.js`, `parser.js`, `test.js`, old `index.html`
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/styles.css`, `src/ui/App.tsx` (placeholder "Dawadar" heading), `Dockerfile`, `nginx.conf`, `public/_redirects`, `tests/smoke.test.ts`
- Modify: `docker-compose.yml`, `.dockerignore`, `.gitignore` (add `dist`, `node_modules`)

**Interfaces:**
- Produces: npm scripts `dev`, `build` (`tsc --noEmit && vite build`), `test` (`vitest run`), `preview`. CSS variables `--green`, `--saffron`, `--bg`, `--ink`, `--card`, `--muted` with dark-mode values.

- [ ] **Step 1:** Write `tests/smoke.test.ts` asserting `1 + 1 === 2`, add the files above, `npm install` with exact versions.
- [ ] **Step 2:** Run `npm test` → 1 passed. Run `npm run build` → `dist/index.html` exists.
- [ ] **Step 3:** `Dockerfile`: stage `node:22-alpine` runs `npm ci && npm run build`; stage `nginx:1.27-alpine` copies `dist` and `nginx.conf` (`try_files $uri /index.html;`). Compose maps `3000:80`. `public/_redirects`: `/* /index.html 200`.
- [ ] **Step 4:** `docker compose -p dw-check up -d --build`, then `curl -s localhost:3000 | grep -o '<title>Dawadar</title>'` → match; `docker compose -p dw-check down`.
- [ ] **Step 5:** Commit `Scaffold Vite React app with Docker and Netlify config`.

### Task 2: Numbers and medicine matching

**Files:** Create `src/domain/types.ts`, `src/domain/numbers.ts`, `src/domain/match.ts`, `tests/numbers.test.ts`, `tests/match.test.ts`.

**Interfaces:**
- Produces in `types.ts`:
  `type Lang = 'hi' | 'en'`;
  `type Unit = 'strip' | 'bottle' | 'tube'`; `type SaleUnit = 'strip' | 'tablet' | 'piece'`;
  `interface Medicine { id: string; name: string; nameHi: string; salt: string; unit: Unit; packSize: number; mrp: number; reorderLevel: number; defaultSupplierId: string | null; variant: string[]; base: string[] }`
  (`base`: spoken name words in Latin and Devanagari, including the salt; `variant`: words that tell look-alikes apart, as in the prototype).
- Produces in `numbers.ts`: `readNumber(tokens: string[], i: number): { value: number; len: number } | null` (reads one number starting at token i, including compounds).
- Produces in `match.ts`: `normalize(text: string): string`, `toLatin(word: string): string`, `skeleton(latin: string): string`, `findMedicine(tokens: string[], meds: Medicine[]): MedMatch`, `matchName(spoken: string, names: {id: string; name: string}[]): {id: string; score: number} | null`, constants `ACCEPT = 0.72`, `SURE = 0.9`.
  `type MedMatch = { status: 'none'; guesses: Medicine[] } | { status: 'one'; medicine: Medicine; score: number; used: Set<number> } | { status: 'ambiguous'; candidates: Medicine[]; used: Set<number> } | { status: 'many'; medicines: Medicine[] }`

- [ ] **Step 1: Failing tests.** `numbers.test.ts` table: `['दो']→2`, `['डेढ़','सौ']→150 len 2`, `['ढाई','सौ']→250`, `['साढ़े','तीन','सौ']→350 len 3`, `['दो','हज़ार']→2000`, `['two','hundred','fifty']→250 len 3`, `['twenty']→20`, `['पचास']→50`, `['पच्चीस']→25`, `['35']→35`, `['३५']` after normalize →35, `['डोलो']→null`. `match.test.ts`: port the prototype's matching cases (Dolo 650 in both scripts, Montair 10 vs LC ambiguity resolved by "10"/"एलसी", paracetamol ambiguous between Dolo 650 and Crocin Advance, two medicines in "telma aur dolo dono khatam" → `many`, weak "पेंटासिड" → one with score < SURE) plus Review Focus 1: `normalize('डोलो-650')`, `'Dolo650'`, `'डोलो ६५०'` each lead `findMedicine` to Dolo 650 with score ≥ SURE; `matchName('sharma ji', [{id:'c1',name:'शर्मा जी'}])` → c1.
- [ ] **Step 2:** `npm test` → these fail (modules missing).
- [ ] **Step 3:** Port `normalize`, `toLatin`, `skeleton`, `findMedicine` from the prototype `parser.js` into TypeScript, taking the medicine list as an argument. `normalize` also splits letters from digits (`dolo650` → `dolo 650`) and hyphens into spaces. `readNumber` covers 0 to 99 in Hindi and English words, सौ/hundred, हज़ार/thousand, लाख/lakh, and डेढ़ (1.5), ढाई (2.5), साढ़े (+0.5) multipliers. `matchName` reuses the skeleton plus edit-distance score with ACCEPT as the threshold.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit `Add number reading and medicine matching`.

### Task 3: Inventory, ledger and insights logic

**Files:** Create `src/domain/inventory.ts`, `src/domain/ledger.ts`, `src/domain/insights.ts`, `tests/inventory.test.ts`, `tests/ledger-insights.test.ts`; extend `types.ts`.

**Interfaces:**
- Produces in `types.ts`: `interface Batch { id: string; medicineId: string; batchNo: string | null; expiry: string /* YYYY-MM */; qty: number /* base units */; mrp: number; supplierId: string | null; receivedAt: number }`; `interface BillLine { medicineId: string; batchId: string; qty: number /* base units */; saleUnit: SaleUnit; amount: number }`; `interface Bill { id: string; at: number; lines: BillLine[]; total: number; payment: 'cash' | 'upi' | 'udhaar'; customerId: string | null }`; `interface LedgerEntry { id: string; customerId: string; at: number; amount: number /* + owed, - paid */; billId: string | null }`; `interface Demand { id: string; medicineId: string; at: number; qty: number; source: 'counter' | 'bill' | 'customer' }`.
- Produces in `inventory.ts`: `toBase(med: Medicine, qty: number, unit: SaleUnit): number`; `stockOf(medId: string, batches: Batch[]): number`; `allocateFEFO(medId: string, qtyBase: number, batches: Batch[]): { allocations: { batchId: string; qty: number }[]; short: number }` (earliest expiry first, skips expired); `lineAmount(med: Medicine, batch: Batch, qtyBase: number): number` (MRP per strip ÷ packSize × qty, rounded to 2 decimals); `lowStock(meds, batches): Medicine[]` (stock below reorderLevel × packSize); `nearExpiry(batches, today: Date, days = 60): Batch[]`; `substitutes(med, meds, batches): Medicine[]` (same salt, other id, stock > 0).
- Produces in `ledger.ts`: `balance(customerId: string, ledger: LedgerEntry[]): number`.
- Produces in `insights.ts`: `salesByDay(bills: Bill[], today: Date, days = 7): { date: string; total: number; count: number }[]`; `topSellers(bills, meds, n = 5)`; `mostMissed(demand, meds, n = 5)`.

- [ ] **Step 1: Failing tests.** FEFO: batches B1 (expiry 2027-01, 20 tablets) and B2 (2026-12, 15 tablets), allocate 25 → `[B2:15, B1:10]`, short 0; allocate 40 → short 5; an expired batch (2026-10 with today 2026-11-28) is skipped. `toBase(Dolo packSize 15, 2, 'strip') === 30`; `toBase(..., 5, 'tablet') === 5`; `lineAmount(Dolo mrp 33, batch, 5)` = 11; `nearExpiry` includes 2027-01 with today 2026-11-28 and excludes 2027-06; `substitutes(Dolo)` returns Crocin Advance only when it has stock; `balance` of +200, -150 = 50; `salesByDay` returns 7 rows with zero-filled days.
- [ ] **Step 2:** `npm test` → fail.
- [ ] **Step 3:** Implement the signatures above.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Commit `Add inventory, ledger and insights logic`.

### Task 4: Intent parser (Hindi and English)

**Files:** Create `src/domain/intents.ts`, `tests/intents.test.ts`.

**Interfaces:**
- Consumes: Task 2 `findMedicine`, `readNumber`, `matchName`, `normalize`.
- Produces: `interpret(text: string, ctx: ParseCtx): Intent` where `ParseCtx = { pending: Pending | null; meds: Medicine[]; customers: {id: string; name: string}[]; suppliers: {id: string; name: string}[] }`, `type Pending = { kind: 'yesno' } | { kind: 'choose'; candidates: Medicine[] } | { kind: 'qty'; medicine: Medicine } | { kind: 'kind'; medicine: Medicine } | { kind: 'reply' } | { kind: 'name' } | { kind: 'payment' }`, and
  `type Intent =`
  `| { type: 'bill.add'; items: { medicine: Medicine; qty: number; unit: SaleUnit; sure: boolean }[] }`
  `| { type: 'bill.remove'; medicine: Medicine } | { type: 'bill.total' } | { type: 'bill.pay'; payment: 'cash' | 'upi' | 'udhaar'; customerName: string | null } | { type: 'bill.cancel' }`
  `| { type: 'demand'; medicine: Medicine; sure: boolean } | { type: 'stockout'; medicine: Medicine; sure: boolean }`
  `| { type: 'stockin'; medicine: Medicine | null; spokenName: string | null; qty: number | null; unit: SaleUnit | null; supplierName: string | null; batchNo: string | null; expiry: string | null; mrp: number | null }`
  `| { type: 'order.add'; medicine: Medicine; qty: number | null } | { type: 'order.list' }`
  `| { type: 'ask.stock'; medicine: Medicine } | { type: 'ask.sales' } | { type: 'ask.expiry' } | { type: 'ask.substitute'; medicine: Medicine } | { type: 'ask.udhaar'; customerName: string }`
  `| { type: 'udhaar.give' | 'udhaar.pay'; customerName: string; amount: number }`
  `| { type: 'nav'; screen: 'home' | 'bill' | 'stock' | 'orders' | 'udhaar' | 'insights' | 'more' }`
  `| { type: 'ambiguous'; candidates: Medicine[]; then: Intent } | { type: 'many'; intents: Intent[] }`
  `| { type: 'ask.kind'; medicine: Medicine } | { type: 'yes' } | { type: 'no' } | { type: 'chose'; medicine: Medicine } | { type: 'qty'; qty: number; unit: SaleUnit } | { type: 'reply'; inStock: boolean } | { type: 'name'; name: string } | { type: 'unclear'; guesses: Medicine[] }`
  (`ambiguous.then` carries the intent with the first candidate as placeholder; the conversation swaps in the chosen medicine.)

- [ ] **Step 1: Failing tests.** One test per row of the spec's grammar table, in both columns (Hindi and English), asserting `type` and key fields, for example: `'दो पत्ते डोलो, एक क्रोसिन'` → `bill.add` with Dolo 650 qty 2 unit strip and Crocin Advance qty 1 unit strip; `'two strips dolo and one crocin'` → same; `'पाँच गोली डोलो'` → Dolo qty 5 unit tablet; `'क्रोसिन हटाओ'` and `'remove crocin'` → `bill.remove`; `'नकद'`/`'cash'` → `bill.pay` cash; `'शर्मा जी के खाते में'`/`"put it on sharma's account"` → udhaar with customerName containing Sharma; `'लक्ष्मी ट्रेडर्स से पचास पत्ते डोलो आए, बैच AB12, एक्सपायरी मार्च 2027'` → stockin qty 50 strip, supplierName 'लक्ष्मी ट्रेडर्स', batchNo 'AB12', expiry '2027-03'; `'fifty strips of dolo from lakshmi traders, batch AB12, expiry march 2027'` → same; `'शर्मा जी का दो सौ उधार'` → udhaar.give 200; `'sharma paid one hundred'` → udhaar.pay 100; `'डोलो कितना बचा है'`/`'how much dolo is left'` → ask.stock; `'आज की सेल'`/`"today's sales"` → ask.sales; `'डोलो का कोई और है'`/`'substitute for dolo'` → ask.substitute; `'स्टॉक दिखाओ'`/`'show stock'` → nav stock; `'भेज दो'` with pending yesno → yes. Port the prototype's 41 lines (missed sale, look-alikes, generic name, two medicines → `many`, pending answers). Number rules from spec 7: `'भेज दो'` never yields quantity 2; `'डोलो 650 दो पत्ते'` → qty 2 not 650; no number in a bill → qty 1.
- [ ] **Step 2:** `npm test` → fail.
- [ ] **Step 3:** Implement `interpret`. Order of checks: pending answers first (yes/no words, choose, qty, kind, reply, name, payment), then navigation, questions, udhaar (a matched or new person name plus a rupee amount), payment words, remove, stock-in (from/से + आए/received or बैच/expiry present), order (मंगवा/order), stock-out (खत्म/finished), demand (नहीं है/not available), else bill.add when a medicine is found, else unclear. Keyword lists live in one `WORDS` table with Hindi (Devanagari and Latin) and English entries. Expiry month words cover Hindi and English month names; a two-digit year means 20xx.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Commit `Add bilingual intent parser`.

### Task 5: Demo seed, persistence and store with undo

**Files:** Create `src/data/seed.ts`, `src/data/db.ts`, `src/store/store.ts`, `tests/store.test.ts`; extend `types.ts`.

**Interfaces:**
- Produces in `types.ts`: `Supplier { id; name; phone: string | null }`, `Customer { id; name; phone: string | null }`, `Stockout { id; medicineId; at }`, `OrderLine { id; medicineId; qty /* strips or pieces */; supplierId: string | null; status: 'open' | 'sent' | 'received'; at }`, `RefillRequest { id; at; transcript: string; audio: Blob | null; items: { medicineId: string | null; status: 'pending' | 'hai' | 'nahi' }[] }`, `Activity { id; at; textHi; textEn; undo: UndoOp | null; undone: boolean }`, `AppState { version: 1; lang: Lang; shopName: string; meds; batches; bills; demand; stockouts; orders; suppliers; customers; ledger; requests; activity; openBill: BillLine[] }`.
- Produces in `seed.ts`: `demoState(today: Date): AppState` (deterministic: Balaji Medical Store, about 40 medicines with Hindi names, salts and realistic MRPs, 1 to 3 batches each with some low and some expiring within 60 days, suppliers Lakshmi Traders, Aastha Medicos, Shree Pharma, 7 days of bills, 4 udhaar customers, a few demand records); `emptyState(): AppState`.
- Produces in `db.ts`: `loadState(): Promise<{ state: AppState | null; persistent: boolean }>`, `saveState(state: AppState): Promise<void>` (one IndexedDB record; on any IndexedDB error, `persistent: false` and saves become no-ops).
- Produces in `store.ts`: `getState(): AppState`, `subscribe(fn): () => void`, `useAppState<T>(select: (s: AppState) => T): T` (via `useSyncExternalStore`), and actions, each logging an Activity with undo data and returning a result for the caller to speak:
  `addToBill(medId, qtyBase, saleUnit): { added: number; short: number }`, `removeFromBill(medId)`, `cancelBill()`, `finishBill(payment, customerId | null): Bill`, `recordDemand(medId, qtyBase, source)`, `recordStockout(medId, zeroStock: boolean)`, `stockIn({ medicineId, qtyBase, batchNo, expiry, mrp, supplierId }): Batch` (also marks the matching open order line received), `addOrder(medId, qty): { replaced: OrderLine | null }`, `setOrderQty(orderId, qty)`, `markSent(orderIds)`, `addLedger(customerId, amount, billId)`, `addCustomer(name)`, `addSupplier(name)`, `addMedicine(Omit<Medicine,'id'>)`, `addRequest(transcript, audio)`, `answerRequest(reqId, index, inStock)`, `undo(activityId): { ok: boolean; reasonKey?: string }`, `resetDemo()`, `startEmpty()`, `setLang(lang)`, `init(): Promise<{ persistent: boolean }>` (loads or seeds).

- [ ] **Step 1: Failing tests** (`fake-indexeddb/auto`): init seeds the demo when the database is empty; state survives a reload (save, re-import, init); `finishBill` deducts stock earliest expiry first and writes an udhaar ledger line for udhaar; `addToBill` beyond stock returns `short` and adds only what exists; `stockIn` closes an open order line for that medicine; `addOrder` on an existing open line returns `replaced` and changes nothing until `setOrderQty`; undo works for demand, stockout, bill (stock restored), stockIn, order, ledger and answerRequest; Review Focus 4: stock-in 30 tablets, bill 20 of them, undo the stock-in → `{ ok: false, reasonKey: 'undoStockUsed' }` and stock unchanged; Review Focus 5: with `indexedDB` deleted from globalThis, `init()` resolves `{ persistent: false }` and actions still work.
- [ ] **Step 2:** `npm test` → fail.
- [ ] **Step 3:** Implement. Writes are debounced 300 ms. IDs come from `crypto.randomUUID()`.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Commit `Add demo shop, IndexedDB persistence and store with undo`.

### Task 6: Conversation manager

**Files:** Create `src/voice/conversation.ts`, `src/i18n/strings.ts`, `tests/conversation.test.ts`.

**Interfaces:**
- Consumes: `interpret` (Task 4), store actions (Task 5), inventory functions (Task 3).
- Produces in `strings.ts`: `t(key: string, lang: Lang, vars?: Record<string, string | number>): string` with every UI label and reply in `hi` and `en`.
- Produces in `conversation.ts`: `type Reply = { text: string; buttons: { label: string; intent: Intent }[]; nav?: Screen; openForm?: { kind: 'medicine' | 'stockin'; prefill: Partial<Record<string, string | number>> } }` (with `type Screen = 'home' | 'bill' | 'stock' | 'orders' | 'udhaar' | 'insights' | 'more' | 'customer'` defined in `types.ts`); `handle(text: string): Reply` (parses with the current pending and runs the flow); `press(intent: Intent): Reply` (same path for buttons and taps); `cancelPending(): void`; `getPending(): Pending | null`.
  Flows (spec section 7 and 7a): weak match asks "`<name>`?" before acting; bill.add with short stock replies "सिर्फ N हैं, N दे दूं?" then on yes adds N and records demand for the rest, offers same-salt substitutes in stock, then "ऑर्डर में डालूं?" (order only on yes, suggested qty = reorderLevel); bill.pay reads back total and payment and saves on yes, udhaar with an unknown name asks "नया ग्राहक X, जोड़ दूं?"; stockin asks for missing supplier and expiry, copies MRP, reads back everything, offers the medicine form for an unknown medicine; order.add with an existing line asks old vs new; order.list reads per supplier, opens `https://wa.me/?text=` and asks "भेज दी?" before `markSent`; stockout with stock above zero asks to set it to zero; `many` processes intents in turn; `ambiguous` asks "A या B?".
- [ ] **Step 1: Failing tests** (scripted sequences on a fresh demo store, Hindi and English): a two-item bill paid in cash leaves stock lower by the right base units; partial stock path records demand for the remainder and adds no order line until yes; udhaar to a new name creates the customer only after yes; stock-in with missing expiry asks for it; order list asks "भेज दी?" and marks sent only on yes; Review Focus 3: with a pending yes/no, `handle('डोलो 650 नहीं है')` does not answer it (pending kept, reply repeats the question), and `cancelPending()` clears it; switching `setLang('en')` mid-question keeps the pending and the next reply is in English.
- [ ] **Step 2:** `npm test` → fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Commit `Add conversation manager with confirm flows`.

### Task 7: Voice, layout and voice bar

**Files:** Create `src/voice/speech.ts`, `src/ui/VoiceBar.tsx`, `src/ui/screens/Home.tsx`; modify `src/ui/App.tsx`, `src/main.tsx`; test `tests/speech.test.ts`.

**Interfaces:**
- Produces in `speech.ts`: `canListen(): boolean`, `listen(lang: Lang, onInterim: (t: string) => void): { stop(): Promise<{ text: string; error: string | null }> }`, `speak(text: string, lang: Lang): void` (picks a voice whose lang starts with `hi` or `en`; no voice → no audio), `hasVoice(lang): boolean`.
- Produces in `App.tsx`: screen state `'home' | 'bill' | 'stock' | 'orders' | 'udhaar' | 'insights' | 'more' | 'customer'`, sidebar at ≥ 1024px, bottom nav below; `window.__dw = { handle, press, getState }` test hook.
- VoiceBar: hold-to-talk (pointer events with capture, long-press menu blocked), heard text, reply text, answer buttons, notice line when `canListen()` is false or permission is denied, language switch (हिंदी / English).

- [ ] **Step 1: Failing test:** with `SpeechRecognition` undefined, `canListen()` is false and `listen` returns a handle whose `stop()` resolves `{ text: '', error: 'unsupported' }` (Review Focus 2).
- [ ] **Step 2:** `npm test` → fail. **Step 3:** implement. **Step 4:** `npm test` → pass.
- [ ] **Step 5: Browser check.** `npm run dev`, open in the browser pane at 375 px and 1280 px: demo Home shows today's sales and counts; switching language changes all text; `__dw.handle('आज की सेल कितनी हुई')` shows and speaks the total; console has no errors.
- [ ] **Step 6:** Commit `Add speech wrappers, responsive layout and voice bar`.

### Task 8: Bill screen and first deploy

**Files:** Create `src/ui/screens/Bill.tsx`; modify `App.tsx`.

- [ ] **Step 1:** Bill screen: open bill lines (medicine, quantity with strip or tablet, amount), tap plus/minus and remove, total, payment buttons (cash, UPI, udhaar with customer picker), recent bills with a WhatsApp share link (`https://wa.me/?text=` with shop name, lines, total).
- [ ] **Step 2: Browser check** in both languages and both widths: `__dw.handle('दो पत्ते डोलो, एक क्रोसिन')` then `'नकद'` then yes → bill saved, Dolo stock down by 2 × packSize, Home sales up; the same by taps; English line `'two strips dolo and one crocin'` works.
- [ ] **Step 3:** `npm test`, `npm run build`, Docker check as in Task 1 Step 4, then `npx -y netlify-cli@27.20.1 deploy --prod --no-build --dir dist --site dawadar` and confirm `https://dawadar.netlify.app` serves the new app.
- [ ] **Step 4:** Commit `Add voice billing screen` and push.

### Task 9: Stock, Orders, Udhaar, Insights, More and Customer screens

**Files:** Create the remaining screens and `src/ui/forms/{MedicineForm,StockInForm}.tsx`.

- [ ] **Step 1:** Stock: search, filters (all, low, near expiry), medicine detail with batches, Add medicine form, Stock-in form (pre-filled when opened from a spoken stock-in). Orders: grouped by supplier, quantities editable, share and mark-sent, missed counts. Udhaar: customers with balances, ledger, add entry, WhatsApp reminder link. Insights: 7-day bar chart (plain divs), top sellers, most missed. More: activity log with undo, refill requests with play buttons, language, reset demo, start empty. Customer: hold-to-record voice note (audio and transcript recorded separately), tap picker, answers shown and spoken.
- [ ] **Step 2: Browser check** of every grammar-table row by voice hook and by taps, in Hindi and English, at 375 px and 1280 px; undo from the activity list for a bill, stock-in and ledger entry; no console errors.
- [ ] **Step 3:** `npm test` → pass. Commit `Add stock, orders, udhaar, insights and customer screens`.

### Task 10: Installable offline app

**Files:** Modify `vite.config.ts`; create `public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png` (green square with a white mortar-and-pestle or medicine-strip mark).

- [ ] **Step 1:** vite-plugin-pwa with `registerType: 'autoUpdate'`, manifest (name Dawadar, short_name Dawadar, theme `#0B6E4F`, background `#F7F5F0`, display standalone, icons), precache of the build including the Mukta font files.
- [ ] **Step 2: Check:** `npm run build && npm run preview`, open in the browser pane, confirm the service worker is active and the manifest is valid, then set the network offline and reload: the app loads and a bill can be made by tap.
- [ ] **Step 3:** Commit `Make Dawadar installable and offline`.

### Task 11: Ship

**Files:** Modify `README.md`.

- [ ] **Step 1:** README: what it is, live link, run with Docker, browser support (voice in Chrome or Edge; tap everywhere), phrases to try in Hindi and English, how it works (domain, store, conversation), tests, limits.
- [ ] **Step 2:** Fresh clone from GitHub into an empty folder, `docker compose up --build`, page and assets on port 3000, run one bill through the test hook, tear down.
- [ ] **Step 3:** Netlify production deploy of `dist`; verify over https in the browser pane (secure context, recognition available, a bill and a stock question work).
- [ ] **Step 4:** Commit `Update README for the full POS` and push.
