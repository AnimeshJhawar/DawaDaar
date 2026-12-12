// The owner's own voice for each spoken line, kept on this device only for seven days, to hear later what was said.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let audio: typeof import('../src/data/audio');
const DAY = 86_400_000;
const blob = (s: string) => new Blob([s], { type: 'audio/webm' });
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  audio = await import('../src/data/audio');
});

describe('kept audio', () => {
  it('is saved by line and played back as the same sound', async () => {
    await audio.keepAudio('t1', blob('hello'));
    const back = await audio.loadAudio('t1');
    expect(back?.type).toBe('audio/webm');
    expect(await back!.text()).toBe('hello');
  });
  it('a line with no audio has none', async () => {
    expect(await audio.loadAudio('nope')).toBeNull();
  });
  it('is deleted after seven days', async () => {
    const now = Date.now();
    await audio.keepAudio('old', blob('a'), now - 8 * DAY);
    await audio.keepAudio('new', blob('b'), now - 1 * DAY);
    await audio.pruneAudio(now);
    expect(await audio.loadAudio('old')).toBeNull();
    expect(await audio.loadAudio('new')).not.toBeNull();
  });
  it('can all be deleted at once', async () => {
    await audio.keepAudio('t1', blob('a'));
    await audio.clearAudio();
    expect(await audio.loadAudio('t1')).toBeNull();
  });
});

describe('review: never played after seven days, even in a tab left open', () => {
  it('an old recording is not returned', async () => {
    await audio.keepAudio('old', blob('a'), Date.now() - 8 * DAY);
    expect(await audio.loadAudio('old')).toBeNull();
  });
});
