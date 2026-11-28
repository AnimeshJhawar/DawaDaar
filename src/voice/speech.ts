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
