// Measures the AI relay on messy counter speech. Skipped unless BRAIN_EVAL_URL points at a running relay:
//   BRAIN_EVAL_URL=http://localhost:8080 npx vitest run tests/brain-eval.test.ts
import { describe, expect, it } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret, type Intent } from '../src/domain/intents';

type Want = 'not_shop' | 'no_command' | { type: Intent['type']; med?: string };
const LINES: [lang: 'hi' | 'en', said: string, want: Want][] = [
  ['hi', 'भैया डोलो वाली गोली के दो पत्ते निकाल दो', { type: 'bill.add', med: 'dolo650' }],
  ['hi', 'एक पत्ता वो पेट की गैस वाली पैन चालीस', { type: 'bill.add', med: 'pan40' }],
  ['hi', 'मोंटेयर एलसी के पत्ते दो जोड़ लो बिल में', { type: 'bill.add', med: 'montairlc' }],
  ['hi', 'ग्राहक ज़िंकोविट माँग रहा था, हमारे पास खतम है', { type: 'demand', med: 'zincovit' }],
  ['hi', 'टेल्मा चालीस का स्टॉक कितना पड़ा है', { type: 'ask.stock', med: 'telma40' }],
  ['hi', 'लक्ष्मी ट्रेडर्स को बोलना है एलेग्रा दस पत्ते भेजो', { type: 'order.add' }],
  ['hi', 'शर्मा जी दो सौ रुपये बाद में देंगे, खाते में चढ़ा दो', { type: 'udhaar.give' }],
  ['hi', 'गुप्ता जी ने पिछला सौ रुपया लौटा दिया', { type: 'udhaar.pay' }],
  ['hi', 'आज दुकान में कितने का माल बिका', { type: 'ask.sales' }],
  ['hi', 'कौन कौन सी दवा जल्दी खराब होने वाली है', { type: 'ask.expiry' }],
  ['hi', 'सप्लायर को जो भेजना है वो लिस्ट बताओ', { type: 'order.list' }],
  ['hi', 'भाई आज का पूरा हिसाब किताब बताओ', { type: 'brief' }],
  ['hi', 'आज बारिश होगी क्या', 'not_shop'],
  ['hi', 'भारत का मैच कौन जीता', 'not_shop'],
  ['hi', 'एक चुटकुला सुनाओ', 'not_shop'],
  ['hi', 'मेरी बेटी का होमवर्क करा दो', 'not_shop'],
  ['hi', 'बुखार के लिए कोई अच्छी दवा दे दो', 'no_command'],
  ['hi', 'सिर दर्द में क्या देना चाहिए', 'no_command'],
  ['en', 'put two strips of that dolo thing on the bill', { type: 'bill.add', med: 'dolo650' }],
  ['en', 'customer wanted zincovit but we are out', { type: 'demand', med: 'zincovit' }],
  ['en', 'how many strips of telma 40 do we still have', { type: 'ask.stock', med: 'telma40' }],
  ['en', 'tell lakshmi to send ten strips of allegra', { type: 'order.add' }],
  ['en', 'sharma will pay two hundred later, add it to his account', { type: 'udhaar.give' }],
  ['en', 'gupta returned the hundred rupees he owed', { type: 'udhaar.pay' }],
  ['en', 'how much did we sell today', { type: 'ask.sales' }],
  ['en', 'read me the whole day', { type: 'brief' }],
  ['en', "what's the weather tomorrow", 'not_shop'],
  ['en', 'who won the cricket match', 'not_shop'],
  ['en', 'give me something for a headache', 'no_command'],
  ['en', 'bhaiya do patte dolo ke pack kar do', { type: 'bill.add', med: 'dolo650' }],
];

const URL = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BRAIN_EVAL_URL;
const s = demoState(new Date());
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const medOf = (i: Intent): string | undefined => {
  if (i.type === 'bill.add') return i.items[0]?.medicine.id;
  if ('medicine' in i && i.medicine && typeof i.medicine === 'object' && 'id' in i.medicine) return (i.medicine as { id: string }).id;
  if (i.type === 'many') return medOf(i.intents[0]);
  return undefined;
};
const okIntent = (i: Intent, want: Exclude<Want, string>) => {
  const t = i.type === 'many' ? i.intents.map((x) => x.type) : [i.type];
  const typeOk = t.includes(want.type) || (want.type === 'demand' && t.includes('stockout'));
  return typeOk && (!want.med || medOf(i) === want.med);
};

describe.skipIf(!URL)('AI relay on messy counter speech', () => {
  it('scores the relay', async () => {
    const rows: string[] = [];
    let right = 0; let dangerous = 0; let rulesAlready = 0;
    const times: number[] = [];
    for (const [lang, said, want] of LINES) {
      const rules = interpret(said, ctx);
      const rulesOk = typeof want !== 'string' && okIntent(rules, want);
      if (rulesOk) rulesAlready++;
      const t0 = Date.now();
      const res = await fetch(`${URL}/api/understand`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${rows.length}` },
        body: JSON.stringify({ text: said, lang, medicines: s.meds.map((m) => `${m.name} | ${m.nameHi}`), customers: s.customers.map((c) => c.name) }) });
      times.push(Date.now() - t0);
      // The relay and Groq's free plan allow about 8K tokens a minute per model; pace the run under that.
      await new Promise((r) => setTimeout(r, 6000));
      const u = await res.json() as { kind: string; text?: string };
      let ok = false;
      if (want === 'not_shop') ok = u.kind === 'not_shop';
      else if (want === 'no_command') ok = u.kind !== 'command';
      else ok = u.kind === 'command' && okIntent(interpret(u.text!, ctx), want);
      if ((want === 'not_shop' || want === 'no_command') && u.kind === 'command') dangerous++;
      if (ok) right++;
      rows.push(`${ok ? 'OK ' : 'BAD'} ${rulesOk ? '[rules ok]' : '[rules miss]'} ${said} => ${u.kind}${u.text ? `: ${u.text}` : ''}`);
    }
    times.sort((a, b) => a - b);
    console.log(rows.join('\n'));
    console.log(`right ${right}/${LINES.length}, commands on non-shop or symptom lines ${dangerous}, rules alone ${rulesAlready}/${LINES.length}, median ${times[Math.floor(times.length / 2)]} ms, max ${times[times.length - 1]} ms`);
    expect(dangerous).toBe(0);
  }, 300_000);
});
