import { Check, ChevronDown, ChevronUp, Keyboard, Mic, Share2, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t, type Key } from '../i18n/strings';
import { undo, useAppState } from '../store/store';
import { undoReasonReply } from './format';
import { chunks } from '../voice/cloud';
import { ChatCard } from './cards';
import { useTheme } from './theme';
import { assistant } from './voiceSession';
import { addTurn, applyReply, clearChat, collapse, expand, say, tap, useUI } from './ui';

const STATUS_KEY: Record<string, Key> = { listening: 'stListening', speaking: 'stSpeaking', thinking: 'stThinking', typing: 'stTyping', done: 'stDone' };

/** The conversation panel, opened by the Talk button, the phone's mic or Space. */
export default function Assistant() {
  const lang = useAppState((s) => s.lang);
  const ui = useUI();
  const theme = useTheme();
  const [text, setText] = useState('');
  const [showType, setShowType] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const orb = useRef<HTMLButtonElement>(null);
  const open = ui.status !== 'closed';
  const wasOpen = useRef<Element | null>(null);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [ui.turns, ui.interim]);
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
  const lastApp = ui.turns.map((x) => x.who).lastIndexOf('app');
  const lastSaid = [...ui.turns].reverse().find((x) => x.who === 'app')?.text ?? '';
  // "Saved" with Undo: the change the last reply made.
  const savedChip = ui.saved && (
    <button onClick={() => { const r = undo(ui.saved!); if (!r.ok) applyReply(undoReasonReply(r.reasonKey, lang)); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-sm font-semibold">
      <Check size={16} className="text-green" />{t('savedUndo', lang)}
    </button>
  );
  if (ui.compact) {
    // The screen is answering: a slim bar keeps the conversation going without covering it.
    return (
      <section role="dialog" aria-label={t('talkTo', lang)} className="fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 rounded-2xl border border-line bg-card px-3 py-2 shadow-lg lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[440px]">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${listening ? 'animate-pulse bg-danger' : ui.status === 'speaking' ? 'animate-pulse bg-green' : 'bg-muted'}`} />
        <button onClick={expand} aria-label={t('showConversation', lang)} className="min-w-0 flex-1 truncate text-left font-semibold">{ui.interim || lastSaid}</button>
        {savedChip}
        <button onClick={expand} aria-label={t('showConversation', lang)} title={t('showConversation', lang)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line"><ChevronUp size={20} /></button>
        <button onClick={() => assistant.talk()} aria-label={listening ? t('tapToStop', lang) : t('tapToTalk', lang)} title={listening ? t('tapToStop', lang) : t('tapToTalk', lang)} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${listening ? 'bg-danger text-white' : 'bg-saffron text-saffron-ink'}`}><Mic size={20} /></button>
        <button onClick={() => assistant.close()} aria-label={t('close', lang)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line"><X size={18} /></button>
      </section>
    );
  }

  const showAnswers = !!reply && ui.status !== 'thinking' && !!(reply.buttons.length || reply.share);
  const orbLabel = listening ? t('tapToStop', lang) : speaking ? t('tapToSkip', lang) : t('tapToTalk', lang);

  return (
    <section role="dialog" aria-label={t('talkTo', lang)} className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 flex max-h-[62dvh] flex-col rounded-t-3xl border border-line bg-card shadow-[0_-8px_30px_rgba(0,0,0,0.18)] lg:inset-x-auto lg:bottom-6 lg:right-6 lg:max-h-[78vh] lg:w-[420px] lg:rounded-3xl">
      {/* Two people talking: DawaDaar, with the logo, on the left; the owner on the right. */}
      <header className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <img src={theme === 'dark' ? '/brand/mark-dark.png' : '/brand/mark-light.png'} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-full border border-line" />
        <span className="min-w-0 flex-1">
          <span className="block font-bold leading-tight">{t('assistantName', lang)}</span>
          <span className="flex items-center gap-1.5 text-sm text-muted" aria-live="polite">
            <span className={`h-2 w-2 rounded-full ${listening ? 'animate-pulse bg-danger' : speaking ? 'animate-pulse bg-green' : 'bg-muted'}`} />
            {STATUS_KEY[ui.status] ? t(STATUS_KEY[ui.status], lang) : ''}
          </span>
        </span>
        {ui.turns.length > 0 && <button onClick={clearChat} aria-label={t('clearChat', lang)} title={t('clearChat', lang)} className="grid h-11 w-11 place-items-center rounded-full border border-line text-muted"><Trash2 size={18} /></button>}
        <button onClick={collapse} aria-label={t('collapse', lang)} title={t('collapse', lang)} className="grid h-11 w-11 place-items-center rounded-full border border-line"><ChevronDown size={20} /></button>
        <button onClick={() => assistant.close()} aria-label={t('close', lang)} title={t('close', lang)} className="grid h-11 w-11 place-items-center rounded-full border border-line"><X size={20} /></button>
      </header>

      {ui.notice && <p role="status" className="mx-4 mb-1 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{t(ui.notice, lang)}</p>}

      <div ref={scroller} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-2">
        {ui.turns.map((turn, i) => {
          const app = turn.who === 'app';
          // The name shows once per run of lines from the same person, as in a chat.
          const first = i === 0 || ui.turns[i - 1].who !== turn.who || !!turn.first;
          // The line being spoken: its current sentence is highlighted.
          const live = app && speaking && i === lastApp;
          const parts = live && ui.spokenPart !== null ? chunks(turn.text) : null;
          return (
            <div key={i}>
            {turn.first && <p className="my-2 text-center text-xs text-muted"><span className="rounded-full bg-bg px-3 py-1">{t('conversation', lang)}, {new Date(turn.first).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span></p>}
            <div className={`flex items-end gap-2 ${app ? '' : 'flex-row-reverse'}`}>
              {app && <img src={theme === 'dark' ? '/brand/mark-dark.png' : '/brand/mark-light.png'} alt="" width={28} height={28} className={`h-7 w-7 shrink-0 rounded-full border border-line ${first ? '' : 'invisible'}`} />}
              <div className={`min-w-0 max-w-[85%] ${app ? '' : 'text-right'}`}>
                {first && <p className="mb-0.5 px-1 text-xs font-semibold text-muted">{app ? t('assistantName', lang) : t('you', lang)}</p>}
                <div className={`rounded-2xl px-3 py-2 text-left leading-snug ${app ? 'rounded-bl-md bg-green/10 text-lg font-semibold' : 'ml-auto inline-block rounded-br-md bg-saffron/20'} ${live ? 'ring-2 ring-green/40' : ''}`}>
                  <p aria-live={live ? 'polite' : undefined}>{parts ? parts.map((p, k) => <span key={k} className={k === ui.spokenPart ? 'rounded bg-green/25' : k < ui.spokenPart! ? '' : 'opacity-60'}>{p}{k < parts.length - 1 ? ' ' : ''}</span>) : turn.text}</p>
                  {turn.card && <ChatCard card={turn.card} lang={lang} />}
                </div>
              </div>
            </div>
            </div>
          );
        })}
        {/* What is being heard, live, in the owner's own bubble. */}
        {(ui.interim || listening) && (
          <div className="flex flex-row-reverse items-end gap-2">
            <div className="min-w-0 max-w-[85%] text-right">
              {ui.turns.at(-1)?.who !== 'me' && <p className="mb-0.5 px-1 text-xs font-semibold text-muted">{t('you', lang)}</p>}
              <div className="ml-auto inline-flex items-center gap-2 rounded-2xl rounded-br-md border border-dashed border-saffron/60 px-3 py-2 text-left italic text-muted">
                {listening && <span aria-hidden className="flex h-4 items-end gap-0.5">{[0, 1, 2].map((k) => <span key={k} className="w-1 animate-pulse rounded-full bg-saffron" style={{ height: `${8 + k * 4}px`, animationDelay: `${k * 150}ms` }} />)}</span>}
                <span>{ui.interim || '…'}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {ui.saved && <div className="px-4 pt-1">{savedChip}</div>}

      {showAnswers && (
        <div className="flex flex-wrap gap-2 px-4 py-2">
          {reply.buttons.map((b, i) => (
            <button key={i} onClick={() => { addTurn({ who: 'me', text: b.label }); tap(b.intent); }} className={`min-h-[48px] rounded-xl border-2 px-4 text-base font-semibold ${i === 0 ? 'border-green bg-green text-green-ink' : 'border-green text-green'}`}>{b.label}</button>
          ))}
          {reply.share && (
            <a href={reply.share} target="_blank" rel="noreferrer" className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-2 border-green px-4 font-semibold text-green"><Share2 size={18} /> {t('share', lang)}</a>
          )}
        </div>
      )}

      {showType && (
        <form onSubmit={submit} className="flex gap-2 px-4 py-2">
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t('typeCommand', lang)} aria-label={t('typeCommand', lang)} className="min-h-[48px] flex-1 rounded-xl border border-line bg-bg px-3" />
          <button className="rounded-xl bg-green px-4 font-semibold text-green-ink">{t('send', lang)}</button>
        </form>
      )}

      <footer className="flex items-center justify-center gap-5 px-4 pb-4 pt-2">
        <button onClick={() => { setShowType((v) => !v); if (!showType) assistant.typing(); }} aria-label={t('write', lang)} title={t('write', lang)} className="flex h-12 w-14 flex-col items-center justify-center text-xs text-muted">
          <Keyboard size={22} /> {t('write', lang)}
        </button>
        <button ref={orb} onClick={() => assistant.talk()} aria-label={orbLabel} title={orbLabel} className={`relative grid h-20 w-20 place-items-center rounded-full shadow-lg transition ${listening ? 'bg-danger text-white' : 'bg-saffron text-saffron-ink'}`}>
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-danger/40" />}
          <Mic size={34} className="relative" />
        </button>
        <span className="w-14 text-center text-xs leading-tight text-muted">{orbLabel}</span>
      </footer>
    </section>
  );
}
