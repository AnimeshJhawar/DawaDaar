import { describe, expect, it } from 'vitest';
import { canListen, hasVoice, listen } from '../src/voice/speech';

describe('speech without browser support (Firefox, some Safari, tests)', () => {
  it('reports that it cannot listen', () => {
    expect(canListen()).toBe(false);
  });
  it('returns an unsupported result instead of throwing', async () => {
    const handle = listen('hi', () => {});
    await expect(handle.stop()).resolves.toEqual({ text: '', error: 'unsupported' });
  });
  it('reports no voice to speak with', () => {
    expect(hasVoice('hi')).toBe(false);
  });
});
