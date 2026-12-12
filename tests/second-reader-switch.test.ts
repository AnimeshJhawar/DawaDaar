import { afterEach, describe, expect, it } from 'vitest';
import { loadEngines } from '../src/voice/cloud';
import { readerFollows, readerLimit, readerOn, READER_MS, readsEvery, setSecondReader } from '../src/voice/reader';

const health = (body: unknown, ok = true) => (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as unknown as typeof fetch;

afterEach(() => setSecondReader(false));

describe('the second reader is on exactly when brain has an AI key', () => {
  it('reads "ai" from brain\'s health', async () => {
    expect((await loadEngines(health({ ok: true, ai: true, stt: 'sarvam', tts: true }))).ai).toBe(true);
    expect((await loadEngines(health({ ok: true, ai: false, stt: 'sarvam', tts: true }))).ai).toBe(false);
    expect((await loadEngines(health({}, false))).ai).toBe(false);
    expect((await loadEngines((async () => { throw new Error('offline'); }) as unknown as typeof fetch)).ai).toBe(false);
  });

  it('switches on with the counter\'s time limit when the AI is there, and stays off when it is not', async () => {
    readerFollows(await loadEngines(health({ ai: true, stt: 'sarvam', tts: true })));
    expect(readerOn()).toBe(true);
    expect(readerLimit()).toBe(READER_MS);
    // Every line the rules read is shown too (measured 11 Dec: 63.3% handled against 58.3%, nothing saved wrongly).
    expect(readsEvery()).toBe(true);
    readerFollows(await loadEngines(health({ ai: false, stt: 'sarvam', tts: true })));
    expect(readerOn()).toBe(false);
    expect(readsEvery()).toBe(false);
  });
});
