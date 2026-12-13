// The header's backup badge: green when every change is on the server, amber with a count while some wait (offline,
// or the server not reached yet). Tapping it lists what waits.
import { CloudCheck, CloudOff, CloudUpload } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { onStatus, status, waitingChanges, type Change } from '../data/backup';
import type { Lang } from '../domain/types';
import { useAppState } from '../store/store';

const time = (at: number) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export function BackupBadge({ lang }: { lang: Lang }) {
  const s = useSyncExternalStore(onStatus, status, status);
  const on = useAppState((x) => x.backup !== false);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Change[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) void waitingChanges().then(setList); }, [open, s.waiting]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  if (!on) return null;
  const hi = lang === 'hi';
  const waiting = s.waiting > 0;
  const label = !waiting
    ? (hi ? 'बैकअप हो गया' : 'Backed up')
    : `${s.waiting} ${hi ? 'बदलाव बाकी' : s.waiting === 1 ? 'change waiting' : 'changes waiting'}${s.online ? '' : hi ? ' · ऑफ़लाइन' : ' · offline'}`;
  const Icon = !waiting ? CloudCheck : s.online ? CloudUpload : CloudOff;
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} title={label}
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-semibold ${waiting ? 'bg-saffron/25 text-ink' : 'bg-green/15 text-green'}`}>
        <Icon size={18} aria-hidden />
        <span className="hidden sm:inline">{label}</span>
        {waiting && <span className="sm:hidden">{s.waiting}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 w-72 rounded-xl border border-line bg-card p-3 shadow-lg">
          <p className="font-semibold">{label}</p>
          <p className="mt-1 text-sm text-muted">
            {waiting
              ? (s.online
                ? (s.sending
                  ? (hi ? 'सर्वर पर भेजा जा रहा है।' : 'Sending to the server.')
                  : (hi ? 'सर्वर से जुड़ नहीं पाया। थोड़ी देर में अपने आप फिर भेजेंगे; तब तक सब इसी फ़ोन पर सुरक्षित है।' : 'Could not reach the server. It will try again by itself; until then it is safe on this phone.'))
                : (hi ? 'इंटरनेट आते ही अपने आप सर्वर पर चला जाएगा। तब तक सब इसी फ़ोन पर सुरक्षित है।' : 'Goes to the server by itself once the internet is back. Until then it is safe on this phone.'))
              : (hi ? 'हर बदलाव DawaDaar के सर्वर पर भी रखा है।' : 'Every change is also kept on the DawaDaar server.')}
          </p>
          {waiting && (
            <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto text-sm">
              {list.map((c) => (
                <li key={c.id} className="flex gap-2"><span className="shrink-0 text-muted">{time(c.at)}</span><span className="min-w-0">{hi ? c.textHi : c.textEn}</span></li>
              ))}
            </ul>
          )}
          {!waiting && s.lastSent && <p className="mt-2 text-xs text-muted">{hi ? 'आखिरी बार' : 'Last sent'} {time(s.lastSent)}</p>}
        </div>
      )}
    </div>
  );
}
