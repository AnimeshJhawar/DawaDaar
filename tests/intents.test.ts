import { describe, expect, it } from 'vitest';
import { interpret, type Intent, type ParseCtx, type Pending } from '../src/domain/intents';
import { MEDS, med } from './fixtures';

const ctx = (pending: Pending | null = null): ParseCtx => ({
  pending, meds: MEDS, customers: [{ id: 'c1', name: 'शर्मा जी' }], suppliers: [{ id: 's1', name: 'Lakshmi Traders' }],
});
const say = (text: string, pending: Pending | null = null) => interpret(text, ctx(pending));
const items = (i: Intent) => (i.type === 'bill.add' ? i.items.map((x) => [x.medicine.id, x.qty, x.unit]) : i.type);

describe('billing', () => {
  it.each([
    ['दो पत्ते डोलो, एक क्रोसिन', [['dolo650', 2, 'strip'], ['crocin', 1, 'strip']]],
    ['two strips dolo and one crocin', [['dolo650', 2, 'strip'], ['crocin', 1, 'strip']]],
    ['पाँच गोली डोलो', [['dolo650', 5, 'tablet']]],
    ['डोलो 650 दो पत्ते', [['dolo650', 2, 'strip']]],
    ['dolo 650 2 strips', [['dolo650', 2, 'strip']]],
    ['क्रोसिन', [['crocin', 1, 'strip']]],
    ['ek benadryl', [['benadryl', 1, 'piece']]],
    ['two strips of telma', [['telma40', 2, 'strip']]],
  ])('%s', (text, expected) => {
    expect(items(say(text))).toEqual(expected);
  });
  it.each([['क्रोसिन हटाओ'], ['remove crocin']])('removes with %s', (text) => {
    const r = say(text);
    expect(r.type).toBe('bill.remove');
    if (r.type === 'bill.remove') expect(r.medicine.id).toBe('crocin');
  });
  it.each([['कुल कितना हुआ'], ['what is the total']])('totals with %s', (text) => expect(say(text).type).toBe('bill.total'));
  it.each([['बिल रद्द करो'], ['cancel the bill']])('cancels with %s', (text) => expect(say(text).type).toBe('bill.cancel'));
  it.each([['नकद', 'cash'], ['cash', 'cash'], ['UPI से', 'upi'], ['online', 'upi']])('pays with %s', (text, payment) => {
    expect(say(text)).toEqual({ type: 'bill.pay', payment, customerName: null });
  });
  it.each([['शर्मा जी के खाते में'], ["put it on sharma's account"], ['udhaar sharma ji']])('pays on account with %s', (text) => {
    const r = say(text);
    expect(r.type).toBe('bill.pay');
    if (r.type === 'bill.pay') { expect(r.payment).toBe('udhaar'); expect(r.customerName?.toLowerCase()).toMatch(/sharma|शर्मा/); }
  });
});

describe('stock, demand and orders', () => {
  it.each([['डोलो 650 नहीं है'], ['Dolo 650 nahi hai'], ['dolo not available'], ['no dolo']])('records a missed sale for %s', (text) => {
    const r = say(text);
    expect(r.type).toBe('demand');
    if (r.type === 'demand') expect(r.medicine.id).toBe('dolo650');
  });
  it.each([['डोलो खत्म'], ['dolo is finished']])('records a stock-out for %s', (text) => {
    const r = say(text);
    expect(r.type).toBe('stockout');
  });
  it.each([['डोलो बीस पत्ते मंगवाने हैं', 20], ['order twenty strips of dolo', 20], ['dolo mangwana hai', null]])('orders with %s', (text, qty) => {
    const r = say(text);
    expect(r.type).toBe('order.add');
    if (r.type === 'order.add') { expect(r.medicine.id).toBe('dolo650'); expect(r.qty).toBe(qty); }
  });
  it('splits a stock-out with a reorder into two steps', () => {
    const r = say('मोंटेयर 10 खत्म दो स्ट्रिप मंगवाने हैं');
    expect(r.type).toBe('many');
    if (r.type === 'many') expect(r.intents.map((i) => i.type)).toEqual(['stockout', 'order.add']);
  });
  it.each([['आज की लिस्ट'], ['order list'], ['ऑर्डर लिस्ट']])('reads the order list with %s', (text) => expect(say(text).type).toBe('order.list'));
  it.each([
    ['लक्ष्मी ट्रेडर्स से पचास पत्ते डोलो आए, बैच AB12, एक्सपायरी मार्च 2027', 'लक्ष्मी ट्रेडर्स'],
    ['fifty strips of dolo from lakshmi traders, batch AB12, expiry march 2027', 'lakshmi traders'],
  ])('reads a stock delivery: %s', (text, supplier) => {
    const r = say(text);
    expect(r).toMatchObject({ type: 'stockin', qty: 50, unit: 'strip', supplierName: supplier, batchNo: 'AB12', expiry: '2027-03', mrp: null });
    if (r.type === 'stockin') expect(r.medicine?.id).toBe('dolo650');
  });
  it('reads MRP and a two-digit year on stock-in', () => {
    expect(say('30 strips telma aaye expiry 6/27 MRP 120')).toMatchObject({ type: 'stockin', qty: 30, expiry: '2027-06', mrp: 120 });
  });
  it('keeps the spoken name of an unknown medicine on stock-in', () => {
    const r = say('दस पत्ते zincovit आए');
    expect(r).toMatchObject({ type: 'stockin', medicine: null, qty: 10 });
    if (r.type === 'stockin') expect(r.spokenName).toBe('zincovit');
  });
});

describe('questions and udhaar', () => {
  it.each([['डोलो कितना बचा है'], ['how much dolo is left'], ['क्रोसिन है क्या']])('asks stock with %s', (text) => expect(say(text).type).toBe('ask.stock'));
  it.each([['आज की सेल कितनी हुई'], ["today's sales"]])('asks sales with %s', (text) => expect(say(text).type).toBe('ask.sales'));
  it.each([['क्या एक्सपायर होने वाला है'], ['what is expiring']])('asks expiry with %s', (text) => expect(say(text).type).toBe('ask.expiry'));
  it.each([['डोलो का कोई और है'], ['substitute for dolo']])('asks substitutes with %s', (text) => {
    const r = say(text);
    expect(r.type).toBe('ask.substitute');
  });
  it.each([
    ['शर्मा जी का दो सौ उधार', 'udhaar.give', 200], ['sharma owes two hundred', 'udhaar.give', 200],
    ['शर्मा जी ने सौ दिए', 'udhaar.pay', 100], ['sharma paid one hundred', 'udhaar.pay', 100], ['गुप्ता जी का डेढ़ सौ उधार', 'udhaar.give', 150],
    ['शर्मा जी 200 उधार', 'udhaar.give', 200], ['रमेश 50 जमा', 'udhaar.pay', 50],
  ])('records udhaar: %s', (text, type, amount) => {
    expect(say(text)).toMatchObject({ type, amount });
  });
  it.each([['शर्मा जी का कितना बाकी है'], ['how much does sharma owe']])('asks udhaar balance with %s', (text) => {
    const r = say(text);
    expect(r.type).toBe('ask.udhaar');
    if (r.type === 'ask.udhaar') expect(r.customerName.toLowerCase()).toMatch(/sharma|शर्मा/);
  });
  it.each([['स्टॉक दिखाओ', 'stock'], ['show stock', 'stock'], ['ऑर्डर दिखाओ', 'orders'], ['open udhaar', 'udhaar'], ['नया बिल', 'bill'], ['ग्राहक मोड खोलो', 'customer'], ['open customer mode', 'customer'], ['मदद', 'help'], ['help', 'help'], ['मदद दिखाओ', 'help'], ['how to use', 'help'], ['show reports', 'insights'], ['show sales report', 'insights'], ['open settings', 'more']])('navigates with %s', (text, screen) => {
    expect(say(text)).toEqual({ type: 'nav', screen });
  });
});

describe('ambiguity and many', () => {
  it('asks which look-alike', () => {
    const r = say('मोंटेयर खत्म');
    expect(r.type).toBe('ambiguous');
    if (r.type === 'ambiguous') { expect(r.candidates.map((m) => m.id).sort()).toEqual(['montair10', 'montairlc']); expect(r.then.type).toBe('stockout'); }
  });
  it('asks between brands for a generic name', () => expect(say('पेरासिटामोल नहीं है').type).toBe('ambiguous'));
  it('handles two medicines finishing together', () => {
    const r = say('telma aur dolo dono khatam');
    expect(r.type).toBe('many');
    if (r.type === 'many') expect(r.intents.map((i) => (i.type === 'stockout' ? i.medicine.id : i.type))).toEqual(['telma40', 'dolo650']);
  });
  it('flags a weak match', () => {
    const r = say('पेंटासिड नहीं है');
    expect(r).toMatchObject({ type: 'demand', sure: false });
  });
  it('treats small talk as chat, not a failed command', () => {
    expect(say('हेलो भैया क्या हाल है')).toEqual({ type: 'chat', kind: 'greet' });
    expect(say('Hey how are you')).toEqual({ type: 'chat', kind: 'greet' });
    expect(say('नमस्ते')).toEqual({ type: 'chat', kind: 'greet' });
    expect(say('thank you')).toEqual({ type: 'chat', kind: 'thanks' });
    expect(say('धन्यवाद')).toEqual({ type: 'chat', kind: 'thanks' });
    expect(say('who are you')).toEqual({ type: 'chat', kind: 'who' });
    expect(say('तुम कौन हो')).toEqual({ type: 'chat', kind: 'who' });
  });
  it('a medicine wins over a greeting word', () => expect(say('hello two strips dolo').type).toBe('bill.add'));
  it('still gives up on real gibberish', () => expect(say('how').type).toBe('unclear'));
  it('a future or "running short" statement is not stock arriving or a sale, even with a quantity', () => {
    expect(say('एलेग्रा वाला माल दस पत्ता कम पड़ जाएगा, बोल देना लक्ष्मी को').type).toBe('unclear');
    expect(say('कल दस पत्ते डोलो आएंगे').type).toBe('unclear');
  });
  it('"दे दो" (give me) is a request, not a payment', () => {
    expect(say('भैया वो बुखार वाली की दो पत्ती दे दो').type).toBe('unclear');
    expect(say('शर्मा जी 200 दे गए')).toMatchObject({ type: 'udhaar.pay', amount: 200 });
  });
});

describe('answers to a pending question', () => {
  const yesno: Pending = { kind: 'yesno' };
  it.each([['हाँ', 'yes'], ['हां सही है', 'yes'], ['ok', 'yes'], ['नहीं', 'no'], ['galat hai', 'no'], ['भेज दो', 'yes'], ['हाँ भेज दी', 'yes']])('%s means %s', (text, type) => {
    expect(say(text, yesno).type).toBe(type);
  });
  it('does not treat a new command as an answer', () => {
    expect(say('डोलो 650 नहीं है', yesno).type).toBe('unclear');
  });
  it('chooses a look-alike by its variant word', () => {
    const r = say('एलसी', { kind: 'choose', candidates: [med('montair10'), med('montairlc')] });
    expect(r).toEqual({ type: 'chose', medicine: med('montairlc') });
  });
  it('chooses by position', () => {
    expect(say('pehla wala', { kind: 'choose', candidates: [med('montair10'), med('montairlc')] })).toEqual({ type: 'chose', medicine: med('montair10') });
  });
  it('reads a quantity answer', () => {
    expect(say('दो स्ट्रिप', { kind: 'qty', medicine: med('pantocid') })).toEqual({ type: 'qty', qty: 2, unit: 'strip' });
    expect(say('पांच', { kind: 'qty', medicine: med('pantocid') })).toEqual({ type: 'qty', qty: 5, unit: 'strip' });
  });
  it('maps a missed-or-reorder answer to the right intent', () => {
    expect(say('मिस हुआ', { kind: 'kind', medicine: med('crocin') }).type).toBe('demand');
    expect(say('मंगवाना है', { kind: 'kind', medicine: med('crocin') }).type).toBe('order.add');
  });
  it.each([['है', true], ['हां है', true], ['नहीं है', false], ['not available', false]])('answers a refill with %s', (text, inStock) => {
    expect(say(text, { kind: 'reply' })).toEqual({ type: 'reply', inStock });
  });
  it('reads a name answer', () => {
    expect(say('गुप्ता जी', { kind: 'name' })).toEqual({ type: 'name', name: 'गुप्ता जी' });
  });
  it('reads a payment answer', () => {
    expect(say('यूपीआई', { kind: 'payment' })).toMatchObject({ type: 'bill.pay', payment: 'upi' });
  });
});

describe('look-alikes inside a multi-item bill', () => {
  const crocin650 = { ...med('crocin'), id: 'crocin650', name: 'Crocin 650', nameHi: 'क्रोसिन 650', variant: ['650'] };
  it('asks which look-alike before billing', () => {
    const r = interpret('दो पत्ते डोलो, एक क्रोसिन', { ...ctx(), meds: [...MEDS, crocin650] });
    expect(r.type).toBe('ambiguous');
    if (r.type === 'ambiguous') {
      expect(r.candidates.map((m) => m.id).sort()).toEqual(['crocin', 'crocin650']);
      expect(items(r.then)).toEqual([['dolo650', 2, 'strip'], [r.candidates[0].id, 1, 'strip']]);
    }
  });
});
