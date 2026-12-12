import type { Lang } from '../domain/types';
import { PAUSE_MS, spoken } from './spoken';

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

/** audio: the owner's own recording of the line, where the browser recorded one (kept on the device to hear again). */
export type ListenResult = { text: string; error: string | null; audio?: Blob };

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

/** Quiet after the last words that ends a turn, and how long to wait for any words at all. */
export const QUIET_MS = 1400;
export const NO_SPEECH_MS = 7000;

/** Listens for one utterance and ends by itself about 1.4 s after the person stops talking. Never throws. */
export function listenOnce(lang: Lang, onInterim: (text: string) => void): { done: Promise<ListenResult>; stop(): void } {
  const C = ctor();
  if (!C) return { done: Promise.resolve({ text: '', error: 'unsupported' }), stop: () => {} };
  const rec = new C();
  rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
  rec.interimResults = true;
  // Continuous, so a short pause mid-sentence does not end the turn; the quiet timer below ends it instead.
  rec.continuous = true;
  let quiet: ReturnType<typeof setTimeout> | null = null;
  const end = () => { try { rec.stop(); } catch { /* already stopped */ } };
  quiet = setTimeout(end, NO_SPEECH_MS);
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
    if (quiet) clearTimeout(quiet);
    quiet = setTimeout(end, QUIET_MS);
  };
  rec.onerror = (e) => { error = e.error; };
  // Some browsers end without a final result: keep the last interim words rather than lose them.
  rec.onend = () => { if (quiet) clearTimeout(quiet); resolve({ text: (finalText || interim).trim(), error: finalText || interim ? null : error }); };
  try { rec.start(); } catch { if (quiet) clearTimeout(quiet); resolve({ text: '', error: 'start-failed' }); }
  return { done, stop: end };
}

/**
 * Hindi: an Indian Hindi voice, the phone's or computer's own first (it works offline). English: Chrome's natural
 * Google voices first; the Mac's old Indian-English voice (Rishi) sounds robotic, so it comes last.
 */
function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const mine = voices.filter((v) => v.lang.toLowerCase().startsWith(lang === 'hi' ? 'hi' : 'en'));
  if (!mine.length) return null;
  const indian = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().endsWith('-in');
  // A female voice everywhere. Names, since the Web Speech API does not say a voice's gender.
  const female = (v: SpeechSynthesisVoice) => FEMALE_VOICE.test(v.name ?? '');
  const male = (v: SpeechSynthesisVoice) => !female(v) && MALE_VOICE.test(v.name ?? '');
  if (lang === 'hi') {
    const hiRank = (v: SpeechSynthesisVoice) => (male(v) ? 4 : 0) + (indian(v) && v.localService ? 0 : indian(v) ? 1 : 2);
    return [...mine].sort((a, b) => hiRank(a) - hiRank(b))[0];
  }
  const rank = (v: SpeechSynthesisVoice) => {
    if (female(v)) return indian(v) ? 0 : 1;
    if (male(v)) return indian(v) ? 6 : 5;
    if (/google/i.test(v.name ?? '')) return indian(v) ? 2 : 3;
    return 4;
  };
  return [...mine].sort((a, b) => rank(a) - rank(b))[0];
}
const FEMALE_VOICE = /female|veena|tara|lekha|kalpana|heera|kajal|swara|neerja|priya|ishita|samantha|karen|moira|tessa|fiona|victoria|zira|susan|serena|kate/i;
const MALE_VOICE = /\bmale\b|rishi|aman|ravi|hemant|prabhat|madhur|daniel|alex|fred|oliver|thomas|arthur|george/i;
/** The voice name used for a language (for tests and the settings screen). */
export const voiceName = (lang: Lang) => voiceFor(lang)?.name ?? null;
/** Quotation marks are read aloud badly (650" is "650 inches"): never spoken. */
/** How a reply is said (see spoken.ts): kept under this name for the callers that already use it. */
export const forSpeech = (text: string, lang: Lang) => spoken(text, lang);

export const hasVoice = (lang: Lang) => voiceFor(lang) !== null;

/** Speaks a reply; with no voice for the language it stays silent (the reply is always shown as text). */
export function speak(text: string, lang: Lang) {
  const voice = voiceFor(lang);
  if (!voice) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(forSpeech(text, lang));
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}
export function stopSpeaking() {
  line++;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

/** Held so Chrome cannot garbage-collect the utterance mid-sentence (it then never fires onend). */
let current: SpeechSynthesisUtterance | null = null;
/** Bumped by every new reply and by stopSpeaking, so the rest of an older reply's sentences are dropped. */
let line = 0;
let stuckListener: (() => void) | null = null;
/** Set once the browser voice is found stuck: later replies are shown, not waited on (Chrome needs a restart). */
let voiceBroken = false;
/** Called when the browser accepts speech but never starts it (Chrome's speech engine can get stuck until it restarts). */
export function onVoiceStuck(cb: () => void) { stuckListener = cb; }

/** How long a sentence may wait to start before the voice counts as stuck. */
const START_MS = 3000;

/** Sentence by sentence, so no single utterance runs long (Chrome's online voices cut off after about 15 s). */
export const sentences = (text: string) => text.split(/(?<=[।?!.])\s+/).map((x) => x.trim()).filter(Boolean);

/**
 * Speaks one sentence and resolves when done. If onend never fires, it waits past an estimate while the browser
 * still reports speaking (numbers are spoken much longer than they are written), up to a hard ceiling, so the mic
 * never opens over its own voice. If it never even starts, it resolves 'stuck'.
 */
function speakOne(text: string, voice: SpeechSynthesisVoice): Promise<'done' | 'stuck'> {
  const synth = window.speechSynthesis;
  return new Promise((resolve) => {
    let settled = false;
    let started = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    let u: SpeechSynthesisUtterance;
    try { u = new SpeechSynthesisUtterance(text); } catch { resolve('done'); return; }
    // Clears only this line's own handler: an interrupted line that reports its end late must not unhook the next one.
    const finish = (r: 'done' | 'stuck') => {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(ceiling); clearTimeout(startWatch); if (poll) clearInterval(poll);
      u.onend = null; u.onstart = null; if (current === u) current = null; resolve(r);
    };
    const busy = () => synth.speaking || synth.pending;
    const startWatch = setTimeout(() => { if (!started) finish('stuck'); }, START_MS);
    const timer = setTimeout(() => { if (!busy()) return finish('done'); poll = setInterval(() => { if (!busy()) finish('done'); }, 250); }, Math.min(15000, 2000 + 90 * text.length));
    const ceiling = setTimeout(() => finish('done'), 60000);
    current = u;
    try { u.voice = voice; } catch { /* the language below still picks a voice */ }
    u.lang = voice.lang;
    u.rate = 0.95;
    u.onstart = () => { started = true; };
    u.onend = () => finish('done');
    u.onerror = () => finish('done');
    // A browser that rejects the voice or the utterance must not leave the assistant "speaking" forever.
    try { synth.speak(u); } catch { finish('done'); }
  });
}

/** Speaks a reply and resolves when done. Resolves at once with no voice, and within 3 s if the voice is stuck. */
export async function speakAsync(text: string, lang: Lang): Promise<void> {
  const voice = voiceFor(lang);
  if (!voice || !text.trim() || voiceBroken) return;
  const mine = ++line;
  const synth = window.speechSynthesis;
  if (synth.speaking || synth.pending) {
    synth.cancel();
    // Speaking straight after cancel can leave Chrome's queue stuck; a short pause avoids it.
    await new Promise((r) => setTimeout(r, 60));
    if (line !== mine) return;
  }
  const parts = sentences(forSpeech(text, lang));
  for (const [i, part] of parts.entries()) {
    if (line !== mine) return;
    // A short breath between sentences, as a person speaks.
    if (i > 0) { await new Promise((r) => setTimeout(r, PAUSE_MS)); if (line !== mine) return; }
    if ((await speakOne(part, voice)) === 'stuck') {
      synth.cancel();
      voiceBroken = true;
      stuckListener?.();
      return;
    }
  }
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
