import { ChartColumn, CircleHelp, ClipboardList, Ellipsis, House, Moon, Package, Receipt, Sun, Wallet } from 'lucide-react';
import { Component, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import type { Screen } from '../domain/types';
import { t, type Key } from '../i18n/strings';
import { getState, init, setLang, useAppState } from '../store/store';
import { startRequests } from '../voice/conversation';
import Bill from './screens/Bill';
import Customer from './screens/Customer';
import Help from './screens/Help';
import Home from './screens/Home';
import Insights from './screens/Insights';
import More from './screens/More';
import Orders from './screens/Orders';
import Stock from './screens/Stock';
import Udhaar from './screens/Udhaar';
import { applyReply, getUI, say, setScreen, tap, useUI } from './ui';
import Assistant from './Assistant';
import { openAssistant } from './voiceSession';
import { toggleTheme, useTheme } from './theme';
import { ProfileCard, ProfileChip } from './Profile';

const NAV: { screen: Screen; key: Key; icon: ComponentType<{ size?: number }>; mobile: boolean }[] = [
  { screen: 'home', key: 'home', icon: House, mobile: true },
  { screen: 'bill', key: 'bill', icon: Receipt, mobile: true },
  { screen: 'stock', key: 'stock', icon: Package, mobile: true },
  { screen: 'orders', key: 'orders', icon: ClipboardList, mobile: true },
  { screen: 'udhaar', key: 'udhaar', icon: Wallet, mobile: true },
  { screen: 'insights', key: 'insights', icon: ChartColumn, mobile: false },
  { screen: 'more', key: 'more', icon: Ellipsis, mobile: true },
  { screen: 'help', key: 'help', icon: CircleHelp, mobile: false },
];

const SCREENS: Record<Screen, ComponentType> = { home: Home, bill: Bill, stock: Stock, orders: Orders, udhaar: Udhaar, insights: Insights, more: More, customer: Customer, help: Help };

declare global {
  interface Window { __dw?: unknown }
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [persistent, setPersistent] = useState(true);
  const lang = useAppState((s) => s.lang);
  const shopName = useAppState((s) => s.shopName);
  const ui = useUI();

  useEffect(() => {
    void init().then((r) => { setPersistent(r.persistent); setReady(true); });
    window.__dw = { handle: say, press: tap, getState, getUI, startRequests: () => applyReply(startRequests()), open: openAssistant };
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  if (!ready) return <p className="p-6 text-lg">{t('loading', lang)}</p>;
  const Current = SCREENS[ui.screen];
  const current = NAV.find((n) => n.screen === ui.screen);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-card p-4 lg:flex">
        <Brand lang={lang} />
        <nav className="mt-6 flex-1 space-y-1">
          {NAV.map((n) => (
            <button key={n.screen} onClick={() => setScreen(n.screen)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left font-semibold ${ui.screen === n.screen ? 'bg-green text-green-ink' : 'text-ink hover:bg-bg'}`}>
              <n.icon size={20} /> {t(n.key, lang)}
            </button>
          ))}
        </nav>
        <ProfileCard lang={lang} shop={shopName} />
      </aside>

      <main className="min-w-0 pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-28">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur">
          <div className="min-w-0 lg:hidden"><Brand lang={lang} /></div>
          <h1 className="hidden text-2xl font-bold lg:block">{current ? t(current.key, lang) : t(ui.screen as Key, lang)}</h1>
          <div className="flex shrink-0 items-center gap-2">
            <button onClick={() => setScreen('help')} aria-label={t('help', lang)} className="grid h-11 w-11 place-items-center rounded-xl border border-green text-green lg:hidden"><CircleHelp size={22} /></button>
            <div className="hidden lg:block"><ThemeSwitch lang={lang} /></div>
            <LangSwitch />
            <ProfileChip lang={lang} shop={shopName} />
          </div>
        </header>
        {!persistent && <p className="mx-4 mt-3 rounded-lg bg-saffron/20 px-3 py-2 text-sm">{t('notSaved', lang)}</p>}
        <div className="p-4"><ScreenGuard key={ui.screen} lang={lang}><Current /></ScreenGuard></div>
      </main>

      <Assistant />

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.filter((n) => n.mobile).map((n) => (
          <button key={n.screen} onClick={() => setScreen(n.screen)} className={`flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${ui.screen === n.screen ? 'text-green' : 'text-muted'}`}>
            <n.icon size={22} /> {t(n.key, lang)}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** The mark from the founder's logo, with the name in the language the shop is using. */
function Brand({ lang, shop }: { lang: 'hi' | 'en'; shop?: string }) {
  const theme = useTheme();
  // The logo goes Home, as on most sites.
  return (
    <button type="button" onClick={() => setScreen('home')} aria-label={t('home', lang)} className="flex min-w-0 items-center gap-2.5 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-green">
      <img src={theme === 'dark' ? '/brand/mark-dark.png' : '/brand/mark-light.png'} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-xl border border-line" />
      <div className="min-w-0">
        <p className="truncate text-xl font-bold leading-tight text-green lg:text-2xl">{lang === 'hi' ? 'दवादार' : 'DawaDaar'}</p>
        {shop && <p className="truncate text-xs text-muted">{shop}</p>}
      </div>
    </button>
  );
}

function ThemeSwitch({ lang }: { lang: 'hi' | 'en' }) {
  const theme = useTheme();
  return (
    <button onClick={toggleTheme} aria-label={lang === 'hi' ? 'थीम बदलें' : 'Change theme'} title={lang === 'hi' ? 'थीम बदलें' : 'Change theme'} className="grid h-11 w-11 place-items-center rounded-xl border border-green text-green">
      {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}

function LangSwitch() {
  const lang = useAppState((s) => s.lang);
  return (
    <div role="group" aria-label="language" className="flex shrink-0 overflow-hidden rounded-xl border border-green text-sm font-semibold">
      <button onClick={() => setLang('hi')} aria-pressed={lang === 'hi'} className={`px-3 ${lang === 'hi' ? 'bg-green text-green-ink' : 'text-green'}`}>हिंदी</button>
      <button onClick={() => setLang('en')} aria-pressed={lang === 'en'} className={`px-3 ${lang === 'en' ? 'bg-green text-green-ink' : 'text-green'}`}><span className="lg:hidden">EN</span><span className="hidden lg:inline">English</span></button>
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
