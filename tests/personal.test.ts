// Personal: the app asks the person's name once, then greets them by it, in the voice too.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { greetingText } from '../src/voice/greeting';

const mem = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };

describe('the name', () => {
  beforeEach(() => { mem.clear(); vi.resetModules(); });
  it('is unknown until given, then kept on this device', async () => {
    const p = await import('../src/data/profile');
    expect(p.getOwner()).toBeNull();
    p.setOwner('  animesh ');
    expect(p.getOwner()).toEqual({ name: 'Animesh', initials: 'A' });
    vi.resetModules();
    const again = await import('../src/data/profile');
    expect(again.getOwner()?.name).toBe('Animesh');
  });
  it('a blank name is not saved', async () => {
    const p = await import('../src/data/profile');
    p.setOwner('   ');
    expect(p.getOwner()).toBeNull();
  });
});

describe('the spoken greeting', () => {
  it('uses the name, in Hindi and English', () => {
    expect(greetingText('Animesh', 'hi', 0)).toBe('नमस्ते Animesh! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?');
    expect(greetingText('Animesh', 'en', 0)).toBe('Hi Animesh, how can I help you today?');
  });
  it('says what customers are waiting for and the words that answer them', () => {
    expect(greetingText('Animesh', 'hi', 2)).toBe('नमस्ते Animesh! 2 ग्राहक पूछ रहे हैं कि दवा है या नहीं, जवाब देने के लिए "ग्राहक के सवाल" बोलिए। बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?');
    expect(greetingText('Ritwija', 'en', 1)).toBe('Hi Ritwija! A customer is asking if a medicine is in stock: say "customer requests" to answer. How can I help you today?');
  });
  it('works without a name', () => {
    expect(greetingText(null, 'hi', 0)).toBe('नमस्ते! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?');
  });
});

describe('the demo shop', () => {
  it('only credit bills add to a customer\'s credit, even when a cash bill carries their name', async () => {
    const { demoState } = await import('../src/data/seed');
    const s = demoState(new Date(2026, 10, 29, 18));
    const credit = new Set(s.bills.filter((b) => b.payment === 'udhaar').map((b) => b.id));
    expect(s.bills.some((b) => b.payment !== 'udhaar' && b.customerId)).toBe(true);
    expect(s.ledger.filter((e) => e.billId).every((e) => credit.has(e.billId!))).toBe(true);
  });
});

describe('first visit', () => {
  it('a new shop starts in English', async () => {
    const { demoState, emptyState } = await import('../src/data/seed');
    expect(demoState(new Date()).lang).toBe('en');
    expect(emptyState().lang).toBe('en');
  });
});

describe('today in the demo shop', () => {
  it('has bills in shop hours, from 8 am to now, and still some for a visitor before 9 am', async () => {
    const { demoState } = await import('../src/data/seed');
    const today = (h: number, m = 0) => new Date(2026, 10, 30, h, m);
    const s = demoState(today(10, 45));
    const t = s.bills.filter((b) => b.at >= today(0).getTime());
    expect(t.length).toBeGreaterThan(5);
    expect(t.every((b) => b.at >= today(8).getTime() && b.at <= today(10, 45).getTime())).toBe(true);
    expect(demoState(today(6)).bills.filter((b) => b.at >= today(0).getTime()).length).toBeGreaterThan(5);
  });
});
