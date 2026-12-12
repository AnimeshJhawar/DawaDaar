// First open: one question, the person's name, so the app and the voice greet them by it.
import { Wordmark } from './Wordmark';
import { useState } from 'react';
import { setOwner } from '../data/profile';
import { RoleSwitch } from './Profile';
import { setLang, useAppState } from '../store/store';
import { useTheme } from './theme';

export default function Welcome() {
  const lang = useAppState((s) => s.lang);
  const shop = useAppState((s) => s.shopName);
  const theme = useTheme();
  const [name, setName] = useState('');
  const hi = lang === 'hi';
  const L = (h: string, e: string) => (hi ? h : e);
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-4">
      <form onSubmit={(e) => { e.preventDefault(); setOwner(name); }} className="w-full max-w-md rounded-3xl border border-line bg-card p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-3">
            <img src={theme === 'dark' ? '/brand/mark-dark.png' : '/brand/mark-light.png'} alt="" width={48} height={48} className="h-12 w-12 rounded-xl border border-line" />
            <Wordmark lang={lang} className="text-2xl" />
          </span>
          <div role="group" aria-label={L('भाषा', 'Language')} className="flex overflow-hidden rounded-xl border border-line text-sm font-semibold">
            <button type="button" onClick={() => setLang('hi')} aria-pressed={hi} className={`px-3 py-2 ${hi ? 'bg-green text-green-ink' : 'text-muted'}`}>हिंदी</button>
            <button type="button" onClick={() => setLang('en')} aria-pressed={!hi} className={`px-3 py-2 ${!hi ? 'bg-green text-green-ink' : 'text-muted'}`}>English</button>
          </div>
        </div>
        <h1 className="mt-6 text-2xl font-bold">{L('नमस्ते! आपका नाम क्या है?', 'Welcome! What is your name?')}</h1>
        <p className="mt-1 text-muted">{L(`दवादार आपको इसी नाम से बुलाएगा। ${shop} एक डेमो दुकान है, जो चाहे आज़माइए।`, `DawaDaar will greet you by it. ${shop} is a demo shop: try anything.`)}</p>
        <label className="mt-5 block text-sm font-semibold" htmlFor="owner-name">{L('आपका नाम', 'Your name')}</label>
        <input id="owner-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder={L('जैसे अनिमेष', 'e.g. Animesh')}
          className="mt-1 min-h-[48px] w-full rounded-xl border border-line bg-bg px-3 text-lg" />
        <p className="mt-4 text-sm font-semibold">{L('आप कौन हैं?', 'Who are you?')}</p>
        <div className="mt-1"><RoleSwitch lang={lang} /></div>
        <button disabled={!name.trim()} className="mt-4 min-h-[48px] w-full rounded-xl bg-green text-lg font-semibold text-green-ink disabled:opacity-50">{L('शुरू करें', 'Start')}</button>
      </form>
    </main>
  );
}
