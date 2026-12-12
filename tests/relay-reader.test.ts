// The relay for the second reader: the owner's last lines and the names in focus go to the model, and its answer may
// carry a unit, a period, or up to three actions. A request without "context" (an older app) is handled as before.
import { describe, expect, it } from 'vitest';
import { createHandler } from '../brain/server.mjs';

const modelSays = (content: string) => {
  const calls: { body: string }[] = [];
  const fetchImpl = (async (_u: string, init: RequestInit) => { calls.push({ body: String(init.body) }); return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }); }) as unknown as typeof fetch;
  return { fetchImpl, calls };
};
const env = { LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: 'https://llm.example/v1' };
const actions = ['bill.add: add one medicine to the open bill (medicine, qty?)', 'ask.stock: say how much of one medicine is in stock (medicine)', 'undo.last: take back the last thing done'];
const old = { mode: 'route', text: 'one more bottle of that', lang: 'en', memory: { medicine: 'Benadryl' }, actions };
const context = { medicines: ['Benadryl', 'Montair LC'], customer: 'Sharma ji', said: ['add three strips of Montair LC', 'also one bottle of Benadryl syrup'] };
const post = (fetchImpl: typeof fetch, b: unknown) => createHandler({ fetchImpl, env }).call(null, { method: 'POST', path: '/api/understand', ip: '9.9.9.9', body: JSON.stringify(b) });
const sent = (m: ReturnType<typeof modelSays>) => JSON.parse(m.calls[0].body).messages as { role: string; content: string }[];

describe('the relay with a context', () => {
  it('sends the names in focus and the last lines to the model, cut to three of each', async () => {
    const m = modelSays('{"action":"none"}');
    await post(m.fetchImpl, { ...old, context: { ...context, medicines: ['a', 'b', 'c', 'd'], said: ['1', '2', '3', '4'], stock: 99 } });
    const user = JSON.parse(sent(m)[1].content);
    expect(user.context).toEqual({ medicines: ['a', 'b', 'c'], customer: 'Sharma ji', said: ['2', '3', '4'] });
    expect(sent(m)[0].content).toMatch(/context/);
  });
  it('a request without a context gets the same prompt as before', async () => {
    const a = modelSays('{"action":"none"}');
    await post(a.fetchImpl, old);
    expect(Object.keys(JSON.parse(sent(a)[1].content)).sort()).toEqual(['actions', 'lang', 'memory', 'said']);
    expect(sent(a)[0].content).not.toMatch(/"actions":\[/);
  });
  it('keeps a unit and a period only when they are ones the app knows', async () => {
    const r = await post(modelSays('{"action":"bill.add","details":{"medicine":"Benadryl","qty":1,"unit":"piece","period":"week"},"sure":true}').fetchImpl, { ...old, context });
    expect(JSON.parse(r.body).details).toEqual({ medicine: 'Benadryl', qty: 1, unit: 'piece', period: 'week' });
    const bad = await post(modelSays('{"action":"bill.add","details":{"medicine":"Benadryl","unit":"crate","period":"decade"},"sure":true}').fetchImpl, { ...old, text: 'another line', context });
    expect(JSON.parse(bad.body).details).toEqual({ medicine: 'Benadryl' });
  });
  it('passes up to three listed actions in order', async () => {
    const r = await post(modelSays('{"actions":[{"action":"bill.add","details":{"medicine":"Dolo","qty":2}},{"action":"shop.burn"},{"action":"ask.stock","details":{"medicine":"Pan 40"}},{"action":"undo.last"},{"action":"ask.stock","details":{"medicine":"x"}}]}').fetchImpl, { ...old, context });
    expect(JSON.parse(r.body)).toEqual({ kind: 'actions', list: [
      { action: 'bill.add', details: { medicine: 'Dolo', qty: 2 } }, { action: 'ask.stock', details: { medicine: 'Pan 40' } }, { action: 'undo.last', details: {} },
    ] });
  });
  it('one listed action is an ordinary action, and none is none', async () => {
    const one = await post(modelSays('{"actions":[{"action":"undo.last"}]}').fetchImpl, { ...old, context });
    expect(JSON.parse(one.body)).toEqual({ kind: 'action', action: 'undo.last', details: {}, sure: true });
    const none = await post(modelSays('{"actions":[{"action":"nope"}]}').fetchImpl, { ...old, text: 'x y', context });
    expect(JSON.parse(none.body)).toEqual({ kind: 'none' });
  });
  it('an answer kept for a line is not reused when the context differs', async () => {
    const m = modelSays('{"action":"undo.last"}');
    const h = createHandler({ fetchImpl: m.fetchImpl, env });
    const go = (c: unknown) => h({ method: 'POST', path: '/api/understand', ip: '9.9.9.9', body: JSON.stringify({ ...old, context: c }) });
    await go(context); await go(context); await go({ ...context, said: ['something else'] });
    expect(m.calls).toHaveLength(2);
  });
  it('an older app (no context) gets only the old answer shapes', async () => {
    const many = await post(modelSays('{"actions":[{"action":"bill.add"},{"action":"ask.stock"}]}').fetchImpl, old);
    expect(JSON.parse(many.body)).toEqual({ kind: 'none' });
    const unit = await post(modelSays('{"action":"bill.add","details":{"medicine":"Benadryl","unit":"piece","period":"week"},"sure":true}').fetchImpl, { ...old, text: 'another one' });
    expect(JSON.parse(unit.body).details).toEqual({ medicine: 'Benadryl' });
    const list = await post(modelSays('{"action":"none"}').fetchImpl, { ...old, text: 'x', context: ['a'] });
    expect(list.status).toBe(200);
  });
  it('an odd details key does not spoil the answer', async () => {
    const r = await post(modelSays('{"action":"bill.add","details":{"medicine":"Benadryl","constructor":"x","toString":"y","__proto__":"z"},"sure":true}').fetchImpl, { ...old, context });
    expect(JSON.parse(r.body)).toEqual({ kind: 'action', action: 'bill.add', details: { medicine: 'Benadryl' }, sure: true });
  });
  it('keeps the last three lines said, not the first three', async () => {
    const m = modelSays('{"action":"none"}');
    await post(m.fetchImpl, { ...old, context: { ...context, said: ['1', '2', '3', '4'] } });
    expect(JSON.parse(sent(m)[1].content).context.said).toEqual(['2', '3', '4']);
  });
});

