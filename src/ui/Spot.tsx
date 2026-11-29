import { Mic } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Spot } from '../voice/conversation';
import { isSpot, useUI } from './ui';

/** The row a voice action just touched: scrolled into view and ringed for a few seconds. */
export function useSpot<T extends HTMLElement>(kind: Spot['kind'], id: string) {
  const { spot } = useUI();
  const on = isSpot(spot, kind, id);
  const ref = useRef<T>(null);
  useEffect(() => { if (on) ref.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); }, [on, spot?.at]);
  return { ref, on, cls: on ? 'just-now' : '' };
}

/** "अभी" / "Just now", with the mic: this was done by voice a moment ago. */
export function JustNow({ lang }: { lang: 'hi' | 'en' }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-saffron px-2 py-0.5 text-[11px] font-bold text-saffron-ink">
      <Mic size={11} />{lang === 'hi' ? 'अभी' : 'Just now'}
    </span>
  );
}
