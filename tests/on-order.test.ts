// A medicine already on order is said up front: in the stock answer, and before asking how many to order.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
let store: Store; let conv: Conv;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});

describe('already on order', () => {
  it('the stock answer for an out-of-stock medicine says how much is on order', () => {
    expect(conv.handle('Zincovit कितना है हमारे पास?').text).toBe('जिंकोविट स्टॉक में नहीं है। 10 पत्ते ऑर्डर में हैं।');
  });
  it('in English too', () => {
    store.setLang('en');
    expect(conv.handle('how much zincovit do we have').text).toBe('Zincovit is out of stock. 10 strips are on order.');
  });
  it('ordering it again says what is on order first, then asks how many', async () => {
    conv.handle('Zincovit कितना है हमारे पास?');
    expect((await conv.handleAsync('Order book में add करो')).text).toBe('जिंकोविट ऑर्डर बुक में डालूँ?');
    expect(conv.handle('हाँ').text).toBe('जिंकोविट पहले से 10 पत्ते ऑर्डर में है। कितने कर दूं?');
    expect(conv.handle('बीस पत्ते').text).toBe('जिंकोविट पहले 10 पत्ते, अब 20 पत्ते कर दूं?');
    const r = conv.handle('हाँ');
    expect(r.nav).toBe('orders');
    expect(store.getState().orders.find((o) => o.status === 'open' && store.getState().meds.find((m) => m.id === o.medicineId)?.name === 'Zincovit')?.qty).toBe(20);
  });
});

describe('orders sent on WhatsApp carry the name', () => {
  it('the voice order message ends with where it was made', () => {
    conv.handle('क्या क्या मंगवाना है');
    const r = conv.handle('हाँ');
    expect(decodeURIComponent(r.share ?? '')).toMatch(/Made by voice with DawaDaar: dawadaar\.up\.railway\.app$/);
  });
});
