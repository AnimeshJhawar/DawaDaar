// "Which customer request?" after the greeting mentions one: answered by voice, and by the AI's action list.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('en');
});

it.each(['Which customer request?', 'customer requests', 'ग्राहक के सवाल'])('"%s" reads the waiting request', async (line) => {
  const waiting = store.getState().requests.some((r) => r.items.some((i) => i.status === 'pending'));
  const r = await conv.handleAsync(line);
  expect(r.text).toMatch(waiting ? /customer|ग्राहक/i : /No new customer requests|कोई नया सवाल/);
  if (waiting) expect(r.buttons.length).toBeGreaterThanOrEqual(2);
});

it('the AI can choose it: "requests" is on the action list', async () => {
  const { ACTION_LINES } = await import('../src/domain/actions');
  expect(ACTION_LINES.some((l) => l.startsWith('requests:'))).toBe(true);
});
