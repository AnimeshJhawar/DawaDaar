import { Mic, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n/strings';
import { addRequest, useAppState } from '../../store/store';
import { startRequests } from '../../voice/conversation';
import { listen } from '../../voice/speech';
import { applyReply } from '../ui';
import { assistant } from '../voiceSession';

const MAX_MS = 20_000;

/** The customer side records a voice note (and a transcript when speech recognition works); the shop side answers by voice. */
export default function Customer() {
  const s = useAppState((x) => x);
  const lang = s.lang;
  const hi = lang === 'hi';
  const [recording, setRecording] = useState(false);
  const [interim, setInterim] = useState('');
  const [sentNote, setSentNote] = useState(false);
  const [typed, setTyped] = useState('');
  const rec = useRef<{ stop: () => void } | null>(null);
  const urls = useRef(new Map<string, string>());
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  async function start() {
    if (recording) return;
    // One microphone: the customer's voice note takes it from the shop's assistant.
    assistant.close();
    setRecording(true); setInterim(''); setSentNote(false);
    const chunks: Blob[] = [];
    let media: MediaRecorder | null = null;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      media = new MediaRecorder(stream);
      media.ondataavailable = (e) => chunks.push(e.data);
      media.start();
    } catch { media = null; }
    const speech = listen(lang, setInterim);
    const timer = setTimeout(() => rec.current?.stop(), MAX_MS);
    let done = false;
    rec.current = {
      stop: () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const audio = new Promise<Blob | null>((res) => {
          if (!media || media.state === 'inactive') return res(null);
          media.onstop = () => res(chunks.length ? new Blob(chunks, { type: media!.mimeType }) : null);
          media.stop();
        });
        void Promise.all([speech.stop(), audio]).then(([heard, blob]) => {
          stream?.getTracks().forEach((tr) => tr.stop());
          setRecording(false);
          rec.current = null;
          if (!heard.text && !blob) return;
          addRequest(heard.text, blob);
          setSentNote(true);
        });
      },
    };
  }
  const stop = () => rec.current?.stop();

  const audioUrl = (id: string, blob: Blob) => {
    if (!urls.current.has(id)) urls.current.set(id, URL.createObjectURL(blob));
    return urls.current.get(id)!;
  };
  const statusText = (st: 'pending' | 'hai' | 'nahi') => (st === 'pending' ? t('pending', lang) : st === 'hai' ? t('yesInStock', lang) : t('notInStock', lang));
  const requests = [...s.requests].reverse();

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-2xl border-2 border-saffron bg-card p-4">
        <h2 className="text-lg font-bold">{t('customerSide', lang)}</h2>
        <button
          onPointerDown={(e) => { e.preventDefault(); void start(); }}
          onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
          onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) void start(); }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') stop(); }}
          className={`flex w-full select-none items-center justify-center gap-3 rounded-2xl py-6 text-lg font-bold ${recording ? 'bg-danger text-danger-ink' : 'bg-saffron text-saffron-ink'}`}
        >
          <Mic size={28} /> {recording ? t('recording', lang) : t('holdToRecord', lang)}
        </button>
        {interim && <p className="text-muted">"{interim}"</p>}
        {sentNote && <p className="font-semibold text-green" role="status">{t('requestSent', lang)}</p>}
        <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { addRequest(typed.trim(), null); setTyped(''); setSentNote(true); } }} className="flex gap-2">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={hi ? 'या दवा का नाम लिखिए' : 'Or type the medicine name'} className="min-h-[44px] w-full rounded-xl border border-line bg-bg px-3" />
          <button className="shrink-0 rounded-xl border-2 border-saffron px-4 font-semibold">{t('ask', lang)}</button>
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{t('shopSide', lang)}</h2>
          <button onClick={() => applyReply(startRequests())} className="rounded-xl bg-green px-4 py-2 font-semibold text-green-ink">{t('answerNow', lang)}</button>
        </div>
        {requests.length === 0 && <p className="text-muted">{t('nothingYet', lang)}</p>}
        <ul className="space-y-2">
          {requests.map((r) => (
            <li key={r.id} className="rounded-xl border border-line bg-card px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">"{r.transcript || t('voiceNote', lang)}" <span className="text-xs text-muted">{new Date(r.at).toLocaleTimeString(hi ? 'hi-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit' })}</span></span>
                {r.audio instanceof Blob && (
                  <button aria-label={t('listen', lang)} title={t('listen', lang)} onClick={() => void new Audio(audioUrl(r.id, r.audio as Blob)).play()} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line text-muted"><Play size={18} /></button>
                )}
              </div>
              <ul className="mt-1 flex flex-wrap gap-2 text-sm">
                {r.items.map((it, i) => {
                  const m = it.medicineId ? s.meds.find((x) => x.id === it.medicineId) : null;
                  return (
                    <li key={i} className={`rounded-full px-3 py-1 ${it.status === 'pending' ? 'bg-saffron/20' : it.status === 'hai' ? 'bg-green/15 text-green' : 'bg-danger/10 text-danger'}`}>
                      {m ? (hi ? m.nameHi : m.name) : t('medicine', lang)}: {statusText(it.status)}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
