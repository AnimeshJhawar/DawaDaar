import { Store } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getOwner, setRole } from '../data/profile';
import type { Role } from '../domain/roles';
import { useOwner, useRole } from './owner';
import type { Lang } from '../domain/types';
import { t } from '../i18n/strings';
import { toggleTheme } from './theme';
import { setScreen } from './ui';

/** The name given on first open; a neutral fallback until then. */
const who = (lang: Lang) => getOwner() ?? { name: lang === 'hi' ? 'आप' : 'You', initials: lang === 'hi' ? 'आ' : 'Y' };

function Avatar({ size = 36 }: { size?: number }) {
  useOwner();
  return (
    <span aria-hidden style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full bg-line text-base font-bold text-ink">
      {who('en').initials}
    </span>
  );
}

const roleName = (r: Role, lang: Lang) => t(r === 'owner' ? 'roleOwner' : 'roleStaff', lang);
function RoleBadge({ lang }: { lang: Lang }) {
  const role = useRole();
  return <span className="rounded-md bg-line px-1.5 py-0.5 text-[11px] font-bold leading-none text-ink">{roleName(role, lang)}</span>;
}

/** Owner or Staff: who is holding the shop's phone. A plain switch; sending orders and paying suppliers are the Owner's. */
export function RoleSwitch({ lang }: { lang: Lang }) {
  const role = useRole();
  return (
    <div role="group" aria-label={t('viewAs', lang)} className="grid grid-cols-2 overflow-hidden rounded-xl border border-line text-sm font-semibold">
      {(['owner', 'staff'] as const).map((r) => (
        <button key={r} type="button" onClick={() => setRole(r)} aria-pressed={role === r} className={`min-h-[40px] px-3 ${role === r ? 'bg-green text-green-ink' : 'text-muted'}`}>{roleName(r, lang)}</button>
      ))}
    </div>
  );
}

/** Header: who is signed in (a demo account, no login). Opens a small account menu. */
export function ProfileChip({ lang, shop }: { lang: Lang; shop: string }) {
  useOwner();
  const role = roleName(useRole(), lang);
  const OWNER = who(lang);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" aria-label={`${t('account', lang)}: ${OWNER.name}, ${role}`} title={`${t('account', lang)}: ${OWNER.name}, ${role}`}
        className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl lg:border lg:border-line lg:bg-card lg:px-1.5 lg:pr-3">
        <Avatar size={32} />
        <span className="hidden text-left leading-tight lg:block">
          <span className="block text-sm font-semibold">{OWNER.name}</span>
          <span className="block text-[11px] text-muted">{role}</span>
        </span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-40 w-64 space-y-3 rounded-2xl border border-line bg-card p-4 shadow-xl">
          <div className="flex items-center gap-3">
            <Avatar size={40} />
            <div className="min-w-0">
              <p className="text-xs text-muted">{t('signedInAs', lang)}</p>
              <p className="flex items-center gap-2 font-semibold">{OWNER.name} <RoleBadge lang={lang} /></p>
            </div>
          </div>
          <p className="flex items-center gap-2 rounded-xl bg-bg px-3 py-2 text-sm font-semibold"><Store size={16} className="shrink-0 text-muted" /><span className="truncate">{shop}</span></p>
          <div className="space-y-1">
            <p className="text-xs text-muted">{t('viewAs', lang)}</p>
            <RoleSwitch lang={lang} />
          </div>
          <p className="text-xs text-muted">{t('demoAccount', lang)}</p>
          <button role="menuitem" onClick={() => { setOpen(false); setScreen('more'); }} className="w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink">{t('shopSettings', lang)}</button>
          <button role="menuitem" onClick={() => { setOpen(false); setScreen('orders'); }} className="w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold lg:hidden">{t('orders', lang)}</button>
          <button role="menuitem" onClick={() => { setOpen(false); setScreen('suppliers'); }} className="w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold lg:hidden">{t('suppliers', lang)}</button>
          <button role="menuitem" onClick={() => { setOpen(false); setScreen('insights'); }} className="w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold lg:hidden">{t('insights', lang)}</button>
          <button role="menuitem" onClick={() => { setOpen(false); setScreen('help'); }} className="w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold">{t('help', lang)}</button>
          <button role="menuitem" onClick={() => { toggleTheme(); }} className="w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold lg:hidden">{lang === 'hi' ? 'थीम बदलें' : 'Change theme'}</button>
        </div>
      )}
    </div>
  );
}

/** Sidebar footer: the signed-in owner and the shop. */
export function ProfileCard({ lang, shop }: { lang: Lang; shop: string }) {
  useOwner();
  const OWNER = who(lang);
  return (
    <div className="flex items-center gap-3 border-t border-line pt-3">
      <Avatar size={36} />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-semibold">{OWNER.name} <RoleBadge lang={lang} /></p>
        <p className="truncate text-xs text-muted">{shop}</p>
      </div>
    </div>
  );
}
