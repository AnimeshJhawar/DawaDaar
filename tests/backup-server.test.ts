// The relay's shop backup route: a phone posts its waiting changes and a copy of its shop.
import { describe, expect, it } from 'vitest';
import { createHandler } from '../brain/server.mjs';

const phone = 'abcd1234efgh5678abcd1234efgh5678';
const change = (id: string) => ({ id, at: 1_700_000_000_000, textHi: 'बिल: डोलो 650', textEn: 'Bill: Dolo 650' });
function setup(store = true) {
  const saved: any[] = [];
  const h = createHandler({ env: {}, saveBackup: store ? async (b: any) => { saved.push(b); } : undefined, log: () => {} } as any);
  const post = (payload: unknown) => h({ method: 'POST', path: '/api/backup', ip: '5.5.5.5', body: JSON.stringify(payload) });
  return { saved, post };
}

describe('POST /api/backup', () => {
  it('saves the changes and the copy of the shop', async () => {
    const s = setup();
    const r = await s.post({ phone, shop: 'Sharma Medical', changes: [change('a'), change('b')], state: { meds: [] } });
    expect(r.status).toBe(204);
    expect(s.saved).toHaveLength(1);
    expect(s.saved[0]).toMatchObject({ phone, shop: 'Sharma Medical', state: { meds: [] } });
    expect(s.saved[0].changes.map((c: { id: string }) => c.id)).toEqual(['a', 'b']);
  });
  it('refuses a bad phone id, a missing copy or too many changes', async () => {
    const s = setup();
    expect((await s.post({ phone: 'x', shop: 's', changes: [], state: {} })).status).toBe(400);
    expect((await s.post({ phone, shop: 's', changes: [] })).status).toBe(400);
    expect((await s.post({ phone, shop: 's', changes: Array.from({ length: 201 }, (_, i) => change(String(i))), state: {} })).status).toBe(400);
    expect(s.saved).toHaveLength(0);
  });
  it('says it is off when there is no database', async () => {
    const s = setup(false);
    expect((await s.post({ phone, shop: 's', changes: [], state: {} })).status).toBe(503);
  });
});
