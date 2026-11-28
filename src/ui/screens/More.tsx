import { CircleHelp, Moon, Store, Sun, Users } from 'lucide-react';
import { useState } from 'react';
import { t } from '../../i18n/strings';
import { resetDemo, setLang, startEmpty, undo, useAppState } from '../../store/store';
import { cancelPending } from '../../voice/conversation';
import { startOfDay, undoReasonReply } from '../format';
import { applyReply, closeForm, setScreen } from '../ui';
import { toggleTheme, useTheme } from '../theme';

export default function More() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const theme = useTheme();
  const [confirming, setConfirming] = useState<'reset' | 'empty' | null>(null);
  const today = s.activity.filter((a) => a.at >= startOfDay()).reverse();

  function doReset(kind: 'reset' | 'empty') {
    cancelPending();
    closeForm();
    if (kind === 'reset') resetDemo(); else startEmpty();
    setConfirming(null);
    setScreen('home');
  }

  return (
    <div className="space-y-5">
      <button onClick={() => setScreen('help')} className="flex w-full items-center gap-3 rounded-2xl bg-green p-4 text-left font-semibold text-green-ink">
        <CircleHelp /> {lang === 'hi' ? 'मदद और डेमो गाइड: कैसे बोलें, क्या बोलें' : 'Help and demo guide: what to say and how'}
      </button>
      <button onClick={() => setScreen('customer')} className="flex w-full items-center gap-3 rounded-2xl border-2 border-saffron bg-card p-4 text-left font-semibold">
        <Users className="text-saffron" /> {t('customerMode', lang)}
      </button>
      <div className="grid grid-cols-2 gap-3 lg:hidden">
        <button onClick={() => setScreen('udhaar')} className="rounded-2xl border border-line bg-card p-4 font-semibold">{t('udhaar', lang)}</button>
        <button onClick={() => setScreen('insights')} className="rounded-2xl border border-line bg-card p-4 font-semibold">{t('insights', lang)}</button>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-bold">{t('activity', lang)}</h2>
        {today.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
        <ul className="space-y-2">
          {today.map((a) => (
            <li key={a.id} className={`flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-3 py-2 ${a.undone ? 'opacity-50 line-through' : ''}`}>
              <span className="min-w-0">
                <span className="mr-2 text-xs text-muted">{new Date(a.at).toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                {lang === 'hi' ? a.textHi : a.textEn}
              </span>
              {a.undo && !a.undone && (
                <button onClick={() => { const r = undo(a.id); if (!r.ok) applyReply(undoReasonReply(r.reasonKey, lang)); }} className="shrink-0 rounded-lg border border-line px-3 text-sm">{t('undo', lang)}</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Store size={20} />{t('settings', lang)}</h2>
        <div className="flex gap-2">
          <button onClick={() => setLang('hi')} aria-pressed={lang === 'hi'} className={`flex-1 rounded-xl border-2 border-green py-2 font-semibold ${lang === 'hi' ? 'bg-green text-green-ink' : 'text-green'}`}>हिंदी</button>
          <button onClick={() => setLang('en')} aria-pressed={lang === 'en'} className={`flex-1 rounded-xl border-2 border-green py-2 font-semibold ${lang === 'en' ? 'bg-green text-green-ink' : 'text-green'}`}>English</button>
        </div>
        <div className="flex gap-2">
          {(['light', 'dark'] as const).map((th) => (
            <button key={th} onClick={() => { if (theme !== th) toggleTheme(); }} aria-pressed={theme === th} className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-green py-2 font-semibold ${theme === th ? 'bg-green text-green-ink' : 'text-green'}`}>
              {th === 'light' ? <Sun size={18} /> : <Moon size={18} />}{th === 'light' ? (lang === 'hi' ? 'लाइट' : 'Light') : (lang === 'hi' ? 'डार्क' : 'Dark')}
            </button>
          ))}
        </div>
        {confirming ? (
          <div className="space-y-2 rounded-xl bg-saffron/15 p-3">
            <p className="font-semibold">{t('sure', lang)} {lang === 'hi' ? 'अभी का सारा डेटा हट जाएगा।' : 'All current data on this device will be replaced.'}</p>
            <div className="flex gap-2">
              <button onClick={() => doReset(confirming)} className="flex-1 rounded-xl bg-danger py-2 font-semibold text-white">{confirming === 'reset' ? t('resetDemo', lang) : t('startEmpty', lang)}</button>
              <button onClick={() => setConfirming(null)} className="rounded-xl border border-line px-4">{t('cancel', lang)}</button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <button onClick={() => setConfirming('reset')} className="rounded-xl border border-line py-2">{t('resetDemo', lang)}</button>
            <button onClick={() => setConfirming('empty')} className="rounded-xl border border-line py-2">{t('startEmpty', lang)}</button>
          </div>
        )}
        <p className="text-sm text-muted">{lang === 'hi' ? 'सारा डेटा इसी फ़ोन या कंप्यूटर में रहता है।' : 'All data stays on this phone or computer.'}</p>
      </section>
    </div>
  );
}
