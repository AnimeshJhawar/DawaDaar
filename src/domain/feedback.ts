// When to ask the owner about a whole conversation. A customer is waiting at the counter, so the app almost never asks:
// only once a conversation has ended, at most once an hour, and mostly when something already looked wrong.
import type { Chat, Feedback, Miss, Reason } from './types';

export const ASK_GAP_MS = 60 * 60 * 1000;
/** Conversations with nothing wrong in them are asked about this often, so good ones are counted too. */
export const ASK_SHARE = 0.1;
/** An Undo this soon after a spoken line saved something says the line was read wrong; later it is a change of mind. */
export const UNDO_SIGNAL_MS = 2 * 60 * 1000;
/** Steps where the AI decided the reply; a conversation with one is worth asking about. */
const AI_READ = new Set(['ai', 'reader', 'notShop']);

/** roll: a number from 0 to 1 (Math.random), passed in so the rule can be tested. */
export function shouldAsk(chat: Chat, feedback: Feedback[], askedAt: number | undefined, now: number, roll: number): boolean {
  if (chat.turns.filter((t) => t.who === 'me').length < 2) return false;
  if (askedAt !== undefined && now - askedAt < ASK_GAP_MS) return false;
  const ids = new Set(chat.turns.map((t) => t.id).filter(Boolean));
  const here = feedback.filter((f) => ids.has(f.turnId) || f.turnId === `chat:${chat.id}`);
  // The owner already said what they think of it.
  if (here.some((f) => !f.auto)) return false;
  // A line it could not read is often talk in the room, so that alone is no reason to ask.
  if (here.some((f) => f.auto && f.auto !== 'unclear')) return true;
  if (chat.turns.some((t) => t.via && AI_READ.has(t.via))) return true;
  return roll < ASK_SHARE;
}

export const REASON_TEXT: Record<Reason, { hi: string; en: string }> = {
  medicine: { hi: 'गलत दवा', en: 'wrong medicine' },
  quantity: { hi: 'गलत मात्रा', en: 'wrong quantity' },
  customer: { hi: 'गलत ग्राहक', en: 'wrong customer' },
  understood: { hi: 'समझा नहीं', en: "didn't understand" },
  slow: { hi: 'बहुत धीमा', en: 'too slow' },
};
export const MISS_TEXT: Record<Miss, { hi: string; en: string }> = {
  unclear: { hi: 'लाइन समझ नहीं आई', en: 'the line was not understood' },
  declined: { hi: 'आपने कहा "नहीं", ऐसे नहीं समझना था', en: 'you said no to how it was read' },
  tookBack: { hi: 'आपने तुरंत हटवाया', en: 'you took it back' },
  undone: { hi: 'आपने 2 मिनट में Undo किया', en: 'you undid it within 2 minutes' },
};

/** The ratings per step that read the line (rules, AI, catalogue...), the step with most 👎 first, so the owner and
 * the makers can see which step goes wrong most. Answers about whole conversations are counted apart. */
export function byStep(feedback: Feedback[]): { steps: { via: string; good: number; bad: number }[]; chats: { good: number; bad: number } } {
  const steps = new Map<string, { via: string; good: number; bad: number }>();
  const chats = { good: 0, bad: 0 };
  for (const f of feedback) {
    const into = f.turnId.startsWith('chat:') ? chats : f.via ? (steps.get(f.via) ?? steps.set(f.via, { via: f.via, good: 0, bad: 0 }).get(f.via)!) : null;
    if (into) into[f.good ? 'good' : 'bad']++;
  }
  return { steps: [...steps.values()].sort((a, b) => b.bad - a.bad || b.good - a.good), chats };
}
/** Short names for the steps, for the table on the settings screen (the full sentences are VIA_TEXT in say.ts). */
export const STEP_NAME: Record<string, { hi: string; en: string }> = {
  rules: { hi: 'नियम (बिना AI)', en: 'Rules (no AI)' },
  asked: { hi: 'नियम, AI से भी पूछा', en: 'Rules, AI also asked' },
  agreed: { hi: 'नियम, AI सहमत', en: 'Rules, AI agreed' },
  example: { hi: 'उदाहरण वाक्य', en: 'Example phrases' },
  catalogue: { hi: 'दवा सूची', en: 'Medicine catalogue' },
  ai: { hi: 'AI', en: 'AI' },
  reader: { hi: 'AI ने पहले पूछा', en: 'AI asked first' },
  notShop: { hi: 'AI: दुकान का काम नहीं', en: 'AI: not shop work' },
};
