import { Play, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { loadAudio } from '../data/audio';

/** ▶ on the owner's own line: plays their recording of it, kept on this device. Nothing shows if it has gone. */
export default function PlayLine({ id, lang }: { id: string; lang: 'hi' | 'en' }) {
  const [state, setState] = useState<'idle' | 'playing' | 'gone'>('idle');
  const player = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { player.current?.pause(); }, []);
  if (state === 'gone') return null;
  const label = state === 'playing' ? (lang === 'hi' ? 'रोकें' : 'Stop') : (lang === 'hi' ? 'अपनी आवाज़ सुनें' : 'Hear what you said');
  const toggle = async () => {
    if (state === 'playing') { player.current?.pause(); setState('idle'); return; }
    const blob = await loadAudio(id);
    if (!blob) { setState('gone'); return; }
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    player.current = a;
    const done = () => { URL.revokeObjectURL(url); setState('idle'); };
    a.onended = done;
    a.onerror = done;
    setState('playing');
    a.play().catch(done);
  };
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label}
      className="inline-grid h-7 w-7 shrink-0 place-items-center rounded-full border border-saffron/40 text-saffron-ink hover:bg-saffron/15">
      {state === 'playing' ? <Square size={12} /> : <Play size={12} />}
    </button>
  );
}
