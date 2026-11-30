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

/** The screen voice just opened: brought to the top and ringed for a few seconds. */
export function ScreenSpot({ screen, children }: { screen: string; children: React.ReactNode }) {
  const { spot } = useUI();
  const on = isSpot(spot, 'screen', screen);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (on) ref.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); }, [on, spot?.at]);
  // scroll-mt clears the sticky header, so the top of the screen is in view.
  return <div ref={ref} className={`scroll-mt-24 rounded-2xl ${on ? 'screen-spot' : ''}`}>{children}</div>;
}

/** "अभी" / "Just now", with the mic: this was done by voice a moment ago. */
export function JustNow({ lang }: { lang: 'hi' | 'en' }) {
  return (
    <span className="just-now-badge inline-flex items-center gap-1 rounded-full bg-saffron px-2 py-0.5 text-[11px] font-bold text-saffron-ink shadow-sm">
      <Mic size={11} />{lang === 'hi' ? 'अभी' : 'Just now'}
    </span>
  );
}

/** A list row or table row that glows, with a "just now" badge, when a voice action just touched it. */
export function SpotItem({ kind, id, as = 'li', className = '', lang, badge = true, children }: {
  kind: Spot['kind']; id: string; as?: 'li' | 'tr' | 'div'; className?: string; lang: 'hi' | 'en'; badge?: boolean; children: React.ReactNode;
}) {
  const { ref, on, cls } = useSpot<HTMLElement>(kind, id);
  const Tag = as as 'li';
  return (
    <Tag ref={ref as React.Ref<HTMLLIElement>} className={`${badge ? 'relative' : ''} ${className} ${cls}`}>
      {children}
      {on && badge && <span className="absolute -top-2.5 right-3"><JustNow lang={lang} /></span>}
    </Tag>
  );
}
