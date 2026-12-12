// Everyday ways of saying the same request, in Hindi, Roman Hindi and English, as people outside the team said them
// to the exam (evals/exam). Each line was missed before the words it uses were added.
import { describe, expect, it } from 'vitest';
import { interpret, type Intent } from '../src/domain/intents';
import { ctx } from './redteam-score';

const read = (said: string) => interpret(said, ctx);
const bill = (i: Intent) => (i.type === 'bill.add' ? i.items.map((x) => `${x.medicine.id} ${x.qty} ${x.unit}`) : [`not a bill: ${i.type}`]);

describe('money a customer paid back', () => {
  it.each([
    ['sunita didi ne do sau pachas chukta kiye khate se kaat do', 250],
    ['sharma ji 500 de gye h unke khate se kaat do', 500],
    ['शर्मा जी से दो हज़ार आए हैं उनके बकाया में से काट दो', 2000],
    ['ramesh bhai se saade teen sau aa gaye udhaar ke', 350],
    ['Sharma ji just paid back seven hundred', 700],
    ['Gupta ji just paid back two fifty against his udhaar', 250],
    ['Gupta ji से 350 received हुए उधार के against', 350],
    ['सुनीता दीदी डेढ़ सौ दे गई हैं पुराने हिसाब में', 150],
    ['रमेश वर्मा से साढ़े तीन सौ वसूल हो गए जमा लिख लो', 350],
    ['received 200 rupees from Sunita didi', 200],
  ])('%s', (said, amount) => {
    expect(read(said)).toMatchObject({ type: 'udhaar.pay', amount });
  });
});

describe('credit a customer took', () => {
  it.each([
    ['gupta ji dhai sau ka udhaar le gaye hain likh lo', 250],
    ['ramesh verma dhai sau ka saaman udhaar le gaye likh lo', 250],
    ['शर्मा जी के नाम दो सौ लिख', 200],
  ])('%s', (said, amount) => {
    expect(read(said)).toMatchObject({ type: 'udhaar.give', amount });
  });
  it('money stuck in the market is everyone\'s credit, not the bill total', () => {
    for (const said of ['बाज़ार में कुल कितना पैसा फंसा हुआ है', 'market mein total kitna paisa phansa hua hai', 'how much money is stuck in the market in total']) expect(read(said).type).toBe('ask.udhaarAll');
  });
});

describe('questions about the day and the stock', () => {
  it.each(['give me the summary of the day', 'आज का सारांश सुना दो', 'din bhar ka summary suna do', 'आज दिन भर का पूरा ब्यौरा एक साथ सुना दो'])('%s is the summary', (said) => {
    expect(read(said).type).toBe('brief');
  });
  it.each(['कौन कौन सी दवाई की डेट निकलने वाली है', 'date nikalne wali dawai kaun kaun si hai', 'near expiry वाली दवाइयां कौन सी हैं list बताओ'])('%s asks what expires soon', (said) => {
    expect(read(said).type).toBe('ask.expiry');
  });
  it('what is about to run out', () => {
    expect(read('क्या क्या खतम होने वाला है या ज़ीरो पे है बताओ').type).toBe('ask.stockAll');
  });
  it('the bill total, said the English way', () => {
    expect(read('what does the bill come to').type).toBe('bill.total');
    expect(read('how much is that altogether').type).toBe('bill.total');
  });
  it('a screen by another name', () => {
    expect(read('udhaar wala panna khol')).toMatchObject({ type: 'nav', screen: 'udhaar' });
    expect(read('ऑर्डर्स वाली स्क्रीन पर ले चलो')).toMatchObject({ type: 'nav', screen: 'orders' });
  });
});

describe('quantities the everyday way', () => {
  it.each([
    ['आधा दर्जन पत्ते लिमसी के लगाओ', ['limcee 6 strip']],
    ['ek darjan patte becosules ke laga do', ['becosules 12 strip']],
    ['half a dozen strips of Cetzine on the bill', ['cetzine 6 strip']],
    ['put a couple of strips of Glycomet GP 1 on the bill', ['glycometgp1 2 strip']],
    ['bill ten loose tablets of metrogyl 400', ['metrogyl400 10 tablet']],
    ['add a strip of Dolo six fifty to the bill', ['dolo650 1 strip']],
    ['teen patte ecosprin 75 aur do sheeshi ascoril ls bill mein chadhao', ['ecosprin75 3 strip', 'ascorills 2 piece']],
  ])('%s', (said, want) => {
    const i = read(said);
    expect(bill(i)).toEqual(want);
    expect(i.type === 'bill.add' && i.unknown).toBeFalsy();
  });
});

describe('orders, removals and missed sales said in full sentences', () => {
  it('a medicine and a count "on the order list" is an order, not a look at the list', () => {
    expect(read('put fifteen strips of montair 10 on the order list')).toMatchObject({ type: 'order.add', qty: 15 });
    expect(read('order list में Becosules की 8 strips add करो')).toMatchObject({ type: 'order.add', qty: 8 });
  });
  it.each(['take the Digene off the bill', 'combiflam hata do bill se nahi chahiye', 'Limcee निकाल दो bill से'])('%s takes it off the bill', (said) => {
    expect(read(said).type).toBe('bill.remove');
  });
  it.each([
    "a customer just asked for thyronorm 50 and we didn't have it so he left",
    'ek aunty atorva 10 lene aayi thi apne paas nahi thi wapas chali gayi',
    'abhi ek uncle ascoril ls puch rhe the nhi tha humare paas',
  ])('%s is a missed sale', (said) => {
    expect(['demand', 'stockout']).toContain(read(said).type);
  });
});

describe('a question and a request in one breath', () => {
  const kinds = (i: Intent) => (i.type === 'many' ? i.intents.flatMap((x) => (x.type === 'many' ? x.intents.map((y) => y.type) : [x.type])) : [i.type]);
  it.each([
    ['do patte dolo 650 bill mein daalo aur telma 40 kitni bachi hai yeh batao', ['bill.add', 'ask.stock']],
    ['डाइजीन की एक बोतल बिल में डालो और बताओ डिस्प्रिन कितनी बची है', ['bill.add', 'ask.stock']],
    ['Ramesh Verma के खाते में 300 लिखो and show me the total udhaar of the shop', ['udhaar.give', 'ask.udhaarAll']],
    ['what are the best sellers and what is running low', ['ask.top', 'ask.stockAll']],
    ['aaj की sale बताओ और expiry वाली list भी', ['ask.sales', 'ask.expiry']],
    ['डोलो 650 कितना बचा है और कैलपोल 500 कितना है', ['ask.stock', 'ask.stock']],
    ['Sharma ji ka kitna baaki hai aur Gupta ji ka kitna hai dono bata do', ['ask.udhaar', 'ask.udhaar']],
    ['gupta ji ke khate mein do sau likho aur phir order book dikhao', ['udhaar.give', 'nav']],
  ])('%s', (said, want) => {
    expect(kinds(read(said))).toEqual(want);
  });
  it('the second half can lean on who or what the first half named', () => {
    const a = read('शर्मा जी ने पाँच सौ दे दिए हैं जमा कर लो फिर बताओ अब उनका कितना बचा');
    expect(a).toMatchObject({ type: 'many', intents: [{ type: 'udhaar.pay', amount: 500 }, { type: 'ask.udhaar', customerName: 'शर्मा जी' }] });
    const b = read('add two strips of Losar 50 to the bill and tell me how much is left');
    expect(kinds(b)).toEqual(['bill.add', 'ask.stock']);
    const c = read('someone wanted montair lc and we had none note that and order five strips');
    expect(kinds(c)).toEqual(['demand', 'order.add']);
  });
  it('one question about two things, and a list of names, stay one request', () => {
    expect(read('शर्मा जी और गुप्ता जी का उधार कितना है').type).not.toBe('many');
    expect(kinds(read('telma aur dolo dono khatam'))).toEqual(['stockout', 'stockout']);
    expect(read('bill and stock dikhao').type).not.toBe('many');
  });
});

// Found by a review of the everyday-wording changes: readings that were right before and must stay right.
describe('what the everyday words must not change', () => {
  const kinds = (i: Intent) => (i.type === 'many' ? i.intents.map((x) => x.type) : [i.type]);
  it('"जमा दो सौ" is two hundred', () => {
    expect(read('शर्मा जी के खाते में जमा दो सौ')).toMatchObject({ amount: 200 });
    expect(read('शर्मा जी ने जमा दो हज़ार किए')).toMatchObject({ amount: 2000 });
  });
  it('asking whether something is on the order list orders nothing', () => {
    expect(read('order list me dolo 650 ke 10 patte hain kya').type).not.toBe('order.add');
    expect(read('is dolo 650 on the order list').type).not.toBe('order.add');
  });
  it('"no need to remove" removes nothing', () => {
    expect(read('no need to remove dolo 650').type).not.toBe('bill.remove');
    expect(read("i don't want to delete dolo 650").type).not.toBe('bill.remove');
  });
  it('stock that came in is stock in, whoever had asked for it', () => {
    expect(read('wo dolo 650 jo customer mang raha tha aa gaya 10 patte').type).toBe('stockin');
    expect(read('telma 40 ke 10 patte aaye customer puch raha tha').type).toBe('stockin');
    expect(read('the dolo 650 the customer asked for has arrived 10 strips').type).not.toBe('demand');
    expect(read('sharma ji ke yahan se 500 rupaye ka maal aaya').type).not.toBe('udhaar.pay');
    expect(read('10 patte aaye 50 rupaye gupta ji').type).not.toBe('udhaar.pay');
  });
  it('money still to collect, goods returned and a bill cut are not payments', () => {
    for (const said of ['gupta ji se 300 vasool karna hai', 'gupta ji 2 patte wapas kar gaye', 'lakshmi traders ko 5000 wapas', 'शर्मा जी का 200 का बिल काट दो']) expect(read(said).type).not.toBe('udhaar.pay');
  });
  it('"paid 500 and 200 is still due" is one payment', () => {
    expect(kinds(read('sharma ji ne 500 diye aur 200 baaki hai'))).toEqual(['udhaar.pay']);
    expect(kinds(read('sharma ji paid 500 and 300 is still due'))).toEqual(['udhaar.pay']);
  });
  it('Abhi and Abdul Sattar are names', () => {
    expect(read('abhi ne 500 diye')).toMatchObject({ type: 'udhaar.pay', customerName: 'abhi' });
    expect(read('abhi ka 200 udhaar likh do')).toMatchObject({ type: 'udhaar.give', customerName: 'abhi' });
    expect(JSON.stringify(read('abdul sattar ka 200 udhaar likh do'))).toContain('sattar');
  });
  it('a three-word number is not cut in two, "tab" is not credit and "10 percent off" removes nothing', () => {
    expect(JSON.stringify(read('order one twenty five strips of dolo 650'))).not.toContain('"qty":5');
    expect(read("put 200 on sharma ji's tab").type).not.toBe('udhaar.give');
    expect(read('dolo 650 2 strips 10 percent off').type).not.toBe('bill.remove');
    expect(read('gupta ji 200 ka saman le gaye').type).not.toBe('udhaar.give');
  });
});
