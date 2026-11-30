import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
});
const say = async (line: string, lang: 'hi' | 'en') => { store.setLang(lang); return conv.handleAsync(line); };

describe('a yes with nothing to answer invites the next request', () => {
  for (const [line, lang] of [['yes', 'en'], ['yes go ahead', 'en'], ['haan bolo', 'hi'], ['हाँ', 'hi'], ['ok go ahead', 'en']] as const) {
    it(line, async () => {
      const r = await say(line, lang);
      expect(r.text).toBe(lang === 'en' ? 'Yes, how can I help you?' : 'जी, बताइए, क्या करना है?');
    });
  }
});

describe('"I need to make a bill" opens the Bill', () => {
  for (const [line, lang] of [['I need to make a bill', 'en'], ['make a bill', 'en'], ['bill banana hai', 'hi'], ['मुझे बिल बनाना है', 'hi'], ['ek bill banao', 'hi']] as const) {
    it(line, async () => {
      const r = await say(line, lang);
      expect(r.nav).toBe('bill');
      expect(store.getState().openBill).toHaveLength(0);
    });
  }
});

describe('adding to stock is stock in, not a stock question', () => {
  for (const [line, lang] of [['add 1 strip Dolo to stock', 'en'], ['add 10 strips of Dolo 650 to stock', 'en'], ['डोलो के 10 पत्ते स्टॉक में जोड़ो', 'hi'], ['dolo ke 10 patte stock mein daalo', 'hi']] as const) {
    it(line, async () => {
      const r = await say(line, lang);
      expect(r.text).toMatch(/^What is the expiry|^एक्सपायरी कब/);
    });
  }
});

describe('small talk sounds like a person', () => {
  it('English: "how are you"', async () => {
    const r = await say('Hi, how are you?', 'en');
    expect(r.text).toBe("I'm doing well, thank you! How can I help you today?");
  });
  it('Hindi: "कैसे हो"', async () => {
    const r = await say('कैसे हो', 'hi');
    expect(r.text).toBe('मैं बढ़िया हूँ, शुक्रिया! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?');
  });
});

describe('"udhaar mein" puts the bill on its own customer, never on a customer named "mein"', () => {
  for (const line of ['udhaar mein', 'उधार में', 'udhaar pe likh do', 'उधार में लिख दो']) {
    it(line, async () => {
      await say('ramesh verma ka bill, do patte dolo', 'hi');
      const r = await say(line, 'hi');
      expect(r.text).not.toMatch(/नया ग्राहक/);
      expect(r.text).toContain('रमेश वर्मा');
    });
  }
});

describe('a customer named in a bill line stays on the bill through a "which one?" question', () => {
  it('रमेश वर्मा, then Crocin 650 or Advance, then "उधार में" goes on his account', async () => {
    await say('रमेश वर्मा के नाम बिल बनाओ, दो पत्ते डोलो और एक क्रोसिन', 'hi');
    await say('एडवांस वाला', 'hi');
    expect(store.getState().billFor).toBe('रमेश वर्मा');
    const r = await say('उधार में', 'hi');
    expect(r.text).toContain('रमेश वर्मा');
  });
});

describe('a waiting question never swallows a new question or a thank-you', () => {
  for (const [line, check] of [['कितनी उधारी है', (t: string) => /उधार/.test(t) && !/समझ नहीं/.test(t)], ['सबसे ज्यादा क्या बिकता है', (t: string) => /सबसे ज़्यादा/.test(t)], ['शुक्रिया', (t: string) => /^धन्यवाद! और कुछ मदद चाहिए\?/.test(t)]] as const) {
    it(line, async () => {
      await say('Zincovit कितना है हमारे पास?', 'hi');
      await say('Order book में add करो', 'hi');
      await say('हाँ', 'hi');
      const r = await say(line, 'hi');
      expect(check(r.text)).toBe(true);
    });
  }
});
