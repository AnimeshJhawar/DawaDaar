import { Keyboard, Mic, Share2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { t } from '../i18n/strings';
import { useAppState } from '../store/store';
import { canListen, listen, stopSpeaking, type ListenResult } from '../voice/speech';
import { say, setHeard, setListening, setNotice, tap, useUI } from './ui';

/** The persistent voice panel: mic, what was heard, the reply and its answer buttons. Shown on every screen. */
export default function VoiceBar() {
  const lang = useAppState((s) => s.lang);
  const ui = useUI();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const session = useRef<{ stop(): Promise<ListenResult> } | null>(null);
  const pressedAt = useRef(0);

  async function finish() {
    const s = session.current;
    session.current = null;
    setListening(false);
    if (!s) return;
    const r = await s.stop();
    if (r.error === 'not-allowed' || r.error === 'service-not-allowed') return setNotice('micDenied');
    if (r.error === 'network') return setNotice('noNet');
    setNotice(null);
    say(r.text);
  }
  function start() {
    if (!canListen()) { setNotice('noMic'); return; }
    stopSpeaking();
    setHeard('');
    setListening(true);
    session.current = listen(lang, (interim) => setHeard(interim));
  }
  function down(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (session.current) { void finish(); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    pressedAt.current = Date.now();
    start();
  }
  function up() {
    // A quick tap keeps listening until the next tap; a hold stops on release.
    if (session.current && Date.now() - pressedAt.current > 350) void finish();
  }
  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    say(text.trim());
    setText('');
  }

  const reply = ui.reply;
  return (
    <section aria-label="voice" className="border-t border-line bg-card px-4 pb-3 pt-2 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-l lg:border-t-0 lg:p-5 lg:shadow-none">
      {ui.notice && <p role="status" className="mb-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{t(ui.notice, lang)}</p>}
      <div className="max-h-[34dvh] overflow-y-auto lg:max-h-none">
        {ui.heard && <p className="text-sm text-muted">{ui.listening ? t('listening', lang) : t('heard', lang)}: "{ui.heard}"</p>}
        <p aria-live="polite" className="py-1 text-lg font-semibold leading-snug lg:text-xl">{reply ? reply.text : t('hintFirst', lang)}</p>
        {!!(reply?.buttons.length || reply?.share) && (
          <div className="flex flex-wrap gap-2 py-2">
            {reply.buttons.map((b, i) => (
              <button key={i} onClick={() => tap(b.intent)} className={`rounded-xl border-2 px-4 py-2 text-base font-semibold ${i === 0 ? 'border-green bg-green text-green-ink' : 'border-green text-green'}`}>{b.label}</button>
            ))}
            {reply.share && (
              <a href={reply.share} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-green px-4 py-2 font-semibold text-green">
                <Share2 size={18} /> {t('share', lang)}
              </a>
            )}
          </div>
        )}
      </div>
      {typing && (
        <form onSubmit={submitTyped} className="flex gap-2 py-2">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('typeCommand', lang)} aria-label={t('typeCommand', lang)} className="min-h-[44px] flex-1 rounded-xl border border-line bg-bg px-3" />
          <button className="rounded-xl bg-green px-4 font-semibold text-green-ink">{t('send', lang)}</button>
        </form>
      )}
      <div className="flex items-center justify-center gap-4 pt-1">
        <button onClick={() => setTyping((v) => !v)} aria-label={t('typeCommand', lang)} className="grid h-12 w-12 place-items-center rounded-full border border-line text-muted"><Keyboard size={22} /></button>
        <button
          onPointerDown={down}
          onPointerUp={up}
          onPointerCancel={up}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={t('holdToTalk', lang)}
          className={`flex h-20 w-20 touch-none select-none flex-col items-center justify-center rounded-full text-xs font-bold shadow-lg transition ${ui.listening ? 'scale-110 bg-danger text-white' : 'bg-saffron text-saffron-ink'}`}
        >
          <Mic size={30} />
        </button>
        <span className="w-12 text-center text-xs leading-tight text-muted">{ui.listening ? t('listening', lang) : t('holdToTalk', lang)}</span>
      </div>
    </section>
  );
}
