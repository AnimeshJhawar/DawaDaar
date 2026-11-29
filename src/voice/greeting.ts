import type { Lang } from '../domain/types';

/**
 * The first thing DawaDaar says, by name. Customers waiting to hear whether a medicine is in stock are said plainly,
 * with the words that answer them ("ग्राहक के सवाल" / "customer requests").
 */
export function greetingText(name: string | null, lang: Lang, waiting: number): string {
  if (lang === 'en') {
    const wait = waiting === 1 ? ' A customer is asking if a medicine is in stock: say "customer requests" to answer.'
      : waiting > 1 ? ` ${waiting} customers are asking if a medicine is in stock: say "customer requests" to answer.` : '';
    if (!name) return `Hi!${wait} How can I help you today?`;
    return wait ? `Hi ${name}!${wait} How can I help you today?` : `Hi ${name}, how can I help you today?`;
  }
  const wait = waiting ? ` ${waiting === 1 ? 'एक ग्राहक' : `${waiting} ग्राहक`} पूछ रहे हैं कि दवा है या नहीं, जवाब देने के लिए "ग्राहक के सवाल" बोलिए।` : '';
  return `नमस्ते${name ? ` ${name}` : ''}!${wait} बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?`;
}
