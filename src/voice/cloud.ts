// Voice through brain (29 Nov): Sarvam listens and speaks; Chrome's recognizer and voice are the fallbacks. Keys stay
// in brain. Chrome's Hindi recognizer wrote English words in Devanagari and its voice got stuck on the founder's Mac.
import type { Lang } from '../domain/types';
import { canListen, forSpeech, listenOnce, NO_SPEECH_MS, QUIET_MS, speakAsync, stopSpeaking, type ListenResult } from './speech';

export type Engines = { stt: 'sarvam' | 'whisper' | null; tts: boolean };
let engines: Engines = { stt: null, tts: false };
/** Which speech engines brain has; nothing (the browser's own speech) when brain cannot be reached. */
export async function loadEngines(fetchImpl: typeof fetch = fetch): Promise<Engines> {
  try {
    const r = await fetchImpl('/api/health');
    const d = r.ok ? await r.json() as { stt?: Engines['stt']; tts?: boolean } : {};
    engines = { stt: d.stt ?? null, tts: !!d.tts };
  } catch { engines = { stt: null, tts: false }; }
  return engines;
}
export const voiceEngines = () => engines;

type Step = 'wait' | 'end' | 'none';
/**
 * Decides from loudness samples when a turn is over: about 1.4 s after the last words, not at a breath mid-sentence.
 * The first 300 ms set the room's noise level, so a fan or traffic is not taken for speech.
 */
export function endpointer({ quietMs = QUIET_MS, noSpeechMs = NO_SPEECH_MS, maxMs = 20_000 } = {}) {
  let t0: number | null = null;
  let floor = 0;
  const calib: number[] = [];
  let started = false;
  let lastLoud = 0;
  return {
    push(t: number, level: number): Step {
      if (t0 === null) t0 = t;
      if (t - t0 >= maxMs) return started ? 'end' : 'none';
      if (calib.length < 6) { calib.push(level); floor = calib.reduce((a, b) => a + b, 0) / calib.length; return 'wait'; }
      const loud = level > Math.max(0.02, floor * 2.5);
      if (loud) { started = true; lastLoud = t; } else floor = floor * 0.95 + level * 0.05;
      if (started && t - lastLoud >= quietMs) return 'end';
      if (!started && t - t0 >= noSpeechMs) return 'none';
      return 'wait';
    },
  };
}

/** Sarvam's key terms: the shop's medicine and customer names, at most 50. */
export function shopTerms(meds: { name: string }[], customers: { name: string }[]): string[] {
  const people = customers.slice(0, 10).map((c) => c.name);
  return [...meds.slice(0, 50 - people.length).map((m) => m.name), ...people].map((x) => x.slice(0, 40));
}

const withTimeout = (ms: number) => (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined);

/** Sends a recording to brain; null when brain cannot hear it (the browser's own words are used then). */
export async function transcribeAudio(audio: Blob, lang: Lang, terms: string[], fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const q = new URLSearchParams({ lang, terms: terms.join(',') });
    const r = await fetchImpl(`/api/transcribe?${q}`, { method: 'POST', headers: { 'content-type': audio.type || 'audio/webm' }, body: audio, signal: withTimeout(10_000) });
    if (!r.ok) return null;
    const d = await r.json() as { text?: unknown };
    return typeof d.text === 'string' ? d.text : null;
  } catch { return null; }
}

/** A reply cut at sentence ends into pieces of at most 500 characters (brain takes 600). */
export function chunks(text: string): string[] {
  const out: string[] = [];
  for (const s of text.split(/(?<=[।?!.])\s+/).filter(Boolean)) {
    const last = out[out.length - 1];
    if (last && last.length + 1 + s.length <= 500) out[out.length - 1] = `${last} ${s}`; else out.push(s.slice(0, 500));
  }
  return out;
}

/** Asks brain to speak a line; null when it cannot (the browser voice speaks then). */
export async function fetchSpeech(text: string, lang: Lang, fetchImpl: typeof fetch = fetch): Promise<Blob | null> {
  try {
    const r = await fetchImpl('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: forSpeech(text, lang).trim(), lang }), signal: withTimeout(8000) });
    if (!r.ok) return null;
    return await r.blob();
  } catch { return null; }
}

let player: HTMLAudioElement | null = null;
let speaking = 0;
/** Stops brain's voice (and the browser's) at once. */
export function stopCloudSpeaking() {
  speaking++;
  if (player) { player.pause(); player.removeAttribute('src'); }
  stopSpeaking();
}

function play(blob: Blob, mine: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (mine !== speaking) return resolve(true);
    player ??= new Audio();
    const url = URL.createObjectURL(blob);
    const done = (ok: boolean) => { clearTimeout(ceiling); URL.revokeObjectURL(url); player!.onended = null; player!.onerror = null; resolve(ok); };
    const ceiling = setTimeout(() => done(true), 45_000);
    player.onended = () => done(true);
    player.onerror = () => done(false);
    player.src = url;
    player.play().catch(() => done(false));
  });
}

/** Speaks a reply with brain's voice, the next piece fetched while one plays; the browser voice if brain cannot. */
export async function cloudSpeak(text: string, lang: Lang): Promise<void> {
  const mine = ++speaking;
  const parts = chunks(text);
  let next = parts.length ? fetchSpeech(parts[0], lang) : null;
  for (let i = 0; i < parts.length; i++) {
    const blob = await next;
    if (mine !== speaking) return;
    next = i + 1 < parts.length ? fetchSpeech(parts[i + 1], lang) : null;
    // No audio from brain, or the page may not play sound: the rest of the reply goes to the browser voice.
    if (!blob || !(await play(blob, mine))) {
      if (mine === speaking) await speakAsync(parts.slice(i).join(' '), lang);
      return;
    }
  }
}

export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/**
 * One turn of listening through brain: records until the speaker has finished, sends the audio to Sarvam via brain,
 * and meanwhile runs the browser's recognizer for live words and as the fallback text. Same shape as listenOnce.
 */
export function cloudListen(lang: Lang, onInterim: (t: string) => void, terms: string[]): { done: Promise<ListenResult>; stop(): void } {
  let stopNow: () => void = () => {};
  const done = (async (): Promise<ListenResult> => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      const name = (e as { name?: string }).name;
      return { text: '', error: name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed' : 'audio-capture' };
    }
    const browser = canListen() ? listenOnce(lang, onInterim) : null;
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? '';
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const ep = endpointer();
    let spoke = false;
    const ended = new Promise<'end' | 'none' | 'stop'>((resolve) => {
      const tick = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const step = ep.push(performance.now(), Math.sqrt(sum / buf.length));
        if (step !== 'wait') { clearInterval(tick); resolve(step); }
      }, 50);
      stopNow = () => { clearInterval(tick); resolve('stop'); };
    });
    rec.start(250);
    const how = await ended;
    spoke = how === 'end' || how === 'stop';
    const recorded = new Promise<Blob>((resolve) => { rec.onstop = () => resolve(new Blob(parts, { type: rec.mimeType || type || 'audio/webm' })); });
    if (rec.state !== 'inactive') rec.stop();
    browser?.stop();
    const audio = await recorded;
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
    const heard = browser ? await browser.done : { text: '', error: null };
    if (!spoke && !heard.text) return { text: '', error: 'no-speech' };
    const text = await transcribeAudio(audio, lang, terms);
    if (text !== null && text.trim()) { onInterim(text.trim()); return { text: text.trim(), error: null }; }
    return { text: heard.text, error: heard.text ? null : 'no-speech' };
  })();
  return { done, stop: () => stopNow() };
}
