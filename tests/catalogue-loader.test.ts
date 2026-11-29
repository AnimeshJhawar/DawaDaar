import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Loader = typeof import('../src/voice/catalogueLoader');
let loader: Loader;
beforeEach(async () => { vi.resetModules(); loader = await import('../src/voice/catalogueLoader'); });

const serve = (handler: (url: string) => Response | Promise<Response>) => {
  const urls: string[] = [];
  const fetchImpl = (async (url: string) => { urls.push(url); return handler(url); }) as unknown as typeof fetch;
  return { fetchImpl, urls };
};
const real = (url: string) => {
  const f = `public${url}`;
  try { return new Response(readFileSync(f, 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } }); } catch { return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }); }
};

describe('catalogue loader', () => {
  it('fetches only the files the line needs, once, and finds the medicine', async () => {
    const s = serve(real);
    const hit = await loader.findReal('augmentin 625 hai kya', [], s.fetchImpl);
    expect(hit?.picked?.label).toBe('Augmentin 625 Duo');
    const before = s.urls.length;
    await loader.findReal('augmentin 625 hai kya', [], s.fetchImpl);
    expect(s.urls.length).toBe(before);
    expect(s.urls.every((u) => u === '/catalogue/keys.json' || /^\/catalogue\/[a-z]{1,2}\.json$/.test(u))).toBe(true); // no file asked for the number 625
  });
  it('a line that is not medicine talk fetches nothing', async () => {
    const s = serve(real);
    expect(await loader.findReal('who won the cricket match', [], s.fetchImpl)).toBeNull();
    expect(s.urls).toEqual([]);
  });
  it('offline or a page instead of JSON (Netlify sends the app for an unknown path) is no hit, not an error', async () => {
    const down = serve(() => { throw new TypeError('offline'); });
    expect(await loader.findReal('augmentin 625 hai kya', [], down.fetchImpl)).toBeNull();
    const html = serve(() => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    expect(await loader.findReal('augmentin 625 hai kya', [], html.fetchImpl)).toBeNull();
  });
  it('a failed file is tried again next time', async () => {
    let fail = true;
    const s = serve((u) => { if (fail) throw new TypeError('offline'); return real(u); });
    expect(await loader.findReal('augmentin 625 hai kya', [], s.fetchImpl)).toBeNull();
    fail = false;
    expect((await loader.findReal('augmentin 625 hai kya', [], s.fetchImpl))?.brand).toBe('augmentin');
  });
});

describe('catalogue loader and the file index', () => {
  it('asks only for files the index lists', async () => {
    const listed = new Set(JSON.parse(readFileSync('public/catalogue/keys.json', 'utf8')) as string[]);
    const s = serve(real);
    await loader.findReal('augmentin aur bfgh qwrt chahiye', [], s.fetchImpl);
    const asked = s.urls.filter((u) => u !== '/catalogue/keys.json').map((u) => u.replace(/^\/catalogue\/|\.json$/g, ''));
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((k) => listed.has(k))).toBe(true);
  });
  it('a page instead of a listed file (captive portal) is retried, not remembered as missing', async () => {
    let portal = true;
    const s = serve((u) => (portal && u !== '/catalogue/keys.json' ? new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }) : real(u)));
    expect(await loader.findReal('augmentin 625 hai kya', [], s.fetchImpl)).toBeNull();
    portal = false;
    expect((await loader.findReal('augmentin 625 hai kya', [], s.fetchImpl))?.brand).toBe('augmentin');
  });
});
