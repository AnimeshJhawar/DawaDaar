import type { Lang } from '../domain/types';

/** The first thing DawaDaar says, by name (founder, 29 Nov), with customers waiting for an answer if any. */
export function greetingText(name: string | null, lang: Lang, waiting: number): string {
  if (lang === 'en') {
    const wait = waiting ? ` ${waiting} customer ${waiting === 1 ? 'request is' : 'requests are'} waiting.` : '';
    if (!name) return `Hi!${wait} How can I help you today?`;
    return wait ? `Hi ${name}!${wait} How can I help you today?` : `Hi ${name}, how can I help you today?`;
  }
  const wait = waiting ? ` ${waiting} ग्राहक जवाब का इंतज़ार कर रहे हैं।` : '';
  return `नमस्ते${name ? ` ${name}` : ''}!${wait} बताइए, आज मैं आपकी कैसे मदद कर सकती हूँ?`;
}
