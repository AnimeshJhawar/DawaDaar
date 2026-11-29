import { UserRound } from 'lucide-react';

/** A person's round avatar (founder, 29 Nov: the customer rows looked plain). */
export function PersonIcon({ size = 40, tone = 'bg-green/10 text-green' }: { size?: number; tone?: string }) {
  return <span aria-hidden style={{ width: size, height: size }} className={`grid shrink-0 place-items-center rounded-full ${tone}`}><UserRound size={Math.round(size * 0.5)} /></span>;
}

/** "98200 00201": a 10-digit number as people read it. */
export const phoneText = (p: string | null) => (p && p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : '');
