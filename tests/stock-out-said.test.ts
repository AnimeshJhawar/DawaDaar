// "Crocin 650 stock out हो गई है, note कर लो": the owner says a medicine has run out. It is noted, said back as noted
// (and as already on order when it is), never answered as a stock question. Live on 13 Dec "stock out" was read as
// "how much stock", and the reply was "स्टॉक में नहीं है".
// "5 पत्ते बिल में जोड़ दो" right after a medicine was talked about is that medicine, as "इसके 5 पत्ते" already is.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store;
let conv: Conv;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 }) as Response));
});
const say = (text: string) => conv.handleAsync(text);
const med = (name: string) => store.getState().meds.find((m) => m.name === name)!;
const openOrder = (name: string) => store.getState().orders.find((o) => o.medicineId === med(name).id && o.status === 'open');
const onBill = () => store.getState().openBill.map((l) => [store.getState().meds.find((m) => m.id === l.medicineId)!.name, l.qty]);

describe('"stock out" said of a medicine', () => {
  for (const line of ['Crocin 650 stock out हो गई है, note कर लो', 'कि Crocin 650 stock out हो गई है, note कर लो।', 'क्रोसिन 650 स्टॉक आउट हो गई है']) {
    it(`notes it: ${line}`, async () => {
      const before = store.getState().stockouts.length;
      const r = await say(line);
      expect(r.text).toContain('स्टॉक खत्म नोट किया');
      expect(r.text).not.toContain('स्टॉक में नहीं है');
      expect(store.getState().stockouts.length).toBe(before + 1);
    });
  }
  it('says when it is already on order', async () => {
    expect((await say('क्रोसिन 650 लिख लेना')).text).toMatch(/कितने/);
    await say('10 पत्ते');
    expect(openOrder('Crocin 650')).toBeTruthy();
    const r = await say('Crocin 650 stock out हो गई है, note कर लो');
    expect(r.text).toContain('स्टॉक खत्म नोट किया');
    expect(r.text).toContain('पहले से ऑर्डर में है');
  });
  it('says nothing about an order when there is none', async () => {
    expect(openOrder('Crocin 650')).toBeUndefined();
    const r = await say('Crocin 650 stock out हो गई है');
    expect(r.text).not.toContain('ऑर्डर');
  });
  it('a stock question is still a stock question', async () => {
    const r = await say('डोलो 650 का स्टॉक कितना है');
    expect(r.text).toMatch(/डोलो 650: \d+ पत्ते/);
    expect(store.getState().stockouts.length).toBe(0);
  });
});

describe('a quantity said right after a medicine was talked about', () => {
  it('"5 पत्ते बिल में जोड़ दो" bills the medicine just asked about', async () => {
    await say('एजिथ्राल 500 है क्या');
    await say('5 पत्ते बिल में जोड़ दो');
    expect(onBill().map(([n]) => n)).toEqual(['Azithral 500']);
  });
  it('the bill and the order book in one line', async () => {
    await say('एजिथ्राल 500 है क्या');
    await say('5 पत्ते bill में जोड़ दो और 10 पत्ते order book में डाल दो');
    expect(onBill().map(([n]) => n)).toEqual(['Azithral 500']);
    expect(openOrder('Azithral 500')?.qty).toBe(10);
  });
  it('with nothing talked about, nothing is guessed', async () => {
    const r = await say('5 पत्ते बिल में जोड़ दो');
    expect(onBill()).toEqual([]);
    expect(r.text).toContain('किस बारे में');
  });
});

describe('"stock out" with how many to get', () => {
  for (const line of ['Crocin 650 stock out हो गई है, note कर लो, 3 पत्ते।', 'क्रोसिन 650 खत्म हो गई है, 3 पत्ते लिख लो', 'crocin 650 is out of stock, note 3 strips']) {
    it(`notes it and puts that many on order: ${line}`, async () => {
      const r = await say(line);
      expect(store.getState().stockouts.length).toBe(1);
      expect(openOrder('Crocin 650')?.qty).toBe(3);
      expect(onBill()).toEqual([]);
      expect(r.text).toMatch(/स्टॉक खत्म|out of stock/);
    });
  }
  it('already on order: the stock-out is noted, and changing the order count is asked first', async () => {
    expect((await say('क्रोसिन 650 लिख लेना')).text).toMatch(/कितने/);
    await say('10 पत्ते');
    const was = openOrder('Crocin 650')!.qty;
    const r = await say('Crocin 650 stock out हो गई है, note कर लो, 3 पत्ते।');
    expect(store.getState().stockouts.length).toBe(1);
    expect(r.text).toContain(`पहले ${was} पत्ते, अब 3 पत्ते`);
    expect(openOrder('Crocin 650')?.qty).toBe(was);
    await say('हाँ');
    expect(openOrder('Crocin 650')?.qty).toBe(3);
  });
  it('stock that came in after a stock-out is not an order', async () => {
    await say('क्रोसिन 650 खत्म हो गया था, 10 पत्ते आए');
    expect(openOrder('Crocin 650')).toBeUndefined();
  });
});
