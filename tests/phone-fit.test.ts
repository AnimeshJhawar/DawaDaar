// The chat header on a 320 to 360 px phone: the status sits under the name, so it must not repeat it (it was cut to
// "दवादा..." there).
import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n/strings';

describe('the chat status fits under the name on a phone', () => {
  it.each(['hi', 'en'] as const)('%s: listening, speaking and thinking do not repeat the name', (lang) => {
    const name = t('assistantName', lang);
    for (const k of ['stListening', 'stSpeaking', 'stThinking'] as const) {
      const s = t(k, lang);
      expect(s).not.toContain(name);
      expect(s.length).toBeLessThanOrEqual(14);
    }
  });
});
