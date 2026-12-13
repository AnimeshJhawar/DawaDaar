import { Check, History, Keyboard, Maximize2, Mic, Minus, Share2, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t, type Key } from '../i18n/strings';
import { useAppState } from '../store/store';
import { ChatCard } from './cards';
import PastChats from './History';
import PlayLine from './PlayLine';
import { Helper } from './Helper';
import { assistant } from './voiceSession';
import { VIA_TEXT, type Via } from '../voice/say';
import { REASON_TEXT } from '../domain/feedback';
import type { Reason } from '../domain/types';
import { addTurn, answerAsk, collapse, expand, giveReason, rate, say, tap, undoFromScreen, useUI } from './ui';

const STATUS_KEY: Record<string, Key> = { listening: 'stListening', speaking: 'stSpeaking', thinking: 'stThinking', typing: 'stTyping', done: 'stDone' };

/** The conversation panel, opened by the Talk button, the phone's mic or Space. */
export default function Assistant() {
  const lang = useAppState((s) => s.lang);
  const ui = useUI();
  const [text, setText] = useState('');
  const [showType, setShowType] = useState(false);
  /** Looking back at past conversations, in place of the one going on. */
  const [past, setPast] = useState(false);
  const [answered, setAnswered] = useState<unknown>(null);
  /** When an answer button was last tapped: the next question's buttons appear in the same place at once, so a
   * double tap would answer it too. Taps within the next 800 ms are ignored. */
  const lastTap = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const orb = useRef<HTMLButtonElement>(null);
  const open = ui.status !== 'closed';
  const wasOpen = useRef<Element | null>(null);

  // Newest at the bottom, also when the slim bar is expanded back into the full chat.
  useEffect(() => { scroller.current?.scrollTo({ top: past ? 0 : scroller.current.scrollHeight }); }, [ui.turns, ui.status, ui.heard, ui.compact, past]);
  // The answer buttons, the typing box and a notice appear after the reply and take room from the chat, which would
  // leave the newest reply below the fold on a phone. When the chat's box changes size, it stays at the newest line,
  // unless the owner had scrolled up to read. (The slim bar has no chat box: it is found again when expanded.)
  useEffect(() => {
    const el = scroller.current;
    if (!el || past || typeof ResizeObserver === 'undefined') return;
    let atEnd = true;
    const onScroll = () => { atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 48; };
    const ro = new ResizeObserver(() => { if (atEnd) el.scrollTo({ top: el.scrollHeight }); });
    el.addEventListener('scroll', onScroll, { passive: true });
    ro.observe(el);
    return () => { ro.disconnect(); el.removeEventListener('scroll', onScroll); };
  }, [past, open, ui.compact]);
  // A new line, or the panel closing, comes back to the conversation going on.
  useEffect(() => { setPast(false); }, [ui.turns, open]);
  useEffect(() => { if (ui.status === 'typing') setShowType(true); if (ui.status === 'closed') setShowType(false); }, [ui.status]);
  // Keyboard and screen-reader users: focus moves into the panel and goes back where it was when it closes.
  useEffect(() => {
    if (open && !wasOpen.current) { wasOpen.current = document.activeElement ?? document.body; orb.current?.focus(); }
    if (!open && wasOpen.current) { (wasOpen.current as HTMLElement).focus?.(); wasOpen.current = null; }
  }, [open]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    say(text.trim());
    setText('');
  }

  // Closed: the Talk button in the menu and the phone's mic (and Space) open it; nothing floats over the page.
  if (!open) return null;

  const reply = ui.reply;
  const listening = ui.status === 'listening';
  const speaking = ui.status === 'speaking';
  // The owner's live words are not shown (the browser's guess was often in the wrong script): the helper shows that he
  // is hearing, then working on it, and the line appears once Sarvam has written it.
  const hearing = listening && !ui.heard;
  const working = (listening && ui.heard) || ui.status === 'thinking';
  const statusKey = working ? 'stThinking' : STATUS_KEY[ui.status];
  const lastApp = ui.turns.map((x) => x.who).lastIndexOf('app');
  const lastSaid = [...ui.turns].reverse().find((x) => x.who === 'app')?.text ?? '';
  // "Saved" with Undo: the change the last reply made.
  const savedChip = ui.saved && (
    <button onClick={() => undoFromScreen(ui.saved!)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-sm font-semibold">
      <Check size={16} className="text-green" />{t('savedUndo', lang)}
    </button>
  );
  if (ui.compact) {
    // The screen is answering: a slim bar keeps the conversation going without covering it.
    return (
      <section role="dialog" aria-label={t('talkTo', lang)} className="fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 rounded-2xl border border-line bg-card px-3 py-2 shadow-lg lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[440px]">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${listening ? 'animate-pulse bg-danger' : ui.status === 'speaking' ? 'animate-pulse bg-green' : 'bg-muted'}`} />
        <button onClick={expand} aria-label={t('showConversation', lang)} className="min-w-0 flex-1 truncate text-left font-semibold">{hearing || working ? t(statusKey, lang) : lastSaid}</button>
        {savedChip}
        <button onClick={expand} aria-label={t('showConversation', lang)} title={t('showConversation', lang)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line"><Maximize2 size={18} /></button>
        <button onClick={() => assistant.talk()} aria-label={listening ? t('tapToStop', lang) : t('tapToTalk', lang)} title={listening ? t('tapToStop', lang) : t('tapToTalk', lang)} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${listening ? 'bg-danger text-white' : 'bg-saffron text-saffron-ink'}`}><Mic size={20} /></button>
        <button onClick={() => assistant.close()} aria-label={t('close', lang)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line"><X size={18} /></button>
      </section>
    );
  }

  // A button answers the question it was drawn for, once: a second tap must not answer the next question.
  const showAnswers = !!reply && reply !== answered && ui.status !== 'thinking' && !!(reply.buttons.length || reply.share);
  const orbLabel = listening ? t('tapToStop', lang) : speaking ? t('tapToSkip', lang) : t('tapToTalk', lang);

  return (
    <section role="dialog" aria-label={t('talkTo', lang)} className="fixed inset-x-0 bottom-0 z-40 flex max-h-[88dvh] flex-col rounded-t-3xl pb-[env(safe-area-inset-bottom)] lg:pb-0 border border-line bg-card shadow-[0_-8px_30px_rgba(0,0,0,0.18)] lg:inset-x-auto lg:bottom-6 lg:right-6 lg:max-h-[78vh] lg:w-[420px] lg:rounded-3xl">
      {/* Two people talking: DawaDaar's helper on the left; the owner on the right. */}
      <header className="flex items-center gap-2 border-b border-line px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
        <span className={`relative shrink-0 rounded-xl p-0.5 ring-2 transition ${hearing ? 'ring-danger/70' : working ? 'ring-saffron/80' : speaking ? 'ring-green/60' : 'ring-transparent'}`}>
          {hearing && <span aria-hidden className="absolute inset-0 animate-ping rounded-xl ring-2 ring-danger/40" />}
          <Helper lang={lang} face className="relative h-10 w-9" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold leading-tight">{t(past ? 'history' : 'assistantName', lang)}</span>
          <span className={`flex min-w-0 items-center gap-1.5 text-sm text-muted ${past ? 'sr-only' : ''}`} aria-live="polite">
            <span className={`h-2 w-2 shrink-0 rounded-full ${hearing ? 'animate-pulse bg-danger' : working ? 'animate-pulse bg-saffron' : speaking ? 'animate-pulse bg-green' : 'bg-muted'}`} />
            <span className="truncate">{statusKey ? t(statusKey, lang) : ''}</span>
          </span>
        </span>
        <button onClick={() => setPast((v) => !v)} aria-pressed={past} aria-label={t(past ? 'backToChat' : 'history', lang)} title={t(past ? 'backToChat' : 'history', lang)} className={`grid h-11 w-11 place-items-center rounded-full border ${past ? 'border-green bg-green/10 text-green' : 'border-line text-muted'}`}><History size={18} /></button>
        <button onClick={collapse} aria-label={t('collapse', lang)} title={t('collapse', lang)} className="grid h-11 w-11 place-items-center rounded-full border border-line"><Minus size={20} /></button>
        <button onClick={() => assistant.close()} aria-label={t('close', lang)} title={t('close', lang)} className="grid h-11 w-11 place-items-center rounded-full border border-line"><X size={20} /></button>
      </header>

      {ui.notice && <p role="status" className="mx-4 mb-1 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{t(ui.notice, lang)}</p>}

      <div ref={scroller} className="min-h-[9rem] flex-1 space-y-2 overflow-y-auto px-4 py-2">
        {past && <PastChats />}
        {!past && ui.turns.map((turn, i) => {
          const app = turn.who === 'app';
          // The name shows once per run of lines from the same person, as in a chat.
          const first = i === 0 || ui.turns[i - 1].who !== turn.who || !!turn.first;
          // The reply is narrated; the chat text itself is not highlighted.
          const live = app && speaking && i === lastApp;
          return (
            <div key={i}>
            {turn.first && <p className="my-2 text-center text-xs text-muted"><span className="rounded-full bg-bg px-3 py-1">{t('conversation', lang)}, {new Date(turn.first).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span></p>}
            <div className={`flex items-end gap-2 ${app ? '' : 'flex-row-reverse'}`}>
              {app && <Helper lang={lang} face className={`h-8 w-7 shrink-0 ${first ? '' : 'invisible'}`} />}
              <div className={`min-w-0 max-w-[85%] ${app ? '' : 'text-right'}`}>
                {first && <p className="mb-0.5 px-1 text-xs font-semibold text-muted">{app ? t('assistantName', lang) : t('you', lang)}</p>}
                <div className={`rounded-2xl px-3 py-2 text-left leading-snug ${app ? 'rounded-bl-md bg-green/10 text-lg font-semibold' : 'ml-auto inline-block rounded-br-md bg-saffron/20'}`}>
                  <p aria-live={live ? 'polite' : undefined}>{turn.text}</p>
                  {turn.card && <ChatCard card={turn.card} lang={lang} />}
                </div>
                {app && turn.via && <ReadBy via={turn.via} id={turn.id} rated={turn.rated} reason={turn.reason} lang={lang} />}
                {!app && turn.audio && turn.id && <div className="mt-0.5 flex justify-end px-1"><PlayLine id={turn.id} lang={lang} /></div>}
              </div>
            </div>
            </div>
          );
        })}
        {!past && ui.ask && <AskCard lang={lang} />}
        {/* The helper, on his side of the chat: sound bars while he hears, dots while the words are written and read. */}
        {!past && (hearing || working) && (
          <div className="flex items-end gap-2" role="status" aria-label={t(statusKey, lang)}>
            <Helper lang={lang} face className="h-8 w-7 shrink-0" />
            <div className="rounded-2xl rounded-bl-md bg-green/10 px-4 py-3">
              {hearing
                ? <span aria-hidden className="flex h-5 items-center gap-1">{[8, 14, 20, 14, 8].map((h, k) => <span key={k} className="w-1 animate-pulse rounded-full bg-danger" style={{ height: `${h}px`, animationDelay: `${k * 120}ms` }} />)}</span>
                : <span aria-hidden className="flex h-5 items-center gap-1.5">{[0, 1, 2].map((k) => <span key={k} className="h-2 w-2 animate-bounce rounded-full bg-green" style={{ animationDelay: `${k * 150}ms` }} />)}</span>}
            </div>
          </div>
        )}
      </div>

      {ui.saved && !past && <div className="px-4 pt-1">{savedChip}</div>}

      {showAnswers && !past && (
        <div className="flex flex-wrap gap-2 px-4 py-2">
          {reply.buttons.map((b, i) => (
            <button key={i} onClick={() => { if (answered === reply || Date.now() - lastTap.current < 800) return; lastTap.current = Date.now(); setAnswered(reply); addTurn({ who: 'me', text: b.label }); tap(b.intent); }} className={`min-h-[48px] rounded-xl border-2 px-4 text-base font-semibold ${i === 0 ? 'border-green bg-green text-green-ink' : 'border-line text-ink'}`}>{b.label}</button>
          ))}
          {reply.share && (
            <a href={reply.share} target="_blank" rel="noreferrer" className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-line px-4 font-semibold text-ink"><Share2 size={18} /> {t('share', lang)}</a>
          )}
        </div>
      )}

      {showType && !past && (
        <form onSubmit={submit} className="flex gap-2 px-4 py-2">
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t('typeCommand', lang)} aria-label={t('typeCommand', lang)} className="min-h-[48px] flex-1 rounded-xl border border-line bg-bg px-3" />
          <button className="rounded-xl bg-green px-4 font-semibold text-green-ink">{t('send', lang)}</button>
        </form>
      )}

      <footer className="flex items-center justify-center gap-4 px-4 pb-3 pt-1 sm:gap-5 sm:pb-4 sm:pt-2">
        <button onClick={() => { setShowType((v) => !v); if (!showType) assistant.typing(); }} aria-label={t('write', lang)} title={t('write', lang)} className="flex h-12 w-20 flex-col items-center justify-center text-xs text-muted">
          <Keyboard size={22} /> {t('write', lang)}
        </button>
        <button ref={orb} onClick={() => assistant.talk()} aria-label={orbLabel} title={orbLabel} className={`relative grid h-16 w-16 shrink-0 place-items-center rounded-full shadow-lg sm:h-20 sm:w-20 transition ${listening ? 'bg-danger text-white' : 'bg-saffron text-saffron-ink'}`}>
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-danger/40" />}
          <Mic size={34} className="relative" />
        </button>
        <span className="w-20 text-center text-xs leading-tight text-muted">{orbLabel}</span>
      </footer>
    </section>
  );
}

/** Under a reply: 👍 / 👎 kept on this device. Which step read the line (rules, AI, catalogue) is recorded with the
 * rating and in the usage log; it is not shown at the counter. */
export function ReadBy({ via, id, rated, reason, lang }: { via: string; id?: string; rated?: 'up' | 'down'; reason?: Reason; lang: 'hi' | 'en' }) {
  if (!VIA_TEXT[via as Via]) return null;
  const thumb = (good: boolean) => {
    const on = rated === (good ? 'up' : 'down');
    const Icon = good ? ThumbsUp : ThumbsDown;
    const label = good ? (lang === 'hi' ? 'सही समझा' : 'Read right') : (lang === 'hi' ? 'गलत समझा' : 'Read wrong');
    return (
      <button type="button" onClick={() => id && rate(id, good)} disabled={!id} aria-label={label} aria-pressed={on} title={label}
        className={`grid h-7 w-7 place-items-center rounded-full ${on ? (good ? 'bg-green/15 text-green' : 'bg-danger/15 text-danger') : 'text-muted hover:bg-bg'}`}>
        <Icon size={14} />
      </button>
    );
  };
  return (
    <div className="mt-0.5 px-1">
      <div className="flex items-center justify-end gap-1">
        {thumb(true)}
        {thumb(false)}
      </div>
      {/* After a 👎, one tap says what was wrong. Nothing to type, nothing spoken. */}
      {rated === 'down' && id && (
        <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label={lang === 'hi' ? 'क्या गलत था?' : 'What was wrong?'}>
          {(Object.keys(REASON_TEXT) as Reason[]).map((r) => (
            <button key={r} type="button" onClick={() => giveReason(id, r)} aria-pressed={reason === r}
              className={`min-h-8 rounded-full border px-3 text-xs font-semibold ${reason === r ? 'border-danger bg-danger/10 text-danger' : 'border-line text-muted hover:bg-bg'}`}>
              {REASON_TEXT[r][lang]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Once a conversation has ended, now and then: one tap-only question about the whole of it. Never spoken. */
function AskCard({ lang }: { lang: 'hi' | 'en' }) {
  const hi = lang === 'hi';
  const btn = 'grid h-10 w-10 place-items-center rounded-full border border-line hover:bg-bg';
  return (
    <div className="ml-9 flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2" role="group" aria-label={hi ? 'बातचीत पर राय' : 'Rate this conversation'}>
      <p className="min-w-0 flex-1 text-sm">{hi ? 'इस ग्राहक की बातचीत में सब सही समझा?' : 'Did I understand everything right for this customer?'}</p>
      <button type="button" onClick={() => answerAsk(true)} aria-label={hi ? 'हाँ, सब सही' : 'Yes, all right'} title={hi ? 'हाँ, सब सही' : 'Yes, all right'} className={`${btn} text-green`}><ThumbsUp size={16} /></button>
      <button type="button" onClick={() => answerAsk(false)} aria-label={hi ? 'नहीं, कुछ गलत था' : 'No, something was wrong'} title={hi ? 'नहीं, कुछ गलत था' : 'No, something was wrong'} className={`${btn} text-danger`}><ThumbsDown size={16} /></button>
      <button type="button" onClick={() => answerAsk(null)} aria-label={hi ? 'छोड़िए' : 'Skip'} title={hi ? 'छोड़िए' : 'Skip'} className={`${btn} text-muted`}><X size={16} /></button>
    </div>
  );
}
