import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListenResult } from '../src/voice/speech';
import type { SessionDeps } from '../src/voice/session';
import type { RouteReq, Routed, Understood, UnderstandReq } from '../src/voice/brain';

type Store = typeof import('../src/store/store');
type Conv = typeof import('../src/voice/conversation');
type Brain = typeof import('../src/voice/brain');
type Sess = typeof import('../src/voice/session');
let store: Store;
let conv: Conv;
let brain: Brain;
let sess: Sess;
const month = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  brain = await import('../src/voice/brain');
  sess = await import('../src/voice/session');
  await store.init();
  store.startEmpty();
  store.setLang('hi');
  const dolo = store.addMedicine({ name: 'Dolo 650', nameHi: 'डोलो 650', salt: 'paracetamol 650mg', unit: 'strip', packSize: 10, mrp: 30, reorderLevel: 5, defaultSupplierId: null });
  store.stockIn({ medicineId: dolo.id, qtyBase: 200, batchNo: 'D1', expiry: month(9), mrp: 30, supplierId: null });
});

const answer = (u: Understood | Routed) => { const calls: RouteReq[] = []; const ask = async (r: RouteReq) => { calls.push(r); return u; }; return { ask, calls }; };
const bill = () => store.getState().openBill.map((l) => [l.medicineId, l.qty]);

describe('the AI only helps when the rules miss, and its reading needs a yes', () => {
  it('asks "समझा: ... सही है?" and bills only after yes', async () => {
    const { ask, calls } = answer({ kind: 'command', text: 'दो पत्ते डोलो 650' });
    const r = await conv.handleAsync('भैया वो बुखार वाली की दो पत्ती दे दो', ask);
    expect(calls).toHaveLength(1);
    // No medicine list goes to the AI (understanding v2): names are checked by the app.
    expect(calls[0]).not.toHaveProperty('medicines');
    expect(r.text).toBe('समझा: "दो पत्ते डोलो 650"। सही है?');
    expect(r.buttons.map((b) => b.intent.type)).toEqual(['yes', 'no']);
    expect(bill()).toEqual([]);
    await conv.handleAsync('हाँ', ask);
    expect(bill()).toHaveLength(1);
    expect(bill()[0][1]).toBe(20);
  });

  it('"no" drops the reading and listens again', async () => {
    const { ask } = answer({ kind: 'command', text: 'दो पत्ते डोलो 650' });
    await conv.handleAsync('भैया वो बुखार वाली की दो पत्ती दे दो', ask);
    const r = await conv.handleAsync('नहीं', ask);
    expect(bill()).toEqual([]);
    expect(r.again).toBe(true);
  });

  it('a medicine the shop does not have is never billed', async () => {
    const { ask } = answer({ kind: 'command', text: 'दो पत्ते ज़ाइक्सोर 10' });
    await conv.handleAsync('वो नई वाली दवा', ask);
    const r = await conv.handleAsync('हाँ', ask);
    expect(bill()).toEqual([]);
    expect(r.text).toMatch(/किस बारे में/);
  });

  it('turns down lines that are not shop work, without counting a miss', async () => {
    const unsure = answer({ kind: 'unsure' });
    await conv.handleAsync('क्या', unsure.ask);
    const r = await conv.handleAsync('आज मौसम कैसा है', answer({ kind: 'not_shop' }).ask);
    expect(r.text).toContain('दुकान का काम नहीं');
    expect(r.again).toBe(true);
    const next = await conv.handleAsync('क्या', unsure.ask);
    // Still the first miss: the short question, not the longer second one.
    expect(next.text).not.toContain('नई दवा');
  });

  it('"unsure" gives the same reply as a plain miss', async () => {
    const r = await conv.handleAsync('क्या', answer({ kind: 'unsure' }).ask);
    expect(r.text).toMatch(/किस बारे में/);
    expect(r.again).toBe(true);
  });

  it('never asks the AI while a question is pending, for lines the rules know, or in an empty shop', async () => {
    const { ask, calls } = answer({ kind: 'not_shop' });
    await conv.handleAsync('दो पत्ते डोलो', ask);
    conv.handle('नकद');
    await conv.handleAsync('भैया वो बुखार वाली', ask);
    expect(calls).toHaveLength(0);
    conv.cancelPending();
    store.startEmpty();
    await conv.handleAsync('भैया वो बुखार वाली', ask);
    expect(calls).toHaveLength(0);
  });
});

describe('a late AI answer never lands on a turn that moved on (review C1, C2)', () => {
  const later = (u: Understood) => { let go: () => void = () => {}; const ask = () => new Promise<Understood>((r) => { go = () => r(u); }); return { ask, go: () => go() }; };
  it('a tap or another line during the wait wins; the AI answer is dropped', async () => {
    const ai = later({ kind: 'command', text: 'पाँच पत्ते डोलो 650' });
    const waiting = conv.handleAsync('वो नई वाली दवा', ai.ask);
    conv.handle('दो पत्ते डोलो 650');
    ai.go();
    const r = await waiting;
    expect(r.stale).toBe(true);
    expect(conv.getPending()).toBeNull();
    expect(bill()[0][1]).toBe(20); // two strips of ten, not the AI's five
  });
  it('closing the panel during the wait leaves no hidden question', async () => {
    const ai = later({ kind: 'command', text: 'दो पत्ते डोलो 650' });
    const waiting = conv.handleAsync('वो नई वाली दवा', ai.ask);
    conv.cancelPending();
    ai.go();
    expect((await waiting).stale).toBe(true);
    expect(conv.getPending()).toBeNull();
    expect(conv.handle('डोलो 650 कितना बचा है').text).not.toContain('समझा');
  });
  it('a stale "unsure" does not count as a miss', async () => {
    const ai = later({ kind: 'unsure' });
    await conv.handleAsync('क्या', answer({ kind: 'unsure' }).ask);
    const waiting = conv.handleAsync('क्या', ai.ask);
    conv.cancelPending();
    ai.go();
    await waiting;
    // Only one real miss happened before, so this one is the second: the longer question with "नई दवा".
    expect((await conv.handleAsync('क्या', answer({ kind: 'unsure' }).ask)).text).toContain('नई दवा');
  });
  it('sends no medicine or customer list, however big the shop (understanding v2)', async () => {
    for (let i = 0; i < 320; i++) store.addMedicine({ name: `Zed ${i}`, nameHi: `ज़ेड ${i}`, salt: 'x', unit: 'strip', packSize: 10, mrp: 10, reorderLevel: 1, defaultSupplierId: null });
    const { ask, calls } = answer({ kind: 'unsure' });
    await conv.handleAsync('वो नई वाली जो कल आई थी', ask);
    expect(JSON.stringify(calls[0])).not.toContain('Zed');
  });
});

describe('understand() never hangs or trusts a bad answer', () => {
  const fetchOf = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const req: UnderstandReq = { text: 'x', lang: 'hi', medicines: [], customers: [] };
  it('times out to unsure', async () => {
    const never = (() => new Promise(() => {})) as unknown as typeof fetch;
    expect(await brain.understand(req, { fetchImpl: never, timeoutMs: 50 })).toEqual({ kind: 'unsure' });
  });
  it('a server error is unsure', async () => {
    expect(await brain.understand(req, { fetchImpl: fetchOf({ kind: 'command', text: 'x' }, 500) })).toEqual({ kind: 'unsure' });
  });
  it('a malformed answer is unsure', async () => {
    expect(await brain.understand(req, { fetchImpl: fetchOf({ kind: 'command', text: 5 }) })).toEqual({ kind: 'unsure' });
    expect(await brain.understand(req, { fetchImpl: fetchOf({ kind: 'launch' }) })).toEqual({ kind: 'unsure' });
  });
  it('passes a good answer through', async () => {
    expect(await brain.understand(req, { fetchImpl: fetchOf({ kind: 'command', text: 'दो पत्ते डोलो 650' }) })).toEqual({ kind: 'command', text: 'दो पत्ते डोलो 650' });
    expect(await brain.understand(req, { fetchImpl: fetchOf({ kind: 'not_shop' }) })).toEqual({ kind: 'not_shop' });
  });
});

describe('closing the panel while the AI thinks', () => {
  it('speaks nothing after close', async () => {
    const log: string[] = [];
    let release: (r: { text: string; buttons: [] }) => void = () => {};
    const heard: ListenResult[] = [{ text: 'भैया वो बुखार वाली', error: null }];
    const d: SessionDeps = {
      speak: async (t) => { log.push(`speak:${t}`); },
      stopSpeaking: () => {},
      listen: () => { const n = heard.shift(); return { done: n ? Promise.resolve(n) : new Promise(() => {}), stop: () => {} }; },
      canListen: () => true,
      run: () => new Promise((r) => { release = r; }),
      expectsMore: () => false,
      greeting: () => 'नमस्ते',
      lang: () => 'hi',
      onStatus: () => {}, onTurn: () => {}, onInterim: () => {}, onNotice: () => {},
      cancel: () => {},
      wait: async () => {},
    };
    const s = sess.createSession(d);
    s.open();
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(s.status()).toBe('thinking');
    s.close();
    release({ text: 'देर से आया जवाब', buttons: [] });
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(log.join('|')).not.toContain('देर से आया जवाब');
  });
});
