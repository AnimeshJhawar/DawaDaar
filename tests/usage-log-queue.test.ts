// The usage log queue on the phone: turns wait in IndexedDB and go to the relay in batches.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let log: typeof import('../src/data/usageLog');
const turn = (n = 0) => ({ lang: 'en' as const, kind: 'line' as const, said: `said ${n}`, reply: `reply ${n}`, via: null, intent: null, saved: false, asked: false });
const res = (status: number) => ({ ok: status >= 200 && status < 300, status }) as Response;
const queueN = async (n: number) => { for (let i = 0; i < n; i++) await log.queueTurn(turn(i), true); };
const bodyOf = (f: { mock: { calls: unknown[][] } }, call: number) => JSON.parse((f.mock.calls[call][1] as RequestInit).body as string);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  log = await import('../src/data/usageLog');
});

describe('usage log queue', () => {
  it('queues and sends', async () => {
    await queueN(3);
    const f = vi.fn(async () => res(204));
    await log.flushTurns('shop1', '1.0.0', f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
    expect((f.mock.calls as unknown[][])[0][0]).toBe('/api/log');
    const b = bodyOf(f, 0);
    expect(b.phone).toMatch(/^[0-9a-f]{32}$/);
    expect(b.shop).toBe('shop1');
    expect(b.version).toBe('1.0.0');
    expect(b.turns).toHaveLength(3);
    expect(typeof b.turns[0].id).toBe('string');
    expect(typeof b.turns[0].at).toBe('number');
    const g = vi.fn(async () => res(204));
    await log.flushTurns('shop1', '1.0.0', g as unknown as typeof fetch);
    expect(g).not.toHaveBeenCalled();
  });

  it('keeps on failure', async () => {
    await queueN(3);
    await log.flushTurns('s', 'v', (async () => res(503)) as unknown as typeof fetch);
    await log.flushTurns('s', 'v', (async () => { throw new Error('offline'); }) as unknown as typeof fetch);
    const f = vi.fn(async () => res(204));
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    expect(bodyOf(f, 0).turns).toHaveLength(3);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('drops on 400', async () => {
    await queueN(3);
    await log.flushTurns('s', 'v', (async () => res(400)) as unknown as typeof fetch);
    const f = vi.fn(async () => res(204));
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
  });

  it('batches of 50 oldest first', async () => {
    await queueN(120);
    const f = vi.fn(async () => res(204));
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(3);
    expect([0, 1, 2].map((i) => bodyOf(f, i).turns.length)).toEqual([50, 50, 20]);
    expect(bodyOf(f, 0).turns[0].said).toBe('said 0');
    expect(bodyOf(f, 0).turns[49].said).toBe('said 49');
    expect(bodyOf(f, 2).turns[19].said).toBe('said 119');
  });

  it('stops looping when a send fails', async () => {
    await queueN(120);
    const f = vi.fn(async () => res(503));
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('capped', async () => {
    await queueN(2005);
    const f = vi.fn(async () => res(204));
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    const all = [...Array(f.mock.calls.length).keys()].flatMap((i) => bodyOf(f, i).turns as { said: string }[]);
    expect(all).toHaveLength(2000);
    expect(all[0].said).toBe('said 5');
    expect(all[1999].said).toBe('said 2004');
  }, 30000);

  it('cuts long text on the phone', async () => {
    await log.queueTurn({ ...turn(), said: 'a'.repeat(5000), reply: 'b'.repeat(5000) }, true);
    const f = vi.fn(async () => res(204));
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    expect(bodyOf(f, 0).turns[0].said).toHaveLength(log.TEXT_MAX);
    expect(bodyOf(f, 0).turns[0].reply).toHaveLength(log.TEXT_MAX);
  });

  it('off', async () => {
    await log.queueTurn(turn(), false);
    const f = vi.fn(async () => res(204));
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
    await queueN(2);
    await log.clearTurns();
    await log.flushTurns('s', 'v', f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
  });

  it('one flush at a time', async () => {
    await queueN(3);
    const f = vi.fn(async () => res(204));
    await Promise.all([
      log.flushTurns('s', 'v', f as unknown as typeof fetch),
      log.flushTurns('s', 'v', f as unknown as typeof fetch),
    ]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(bodyOf(f, 0).turns).toHaveLength(3);
  });

  it('same phone id', async () => {
    const a = await log.phoneId();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(await log.phoneId()).toBe(a);
  });

  it('never throws without IndexedDB or with a throwing fetch', async () => {
    const saved = globalThis.indexedDB;
    // @ts-expect-error simulate a device with no IndexedDB
    globalThis.indexedDB = undefined;
    vi.resetModules();
    const bare = await import('../src/data/usageLog');
    await expect(bare.queueTurn(turn(), true)).resolves.toBeUndefined();
    await expect(bare.flushTurns('s', 'v', (async () => { throw new Error('x'); }) as unknown as typeof fetch)).resolves.toBeUndefined();
    await expect(bare.clearTurns()).resolves.toBeUndefined();
    expect(await bare.phoneId()).toMatch(/^[0-9a-f]{32}$/);
    globalThis.indexedDB = saved;
  });
});
