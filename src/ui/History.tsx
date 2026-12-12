// Past conversations with the assistant, newest first, for looking back. None can be continued.
import { Check, ChevronDown, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { t } from '../i18n/strings';
import { useAppState } from '../store/store';
import type { Card } from '../voice/conversation';
import { ChatCard } from './cards';
import { byDay } from './chats';
import { VIA_TEXT, type Via } from '../voice/say';
import PlayLine from './PlayLine';
import { clearChat } from './ui';

export default function History() {
  const lang = useAppState((s) => s.lang);
  const chats = useAppState((s) => s.chats);
  const activity = useAppState((s) => s.activity);
  const [open, setOpen] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const locale = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const days = byDay(chats ?? []);
  if (!days.length) return <p className="px-2 py-8 text-center text-muted">{t('noHistory', lang)}</p>;

  return (
    <div className="space-y-4 pb-1">
      {days.map((d) => (
        <section key={d.day}>
          <h3 className="px-1 pb-1 text-sm font-semibold text-muted">
            {d.ago === 0 ? t('today', lang) : d.ago === 1 ? t('yesterday', lang) : new Date(d.day).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}
          </h3>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
            {d.chats.map((c) => {
              const shown = open === c.id;
              // A conversation is named by the first thing the owner said in it.
              const asked = c.turns.find((x) => x.who === 'me')?.text ?? c.turns[0]?.text ?? '';
              const saved = c.saved.flatMap((id) => activity.find((a) => a.id === id) ?? []);
              return (
                <li key={c.id}>
                  <button onClick={() => setOpen(shown ? null : c.id)} aria-expanded={shown} className="flex min-h-[48px] w-full items-start gap-3 px-3 py-2.5 text-left">
                    <span className="w-[4.5rem] shrink-0 pt-0.5 text-sm tabular-nums text-muted">{new Date(c.startedAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block font-semibold ${shown ? '' : 'truncate'}`}>{asked}</span>
                      {saved.map((a) => (
                        <span key={a.id} className={`mt-0.5 flex items-start gap-1.5 text-sm ${a.undone ? 'text-muted line-through' : ''}`}>
                          <Check size={14} className={`mt-0.5 shrink-0 ${a.undone ? 'text-muted' : 'text-green'}`} />
                          <span>{lang === 'hi' ? a.textHi : a.textEn}{a.undone ? ` (${t('undone', lang)})` : ''}</span>
                        </span>
                      ))}
                      <span className="block text-sm text-muted">{t('linesCount', lang, { n: c.turns.length })}</span>
                    </span>
                    <ChevronDown size={18} className={`mt-1 shrink-0 text-muted transition-transform ${shown ? 'rotate-180' : ''}`} />
                  </button>
                  {shown && (
                    <div className="space-y-1.5 bg-bg px-3 py-2.5">
                      {c.turns.map((x, i) => (
                        <div key={i} className={`flex ${x.who === 'app' ? '' : 'justify-end'}`}>
                          <div className={`min-w-0 max-w-[88%] rounded-xl px-2.5 py-1.5 text-sm leading-snug ${x.who === 'app' ? 'bg-green/10' : 'bg-saffron/20'}`}>
                            <p className="text-xs font-semibold text-muted">{x.who === 'app' ? t('assistantName', lang) : t('you', lang)}</p>
                            <p className="flex items-start gap-1.5">{x.who === 'me' && x.audio && x.id ? <PlayLine id={x.id} lang={lang} /> : null}<span className="min-w-0">{x.text}</span></p>
                            {x.card ? <ChatCard card={x.card as Card} lang={lang} /> : null}
                            {x.who === 'app' && x.via && VIA_TEXT[x.via as Via] ? <p className="mt-0.5 text-xs text-muted">{VIA_TEXT[x.via as Via][lang]}{x.rated ? (x.rated === 'up' ? '  👍' : '  👎') : ''}</p> : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {sure ? (
        // Shown in full as soon as it opens: the answer buttons are never below the fold.
        <div ref={(el) => el?.scrollIntoView({ block: 'nearest' })} className="space-y-2 text-center">
          <p className="text-sm text-muted">{t('clearHistorySure', lang)}</p>
          <div className="flex justify-center gap-2">
            <button onClick={() => { clearChat(); setSure(false); }} className="min-h-[44px] rounded-xl border-2 border-danger px-3 text-sm font-semibold text-danger">{t('clearHistoryYes', lang)}</button>
            <button onClick={() => setSure(false)} className="min-h-[44px] rounded-xl border border-line px-3 text-sm font-semibold">{t('keepHistory', lang)}</button>
          </div>
        </div>
      ) : (
        <div className="flex justify-center">
          <button onClick={() => setSure(true)} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm text-muted"><Trash2 size={16} />{t('clearChat', lang)}</button>
        </div>
      )}
    </div>
  );
}
