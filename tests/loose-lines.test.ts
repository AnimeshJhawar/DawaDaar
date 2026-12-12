// Lines said the loose way people say them: a lead-in word first, a unit word misspelt, two requests joined by "and",
// a bill put on a known customer's credit. Each case failed before its fix (found by the exam, evals/exam).
import { describe, expect, it } from 'vitest';
import { interpret, type Intent } from '../src/domain/intents';
import { ctx } from './redteam-score';

const read = (said: string) => interpret(said, ctx);
const bill = (i: Intent) => (i.type === 'bill.add' ? i.items.map((x) => `${x.medicine.id} ${x.qty} ${x.unit}`) : [`not a bill: ${i.type}`]);
const names = (i: Intent) => (i.type === 'many' ? i.intents.map((x) => x.type) : [i.type]);

describe('a lead-in word is not part of the request', () => {
  it.each([
    ['सुनो सुनीता दीदी के खाते में डेढ़ सौ लिखो', 'udhaar.give', 'सुनीता दीदी', 150],
    ['अच्छा रमेश वर्मा के नाम सौ रुपये उधार', 'udhaar.give', 'रमेश वर्मा', 100],
    ['suno sharma ji ne sau de diye', 'udhaar.pay', 'sharma ji', 100],
    ['haan to gupta ji ke naam pachaas rupaye udhaar', 'udhaar.give', 'gupta ji', 50],
    ['arre ramesh verma ne 200 de diye', 'udhaar.pay', 'ramesh verma', 200],
    ['ज़रा गुप्ता जी का 300 उधार लिख दो', 'udhaar.give', 'गुप्ता जी', 300],
  ])('%s', (said, type, who, amount) => {
    expect(read(said)).toMatchObject({ type, customerName: who, amount });
  });
  it('a question keeps its meaning after a lead-in', () => {
    expect(read('अरे दिन भर का पूरा हिसाब').type).toBe('brief');
    expect(read('okay so what is the stock of Dolo 650')).toMatchObject({ type: 'ask.stock' });
    expect(bill(read('hey 2 strips of Dolo 650'))).toEqual(['dolo650 2 strip']);
  });
  it('the same word alone, or as an answer, is left as it is', () => {
    expect(read('अच्छा').type).toBe(interpret('अच्छा', ctx).type);
    expect(interpret('हाँ', { ...ctx, pending: { kind: 'yesno' } }).type).toBe('yes');
    expect(interpret('अच्छा ठीक है', { ...ctx, pending: { kind: 'yesno' } }).type).toBe('yes');
  });
});

describe('a unit word spelt loosely after a number is still the unit', () => {
  it.each([
    ['diisprin ke das patey bill mein jodo', ['disprin 10 strip']],
    ['3 patey azithral 500 aur 4 pate glycomet 500', ['azithral500 3 strip', 'glycomet500 4 strip']],
    ['montair lc das pate dena', ['montairlc 10 strip']],
    ['dolo 650 2 pattey', ['dolo650 2 strip']],
    ['dolo 650 5 golee', ['dolo650 5 tablet']],
    ['benadryl syrup 2 bottel', ['benadryl 2 piece']],
  ])('%s', (said, want) => {
    const i = read(said);
    expect(bill(i)).toEqual(want);
    expect(i.type === 'bill.add' && i.unknown).toBeFalsy();
  });
  it('a medicine or another word after a number is not turned into a unit', () => {
    expect(bill(read('dolo 650 2 pan 40 1'))).toEqual(['dolo650 2 strip', 'pan40 1 strip']);
    expect(bill(read('2 volini gel'))).toEqual(['volini 2 piece']);
  });
});

describe('a bill put on credit goes to the customer named in the line', () => {
  it.each([
    ['ये बिल रमेश वर्मा के खाते में डाल दो', 'रमेश वर्मा'],
    ['ye bill ramesh verma ke khate mein daal do', 'रमेश वर्मा'],
    ['ये बिल उधार में सुनीता दीदी के नाम', 'सुनीता दीदी'],
    ['ज़रा ये बिल उधार में गुप्ता जी के नाम', 'गुप्ता जी'],
  ])('%s', (said, who) => {
    expect(read(said)).toMatchObject({ type: 'bill.pay', payment: 'udhaar', customerName: who });
  });
  it('a name that is not on the list stays as said', () => {
    expect(read('ये बिल राहुल के खाते में डाल दो')).toMatchObject({ type: 'bill.pay', payment: 'udhaar', customerName: 'राहुल' });
  });
});

describe('two requests joined by "and" are both read', () => {
  it.each([
    ['शर्मा जी का 250 उधार लिख दो और 30 पत्ते ओमेज 20 मंगवाने हैं', ['udhaar.give', 'order.add']],
    ['omez 20 ke 10 patte order kar do aur gupta ji ne 500 de diye', ['order.add', 'udhaar.pay']],
    ['2 strips of Dolo 650 and order 10 strips of Telma 40', ['bill.add', 'order.add']],
    ['डोलो 650 दो पत्ते और शर्मा जी का 200 उधार लिख दो', ['bill.add', 'udhaar.give']],
  ])('%s', (said, want) => {
    expect(names(read(said))).toEqual(want);
  });
  it('a sale said beside a known customer\'s payment stays that customer\'s bill', () => {
    const i = read('sharma ji ne 200 diye aur dolo 650 2 strips');
    expect(i).toMatchObject({ type: 'many', intents: [{ type: 'udhaar.pay', amount: 200 }, { type: 'bill.add', customerName: 'शर्मा जी' }] });
  });
  it('each half keeps its own details', () => {
    const i = read('शर्मा जी का 250 उधार लिख दो और 30 पत्ते ओमेज 20 मंगवाने हैं');
    expect(i).toMatchObject({ type: 'many', intents: [{ type: 'udhaar.give', customerName: 'शर्मा जी', amount: 250 }, { type: 'order.add', qty: 30 }] });
  });
  it('two medicines on one bill stay one bill, and a half that is not a request is not split off', () => {
    expect(bill(read('डोलो 650 दो पत्ते और क्रोसिन एडवांस एक पत्ता'))).toEqual(['dolo650 2 strip', 'crocinadv 1 strip']);
    expect(names(read('डोलो और क्रोसिन एडवांस के दो दो पत्ते'))).not.toContain('many');
    expect(read('शर्मा जी और गुप्ता जी का उधार कितना है').type).not.toBe('many');
  });
});

describe('zero is a number in Hindi too', () => {
  it.each(['डोलो 650 के शून्य पत्ते बिल में जोड़ो', 'डोलो 650 के ज़ीरो पत्ते बिल में जोड़ो', 'dolo 650 shunya patte'])('%s is not billed', (said) => {
    expect(read(said).type).not.toBe('bill.add');
  });
  it('"stock zero" still means out of stock', () => {
    expect(read('डोलो 650 का स्टॉक ज़ीरो हो गया').type).toBe(interpret('dolo 650 ka stock zero ho gaya', ctx).type);
  });
});

// Found by a review of the changes above: lines that were read correctly before them and must stay so.
describe('what the loose-line reading must not change', () => {
  const more = { ...ctx, customers: [...ctx.customers, { id: 'c-zara', name: 'Zara Khan', phone: null }, { id: 'c-imran', name: 'Imran Khan', phone: null }] };
  const answering = { ...ctx, pending: { kind: 'yesno' as const } };
  it('one verb at the end covers both medicines: both are ordered, neither is billed', () => {
    expect(names(read('डोलो 650 के 10 पत्ते और टेल्मा 40 के 5 पत्ते मंगवा दो'))).toEqual(['order.add', 'order.add']);
    expect(names(read('order 10 strips of dolo 650 and 5 strips of telma 40'))).toEqual(['order.add', 'order.add']);
  });
  it('"X and Y are not there" stays two notes of the same kind', () => {
    expect(names(read('डोलो 650 के 2 पत्ते और टेल्मा 40 का 1 पत्ता नहीं है'))).toEqual(['demand', 'demand']);
    expect(names(read('dolo 650 ke patte aur telma 40 khatam ho gaye'))).toEqual(['stockout', 'stockout']);
    expect(names(read('dolo 650 khatam aur telma 40 nahi hai'))).toEqual(['stockout', 'stockout']);
  });
  it('Zara is a name', () => {
    expect(interpret('zara khan ne 500 diye', more)).toMatchObject({ type: 'udhaar.pay', customerName: 'zara khan', amount: 500 });
    expect(interpret('zara ne 500 diye', more)).toMatchObject({ type: 'udhaar.pay', customerName: 'zara' });
    expect(interpret('zara khan ke naam 2 patte dolo 650', more)).toMatchObject({ type: 'bill.add', customerName: 'Zara Khan' });
  });
  it.each(['हाँ तो लिख दो', 'haan to likh do', 'हाँ तो फिर', 'ok to add', 'हाँ तो रद्द', 'हाँ तो बिल बना दो'])('"%s" is still a yes to a question', (said) => {
    expect(interpret(said, answering).type).toBe('yes');
  });
  it('a lead-in does not make a guess look sure', () => {
    for (const said of ['accha loser hai', 'accha calpol hai', 'हाँ तो डोलो']) expect(read(said)).toMatchObject({ type: 'bill.add', items: [{ sure: false }] });
  });
  it('"hey there" is still a greeting', () => {
    expect(read('hey there')).toEqual({ type: 'chat', kind: 'greet' });
    expect(read('hey bhai')).toEqual({ type: 'chat', kind: 'greet' });
  });
  it('"it was zero" in a stock line is not a quantity', () => {
    expect(read('डोलो 650 ज़ीरो था 20 पत्ते आए')).toMatchObject({ type: 'stockin', qty: 20 });
    expect(read('डोलो 650 स्टॉक ज़ीरो था अब 20 आए')).toMatchObject({ type: 'stockin', qty: 20 });
    expect(read('शर्मा जी का बाकी शून्य है')).toMatchObject({ type: 'ask.udhaar', customerName: 'शर्मा जी' });
  });
  it('"bill" can be a name, and an everyday word after a number is not a unit', () => {
    expect(read('bill gates ke khate mein daal do')).toMatchObject({ type: 'bill.pay', customerName: 'bill gates' });
    expect(bill(read('dolo 650 pata karo'))).toEqual(['dolo650 1 strip']);
    expect(JSON.stringify(read('200 golu ke khate mein likh do'))).toContain('golu');
  });
});
