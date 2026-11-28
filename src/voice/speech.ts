import type { Lang } from '../domain/types';

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void;
};
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canListen = () => ctor() !== null;

export type ListenResult = { text: string; error: string | null };

/** Starts listening; stop() ends it and resolves with the final transcript. Never throws. */
export function listen(lang: Lang, onInterim: (text: string) => void): { stop(): Promise<ListenResult> } {
  const C = ctor();
  if (!C) return { stop: () => Promise.resolve({ text: '', error: 'unsupported' }) };
  const rec = new C();
  rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
  rec.interimResults = true;
  rec.continuous = true;
  let finalText = '';
  let error: string | null = null;
  let done: (r: ListenResult) => void = () => {};
  const result = new Promise<ListenResult>((resolve) => { done = resolve; });
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += `${r[0].transcript} `; else interim += r[0].transcript;
    }
    onInterim((finalText + interim).trim());
  };
  rec.onerror = (e) => { error = e.error; };
  rec.onend = () => done({ text: finalText.trim(), error });
  try { rec.start(); } catch { done({ text: '', error: 'start-failed' }); }
  return { stop: () => { try { rec.stop(); } catch { /* already stopped */ } return result; } };
}

/** Listens for one utterance and ends by itself when the person goes quiet. Never throws. */
export function listenOnce(lang: Lang, onInterim: (text: string) => void): { done: Promise<ListenResult>; stop(): void } {
  const C = ctor();
  if (!C) return { done: Promise.resolve({ text: '', error: 'unsupported' }), stop: () => {} };
  const rec = new C();
  rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
  rec.interimResults = true;
  rec.continuous = false;
  let finalText = '';
  let interim = '';
  let error: string | null = null;
  let resolve: (r: ListenResult) => void = () => {};
  const done = new Promise<ListenResult>((r) => { resolve = r; });
  rec.onresult = (e) => {
    interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += `${r[0].transcript} `; else interim += r[0].transcript;
    }
    onInterim((finalText + interim).trim());
  };
  rec.onerror = (e) => { error = e.error; };
  // Some browsers end without a final result: keep the last interim words rather than lose them.
  rec.onend = () => resolve({ text: (finalText || interim).trim(), error: finalText || interim ? null : error });
  try { rec.start(); } catch { resolve({ text: '', error: 'start-failed' }); }
  return { done, stop: () => { try { rec.stop(); } catch { /* already stopped */ } } };
}

function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang === 'hi' ? 'hi' : 'en';
  return voices.find((v) => v.lang.toLowerCase().startsWith(`${prefix}-in`)) ?? voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ?? null;
}

export const hasVoice = (lang: Lang) => voiceFor(lang) !== null;

/** Speaks a reply; with no voice for the language it stays silent (the reply is always shown as text). */
export function speak(text: string, lang: Lang) {
  const voice = voiceFor(lang);
  if (!voice) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/₹/g, lang === 'hi' ? 'रुपये ' : 'rupees '));
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}
export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

/** Held so Chrome cannot garbage-collect the utterance mid-sentence (it then never fires onend). */
let current: SpeechSynthesisUtterance | null = null;

/**
 * Speaks and resolves when done. Resolves at once with no voice. If onend never fires, it waits past an
 * estimate while the browser still reports speaking (numbers are spoken much longer than they are written),
 * up to a hard ceiling, so the mic never opens over its own voice.
 */
export function speakAsync(text: string, lang: Lang): Promise<void> {
  const voice = voiceFor(lang);
  if (!voice || !text.trim()) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    let u: SpeechSynthesisUtterance | null = null;
    // Clears only this line's own handler: an interrupted line that reports its end late must not unhook the next one.
    const finish = () => { if (!settled) { settled = true; clearTimeout(timer); clearTimeout(ceiling); if (poll) clearInterval(poll); if (u) u.onend = null; if (current === u) current = null; resolve(); } };
    const busy = () => window.speechSynthesis.speaking || window.speechSynthesis.pending;
    const timer = setTimeout(() => { if (!busy()) return finish(); poll = setInterval(() => { if (!busy()) finish(); }, 250); }, Math.min(15000, 2000 + 90 * text.length));
    const ceiling = setTimeout(finish, 60000);
    window.speechSynthesis.cancel();
    u = new SpeechSynthesisUtterance(text.replace(/₹/g, lang === 'hi' ? 'रुपये ' : 'rupees '));
    current = u;
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.95;
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
  });
}

let audio: AudioContext | null = null;
/** A short tone that means "speak now". */
export function beep() {
  try {
    const Ctx = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === 'suspended') void audio.resume();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.12);
  } catch { /* sound is a nicety */ }
}
