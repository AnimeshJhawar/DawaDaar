// Lines a stranger tried on the demo shop that fell to the generic menu or did the wrong thing, with no AI to help.
import { describe, expect, it } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';

const s = demoState(new Date());
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const type = (said: string) => interpret(said, ctx).type;

describe('"what to order today" opens the order list', () => {
  for (const said of ['आज क्या मंगवाना है', 'क्या मंगवाना है', 'aaj kya mangwana hai', 'aaj kya mangwana', 'kya mangwana hai', 'आज क्या मंगाना है', 'kya mangana hai']) {
    it(`"${said}"`, () => expect(type(said)).toBe('order.list'));
  }
  it('naming a medicine to fetch still adds it to the order book', () => {
    expect(type('डोलो के दस पत्ते मंगवा दो')).toBe('order.add');
  });
});

describe('"डोलो है?" asks whether it is in stock; it does not bill a strip', () => {
  for (const said of ['डोलो है?', 'डोलो है', 'dolo hai?', 'dolo hai', 'pan 40 hai?', 'डोलो 650 है?', 'ज़िंकोविट है?', 'dolo hain?']) {
    it(`"${said}"`, () => expect(type(said)).toBe('ask.stock'));
  }
  it('a bare name, or a name with a quantity or "दो", still bills', () => {
    expect(type('डोलो')).toBe('bill.add');
    expect(type('डोलो दो')).toBe('bill.add');
    expect(type('दो पत्ते डोलो')).toBe('bill.add');
  });
  it('"डोलो खत्म है" is still out of stock', () => expect(type('डोलो खत्म है')).toBe('stockout'));
});

describe('whole-shop questions answered without the AI', () => {
  for (const said of ['how many bills today', 'how many bills', 'aaj kitne bill bane', 'आज कितने बिल बने', 'कितने बिल हुए']) {
    it(`"${said}" is today's sales and bills`, () => expect(type(said)).toBe('ask.sales'));
  }
  for (const said of ['which customer owes the most', 'who owes the most', 'who owes me money', 'sabse zyada udhaar kiska hai', 'सबसे ज़्यादा उधार किसका है', 'kiska udhaar baki hai']) {
    it(`"${said}" is everyone's credit`, () => expect(type(said)).toBe('ask.udhaarAll'));
  }
  for (const said of ["what's my profit today", 'how much profit', 'aaj kitna munafa hua', 'मुनाफ़ा कितना हुआ', 'margin kitna hai']) {
    it(`"${said}" is the profit question`, () => expect(interpret(said, ctx)).toEqual({ type: 'chat', kind: 'profit' }));
  }
  for (const said of ['delete the last bill', 'cancel the last bill', 'pichla bill cancel karo', 'पिछला बिल हटा दो', 'last bill delete karo', 'आखिरी बिल मिटा दो']) {
    it(`"${said}" takes back the last saved bill`, () => expect(type(said)).toBe('bill.undoLast'));
  }
  it('"bill cancel karo" is still the open bill', () => expect(type('bill cancel karo')).toBe('bill.cancel'));
});


describe('a symptom with a medicine named is that medicine', () => {
  it('"दो पत्ते डोलो बुखार के लिए" bills Dolo', () => expect(type('दो पत्ते डोलो बुखार के लिए')).toBe('bill.add'));
});

describe('review: "last bill" means a saved bill only when said as "last bill"', () => {
  it('"is bill ko cancel karo last wala" is the open bill', () => expect(type('is bill ko cancel karo last wala')).toBe('bill.cancel'));
  for (const said of ['last item bill se hata do', 'आखिरी वाली दवा बिल से हटा दो', 'bill ka last item remove karo', 'last bill delete nahi karna', 'pichla bill wapas bhej do', 'last bill wapas dikhao']) {
    it(`"${said}" does not take back a saved bill`, () => expect(type(said)).not.toBe('bill.undoLast'));
  }
  it('"pichla bill wapas bhej do" still sends it', () => expect(type('pichla bill wapas bhej do')).toBe('bill.send'));
  it('"sharma ji owes me" is not everyone\'s credit', () => expect(type('sharma ji owes me')).not.toBe('ask.udhaarAll'));
  for (const said of ['dolo kya mangwana hai', 'sharma ji ne kya mangwana tha']) {
    it(`"${said}" names a medicine or a person: not the order list`, () => expect(type(said)).not.toBe('order.list'));
  }
});
