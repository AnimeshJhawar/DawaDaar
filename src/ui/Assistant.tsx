import { Check, Keyboard, Mic, Share2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t, type Key } from '../i18n/strings';
import { undo, useAppState } from '../store/store';
import { undoReasonReply } from './format';
import { ChatCard } from './cards';
import { assistant } from './voiceSession';
import { addTurn, applyReply, expand, say, tap, useUI } from './ui';

const STATUS_KEY: Record<string, Key> = { listening: 'stListening', speaking: 'stSpeaking', thinking: 'stThinking', typing: 'stTyping', done: 'stDone' };

/** The conversation panel, opened by the Talk button, the phone's mic or Space. */
export default function Assistant() {
  const lang = useAppState((s) => s.lang);
  const ui = useUI();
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
  const lastSaid = [...ui.turns].reverse().find((x) => x.who === 'app')?.text ?? '';
  // "Saved" with Undo: the change the last reply made (Home v3 design).
  const savedChip = ui.saved && (
    <button onClick={() => { const r = undo(ui.saved!); if (!r.ok) applyReply(undoReasonReply(r.reasonKey, lang)); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-sm font-semibold">
      <Check size={16} className="text-green" />{t('savedUndo', lang)}
    </button>
  );
  if (ui.compact) {
    // The screen is answering: a slim bar keeps the conversation going without covering it.
    return (
      <section role="dialog" aria-label={t('talk', lang)} className="fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 rounded-2xl border border-line bg-card px-3 py-2 shadow-lg lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[440px]">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${listening ? 'animate-pulse bg-danger' : ui.status === 'speaking' ? 'animate-pulse bg-green' : 'bg-muted'}`} />
        <button onClick={expand} aria-label={t('showConversation', lang)} className="min-w-0 flex-1 truncate text-left font-semibold">{ui.interim || lastSaid}</button>
        {savedChip}
        <button onClick={() => assistant.talk()} aria-label={listening ? t('tapToStop', lang) : t('tapToTalk', lang)} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${listening ? 'bg-danger text-white' : 'bg-saffron text-saffron-ink'}`}><Mic size={20} /></button>
        <button onClick={() => assistant.close()} aria-label={t('close', lang)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line"><X size={18} /></button>
      </section>
    );
  }
  const speaking = ui.status === 'speaking';
  const showAnswers = !!reply && ui.status !== 'thinking' && !!(reply.buttons.length || reply.share);
  const orbLabel = listening ? t('tapToStop', lang) : speaking ? t('tapToSkip', lang) : t('tapToTalk', lang);

  return (
    <section role="dialog" aria-label={t('talk', lang)} className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 flex max-h-[62dvh] flex-col rounded-t-3xl border border-line bg-card shadow-[0_-8px_30px_rgba(0,0,0,0.18)] lg:inset-x-auto lg:bottom-6 lg:right-6 lg:max-h-[78vh] lg:w-[420px] lg:rounded-3xl">
      <header className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
        <span className="flex items-center gap-2 text-sm font-semibold text-muted" aria-live="polite">
          <span className={`h-2.5 w-2.5 rounded-full ${listening ? 'animate-pulse bg-danger' : speaking ? 'animate-pulse bg-green' : 'bg-muted'}`} />
          {STATUS_KEY[ui.status] ? t(STATUS_KEY[ui.status], lang) : ''}
        </span>
        <button onClick={() => assistant.close()} aria-label={t('close', lang)} className="grid h-11 w-11 place-items-center rounded-full border border-line"><X size={20} /></button>
      </header>

      {ui.notice && <p role="status" className="mx-4 mb-1 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{t(ui.notice, lang)}</p>}

      <div ref={scroller} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-2">
        {ui.turns.map((turn, i) => (
          <div key={i} className={`max-w-[85%] rounded-2xl px-3 py-2 leading-snug ${turn.who === 'app' ? 'bg-green/10 text-lg font-semibold' : 'ml-auto bg-saffron/20 text-right'}`}>
            <p>{turn.text}</p>
            {turn.card && <ChatCard card={turn.card} lang={lang} />}
          </div>
        ))}
        {ui.interim && <p className="ml-auto max-w-[85%] rounded-2xl px-3 py-2 text-right italic text-muted">{ui.interim}</p>}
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
        <button onClick={() => { setShowType((v) => !v); if (!showType) assistant.typing(); }} aria-label={t('write', lang)} className="flex h-12 flex-col items-center justify-center text-xs text-muted">
          <Keyboard size={22} /> {t('write', lang)}
        </button>
        <button ref={orb} onClick={() => assistant.talk()} aria-label={orbLabel} className={`relative grid h-20 w-20 place-items-center rounded-full shadow-lg transition ${listening ? 'bg-danger text-white' : 'bg-saffron text-saffron-ink'}`}>
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-danger/40" />}
          <Mic size={34} className="relative" />
        </button>
        <span className="w-14 text-center text-xs leading-tight text-muted">{orbLabel}</span>
      </footer>
    </section>
  );
}
