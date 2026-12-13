// The usage log route: a phone posts its turns, the relay checks and trims them and hands rows to the store.
import { describe, expect, it } from 'vitest';
import { createHandler } from '../brain/server.mjs';
import { createTurnStore } from '../brain/turns.mjs';

const phone = 'abcd1234efgh';
const turn = (id: string, extra: Record<string, unknown> = {}) => ({
  id, at: 1_700_000_000_000, lang: 'hi', kind: 'line', said: 'डोलो दो पत्ते', reply: 'ठीक है', via: 'rules', intent: 'sale', saved: true, asked: false, ...extra,
});
const clock = { t: 1_700_000_000_000 };
function setup(env: Record<string, string> = {}, fail = false) {
  const saved: any[][] = [];
  const logs: string[] = [];
  const saveTurns = async (rows: any[]) => { if (fail) throw Object.assign(new Error('db down: डोलो दो पत्ते'), { code: 'ECONNREFUSED' }); saved.push(rows); };
  const h = createHandler({ env, saveTurns, log: (m: string) => logs.push(m), now: () => clock.t } as any);
  const post = (payload: unknown, ip = '5.5.5.5') => h({ method: 'POST', path: '/api/log', ip, body: JSON.stringify(payload) });
  return { h, saved, logs, post, saveTurns };
}

describe('POST /api/log', () => {
  it('saves a valid batch', async () => {
    const s = setup();
    const r = await s.post({ phone, shop: 'Sharma Medical', version: 'v1', turns: [turn('a'), turn('b')] });
    expect(r.status).toBe(204);
    expect(s.saved).toHaveLength(1);
    expect(s.saved[0]).toHaveLength(2);
    for (const row of s.saved[0]) expect(row).toMatchObject({ phone, shop: 'Sharma Medical', version: 'v1' });
    expect(s.saved[0].map((x) => x.id)).toEqual(['a', 'b']);
    expect(s.logs).toEqual(['turns saved 2']);
  });

  it('cuts long text', async () => {
    const s = setup();
    const r = await s.post({ phone, shop: 's'.repeat(300), version: 'v1', turns: [turn('a', { said: 'क'.repeat(2000), reply: 'ख'.repeat(2000) })] });
    expect(r.status).toBe(204);
    expect(s.saved[0][0].said).toHaveLength(1000);
    expect(s.saved[0][0].reply).toHaveLength(1000);
    expect(s.saved[0][0].shop).toHaveLength(100);
  });

  it('drops bad turns, keeps good ones', async () => {
    const s = setup();
    const { id: _id, ...noId } = turn('x');
    const r = await s.post({ phone, shop: 's', version: 'v1', turns: [noId, turn('b', { at: 'soon' }), turn('c'), turn('d')] });
    expect(r.status).toBe(204);
    expect(s.saved[0].map((x) => x.id)).toEqual(['c', 'd']);
  });

  it('refuses a bad phone id and an oversized batch', async () => {
    const s = setup();
    expect((await s.post({ phone: 'x', shop: 's', version: 'v', turns: [turn('a')] })).status).toBe(400);
    expect((await s.post({ phone: '../a', shop: 's', version: 'v', turns: [turn('a')] })).status).toBe(400);
    const many = Array.from({ length: 51 }, (_, i) => turn(`t${i}`));
    expect((await s.post({ phone, shop: 's', version: 'v', turns: many })).status).toBe(400);
    expect(s.saved).toHaveLength(0);
  });

  it('is off without a store, and off when LOG_TURNS is off', async () => {
    const none = createHandler({ env: {} } as any);
    const body = JSON.stringify({ phone, shop: 's', version: 'v', turns: [turn('a')] });
    expect((await none({ method: 'POST', path: '/api/log', ip: '1.1.1.1', body })).status).toBe(503);
    const s = setup({ LOG_TURNS: 'off' });
    expect((await s.post({ phone, shop: 's', version: 'v', turns: [turn('a')] })).status).toBe(503);
    expect(s.saved).toHaveLength(0);
  });

  it('answers 502 on a store failure and logs one line without any line text', async () => {
    const s = setup({}, true);
    const r = await s.post({ phone, shop: 's', version: 'v', turns: [turn('a')] });
    expect(r.status).toBe(502);
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0]).not.toContain('डोलो');
    expect(s.logs[0]).not.toContain('ठीक');
    expect(s.logs[0]).not.toContain('db down');
    expect(s.logs[0]).toContain('ECONNREFUSED');
  });

  describe('daily row cap', () => {
    const batch = (n: number, p = phone, tag = 'x') => ({ phone: p, shop: 's', version: 'v', turns: Array.from({ length: n }, (_, i) => turn(`${tag}${i}`)) });
    // Many addresses so the per-minute limiter never gets in the way.
    let k = 0;
    const ip = () => `10.0.0.${k++ % 250}`;
    it('per phone: a batch that would pass the cap gets 429 and nothing is saved', async () => {
      clock.t = 1_700_000_000_000;
      const s = setup({ LOG_ROWS_PER_DAY: '5' });
      expect((await s.post(batch(3), ip())).status).toBe(204);
      expect((await s.post(batch(3, phone, 'y'), ip())).status).toBe(429);
      expect(s.saved).toHaveLength(1);
      expect((await s.post(batch(2, phone, 'z'), ip())).status).toBe(204);
      expect((await s.post(batch(1, phone, 'w'), ip())).status).toBe(429);
      expect((await s.post(batch(1, 'otherphone99'), ip())).status).toBe(204);
    });
    it('all phones: the total cap gives 429 across two phones', async () => {
      clock.t = 1_700_000_000_000;
      const s = setup({ LOG_ROWS_ALL_PER_DAY: '4' });
      expect((await s.post(batch(3), ip())).status).toBe(204);
      expect((await s.post(batch(2, 'otherphone99'), ip())).status).toBe(429);
      expect(s.saved).toHaveLength(1);
    });
    it('the next day accepts again', async () => {
      clock.t = 1_700_000_000_000;
      const s = setup({ LOG_ROWS_PER_DAY: '2' });
      expect((await s.post(batch(2), ip())).status).toBe(204);
      expect((await s.post(batch(1, phone, 'y'), ip())).status).toBe(429);
      clock.t += 86_400_000;
      expect((await s.post(batch(2, phone, 'z'), ip())).status).toBe(204);
    });
    it('a failed save does not use up the allowance', async () => {
      clock.t = 1_700_000_000_000;
      const s = setup({ LOG_ROWS_PER_DAY: '2' }, true);
      expect((await s.post(batch(2), ip())).status).toBe(502);
      expect((await s.post(batch(2, phone, 'y'), ip())).status).toBe(502);
    });
    it('defaults are 2000 per phone and 50000 in all', async () => {
      const { LOG_ROWS_PER_PHONE_DAY, LOG_ROWS_ALL_DAY } = await import('../brain/server.mjs') as any;
      expect(LOG_ROWS_PER_PHONE_DAY).toBe(2000);
      expect(LOG_ROWS_ALL_DAY).toBe(50000);
    });
  });

  it('is rate limited: the 31st batch from one address in a minute gets 429', async () => {
    const s = setup();
    for (let i = 0; i < 30; i++) expect((await s.post({ phone, shop: 's', version: 'v', turns: [turn(`t${i}`)] })).status).toBe(204);
    expect((await s.post({ phone, shop: 's', version: 'v', turns: [turn('z')] })).status).toBe(429);
    expect((await s.post({ phone, shop: 's', version: 'v', turns: [turn('z')] }, '6.6.6.6')).status).toBe(204);
  });

  it('drops a turn with an absurd time, so one bad turn cannot fail the whole batch', async () => {
    const s = setup();
    const day = 86_400_000;
    const r = await s.post({ phone, shop: 's', version: 'v', turns: [
      turn('big', { at: 1e20 }), turn('old', { at: 1_000_000_000_000 }), turn('future', { at: Date.now() + 3 * day }), turn('ok'),
    ] });
    expect(r.status).toBe(204);
    expect(s.saved[0].map((x) => x.id)).toEqual(['ok']);
  });

  it('strips NUL characters from every text field (Postgres text refuses them)', async () => {
    const s = setup();
    const r = await s.post({ phone, shop: 'sh\u0000op', version: 'v\u00001', turns: [turn('a\u0000b', { said: 'डो\u0000लो', reply: 'ठी\u0000क', via: 'ru\u0000les', intent: 'sa\u0000le' })] });
    expect(r.status).toBe(204);
    const row = s.saved[0][0];
    expect(row).toMatchObject({ id: 'ab', said: 'डोलो', reply: 'ठीक', via: 'rules', intent: 'sale', shop: 'shop', version: 'v1' });
  });
});

describe('turn store', () => {
  it('a dropped idle connection (pool error event) is logged by count and does not crash the process', () => {
    const logs: string[] = [];
    const store = createTurnStore('postgres://u:p@localhost:1/db', (m: string) => logs.push(m)) as any;
    expect(() => store.pool.emit('error', new Error('terminating connection: secret text'))).not.toThrow();
    expect(logs).toHaveLength(1);
    expect(logs[0]).not.toContain('secret');
    store.pool.end();
  });
});
