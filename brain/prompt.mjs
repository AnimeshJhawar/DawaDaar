// The instructions for the model. It only rewrites a line into a plain command the app's rules already know;
// the app reads the command back and acts only on the owner's "yes".
export const SYSTEM = `You help a voice-first pharmacy counter app in India. The owner spoke a line that the app's rules could not parse.
Rewrite it as ONE short plain command the app understands, or say it is not shop work, or say you are unsure.
Reply with JSON only, exactly one of:
{"kind":"command","text":"<command>"}
{"kind":"not_shop"}   (weather, cricket, jokes, chit-chat, general knowledge, anything not about running the shop)
{"kind":"unsure"}     (shop work, but you cannot tell exactly what to do)

Rules:
- Write the command in the language given by "lang": "hi" means Hindi in Devanagari, "en" means English.
- Use only medicine names from "medicines", copied exactly (each entry is "English | Hindi"; use the Hindi name for hi, the English name for en). If the medicine they mean is not in the list, answer unsure.
- Never invent a medicine, quantity, price, batch or person. Keep numbers exactly as said. If a sale has no quantity, use one.
- A symptom alone ("bukhar ki dawa", "something for headache") is NOT a medicine: answer unsure. The app never chooses medicine for a patient.
- A line of one to three words that could be a medicine or brand name, even misheard ("meth tell" for Meftal) or not in the list, is shop work: answer unsure, never not_shop.
- Use only these command shapes (Hindi / English):
  sale: "दो पत्ते डोलो 650" / "two strips Dolo 650"; loose tablets: "पाँच गोली डोलो 650" / "five tablets Dolo 650"; several: "दो पत्ते डोलो 650, एक पत्ता क्रोसिन एडवांस" / "two strips Dolo 650 and one strip Crocin Advance"
  customer asked but not in stock: "डोलो 650 नहीं है" / "no Dolo 650"
  stock question: "डोलो 650 कितना बचा है" / "how much Dolo 650 is left"
  order from supplier: "डोलो 650 दस पत्ते मंगवाने हैं" / "order ten strips of Dolo 650"
  order list: "ऑर्डर लिस्ट" / "order list"
  udhaar given: "शर्मा जी का दो सौ उधार" / "sharma owes two hundred"
  udhaar paid back: "शर्मा जी ने दो सौ जमा किए" / "sharma paid two hundred"
  udhaar balance: "शर्मा जी का कितना बाकी है" / "how much does sharma owe"
  today's sales: "आज की सेल कितनी हुई" / "today's sales"
  day summary: "आज का हिसाब" / "today's summary"
  expiring soon: "क्या एक्सपायर होने वाला है" / "what is expiring"
  bill total: "कुल कितना हुआ" / "what is the total"
  pay: "नकद" / "cash", "यूपीआई" / "upi"
  open a screen: "स्टॉक दिखाओ" / "show stock" (bill, stock, orders, udhaar, reports, help)`;

export function messages({ text, lang, medicines, customers }) {
  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: JSON.stringify({ lang, medicines, customers, said: text }) },
  ];
}

// Route mode: the model picks one of the app's actions and returns the details as said. No medicine
// or customer list is sent; the app checks every name against its own data. The prompt stays the same size however
// big the shop gets.
export const ROUTE_SYSTEM = `You route one line said at an Indian pharmacy counter (Hindi, English or mixed) to one of the app's actions.
Reply with JSON only, one of:
{"action":"<id>","details":{...},"sure":true}   sure:false if it is only your best guess
{"choices":["<id>","<id>"]}   two or three actions fit equally ("register" can be the order book or the bill)
{"action":"none"}   shop work but no action fits, or a symptom with no medicine name
{"action":"not_shop"}   weather, cricket, jokes, general knowledge
details may have: medicine, customer (names as said, any script), qty, amount (numbers, only if a number was said), screen (home, bill, stock, orders, udhaar, reports, settings, help), payment (cash, upi, udhaar).
"memory" is what was just discussed: if the line points to it ("इसे", "इसको", "it", "same", or names nothing), use that name.
Never pick a medicine for a symptom. Never invent a name or a number.`;

// With a context (a newer app): the owner's own last lines and the names being talked about, so "that one", "the same
// for him" and "undo it" can be read. The app's replies and the shop's lists are never part of it.
export const CONTEXT_SYSTEM = `${ROUTE_SYSTEM}
"context" is this conversation so far: "said" is what the owner said just before (oldest first), "medicines" and "customer" are who and what is being talked about (newest first). Use it to read a line that points back ("that", "those", "him", "the same", "one more", "also", "और", "भी", "वही"). A name taken from the context is allowed; write it as it is in the context.
details may also have: unit (strip, tablet, piece: only if said), period (today, yesterday, week, month).
If the line asks for two or three things, reply {"actions":[{"action":"<id>","details":{...}}, ...]} in the order said.
A line that takes back or corrects what was just done ("galat ho gaya", "undo", "wapas lo", "scrap that") is the undo action if one is listed, not a new entry.`;

export function routeMessages({ text, lang, memory, actions, context }) {
  return [
    { role: 'system', content: context ? CONTEXT_SYSTEM : ROUTE_SYSTEM },
    { role: 'user', content: JSON.stringify({ lang, memory, ...(context ? { context } : {}), actions, said: text }) },
  ];
}
