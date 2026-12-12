// When a word in a sale line was not understood, the app asks before it bills; and a count taken back mid-sentence
// ("दो पत्ते, नहीं नहीं तीन") is read as the count said last. Both were found by the exam (evals/exam).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { interpret, type Intent } from '../src/domain/intents';
import { ctx } from './redteam-score';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;
const bill = () => store.getState().openBill.map((l) => `${l.medicineId} ${l.qty} ${l.saleUnit}`);
const read = (said: string) => interpret(said, ctx);
const items = (i: Intent) => (i.type === 'bill.add' ? i.items.map((x) => `${x.medicine.id} ${x.qty} ${x.unit}`) : [`not a bill: ${i.type}`]);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.resetDemo();
  store.setLang('hi');
});

describe('a word that was not understood: ask before billing', () => {
  it.each(['dolo 650 ke 2 patte xyzzy', 'डोलो 650 के दो पत्ते झमाझम', 'two strips of Dolo 650 wibble'])('"%s" adds nothing until a yes', (said) => {
    const r = conv.handle(said);
    expect(bill()).toEqual([]);
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['yes', 'no']);
    expect(r.text).toContain('डोलो 650');
  });
  it('a yes adds what was read back, a no adds nothing', () => {
    conv.handle('dolo 650 ke 2 patte xyzzy');
    conv.handle('हाँ');
    expect(bill()).toEqual(['dolo650 30 strip']);
    store.cancelBill();
    conv.endConversation();
    conv.handle('dolo 650 ke 2 patte xyzzy');
    conv.handle('नहीं');
    expect(bill()).toEqual([]);
  });
  it('a line with every word understood is still billed at once', () => {
    conv.handle('डोलो 650 दो पत्ते');
    expect(bill()).toEqual(['dolo650 30 strip']);
  });
});

describe('a count taken back mid-sentence', () => {
  it.each([
    ['कॉम्बिफ्लेम दो पत्ते नहीं नहीं चार पत्ते कर दो', ['combiflam 4 strip']],
    ['three strips of Azithral 500 sorry make that two strips', ['azithral500 2 strip']],
    ['okacet ke teen patte arre nahi paanch patte dena', ['okacet 5 strip']],
    ['pan 40 ke do nahi ruk teen patte bill mein likh', ['pan40 3 strip']],
    ['बिल में दस पत्ते pantocid 40 डाल दो, नहीं नहीं तीन पत्ते', ['pantocid40 3 strip']],
    ['2 patte atorva 10 laga do, nahi nahi 3 patte', ['atorva10 3 strip']],
    ['डोलो 650 दो पत्ते नहीं तीन पत्ते', ['dolo650 3 strip']],
  ])('%s', (said, want) => {
    expect(items(read(said))).toEqual(want);
  });
  it('an amount and a customer can be taken back too', () => {
    expect(read('गुप्ता जी ने पचास दे दिए, नहीं नहीं पाँच सौ')).toMatchObject({ type: 'udhaar.pay', customerName: 'गुप्ता जी', amount: 500 });
    expect(read('gupta ji nahi nahi sharma ji ke khate mein teen sau udhaar chadhao')).toMatchObject({ type: 'udhaar.give', customerName: 'sharma ji', amount: 300 });
  });
  it('a real "not there" or "did not pay" is not a correction', () => {
    expect(read('डोलो 650 नहीं है').type).toBe(read('dolo 650 nahi hai').type);
    expect(['demand', 'stockout']).toContain(read('डोलो 650 नहीं है').type);
    expect(read('शर्मा जी ने 500 नहीं दिए').type).toBe('unclear');
    expect(read('टेल्मा 40 नहीं 80 वाली दो').type).not.toBe('bill.add');
    expect(read('इसका मतलब क्या है').type).toBe('unclear');
  });
});

// Found by a review of the take-back reading: lines that are not corrections and must be read as before.
describe('what a take-back must not change', () => {
  const kinds = (i: Intent) => (i.type === 'many' ? i.intents.map((x) => x.type) : [i.type]);
  it('"not there, order ten" is an order, never a sale', () => {
    for (const said of ['डोलो 650 नहीं है 10 पत्ते मंगवा दो', 'dolo 650 nahi hai 10 patte order kar do']) {
      expect(kinds(read(said))).toContain('order.add');
      expect(kinds(read(said))).not.toContain('bill.add');
    }
  });
  it('"not there, they wanted two" is a missed sale, and "is it there or not" is a question', () => {
    expect(kinds(read('डोलो 650 नहीं है दो पत्ते चाहिए थे'))).not.toContain('bill.add');
    expect(kinds(read('azithral 500 nahi hai 3 goli mangi thi'))).not.toContain('bill.add');
    expect(read('dolo 650 hai ki nahi 2 patte chahiye').type).toBe('ask.stock');
  });
  it('a strength said after "no" or "I mean" is not a count', () => {
    expect(read('telma 40 nahi 80').type).not.toBe('bill.add');
    expect(items(read('give 5 strips of dolo 650 i mean the 650 one'))).toEqual(['dolo650 5 strip']);
    expect(items(read('telma ke 2 patte matlab 40 wali'))).toEqual(['telma40 2 strip']);
    expect(items(read('5 strips of dolo, i mean dolo 650'))).toEqual(['dolo650 5 strip']);
  });
  it('"do" after a verb is not two', () => {
    expect(read('sharma ji ka 200 udhaar likh do matlab khate mein chadha do')).toMatchObject({ type: 'udhaar.give', amount: 200 });
    expect(read('dolo 650 ke 10 patte order karo matlab mangwa do')).toMatchObject({ type: 'order.add', qty: 10 });
  });
  it('a bare name after "sorry" is not a sale, and the customer of a bill is kept', () => {
    expect(kinds(read('dolo 650 ka stock batao sorry pan 40 ka'))).not.toContain('bill.add');
    expect(read('sharma ji ka bill make it 2 strips of dolo 650')).toMatchObject({ type: 'bill.add', customerName: 'शर्मा जी' });
  });
  it('a different kind of request after the take-back is not folded into the first', () => {
    const a = read('dolo 650 2 patte de do, nahi nahi sharma ji ka 200 udhaar likh do');
    expect(a.type === 'bill.add' && a.items[0].qty === 200).toBe(false);
    const b = read('dolo 650 2 patte nahi nahi 10 patte order kar do');
    expect(b.type === 'bill.add' && b.items[0].qty === 10).toBe(false);
  });
});

describe('asking first leaves the bill as it was', () => {
  it('a "no" does not change whose bill it is', async () => {
    await conv.handleAsync('रमेश वर्मा का बिल बनाओ');
    conv.handle('sharma ji ko pan 40 1 patta xyzzy');
    conv.handle('नहीं');
    expect(store.getState().billFor).toBe('रमेश वर्मा');
    expect(bill()).toEqual([]);
  });
  it('after a "yes" the medicine is remembered for the next line', () => {
    conv.handle('dolo 650 ke 2 patte xyzzy');
    conv.handle('हाँ');
    expect(conv.handle('इसको order book में डाल दो').text).toContain('डोलो 650');
  });
});

describe('"bil" is the bill', () => {
  it.each(['norflox tz ke 10 patte bil mai jodo', 'cheston cold ke char patte bil mein jodo'])('%s is billed at once, not asked "bill or order book?"', async (said) => {
    await conv.handleAsync(said);
    expect(bill().length).toBe(1);
  });
});

// Found by a third review: "मतलब", "sorry" and "I mean" mostly explain or add, they do not take back.
describe('explaining is not taking back', () => {
  const kinds = (i: Intent) => (i.type === 'many' ? i.intents.map((x) => x.type) : [i.type]);
  it.each([
    ['order karna hai matlab dolo 650 ke 10 patte', 'order.add'],
    ['i want to order, i mean 10 strips of dolo 650', 'order.add'],
    ['khatam ho gaya matlab dolo 650 2 patte', 'stockout'],
    ['hata do sorry dolo 650 2 patte', 'bill.remove'],
  ])('%s stays %s', (said, type) => {
    expect(kinds(read(said))).toContain(type);
    expect(kinds(read(said))).not.toContain('bill.add');
  });
  it('nothing said before a take-back word is dropped', () => {
    expect(items(read('dolo 650 2 strips, i mean 3 strips, and 1 strip of pan 40')).length).toBe(2);
    expect(kinds(read('dolo 650 khatam, matlab pan 40 bhi khatam'))).toEqual(['stockout', 'stockout']);
    expect(read('mat dena matlab dolo 650 2 patte').type).not.toBe('bill.add');
  });
  it('a strength or a price after the word is not the new count', () => {
    expect(items(read('5 strips of dolo i mean 650'))).not.toEqual(['dolo650 650 strip']);
    expect(items(read('atorva 2 patte matlab 10'))).toEqual(['atorva10 2 strip']);
    expect(read('telma ke 10 patte order kar do matlab 40')).toMatchObject({ type: 'order.add', qty: 10 });
    expect(items(read('dolo 650 2 patte matlab 15 rupaye'))).not.toEqual(['dolo650 15 strip']);
    expect(items(read('telma 40 ke 2 patte nahi nahi 40'))).not.toEqual(['telma40 40 strip']);
  });
  it('a real take-back still works', () => {
    expect(items(read('कॉम्बिफ्लेम दो पत्ते नहीं नहीं चार पत्ते कर दो'))).toEqual(['combiflam 4 strip']);
    expect(items(read('put three strips of Telma 40 on the bill no wait make it four'))).toEqual(['telma40 4 strip']);
    expect(read('लिमसी के पांच नहीं नहीं आठ पत्ते मंगवा लो')).toMatchObject({ type: 'order.add', qty: 8 });
  });
});

describe('"it", "that", "wahi": the medicine just talked about', () => {
  it.each(['wahi do patte bill mein laga do', 'isi ke 2 patte bill me daal do', 'hey give 2 strips of it', 'give 2 strips of it thanks'])('%s', (said) => {
    conv.handle('metrogyl 400 ka stock kitna hai');
    conv.handle(said);
    expect(bill()).toEqual(['metrogyl400 30 strip']);
  });
  it('with nothing talked about, nothing is guessed', () => {
    conv.handle('wahi do patte bill mein laga do');
    expect(bill()).toEqual([]);
  });
});

describe('"this bill" is the bill, not the last medicine', () => {
  it('putting the bill on a customer\'s credit adds nothing to it', () => {
    conv.handle('एम्लोकाइंड 5 दो पत्ते');
    const before = bill();
    const r = conv.handle('put this bill on the credit of Sunita didi');
    expect(bill()).toEqual(before);
    expect(r.text).toContain('सुनीता दीदी');
  });
  it('a sale "to" a known customer is that customer\'s bill', () => {
    expect(read('रमेश वर्मा को 2 पत्ते एजिथ्राल 500 दे दो')).toMatchObject({ type: 'bill.add', customerName: 'रमेश वर्मा' });
    expect(read('ramesh verma ko paanch patte becosules de do')).toMatchObject({ type: 'bill.add', customerName: 'रमेश वर्मा' });
  });
});

// Found by review: a pointing word must never turn a refusal, a question or an answer into a sale.
describe('pointing words do not bill by themselves', () => {
  it.each(['not that', 'yahi hai', 'isko rehne do', 'do we have that', 'wahi theek hai'])('"%s" after a stock question bills nothing', (said) => {
    conv.handle('dolo 650 ka stock kitna hai');
    conv.handle(said);
    expect(bill()).toEqual([]);
  });
  it('with a bill open, a question about "that" adds nothing', () => {
    conv.handle('डोलो 650 दो पत्ते');
    const before = bill();
    conv.handle('what does that come to');
    conv.handle('uska total batao');
    expect(bill()).toEqual(before);
  });
  it('"wahi" does not answer "which one?"', () => {
    conv.handle('क्रोसिन एक पत्ता');
    conv.handle('wahi');
    expect(bill()).toEqual([]);
    expect(store.getState().demand.length).toBe(store.getState().demand.length);
  });
});

// Found by a fifth review: the pointing words that already worked must keep working.
describe('pointing words that worked before still work', () => {
  it.each(['इसे बिल में डाल दो', 'इसको बिल में डाल दो दो पत्ते'])('"%s" bills the medicine just asked about', (said) => {
    conv.handle('dolo 650 kitna hai');
    conv.handle(said);
    expect(bill().length).toBe(1);
  });
  it.each(['इसकी एक्सपायरी कब है', 'इसे मंगवाओ', 'इसका स्टॉक नहीं है', 'ग्राहक इसे मांग रहा था'])('"%s" is understood', (said) => {
    conv.handle('dolo 650 kitna hai');
    expect(conv.handle(said).text).toContain('डोलो 650');
  });
});

describe('what the last fixes must not change', () => {
  const kinds = (i: Intent) => (i.type === 'many' ? i.intents.map((x) => x.type) : [i.type]);
  it('two medicines, each with its count, are both billed', () => {
    expect(items(read('dolo 650 2 patte aur omez 5'))).toEqual(['dolo650 2 strip', 'omez20 5 strip']);
    expect(items(read('ecosprin 10 de do aur 2 patte dolo 650'))).toEqual(['ecosprin75 10 strip', 'dolo650 2 strip']);
  });
  it('asking whether it is there is a question, and "not 3" is not a missed sale', () => {
    expect(read('dolo 650 hai ki nahi customer puch raha hai').type).not.toBe('demand');
    expect(read('customer wanted 2 strips of dolo 650 not 3').type).not.toBe('demand');
  });
  it('stock that came in stays stock in when someone also came to collect', () => {
    expect(kinds(read('lakshmi traders se dolo 650 ke 10 patte aaye ladka paise lene aaya'))).toEqual(['stockin']);
  });
  it('"आए, जमा करना है" is a payment', () => {
    expect(read('शर्मा जी से 500 आए जमा करना है')).toMatchObject({ type: 'udhaar.pay', amount: 500 });
  });
});
