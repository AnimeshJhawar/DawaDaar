// Fixes from the blind red-team round 3 (29 Nov): the lines a shopkeeper says that were misread in a harmful way.
import { describe, expect, it } from 'vitest';
import { demoState } from '../src/data/seed';
import { interpret } from '../src/domain/intents';

const s = demoState(new Date(2026, 10, 29, 12));
const ctx = { pending: null, meds: s.meds, customers: s.customers, suppliers: s.suppliers };
const read = (t: string) => interpret(t, ctx);
const ACTS = ['bill.add', 'bill.pay', 'demand', 'stockout', 'order.add', 'udhaar.give', 'udhaar.pay', 'stockin', 'bill.remove'];

describe('lines that must change nothing', () => {
  it.each(['शर्मा जी को उधार मत देना अब', 'combiflam nahi chahiye', 'dolo nahi chahiye bhaiya'])('"%s"', (t) => {
    expect(ACTS).not.toContain(read(t).type);
  });
});

describe('a question about one medicine is a question, not a sale', () => {
  it.each([['crocin advance ka stock', 'crocinadv'], ['check stock of Glycomet GP1', 'glycometgp1'], ['ecosprin kitni goli hai', 'ecosprin75'], ['dolo ki expiry kab hai', 'dolo650']])('"%s"', (t, med) => {
    expect(read(t)).toMatchObject({ type: 'ask.stock', medicine: { id: med } });
  });
  it('a sale with a quantity is still a sale', () => {
    expect(read('dolo ki do patti de do')).toMatchObject({ type: 'bill.add' });
  });
});

describe('taking a medicine off the bill', () => {
  it('"डोलो निकाल दो बिल में से" removes it', () => {
    expect(read('डोलो निकाल दो बिल में से')).toMatchObject({ type: 'bill.remove', medicine: { id: 'dolo650' } });
  });
  it('"एक पत्ता डोलो निकालो" is still a sale', () => {
    expect(read('एक पत्ता डोलो निकालो')).toMatchObject({ type: 'bill.add' });
  });
});

describe('the whole shop\'s credit, however it is asked', () => {
  it.each(['सबका उधार कितना हुआ टोटल', 'कुल बकाया कितना है दुकान का', 'total credit outstanding', 'how much do customers owe me in all', 'dues kitne pending hain total', 'sabse zyada udhaar kiska hai', 'उधार में कितना पैसा बाहर है'])('"%s"', (t) => {
    expect(read(t).type).toBe('ask.udhaarAll');
  });
  it('one customer\'s credit with "total" is that customer', () => {
    expect(read('gupta ji ka udhaar total kitna')).toMatchObject({ type: 'ask.udhaar', customerName: expect.stringMatching(/gupta/i) });
  });
  it('the bill total is still the bill', () => {
    expect(read('कुल कितना हुआ').type).toBe('bill.total');
    expect(read('total kitna hua').type).toBe('bill.total');
  });
});

describe('three more from round 3', () => {
  it('"stock mein total kitna maal hai" is the whole stock, not stock arriving', () => {
    expect(read('stock mein total kitna maal hai').type).toBe('ask.stockAll');
  });
  it('"आज का गल्ला कितना हुआ" is today\'s sales (गल्ला is the cash box)', () => {
    expect(read('आज का गल्ला कितना हुआ').type).toBe('ask.sales');
    expect(read('aaj galla kitna hua').type).toBe('ask.sales');
  });
});
