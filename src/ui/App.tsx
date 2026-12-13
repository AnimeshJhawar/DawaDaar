import { Wordmark } from './Wordmark';
import { pruneAudio } from '../data/audio';
import { watchShop } from '../data/backup';
import { BackupBadge } from './BackupBadge';
import { ChartColumn, CircleHelp, ClipboardList, House, Mic, Moon, Package, ReceiptIndianRupee, Search, Sun, Truck, Wallet } from 'lucide-react';
import { Component, useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import { useOwner } from './owner';
import { holdScreen } from './wakeLock';
import { orderBook, waitingCount } from '../domain/orderBook';
import { dayGreeting } from './greet';
import { SPACE_HELP, SPACE_SHORT } from './spaceHelp';
import Welcome from './Welcome';
import { stockSummary } from '../domain/inventory';
import type { Screen } from '../domain/types';
import { t, type Key } from '../i18n/strings';
import { getState, init, isPersistent, otherTabOpen, setLang, subscribe, useAppState } from '../store/store';
import { startRequests } from '../voice/conversation';
import Bill from './screens/Bill';
import Customer from './screens/Customer';
import Help from './screens/Help';
import Home from './screens/Home';
import Insights from './screens/Insights';
import More from './screens/More';
import Orders from './screens/Orders';
import Suppliers from './screens/Suppliers';
import Stock from './screens/Stock';
import Udhaar from './screens/Udhaar';
import { applyReply, getUI, say, setScreen, tap, useUI } from './ui';
import Assistant from './Assistant';
import { openAssistant } from './voiceSession';
import { toggleTheme, useTheme } from './theme';
import { ProfileChip } from './Profile';
import { ScreenSpot } from './Spot';
import { Helper } from './Helper';

// The desktop menu; the phone bar is Home, Bill, the mic, the order book and Credit. Stock, Settings and Help sit in the
// avatar menu (stock questions work by voice, and low and out-of-stock items show in the order book).
const NAV: { screen: Screen; key: Key; icon: ComponentType<{ size?: number }> }[] = [
  { screen: 'home', key: 'home', icon: House },
  { screen: 'bill', key: 'bill', icon: ReceiptIndianRupee },
  { screen: 'stock', key: 'stock', icon: Package },
  { screen: 'orders', key: 'orderBook', icon: ClipboardList },
  { screen: 'suppliers', key: 'suppliers', icon: Truck },
  { screen: 'udhaar', key: 'udhaar', icon: Wallet },
  { screen: 'insights', key: 'insights', icon: ChartColumn },
];
const PHONE: Screen[] = ['home', 'bill', 'orders', 'udhaar'];

const SCREENS: Record<Screen, ComponentType> = { home: Home, bill: Bill, stock: Stock, orders: Orders, suppliers: Suppliers, udhaar: Udhaar, insights: Insights, more: More, customer: Customer, help: Help };

declare global {
  interface Window { __dw?: unknown }
}

export default function App() {
  const [ready, setReady] = useState(false);
  // Not saved on this device: from the start (private browsing), or after writes kept failing.
  const saving = useSyncExternalStore(subscribe, isPersistent, isPersistent);
  const twoTabs = useSyncExternalStore(subscribe, otherTabOpen, otherTabOpen);
  const lang = useAppState((s) => s.lang);
  const shopName = useAppState((s) => s.shopName);
  const meds = useAppState((s) => s.meds);
  const batches = useAppState((s) => s.batches);
  const ui = useUI();
  const owner = useOwner();
  const sum = stockSummary(meds, batches);
  const stockAlerts = sum.low.length + sum.out.length;
  // The order book's badge: the lines waiting for a decision.
  const waiting = useAppState((s) => waitingCount(orderBook(s)));
  const keepAwake = useAppState((s) => s.keepAwake !== false);

  // The screen stays on while the app is open, so the next line needs no unlock (a setting in More turns it off).
  useEffect(() => (keepAwake ? holdScreen({ wakeLock: (navigator as Navigator & { wakeLock?: Parameters<typeof holdScreen>[0]['wakeLock'] }).wakeLock, doc: document }) : undefined), [keepAwake]);
  useEffect(() => {
    // Backup starts once the shop is loaded: each saved change from then on is queued and sent when online.
    void init().then(() => { setReady(true); void pruneAudio(); watchShop(); });
    window.__dw = { handle: say, press: tap, getState, getUI, startRequests: () => applyReply(startRequests()), open: openAssistant };
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // A new screen opens at its top, not at the scroll position of the one before (on a phone, mid-list or at the end).
  useEffect(() => { window.scrollTo(0, 0); }, [ui.screen]);

  if (!ready) return <p className="p-6 text-lg">{t('loading', lang)}</p>;
  // First open: ask the person's name, then greet them by it everywhere.
  if (!owner) return <Welcome />;
  const Current = SCREENS[ui.screen];
  const current = NAV.find((n) => n.screen === ui.screen);
  const hi = lang === 'hi';
  const { greeting, today } = dayGreeting(hi);
  const navButton = (n: (typeof NAV)[number]) => (
    <button key={n.screen} onClick={() => setScreen(n.screen)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left font-semibold ${ui.screen === n.screen ? 'bg-green/10 text-green' : 'text-ink hover:bg-bg'}`}>
      <n.icon size={20} /> <span className="flex-1">{t(n.key, lang)}</span>
      {n.screen === 'stock' && stockAlerts > 0 && <span className="rounded-md bg-danger/10 px-1.5 text-xs font-bold text-danger">{stockAlerts}</span>}
      {n.screen === 'orders' && waiting > 0 && <span className="rounded-md bg-danger/10 px-1.5 text-xs font-bold text-danger">{waiting}</span>}
    </button>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-card p-4 lg:flex">
        <Brand lang={lang} />
        {/* Talking works from every page; Space is its keyboard shortcut (hold to talk, double-press for hands-free). */}
        <button onClick={openAssistant} title={SPACE_HELP.map((h) => (hi ? h.hi : `${h.keys} Space ${h.en}`)).join('\n')} className="mt-5 w-full rounded-2xl border border-saffron/50 bg-saffron/10 p-3 text-left text-ink">
          <span className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-saffron text-saffron-ink"><Mic size={22} /></span>
            <span className="font-bold leading-tight">{t('talkTo', lang)}</span>
          </span>
          {/* One line on the card; the three presses are in the tooltip and on Help. */}
          <span className="mt-2 block text-xs text-muted">{SPACE_SHORT[lang]}</span>
        </button>
        <nav className="mt-4 flex-1 space-y-1">{NAV.map(navButton)}</nav>
        <button onClick={() => setScreen('help')} className={`flex items-center gap-3 rounded-xl px-3 py-2 font-semibold ${ui.screen === 'help' ? 'bg-green/10 text-green' : 'text-muted hover:bg-bg'}`}><CircleHelp size={20} />{t('help', lang)}</button>
        {/* The helper, at his shelves in the corner: the brand's face. Tapping him opens the chat, like the card above. */}
        <button onClick={openAssistant} aria-label={t('talkTo', lang)} title={t('talkTo', lang)} className="-mx-4 -mb-4 mt-3 flex justify-center transition hover:-translate-y-0.5">
          <Helper lang={lang} className="h-44 w-[152px] [@media(max-height:800px)]:h-28 [@media(max-height:800px)]:w-[97px] [@media(max-height:700px)]:hidden" />
        </button>
      </aside>

      <main className="min-w-0 pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-28">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-card/95 px-3 py-3 backdrop-blur sm:gap-3 sm:px-4">
          <div className="min-w-0 lg:hidden"><Brand lang={lang} /></div>
          <div className="hidden min-w-0 lg:block">
            {ui.screen === 'home'
              ? <><h1 className="truncate text-xl font-bold">{greeting}, {owner.name}</h1><p className="text-sm text-muted">{today}</p></>
              : <h1 className="text-2xl font-bold">{current ? t(current.key, lang) : t(ui.screen as Key, lang)}</h1>}
          </div>
          <SearchBox lang={lang} />
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <BackupBadge lang={lang} />
            <LangSwitch />
            <div className="hidden lg:block"><ThemeSwitch lang={lang} /></div>
            <ProfileChip lang={lang} shop={shopName} />
          </div>
        </header>
        {ready && !saving && <p className="mx-4 mt-3 rounded-lg bg-saffron/20 px-3 py-2 text-sm">{t('notSaved', lang)}</p>}
        {ready && twoTabs && <p role="status" className="mx-4 mt-3 rounded-lg bg-saffron/20 px-3 py-2 text-sm">{t('twoTabs', lang)}</p>}
        <div className="p-4"><ScreenSpot screen={ui.screen}><ScreenGuard key={ui.screen} lang={lang}><Current /></ScreenGuard></ScreenSpot></div>
      </main>

      <Assistant />
      {ui.status === 'closed' && <TalkButton lang={lang} />}

      {/* Phone: four tabs and the mic raised in the middle, like a normal app. */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {PHONE.slice(0, 2).map((sc) => <PhoneTab key={sc} screen={sc} active={ui.screen === sc} lang={lang} badge={0} />)}
        <div className="flex flex-col items-center">
          <button onClick={openAssistant} aria-label={t('talk', lang)} title={t('talk', lang)} className="-mt-5 grid h-16 w-16 place-items-center rounded-full bg-saffron text-saffron-ink shadow-lg ring-4 ring-card"><Mic size={28} /></button>
          <span className="text-xs font-semibold text-voice">{t('talk', lang)}</span>
        </div>
        {PHONE.slice(2).map((sc) => <PhoneTab key={sc} screen={sc} active={ui.screen === sc} lang={lang} badge={sc === 'orders' ? waiting : 0} />)}
      </nav>
    </div>
  );
}

function PhoneTab({ screen, active, lang, badge }: { screen: Screen; active: boolean; lang: 'hi' | 'en'; badge: number }) {
  const n = NAV.find((x) => x.screen === screen)!;
  return (
    <button onClick={() => setScreen(screen)} className={`relative flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${active ? 'text-green' : 'text-muted'}`}>
      <span className={`relative grid h-7 w-12 place-items-center rounded-full ${active ? 'bg-green/10' : ''}`}>
        <n.icon size={22} />
        {badge > 0 && <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] font-bold leading-[18px] text-white" aria-label={`${badge}`}>{badge}</span>}
      </span>
      {t(n.key, lang)}
    </button>
  );
}

/** Search medicine, customer or bill: Enter runs it through the same conversation as voice; "/" jumps here. */
function SearchBox({ lang }: { lang: 'hi' | 'en' }) {
  const [q, setQ] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key === '/' && !(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)))) { e.preventDefault(); box.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) { say(q.trim()); setQ(''); } }} className="hidden min-w-0 max-w-xl flex-1 items-center gap-2 rounded-xl border border-line bg-card px-3 focus-within:border-green lg:flex">
      <Search size={18} className="shrink-0 text-muted" />
      <input ref={box} value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === 'hi' ? 'दवा या ग्राहक खोजें, या लिखकर बताएं: "डोलो कितना है"' : 'Search a medicine or customer, or type: "how much dolo"'} aria-label={lang === 'hi' ? 'खोजें' : 'Search'} className="h-10 min-w-0 flex-1 bg-transparent outline-none" />
      <kbd className="rounded border border-line px-1.5 text-xs text-muted">/</kbd>
    </form>
  );
}

/** Talking is one press away on every screen (desktop; phones have the mic in the bottom bar). */
function TalkButton({ lang }: { lang: 'hi' | 'en' }) {
  const theme = useTheme();
  return (
    <button onClick={openAssistant} aria-label={t('talkTo', lang)} title={t('talkTo', lang)}
      className="fixed bottom-6 right-6 z-30 hidden items-center gap-3 rounded-full bg-saffron py-2 pl-2 pr-5 font-bold text-saffron-ink shadow-lg ring-4 ring-saffron/25 transition hover:scale-[1.03] lg:flex">
      <img src={theme === 'dark' ? '/brand/mark-dark.png' : '/brand/mark-light.png'} alt="" width={40} height={40} className="h-10 w-10 rounded-full bg-card" />
      <span className="text-left leading-tight">{t('talkTo', lang)}<span className="block text-xs font-semibold opacity-80">{SPACE_SHORT[lang]}</span></span>
    </button>
  );
}

/** The brand mark, with the name in the language the shop is using. */
function Brand({ lang, shop }: { lang: 'hi' | 'en'; shop?: string }) {
  const theme = useTheme();
  // The logo goes Home, as on most sites.
  return (
    <button type="button" onClick={() => setScreen('home')} aria-label={t('home', lang)} className="flex min-w-0 max-w-full items-center gap-2.5 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-green">
      <img src={theme === 'dark' ? '/brand/mark-dark.png' : '/brand/mark-light.png'} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-xl border border-line" />
      {/* On a narrow phone the name would be cut ("DawaDa...", "द"), so the mark stands alone: the bar's buttons take
          about 200 px, which leaves room for "DawaDaar" from 410 px and for the shorter दवादार from 350 px. */}
      <div className={`min-w-0 ${lang === 'en' ? 'max-[409px]:hidden' : 'max-[349px]:hidden'}`}>
        <p className="truncate text-xl leading-tight lg:text-2xl"><Wordmark lang={lang} /></p>
        {shop && <p className="truncate text-xs text-muted">{shop}</p>}
      </div>
    </button>
  );
}

function ThemeSwitch({ lang }: { lang: 'hi' | 'en' }) {
  const theme = useTheme();
  return (
    <button onClick={toggleTheme} aria-label={lang === 'hi' ? 'थीम बदलें' : 'Change theme'} title={lang === 'hi' ? 'थीम बदलें' : 'Change theme'} className="grid h-11 w-11 place-items-center rounded-xl border border-line text-ink">
      {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}

function LangSwitch() {
  const lang = useAppState((s) => s.lang);
  return (
    <div role="group" aria-label="language" className="flex shrink-0 overflow-hidden rounded-xl border border-line text-sm font-semibold">
      <button onClick={() => setLang('hi')} aria-pressed={lang === 'hi'} className={`px-3 ${lang === 'hi' ? 'bg-green text-green-ink' : 'text-muted'}`}>हिंदी</button>
      <button onClick={() => setLang('en')} aria-pressed={lang === 'en'} className={`px-3 ${lang === 'en' ? 'bg-green text-green-ink' : 'text-muted'}`}><span className="lg:hidden">EN</span><span className="hidden lg:inline">English</span></button>
    </div>
  );
}

/** If a screen fails to draw, show a way back instead of a blank app. */
class ScreenGuard extends Component<{ children: ReactNode; lang: 'hi' | 'en' }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const hi = this.props.lang === 'hi';
    return (
      <div className="space-y-3 rounded-2xl border border-danger bg-card p-4">
        <p className="font-semibold">{hi ? 'यह स्क्रीन नहीं खुल पाई। आपका डेटा सुरक्षित है।' : 'This screen could not open. Your data is safe.'}</p>
        <button onClick={() => setScreen('home')} className="rounded-xl bg-green px-4 py-2 font-semibold text-green-ink">{t('home', this.props.lang)}</button>
      </div>
    );
  }
}
