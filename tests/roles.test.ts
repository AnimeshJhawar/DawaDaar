// Owner and Staff on one shared phone: a plain switch, chosen at first open and changed from the profile menu.
// Sending an order and paying a supplier are the Owner's; every entry says who made it; Staff cannot undo the Owner's.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
let profile: typeof import('../src/data/profile');
let roles: typeof import('../src/domain/roles');
let sup: typeof import('../src/domain/suppliers');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  profile = await import('../src/data/profile');
  roles = await import('../src/domain/roles');
  sup = await import('../src/domain/suppliers');
  await store.init();
  store.setLang('hi');
  profile.setOwner('Animesh');
});
const say = (t: string) => conv.handleAsync(t);
const owed = (id: string) => sup.supplierBalance(id, store.getState().supplierLedger ?? []);
const lastActivity = () => store.getState().activity[store.getState().activity.length - 1];
const openOrders = () => store.getState().orders.filter((o) => o.status === 'open').length;

describe('the role switch', () => {
  it('a device starts as Owner and the switch changes it', () => {
    expect(profile.getRole()).toBe('owner');
    profile.setRole('staff');
    expect(profile.getRole()).toBe('staff');
  });
  it('only sending orders and paying suppliers are the Owner\'s', () => {
    expect(roles.canDo('staff', 'order.send')).toBe(false);
    expect(roles.canDo('staff', 'supplier.pay')).toBe(false);
    expect(roles.canDo('owner', 'order.send')).toBe(true);
    expect(roles.canDo('owner', 'supplier.pay')).toBe(true);
  });
});

describe('every entry says who made it', () => {
  it('a Staff entry records the name and the role', () => {
    profile.setOwner('Raju');
    profile.setRole('staff');
    store.addCustomer('Kamla Devi');
    expect(lastActivity().by).toEqual({ name: 'Raju', role: 'staff' });
  });
});

describe('the Owner sends orders and pays suppliers', () => {
  it('Staff asking to send the orders hears it is the Owner\'s job, and nothing is sent', async () => {
    profile.setRole('staff');
    const before = openOrders();
    const r = await say('ऑर्डर लिस्ट भेजो');
    expect(r.text).toMatch(/मालिक/);
    await say('हाँ');
    expect(openOrders()).toBe(before);
  });
  it('the Owner is still offered sending', async () => {
    expect((await say('ऑर्डर लिस्ट भेजो')).text).toMatch(/भेज दूँ/);
  });
  it('Staff cannot pay a supplier by voice', async () => {
    profile.setRole('staff');
    const r = await say('lakshmi ko 5000 diye');
    expect(r.text).toMatch(/मालिक/);
    await say('हाँ');
    expect(owed('s-lakshmi')).toBe(8400);
  });
  it('Staff can still record a supplier\'s bill', async () => {
    profile.setRole('staff');
    await say('Lakshmi ka 2000 ka bill aaya');
    await say('हाँ');
    expect(owed('s-lakshmi')).toBe(10400);
  });
});

describe('when Owner and Staff disagree', () => {
  it('Staff cannot undo what the Owner wrote', () => {
    store.addCustomer('Owner Wala');
    const a = lastActivity();
    profile.setRole('staff');
    expect(store.undo(a.id)).toEqual({ ok: false, reasonKey: 'undoOwnerOnly' });
  });
  it('the Owner can undo what Staff wrote, and Staff can undo their own', () => {
    profile.setRole('staff');
    store.addCustomer('Staff Wala Ek');
    const mine = lastActivity();
    expect(store.undo(mine.id).ok).toBe(true);
    store.addCustomer('Staff Wala Do');
    const theirs = lastActivity();
    profile.setRole('owner');
    expect(store.undo(theirs.id).ok).toBe(true);
  });
});

describe('review fixes: the role is checked when the yes comes', () => {
  it('a payment asked as Owner is not written if Staff says yes', async () => {
    await say('lakshmi ko 5000 diye');
    profile.setRole('staff');
    await say('हाँ');
    expect(owed('s-lakshmi')).toBe(8400);
  });
  it('orders offered to the Owner are not sent if Staff says yes', async () => {
    const before = openOrders();
    await say('ऑर्डर लिस्ट भेजो');
    profile.setRole('staff');
    await say('हाँ');
    await say('हाँ');
    expect(openOrders()).toBe(before);
  });
  it('an entry saved before roles existed counts as the Owner\'s', () => {
    store.addCustomer('Purana Grahak');
    const a = lastActivity();
    delete a.by;
    profile.setRole('staff');
    expect(store.undo(a.id).ok).toBe(false);
  });
});
