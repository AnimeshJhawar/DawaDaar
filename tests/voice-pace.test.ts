// Faster turns and talking over DawaDaar ("it does not feel natural"; "I can talk if I want to
// interrupt").
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { endpointer, voiceOver } from '../src/voice/cloud';

describe('the turn ends sooner when what was said is already complete', () => {
  const run = (complete: boolean) => {
    const e = endpointer({ quietMs: () => (complete ? 700 : 1400), noSpeechMs: 7000, maxMs: 20000 });
    for (let t = 0; t <= 6000; t += 50) if (e.push(t, t < 1500 ? 0.2 : 0.004) === 'end') return t;
    return -1;
  };
  it('0.7 s after the last word for a complete short turn', () => { expect(run(true)).toBeGreaterThanOrEqual(2150); expect(run(true)).toBeLessThan(2350); });
  it('1.4 s otherwise', () => { expect(run(false)).toBeGreaterThanOrEqual(2850); expect(run(false)).toBeLessThan(3050); });
});

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi');
});

describe('which turns are complete and short', () => {
  it.each(['हाँ', 'नहीं', 'नकद', 'UPI', 'स्टॉक दिखाओ', 'डोलो कितना बचा है', 'आज का हिसाब', 'कितनी उधारी है'])('"%s" is', (t) => {
    expect(conv.quickTurn(t)).toBe(true);
  });
  it.each(['दो पत्ते डोलो', 'शर्मा जी का दो सौ', 'लक्ष्मी ट्रेडर्स से', 'blah', ''])('"%s" is not (it may go on)', (t) => {
    expect(conv.quickTurn(t)).toBe(false);
  });
  // Said on 13 Dec: listening stopped after "हेलो" with the sentence still going, at a 0.7 s breath.
  it.each(['मुझे बताओ कि क्या कहते हैं हेलो', 'मुझे बताओ कि क्या कहते हैं हेलो स्क्रीनशॉट', 'अच्छा सुनो आज का हिसाब बताओ ज़रा'])('a long sentence "%s" is not, whatever its words read as', (t) => {
    expect(conv.quickTurn(t)).toBe(false);
  });
  it('an answer to a waiting question is', async () => {
    await conv.handleAsync('दूसरा');
    await conv.handleAsync('दो पत्ते डोलो, एक क्रोसिन');
    expect(conv.quickTurn('दूसरा वाला')).toBe(true);
  });
});

describe('a voice over DawaDaar\'s own', () => {
  const feed = (levels: (t: number) => number, ms = 2000) => {
    const d = voiceOver();
    for (let t = 0; t <= ms; t += 50) if (d.push(t, levels(t))) return t;
    return -1;
  };
  it('its own voice coming back through the mic never counts', () => {
    expect(feed((t) => 0.05 + 0.02 * Math.sin(t / 40))).toBe(-1);
  });
  it('a person talking over it is noticed within about half a second', () => {
    const at = feed((t) => (t < 800 ? 0.05 : 0.3));
    expect(at).toBeGreaterThan(800);
    expect(at).toBeLessThan(1300);
  });
  it('a cough or a tap (one short burst) is not', () => {
    expect(feed((t) => (t >= 900 && t < 1000 ? 0.4 : 0.05))).toBe(-1);
  });
});

describe('the voice watcher learns the echo only while DawaDaar is actually playing', () => {
  it('silence before the audio starts is not taken as the echo level', () => {
    const d = voiceOver();
    let fired = -1;
    // 0 to 1000 ms: waiting for the audio (silence, not playing); then its own voice at 0.15, playing.
    for (let t = 0; t <= 3000; t += 50) {
      const playing = t >= 1000;
      if (!playing) { d.reset(); continue; }
      if (d.push(t, 0.15) && fired < 0) fired = t;
    }
    expect(fired).toBe(-1);
  });
});
