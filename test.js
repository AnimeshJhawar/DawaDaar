// Runs spoken-style lines through the parser and checks what it understood.
// Hindi lines are written the way Chrome's hi-IN recogniser tends to return them: Devanagari words, Arabic digits.
import { interpret, MEDICINES } from './parser.js';

const byId = Object.fromEntries(MEDICINES.map((m) => [m.id, m]));
const C = (id) => byId[id];

const cases = [
  // [said, context, expected]
  ['Dolo 650 nahi hai', {}, { action: 'missed', med: 'dolo650' }],
  ['डोलो 650 नहीं है', {}, { action: 'missed', med: 'dolo650' }],
  ['azithral nahi tha', {}, { action: 'missed', med: 'azithral' }],
  ['सेटज़ीन नहीं है भैया', {}, { action: 'missed', med: 'cetzine' }],
  ['मोंटेयर खत्म दो स्ट्रिप मंगवाने हैं', {}, { action: 'ambiguous' }],
  ['Montair khatam, do strip mangwane hain', {}, { action: 'ambiguous' }],
  ['मोंटेयर 10 खत्म दो स्ट्रिप मंगवाने हैं', {}, { action: 'reorder', med: 'montair10', qty: 2, unit: 'strip' }],
  ['Montair LC khatam do strip mangwane hain', {}, { action: 'reorder', med: 'montairlc', qty: 2, unit: 'strip' }],
  ['मॉन्टेयर एलसी तीन पत्ते मंगवाने हैं', {}, { action: 'reorder', med: 'montairlc', qty: 3, unit: 'strip' }],
  ['पैंटोसिड खत्म', {}, { action: 'ask_qty', med: 'pantocid' }],
  ['कॉम्बिफ्लेम पांच पत्ते मंगवाने हैं', {}, { action: 'reorder', med: 'combiflam', qty: 5, unit: 'strip' }],
  ['कोम्बीफ्लेम 5 स्ट्रिप मंगवा दो', {}, { action: 'reorder', med: 'combiflam', qty: 5, unit: 'strip' }],
  ['टेल्मा 40 तीन स्ट्रिप मंगवा दो', {}, { action: 'reorder', med: 'telma40', qty: 3, unit: 'strip' }],
  ['इकोस्प्रिन 10 स्ट्रिप मंगवाने हैं', {}, { action: 'reorder', med: 'ecosprin', qty: 10, unit: 'strip' }],
  ['glycomet 500 ek dabba mangwana hai', {}, { action: 'reorder', med: 'glycomet', qty: 1, unit: 'box' }],
  ['शेलकाल खत्म हो गया दस पत्ता लाना है', {}, { action: 'reorder', med: 'shelcal', qty: 10, unit: 'strip' }],
  ['क्रोसिन', {}, { action: 'ask_kind', med: 'crocin' }],
  ['आज की लिस्ट', {}, { action: 'list' }],
  ['भेज दो', {}, { action: 'send' }],
  ['हेलो भैया क्या हाल है', {}, { action: 'unclear' }],
  ['telma aur dolo dono khatam', {}, { action: 'many' }],
  ['पेरासिटामोल नहीं है', {}, { action: 'ambiguous' }],
  ['क्रोसिन एडवांस नहीं है', {}, { action: 'missed', med: 'crocin' }],
  ['pantocid 40 do patte', {}, { action: 'ask_kind', med: 'pantocid' }],
  // Confidence: near-exact names save directly, weaker ones must be confirmed first.
  ['डोलो 650 नहीं है', {}, { action: 'missed', med: 'dolo650', sure: true }],
  ['पेंटासिड खत्म', {}, { action: 'ask_qty', med: 'pantocid', sure: false, out: true }],
  ['montiar 10 khatam', {}, { action: 'ask_qty', med: 'montair10', out: true }],
  ['हाँ', { pending: { type: 'confirmMed' } }, { action: 'yes' }],
  ['नहीं', { pending: { type: 'replace' } }, { action: 'no' }],
  ['हां भेज दी', { pending: { type: 'sent' } }, { action: 'yes' }],
  // Answers to a pending question
  ['हाँ', { pending: { type: 'confirm' } }, { action: 'yes' }],
  ['हां सही है', { pending: { type: 'confirm' } }, { action: 'yes' }],
  ['नहीं', { pending: { type: 'confirm' } }, { action: 'no' }],
  ['galat hai', { pending: { type: 'confirm' } }, { action: 'no' }],
  ['भेज दो', { pending: { type: 'send' } }, { action: 'yes' }],
  ['एलसी', { pending: { type: 'choose', candidates: [C('montair10'), C('montairlc')] } }, { action: 'chose', med: 'montairlc' }],
  ['दस वाली', { pending: { type: 'choose', candidates: [C('montair10'), C('montairlc')] } }, { action: 'chose', med: 'montair10' }],
  ['दो स्ट्रिप', { pending: { type: 'qty', medicine: C('pantocid') } }, { action: 'reorder', med: 'pantocid', qty: 2, unit: 'strip' }],
  ['है', { pending: { type: 'reply' } }, { action: 'reply', inStock: true }],
  ['हां है', { pending: { type: 'reply' } }, { action: 'reply', inStock: true }],
  ['नहीं है', { pending: { type: 'reply' } }, { action: 'reply', inStock: false }],
];

let pass = 0;
for (const [said, ctx, exp] of cases) {
  const r = interpret(said, ctx);
  const ok = r.action === exp.action
    && (!exp.med || r.medicine?.id === exp.med)
    && (exp.qty === undefined || r.qty === exp.qty)
    && (exp.unit === undefined || r.unit === exp.unit)
    && (exp.inStock === undefined || r.inStock === exp.inStock)
    && (exp.sure === undefined || r.sure === exp.sure)
    && (exp.out === undefined || r.out === exp.out);
  if (ok) pass++;
  const got = [r.action, r.medicine?.id, r.qty, r.unit, r.inStock, r.candidates?.map((m) => m.id).join('/')].filter((x) => x !== undefined).join(' ');
  console.log(`${ok ? 'PASS' : 'FAIL'}  "${said}"  ->  ${got}`);
}
console.log(`\n${pass}/${cases.length} passed`);
process.exitCode = pass === cases.length ? 0 : 1;
