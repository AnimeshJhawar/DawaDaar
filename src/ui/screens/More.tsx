import { CircleHelp, Copy, Moon, Store, Sun, ThumbsDown, ThumbsUp, Users } from 'lucide-react';
import { setBackupOn } from '../../data/backup';
import { useState } from 'react';
import { t } from '../../i18n/strings';
import { clearAudio, KEEP_DAYS } from '../../data/audio';
import type { Feedback } from '../../domain/types';
import { byStep, MISS_TEXT, REASON_TEXT, STEP_NAME } from '../../domain/feedback';
import { connectors, STATUS_TEXT } from '../../domain/connectors';
import { feedbackText, resetDemo, setKeepAudio, setKeepAwake, setLang, startEmpty, useAppState } from '../../store/store';
import { cancelPending } from '../../voice/conversation';
import { startOfDay } from '../format';
import { closeForm, setScreen, undoFromScreen } from '../ui';
import { setSharing } from '../logTurn';
import { toggleTheme, useTheme } from '../theme';

export default function More() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const theme = useTheme();
  const [confirming, setConfirming] = useState<'reset' | 'empty' | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const ratings = [...(s.feedback ?? [])].reverse();
  const copy = () => navigator.clipboard?.writeText(feedbackText(lang)).then(() => setCopied('yes'), () => setCopied('no')) ?? setCopied('no');
  const today = s.activity.filter((a) => a.at >= startOfDay()).reverse();

  function doReset(kind: 'reset' | 'empty') {
    cancelPending();
    closeForm();
    if (kind === 'reset') resetDemo(); else startEmpty();
    void clearAudio();
    setConfirming(null);
    setScreen('home');
  }

  return (
    <div className="space-y-5">
      <button onClick={() => setScreen('help')} className="flex w-full items-center gap-3 rounded-2xl bg-green p-4 text-left font-semibold text-green-ink">
        <CircleHelp /> {lang === 'hi' ? 'मदद और डेमो गाइड: कैसे बोलें, क्या बोलें' : 'Help and demo guide: what to say and how'}
      </button>
      <button onClick={() => setScreen('customer')} className="flex w-full items-center gap-3 rounded-2xl border border-saffron/50 bg-card p-4 text-left font-semibold">
        <Users className="text-saffron" /> {t('customerMode', lang)}
      </button>
      <div className="grid grid-cols-2 gap-3 lg:hidden">
        <button onClick={() => setScreen('insights')} className="col-span-2 rounded-2xl border border-line bg-card p-4 font-semibold">{t('insights', lang)}</button>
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
                {a.by && <span className="ml-2 text-xs text-muted">· {a.by.name ? `${a.by.name}, ` : ''}{t(a.by.role === 'owner' ? 'roleOwner' : 'roleStaff', lang)}</span>}
              </span>
              {a.undo && !a.undone && (
                <button onClick={() => undoFromScreen(a.id)} className="shrink-0 rounded-lg border border-line px-3 text-sm">{t('undo', lang)}</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{lang === 'hi' ? 'आपकी राय (👍 / 👎)' : 'Your ratings (👍 / 👎)'}</h2>
          {ratings.length > 0 && (
            <button onClick={copy} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 py-1 text-sm">
              <Copy size={14} />{copied === 'yes' ? (lang === 'hi' ? 'कॉपी हुआ' : 'Copied') : (lang === 'hi' ? 'शेयर के लिए कॉपी' : 'Copy to share')}
            </button>
          )}
        </div>
        {copied === 'no' && <p className="mb-2 text-sm text-danger">{lang === 'hi' ? 'कॉपी नहीं हो सका।' : 'Could not copy.'}</p>}
        {ratings.length === 0 && <p className="text-muted">{lang === 'hi' ? 'जवाब के नीचे 👍 या 👎 दबाइए। आपकी राय इसी डिवाइस पर रहती है।' : 'Tap 👍 or 👎 under a reply. Your ratings stay on this device.'}</p>}
        {ratings.length > 0 && <StepTable ratings={ratings} lang={lang} />}
        <ul className="space-y-2">
          {ratings.slice(0, 30).map((f) => (
            <li key={f.id} className="flex items-start gap-2 rounded-xl border border-line bg-card px-3 py-2 text-sm">
              {f.good ? <ThumbsUp size={16} className="mt-0.5 shrink-0 text-green" /> : <ThumbsDown size={16} className="mt-0.5 shrink-0 text-danger" />}
              <span className="min-w-0">
                {f.turnId.startsWith('chat:')
                  ? <span className="font-semibold">{lang === 'hi' ? `पूरी बातचीत: "${f.said}" से` : `Whole conversation: from "${f.said}"`}</span>
                  : <><span className="font-semibold">"{f.said}"</span> <span className="text-muted">→ {f.reply}</span></>}
                {(f.reason || f.auto) && (
                  <span className="mt-0.5 block text-xs text-muted">
                    {[f.reason ? REASON_TEXT[f.reason][lang] : '', f.auto ? `${lang === 'hi' ? 'आपके किए से नोट' : 'Noted from what you did'}: ${MISS_TEXT[f.auto][lang]}` : ''].filter(Boolean).join('. ')}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Store size={20} />{t('settings', lang)}</h2>
        <div className="flex gap-2">
          <button onClick={() => setLang('hi')} aria-pressed={lang === 'hi'} className={`flex-1 rounded-xl border py-2 font-semibold ${lang === 'hi' ? 'border-green bg-green text-green-ink' : 'border-line text-muted'}`}>हिंदी</button>
          <button onClick={() => setLang('en')} aria-pressed={lang === 'en'} className={`flex-1 rounded-xl border py-2 font-semibold ${lang === 'en' ? 'border-green bg-green text-green-ink' : 'border-line text-muted'}`}>English</button>
        </div>
        <div className="flex gap-2">
          {(['light', 'dark'] as const).map((th) => (
            <button key={th} onClick={() => { if (theme !== th) toggleTheme(); }} aria-pressed={theme === th} className={`flex flex-1 items-center justify-center gap-2 rounded-xl border py-2 font-semibold ${theme === th ? 'border-green bg-green text-green-ink' : 'border-line text-muted'}`}>
              {th === 'light' ? <Sun size={18} /> : <Moon size={18} />}{th === 'light' ? (lang === 'hi' ? 'लाइट' : 'Light') : (lang === 'hi' ? 'डार्क' : 'Dark')}
            </button>
          ))}
        </div>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-green" checked={s.keepAwake !== false}
            onChange={(e) => setKeepAwake(e.target.checked)} />
          <span>
            <span className="block font-semibold">{lang === 'hi' ? 'ऐप खुला हो तो स्क्रीन बंद न हो' : 'Keep the screen on while the app is open'}</span>
            <span className="block text-sm text-muted">{lang === 'hi' ? 'काउंटर पर अगली बात के लिए फ़ोन खोलना नहीं पड़ेगा।' : 'Ready for the next line at the counter without unlocking the phone.'}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-green" checked={s.keepAudio !== false}
            onChange={(e) => { setKeepAudio(e.target.checked); if (!e.target.checked) void clearAudio(); }} />
          <span>
            <span className="block font-semibold">{lang === 'hi' ? 'अपनी बोली हुई लाइनें सुनने के लिए रखें' : 'Keep my spoken lines to hear again'}</span>
            <span className="block text-sm text-muted">{lang === 'hi' ? `इसी डिवाइस पर ${KEEP_DAYS} दिन, फिर अपने आप मिट जाती हैं। कहीं भेजी नहीं जातीं। बंद करने पर अभी सब मिट जाती हैं।` : `On this device for ${KEEP_DAYS} days, then deleted. Never sent anywhere. Turning this off deletes them now.`}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-green" checked={s.backup !== false}
            onChange={(e) => void setBackupOn(e.target.checked)} />
          <span>
            <span className="block font-semibold">{lang === 'hi' ? 'दुकान का बैकअप DawaDaar के सर्वर पर रखें' : 'Back up the shop to the DawaDaar server'}</span>
            <span className="block text-sm text-muted">{lang === 'hi' ? 'बिल, स्टॉक, ऑर्डर और उधार। फ़ोन खो जाए तो भी डेटा बचा रहेगा। बिना इंटरनेट के बदलाव फ़ोन पर रुकते हैं और इंटरनेट आते ही चले जाते हैं।' : 'Bills, stock, orders and credit, safe even if the phone is lost. Without internet, changes wait on the phone and go once it is back.'}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-green" checked={s.shareLog !== false}
            onChange={(e) => setSharing(e.target.checked)} />
          <span>
            <span className="block font-semibold">{lang === 'hi' ? 'बातचीत DawaDaar के सर्वर पर रखें, ऐप सुधारने के लिए' : 'Keep my conversations on the DawaDaar server to improve the app'}</span>
            <span className="block text-sm text-muted">{lang === 'hi' ? 'आपकी लाइन, ऐप का जवाब और उसने क्या समझा। आवाज़ और दुकान की लिस्टें नहीं जातीं। बंद करने पर आगे से कुछ नहीं जाता।' : "Your line, the app's reply and how it read it. No voice and no shop lists. Turn off to stop sending."}</span>
          </span>
        </label>
        <div className="rounded-xl border border-line p-3" aria-label={lang === 'hi' ? 'आपका स्टॉक कहाँ है' : 'Where your stock lives'}>
          <h3 className="font-semibold">{lang === 'hi' ? 'आपका स्टॉक कहाँ है' : 'Where your stock lives'}</h3>
          <p className="text-sm text-muted">{lang === 'hi' ? 'आज दुकान का हिसाब DawaDaar की अपनी बही में रहता है। आपके पहले से चल रहे बिलिंग सॉफ़्टवेयर के ऊपर काम करना पायलट में आएगा।' : "Today the shop's records live in DawaDaar's own book. Working on top of the billing software you already use comes in the pilot."}</p>
          <ul className="mt-2 space-y-2">
            {connectors(s.backup !== false).map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{c.name[lang]}</span>
                  <span className="block text-xs text-muted">{c.flows[lang]}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${c.status === 'live' ? 'bg-green/15 text-green' : c.status === 'pilot' ? 'bg-saffron/25 text-ink' : 'bg-line text-muted'}`}>{STATUS_TEXT[c.status][lang]}</span>
              </li>
            ))}
          </ul>
        </div>
        {confirming ? (
          <div className="space-y-2 rounded-xl bg-saffron/15 p-3">
            <p className="font-semibold">{t('sure', lang)} {lang === 'hi' ? 'अभी का सारा डेटा हट जाएगा।' : 'All current data on this device will be replaced.'}</p>
            <div className="flex gap-2">
              <button onClick={() => doReset(confirming)} className="flex-1 rounded-xl bg-danger py-2 font-semibold text-danger-ink">{confirming === 'reset' ? t('resetDemo', lang) : t('startEmpty', lang)}</button>
              <button onClick={() => setConfirming(null)} className="rounded-xl border border-line px-4">{t('cancel', lang)}</button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <button onClick={() => setConfirming('reset')} className="rounded-xl border border-line py-2">{t('resetDemo', lang)}</button>
            <button onClick={() => setConfirming('empty')} className="rounded-xl border border-line py-2">{t('startEmpty', lang)}</button>
          </div>
        )}
        <p className="text-sm text-muted">{lang === 'hi' ? 'दुकान का डेटा इसी फ़ोन या कंप्यूटर में रहता है। बातचीत सर्वर पर जाती है, जब तक ऊपर बंद न करें।' : 'Shop data stays on this phone or computer. Conversations go to the server unless turned off above.'}</p>
      </section>
    </div>
  );
}

/** 👍 and 👎 for each step that reads a line, the one with most 👎 first: where the app goes wrong most. */
function StepTable({ ratings, lang }: { ratings: Feedback[]; lang: 'hi' | 'en' }) {
  const { steps, chats } = byStep(ratings);
  const hi = lang === 'hi';
  return (
    <div className="mb-3 overflow-x-auto rounded-xl border border-line bg-card">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-muted"><th className="px-3 py-1.5 font-semibold">{hi ? 'कैसे समझा' : 'Read by'}</th><th className="px-3 py-1.5 text-right font-semibold">👍</th><th className="px-3 py-1.5 text-right font-semibold">👎</th></tr></thead>
        <tbody>
          {steps.map((x) => (
            <tr key={x.via} className="border-t border-line"><td className="px-3 py-1.5">{STEP_NAME[x.via]?.[lang] ?? x.via}</td><td className="px-3 py-1.5 text-right tabular-nums">{x.good}</td><td className={`px-3 py-1.5 text-right tabular-nums ${x.bad ? 'font-semibold text-danger' : ''}`}>{x.bad}</td></tr>
          ))}
          {chats.good + chats.bad > 0 && (
            <tr className="border-t border-line"><td className="px-3 py-1.5">{hi ? 'पूरी बातचीत' : 'Whole conversations'}</td><td className="px-3 py-1.5 text-right tabular-nums">{chats.good}</td><td className={`px-3 py-1.5 text-right tabular-nums ${chats.bad ? 'font-semibold text-danger' : ''}`}>{chats.bad}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
