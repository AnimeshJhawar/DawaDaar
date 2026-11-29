// The app's own dropdown: looks the same on every system, works by keyboard, and searches long lists.
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

export type Option = { value: string; label: string };

export function moveIndex(i: number, key: string, n: number): number {
  if (!n) return 0;
  if (key === 'ArrowDown') return (i + 1) % n;
  if (key === 'ArrowUp') return (i - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return i;
}

export function filterOptions(options: Option[], q: string): Option[] {
  const s = q.trim().toLowerCase();
  return s ? options.filter((o) => o.label.toLowerCase().includes(s)) : options;
}

/** Lists longer than this get a search box. */
const SEARCH_FROM = 8;

export function Select({ value, onChange, options, label, className = '' }: { value: string; onChange: (v: string) => void; options: Option[]; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const shown = filterOptions(options, q);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  function openList() { setQ(''); setAt(Math.max(0, options.findIndex((o) => o.value === value))); setOpen(true); }
  function choose(o: Option) { onChange(o.value); setOpen(false); }
  function key(e: React.KeyboardEvent) {
    if (!open) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(); } return; }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (shown[at]) choose(shown[at]); return; }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) { e.preventDefault(); setAt(moveIndex(at, e.key, shown.length)); }
  }

  return (
    <div ref={box} className={`relative ${className}`} onKeyDown={key}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-label={label} title={label} onClick={() => (open ? setOpen(false) : openList())}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 text-left">
        <span className="truncate">{current?.label ?? ''}</span>
        <ChevronDown size={18} className={`shrink-0 text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 min-w-[12rem] overflow-hidden rounded-xl border border-line bg-card shadow-lg">
          {options.length > SEARCH_FROM && (
            <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} placeholder={label} aria-label={label}
              className="w-full border-b border-line bg-bg px-3 py-2 outline-none" />
          )}
          <ul id={id} role="listbox" aria-label={label} className="max-h-64 overflow-auto py-1">
            {shown.map((o, i) => (
              <li key={o.value} role="option" aria-selected={o.value === value} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); choose(o); }}
                className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 ${i === at ? 'bg-green/10' : ''} ${o.value === value ? 'font-semibold text-green' : ''}`}>
                <span className="truncate">{o.label}</span>
                {o.value === value && <Check size={16} className="shrink-0" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
