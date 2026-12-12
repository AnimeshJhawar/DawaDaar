import type { Lang } from '../domain/types';
import type { Reply } from '../voice/conversation';

export const money = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)}`;
export const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const monthText = (expiry: string) => { const [y, m] = expiry.split('-'); return `${m}/${y}`; };

export function undoReasonReply(reasonKey: string | undefined, lang: Lang): Reply {
  const text = reasonKey === 'undoOwnerOnly'
    ? (lang === 'hi' ? 'यह मालिक ने लिखा था, इसे मालिक ही वापस ले सकते हैं।' : 'The owner wrote this, so only the owner can undo it.')
    : reasonKey === 'undoStockUsed'
    ? (lang === 'hi' ? 'इस माल में से बिक चुका है, इसलिए वापस नहीं हो सकता।' : 'Some of this stock is already sold, so it cannot be undone.')
    : reasonKey === 'undoInUse'
      ? (lang === 'hi' ? 'इस पर बिल, स्टॉक या उधार दर्ज है, इसलिए हटा नहीं सकते।' : 'Bills, stock or credit entries use this, so it cannot be removed.')
      : (lang === 'hi' ? 'यह वापस नहीं हो सकता।' : 'This cannot be undone.');
  return { text, buttons: [] };
}
