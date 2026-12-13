// Voice through brain: Sarvam listens and speaks; Chrome's recognizer and voice are the fallbacks. Keys stay
// in brain. Chrome's Hindi recognizer writes English words in Devanagari, and its voice can stall on some systems.
import type { Lang } from '../domain/types';
import { PAUSE_MS } from './spoken';
import { canListen, forSpeech, listenOnce, NO_SPEECH_MS, QUIET_MS, speakAsync, stopSpeaking, type ListenResult } from './speech';

/** ai: brain has an AI key, so the second reader can ask it. */
export type Engines = { stt: 'sarvam' | 'whisper' | null; tts: boolean; ai: boolean };
let engines: Engines = { stt: null, tts: false, ai: false };
/** Which speech engines brain has; nothing (the browser's own speech) when brain cannot be reached. */
export async function loadEngines(fetchImpl: typeof fetch = fetch): Promise<Engines> {
  try {
    const r = await fetchImpl('/api/health');
    const d = r.ok ? await r.json() as { stt?: Engines['stt']; tts?: boolean; ai?: boolean } : {};
    engines = { stt: d.stt ?? null, tts: !!d.tts, ai: d.ai === true };
  } catch { engines = { stt: null, tts: false, ai: false }; }
  return engines;
}
export const voiceEngines = () => engines;

type Step = 'wait' | 'end' | 'none';
/**
 * Decides from loudness samples when a turn is over: about 1.4 s after the last words, not at a breath mid-sentence.
 * The first 300 ms set the room's noise level, so a fan or traffic is not taken for speech.
 */
/** quietMs may be a function: a complete short turn ("हाँ", "नकद") ends sooner than one that may go on. */
export function endpointer({ quietMs = QUIET_MS as number | (() => number), noSpeechMs = NO_SPEECH_MS, maxMs = 20_000 } = {}) {
  const quiet = () => (typeof quietMs === 'function' ? quietMs() : quietMs);
  let t0: number | null = null;
  let floor = 0;
  const calib: number[] = [];
  let started = false;
  let lastLoud = 0;
  return {
    push(t: number, level: number): Step {
      if (t0 === null) t0 = t;
      if (t - t0 >= maxMs) return started ? 'end' : 'none';
      // The first 300 ms set the room's noise level from their quietest sample (capped), so words said right after the
      // beep are not taken for noise; a clearly loud sample there already counts as speech.
      if (calib.length < 6) {
        calib.push(level);
        floor = Math.min(0.03, ...calib);
        if (level > 0.1) { started = true; lastLoud = t; }
        return 'wait';
      }
      const loud = level > Math.max(0.02, floor * 2.5);
      if (loud) { started = true; lastLoud = t; } else floor = floor * 0.95 + level * 0.05;
      if (started && t - lastLoud >= quiet()) return 'end';
      if (!started && t - t0 >= noSpeechMs) return 'none';
      return 'wait';
    },
  };
}

/** Sarvam's key terms: the shop's medicine names, at most 50. */
export function shopTerms(meds: { name: string }[]): string[] {
  return meds.slice(0, 50).map((m) => m.name.slice(0, 40));
}

const withTimeout = (ms: number) => (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined);

/** Sends a recording to brain; null when brain cannot hear it (the browser's own words are used then). */
export async function transcribeAudio(audio: Blob, lang: Lang, terms: string[], fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    // The terms go in a header, not the address, so they never reach an access log.
    const r = await fetchImpl(`/api/transcribe?lang=${lang}`, { method: 'POST', headers: { 'content-type': audio.type || 'audio/webm', 'x-terms': encodeURIComponent(terms.join(',')) }, body: audio, signal: withTimeout(12_000) });
    if (!r.ok) return null;
    const d = await r.json() as { text?: unknown };
    return typeof d.text === 'string' ? d.text : null;
  } catch { return null; }
}

/** A reply cut into sentences, each at most 500 characters (brain takes 600); a longer sentence is split at spaces. */
export function chunks(text: string): string[] {
  const sentences = text.split(/(?<=[।?!.])\s+/).filter(Boolean);
  if (!sentences.length) return [];
  // A short first piece starts the voice quickly; a long first sentence is cut at its first comma.
  let first = sentences[0];
  let rest = sentences.slice(1).join(' ');
  const at = first.length > 70 ? first.indexOf(', ', 15) : -1;
  if (at > 0) { rest = `${first.slice(at + 2)} ${rest}`.trim(); first = first.slice(0, at + 1); }
  // The rest goes as one piece, so the voice phrases it naturally instead of stopping after every sentence. A piece
  // longer than the relay takes is split at spaces, never cut short.
  return [first, rest].filter(Boolean).flatMap(fit);
}

/** A piece longer than the relay takes (500 characters), split at spaces. */
function fit(text: string): string[] {
  const out: string[] = [];
  let piece = '';
  for (const w of text.split(' ').filter(Boolean)) {
    if (piece && piece.length + 1 + w.length > 500) { out.push(piece); piece = w; } else piece = piece ? `${piece} ${w}` : w;
  }
  if (piece) out.push(piece);
  return out;
}

/** Lines said often ("जी, बोलिए।", "ठीक है।"), fetched once and kept on the device, so they play at once. */
const warm = new Map<string, Promise<Blob | null>>();
export async function warmSpeech(lines: string[], lang: Lang): Promise<void> {
  await Promise.all(lines.map((l) => {
    const key = `${lang}|${l}`;
    if (!warm.has(key)) warm.set(key, fetchSpeech(l, lang).then((b) => { if (!b) warm.delete(key); return b; }));
    return warm.get(key);
  }));
}

export async function fetchSpeech(text: string, lang: Lang, fetchImpl: typeof fetch = fetch): Promise<Blob | null> {
  const kept = warm.get(`${lang}|${text}`);
  if (kept) { const b = await kept; if (b) return b; }
  try {
    const r = await fetchImpl('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: forSpeech(text, lang).trim(), lang }), signal: withTimeout(8000) });
    if (!r.ok) return null;
    return await r.blob();
  } catch { return null; }
}

type MediaSourceLike = { isTypeSupported(type: string): boolean } | undefined;
/** Whether this browser can play MP3 while it downloads (Media Source). */
export function canStreamSpeech(ms: MediaSourceLike = (globalThis as { MediaSource?: MediaSourceLike }).MediaSource): boolean {
  return !!ms && ms.isTypeSupported('audio/mpeg');
}

/** Starts a streamed line: the response arrives as Sarvam makes the audio. Only the wait for it to start is limited. */
export async function fetchSpeechStream(text: string, lang: Lang, fetchImpl: typeof fetch = fetch): Promise<Response | null> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), 8000);
  try {
    const r = await fetchImpl('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: forSpeech(text, lang).trim(), lang, stream: true }), signal: ctl?.signal });
    return r.ok && r.body ? r : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

let player: HTMLAudioElement | null = null;
let speaking = 0;
/** The piece playing now: stopping ends it at once. */
let playing: { end(): void } | null = null;
/** Stops brain's voice (and the browser's) at once. */
export function stopCloudSpeaking() {
  speaking++;
  playing?.end();
  if (player) { player.pause(); player.removeAttribute('src'); }
  stopSpeaking();
}

const play = (blob: Blob, mine: number) => playUrl(URL.createObjectURL(blob), mine);

/** Plays a streamed line as it arrives: the response is fed into a Media Source the player reads from. */
function playStream(res: Response, mine: number): Promise<boolean> {
  const ms = new MediaSource();
  ms.addEventListener('sourceopen', async () => {
    try {
      const sb = ms.addSourceBuffer('audio/mpeg');
      const reader = res.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done || mine !== speaking) { if (!done) reader.cancel().catch(() => {}); break; }
        sb.appendBuffer(value);
        await new Promise((r) => sb.addEventListener('updateend', r, { once: true }));
      }
      if (ms.readyState === 'open') ms.endOfStream();
    } catch { if (ms.readyState === 'open') ms.endOfStream('decode'); }
  }, { once: true });
  return playUrl(URL.createObjectURL(ms), mine);
}

function playUrl(url: string, mine: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (mine !== speaking) { URL.revokeObjectURL(url); return resolve(true); }
    const p = (player ??= new Audio());
    let settled = false;
    // Until the length is known, 30 s; then the audio's own length and a little more.
    let ceiling = setTimeout(() => done(true), 30_000);
    const onEnded = () => done(true);
    function done(ok: boolean) {
      if (settled) return;
      settled = true;
      clearTimeout(ceiling);
      URL.revokeObjectURL(url);
      if (playing === me) playing = null;
      // Only this piece's own handlers are removed: a newer piece may already be using the player.
      if (p.onended === onEnded) { p.onended = null; p.onerror = null; p.onloadedmetadata = null; }
      resolve(ok);
    }
    const me = { end: () => done(true) };
    playing = me;
    p.onended = onEnded;
    p.onerror = () => done(false);
    p.onloadedmetadata = () => { if (Number.isFinite(p.duration)) { clearTimeout(ceiling); ceiling = setTimeout(() => done(true), p.duration * 1000 + 3000); } };
    p.src = url;
    p.play().catch(() => done(false));
  });
}

/** Speaks a reply with brain's voice, the next piece fetched while one plays; the browser voice if brain cannot. */
/** onPart: the sentence (an index into chunks(text)) being spoken now, and null when the reply has been spoken. */
export async function cloudSpeak(text: string, lang: Lang, onPart: (i: number | null) => void = () => {}): Promise<void> {
  const mine = ++speaking;
  const parts = chunks(text);
  // A line already fetched plays from memory; any other is streamed where the browser can, so it starts sooner.
  const stream = canStreamSpeech();
  const get = (t: string): Promise<Blob | Response | null> => (stream && !warm.has(`${lang}|${t}`) ? fetchSpeechStream(t, lang) : fetchSpeech(t, lang));
  let next = parts.length ? get(parts[0]) : null;
  try {
    for (let i = 0; i < parts.length; i++) {
      const blob = await next;
      if (mine !== speaking) return;
      next = i + 1 < parts.length ? get(parts[i + 1]) : null;
      if (i > 0) { await new Promise((r) => setTimeout(r, PAUSE_MS)); if (mine !== speaking) return; }
      onPart(i);
      // No audio from brain, or the page may not play sound: the rest of the reply goes to the browser voice.
      if (!blob || !(await (blob instanceof Blob ? play(blob, mine) : playStream(blob, mine)))) {
        if (mine === speaking) await speakAsync(parts.slice(i).join(' '), lang);
        return;
      }
    }
  } finally { if (mine === speaking) onPart(null); }
}

/**
 * Notices a person talking over DawaDaar's own voice. The first warmMs learn how loud its own voice
 * comes back through the mic; after that, a voice clearly louder than that (ratio, and at least min) for holdMs counts.
 * A cough or a tap is shorter than holdMs and does not.
 */
export function voiceOver({ warmMs = 400, holdMs = 300, ratio = 2.5, min = 0.08 } = {}) {
  let t0: number | null = null;
  let echo = 0;
  let since: number | null = null;
  return {
    /** Nothing is playing (waiting for the audio, or the pause between sentences): learn the echo again when it plays. */
    reset() { t0 = null; echo = 0; since = null; },
    push(t: number, level: number): boolean {
      if (t0 === null) t0 = t;
      if (t - t0 < warmMs) { echo = Math.max(echo, level); return false; }
      const loud = level > Math.max(min, echo * ratio);
      if (!loud) { since = null; echo = Math.max(echo * 0.98, Math.min(level, echo * 1.2)); return false; }
      since ??= t;
      return t - since >= holdMs;
    },
  };
}

/** Listens while DawaDaar speaks and calls onVoice once if someone talks over it; returns a stop function. */
export function watchVoice(onVoice: () => void): () => void {
  let stopped = false;
  const release: (() => void)[] = [];
  void (async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      release.push(() => stream.getTracks().forEach((t) => t.stop()));
      if (stopped) return;
      const ctx = new AudioContext();
      release.push(() => { void ctx.close(); });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const d = voiceOver();
      const tick = setInterval(() => {
        // Only while a sentence is actually playing: before the audio arrives the mic hears silence, not the echo.
        if (!playing) { d.reset(); return; }
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        if (d.push(performance.now(), Math.sqrt(sum / buf.length)) && !stopped) { stopped = true; clearInterval(tick); onVoice(); }
      }, 50);
      release.push(() => clearInterval(tick));
    } catch { /* no mic access while speaking: tapping or Space still interrupts */ }
  })();
  return () => { stopped = true; for (const r of release) { try { r(); } catch { /* already released */ } } };
}

export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** What a turn reports: brain's text, else the browser's words; a network failure is said as one. */
export function turnResult(spoke: boolean, heard: ListenResult, transcript: string | null, online: boolean): ListenResult {
  if (transcript && transcript.trim()) return { text: transcript.trim(), error: null };
  if (heard.text) return { text: heard.text, error: null };
  if (heard.error === 'network' || (spoke && !online)) return { text: '', error: 'network' };
  return { text: '', error: 'no-speech' };
}

/**
 * One turn of listening through brain: records until the speaker has finished, sends the audio to Sarvam via brain,
 * and meanwhile runs the browser's recognizer for live words and as the fallback text. stop() ends the turn and uses
 * what was said; cancel() (the panel closing) throws it away and sends nothing.
 */
/** How long a complete short turn waits for quiet before it ends (the rest wait QUIET_MS). */
export const QUICK_MS = 700;

/**
 * quick: whether the words heard so far are a complete short turn ("हाँ", "नकद", "दूसरा", a screen, a question): then
 * the turn ends after QUICK_MS of quiet instead of QUIET_MS. The live words come from the browser's recognizer.
 */
export function cloudListen(lang: Lang, onInterim: (t: string) => void, terms: string[], quick: (t: string) => boolean = () => false, onHeard: () => void = () => {}): { done: Promise<ListenResult>; stop(): void; cancel(): void } {
  let state: 'live' | 'stop' | 'cancel' = 'live';
  /** Read through a function: stop() and cancel() change it while the turn is awaiting. */
  const now = () => state;
  let wake: () => void = () => {};
  let complete = false;
  const say = (t: string) => { if (now() !== 'cancel') { complete = quick(t); onInterim(t); } };
  const done = (async (): Promise<ListenResult> => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      const name = (e as { name?: string }).name;
      return { text: '', error: name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed' : 'audio-capture' };
    }
    const release: (() => void)[] = [() => stream.getTracks().forEach((t) => t.stop())];
    try {
      if (now() === 'cancel') return { text: '', error: 'aborted' };
      const browser = canListen() ? listenOnce(lang, say) : null;
      if (browser) release.push(() => browser.stop());
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? '';
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      const recorded = new Promise<Blob>((resolve) => { rec.onstop = () => resolve(new Blob(parts, { type: rec.mimeType || type || 'audio/webm' })); });
      release.push(() => { if (rec.state !== 'inactive') rec.stop(); });
      const ctx = new AudioContext();
      release.push(() => { void ctx.close(); });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const ep = endpointer({ quietMs: () => (complete ? QUICK_MS : QUIET_MS) });
      rec.start(250);
      const how = await new Promise<'end' | 'none' | 'stop'>((resolve) => {
        const tick = setInterval(() => {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += v * v;
          const step = ep.push(performance.now(), Math.sqrt(sum / buf.length));
          if (step !== 'wait') { clearInterval(tick); resolve(step); }
        }, 50);
        release.push(() => clearInterval(tick));
        wake = () => { clearInterval(tick); resolve('stop'); };
        if (now() !== 'live') wake();
      });
      if (rec.state !== 'inactive') rec.stop();
      browser?.stop();
      if (now() === 'cancel') return { text: '', error: 'aborted' };
      const audio = await recorded;
      const spoke = how !== 'none';
      const browserWords = async (): Promise<ListenResult> => (browser ? await browser.done : { text: '', error: null });
      // Nothing loud was heard: the browser's words decide whether anything was said, so silence is not uploaded.
      let heard: ListenResult | null = null;
      if (!spoke) {
        heard = await browserWords();
        if (!heard.text) return { text: '', error: heard.error === 'network' ? 'network' : 'no-speech' };
      }
      onHeard();
      // Sarvam gets the recording the moment it ends; the browser's words are only the fallback and are not waited for
      // (some browsers take seconds to finish after stop()).
      const transcript = await transcribeAudio(audio, lang, terms);
      if (now() === 'cancel') return { text: '', error: 'aborted' };
      if (!transcript?.trim()) heard ??= await browserWords();
      const out = turnResult(spoke, heard ?? { text: '', error: null }, transcript, navigator.onLine !== false);
      if (out.text) say(out.text);
      return out.text ? { ...out, audio } : out;
    } catch {
      // A browser without MediaRecorder or Web Audio after all: the session hears nothing and asks again.
      return { text: '', error: 'audio-capture' };
    } finally {
      for (const r of release) { try { r(); } catch { /* already released */ } }
    }
  })();
  return { done, stop: () => { if (state === 'live') { state = 'stop'; wake(); } }, cancel: () => { state = 'cancel'; wake(); } };
}
