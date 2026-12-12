import { normalize } from '../domain/match';
import type { Lang } from '../domain/types';
import type { Reply } from './conversation';
import type { ListenResult } from './speech';

export type SessionStatus = 'closed' | 'speaking' | 'listening' | 'thinking' | 'typing' | 'done';
export type SessionNotice = 'micDenied' | 'noNet' | 'noMic' | 'noVoice' | null;

export type SessionDeps = {
  speak(text: string): Promise<void>;
  stopSpeaking(): void;
  /** cancel, when given, throws the turn away (the panel closed): nothing said after it is sent anywhere. */
  listen(onInterim: (t: string) => void): { done: Promise<ListenResult>; stop(): void; cancel?(): void };
  canListen(): boolean;
  /** Runs one line through the conversation and shows its result on screen. */
  run(text: string): Reply | Promise<Reply>;
  /** True when the reply waits for an answer: a pending question, answer buttons, or "say it again". */
  expectsMore(r: Reply): boolean;
  greeting(): string;
  lang(): Lang;
  onStatus(s: SessionStatus): void;
  /** audio: the owner's recording of the line, when there is one. */
  onTurn(who: 'me' | 'app', text: string, audio?: Blob): void;
  onInterim(t: string): void;
  onNotice(n: SessionNotice): void;
  /** True when a short line that sounds like "stop" means something here ("बस" to "और कुछ?" with a bill open). */
  takes?(text: string): boolean;
  /** Drops a half-asked conversation question. */
  cancel(): void;
  /** While DawaDaar speaks: calls onVoice if someone talks over it; returns a stop function (optional). */
  watchVoice?(onVoice: () => void): () => void;
  wait(ms: number): Promise<void>;
};

// A safety stop for a session left running, far beyond a long counter session (the demo alone is about 25 turns).
export const MAX_TURNS = 80;
/** A conversation is going on (a bill saved now is "by voice"); 'done' waits only for a WhatsApp tap. */
export const voiceActive = (s: SessionStatus) => s !== 'closed' && s !== 'done';
const CLOSE_AFTER_MS = 2500;

const norm = (ws: string[]) => ws.map(normalize);
/** Phrases that mean stop as a whole ("दो" alone is a number, so "बंद कर दो" is listed whole). */
const STOP_PHRASES = norm(['बस करो', 'बंद करो', 'बंद कर दो', 'रुक जाओ', 'रुक जाइए', 'कुछ नहीं', 'हो गया', 'bas karo', 'band karo', 'band kar do', 'ruk jao', 'kuch nahi', 'ho gaya', 'that s all', 'thats all', 'that all', 'stop it']);
const STOP_WORDS = new Set(norm(['रुको', 'रुकिए', 'रुक', 'बस', 'बंद', 'ruko', 'rukiye', 'ruk', 'bas', 'band', 'stop', 'close', 'nothing']));
/** Said around a stop word without changing it: "चलो बस", "बस भैया", "nothing thanks". */
const SOFT = new Set(norm(['चलो', 'अब', 'अभी', 'भैया', 'भाई', 'जी', 'यहीं', 'यही', 'धन्यवाद', 'शुक्रिया', 'chalo', 'ab', 'abhi', 'bhaiya', 'bhai', 'ji', 'yahi', 'shukriya', 'please', 'now', 'thanks', 'thank', 'you']));
/** A yes: with a stop word it ends the session, unless a question waits ("ठीक है बस" may then answer it). */
const YES = new Set(norm(['ठीक', 'है', 'अच्छा', 'हाँ', 'हां', 'theek', 'thik', 'hai', 'accha', 'achha', 'haan', 'ok', 'okay']));

/** A short line that only means "stop listening". asking: a question is waiting for its answer. */
export function isStop(text: string, asking = false): boolean {
  const said = normalize(text);
  if (!said || said.split(' ').length > 5) return false;
  let rest = ` ${said} `;
  let stop = false;
  for (const p of STOP_PHRASES) while (rest.includes(` ${p} `)) { rest = rest.replace(` ${p} `, ' '); stop = true; }
  for (const w of rest.trim().split(' ').filter(Boolean)) {
    if (STOP_WORDS.has(w)) stop = true;
    else if (YES.has(w)) { if (asking) return false; }
    else if (!SOFT.has(w)) return false;
  }
  return stop;
}

/**
 * One tap opens a conversation: greet, listen until the person goes quiet, act, speak the reply,
 * and listen again only while the reply waits for an answer. It never listens while speaking.
 */
export function createSession(d: SessionDeps) {
  let status: SessionStatus = 'closed';
  let gen = 0;
  let mode: 'voice' | 'typing' = 'voice';
  let mic: { stop(): void; cancel?(): void } | null = null;
  let turns = 0;
  let silences = 0;
  /** The last reply asked something: a yes said with "बस" may be its answer, not a stop. */
  let asking = false;
  /** Set when the orb is tapped while listening: what was said is used; if nothing was, the mic just goes off. */
  let tapped = false;
  /** Set when the orb is tapped while DawaDaar is talking: cut the speech short and listen. */
  let listenNext = false;
  /** This turn was a Space hold: saying nothing before letting go just ends it, quietly. */
  let held = false;
  const L = (hi: string, en: string) => (d.lang() === 'hi' ? hi : en);

  const set = (s: SessionStatus) => { status = s; d.onStatus(s); };
  const alive = (g: number) => g === gen && status !== 'closed';

  async function say(g: number, text: string) {
    if (!alive(g)) return;
    set('speaking');
    d.onTurn('app', text);
    // Talking over DawaDaar interrupts it, as a tap does: the speech stops and it listens.
    const unwatch = mode === 'voice' && d.watchVoice ? d.watchVoice(() => { if (status === 'speaking' && alive(g)) { listenNext = true; d.stopSpeaking(); } }) : null;
    try { await d.speak(text); } finally { unwatch?.(); }
  }

  async function finish(g: number, r: Reply) {
    if (!alive(g)) return;
    set('done');
    if (r.share) return; // keep the panel up so the WhatsApp link can be tapped
    await d.wait(CLOSE_AFTER_MS);
    // Closing on its own ends the conversation too (its memory and any half-asked question), as the X does.
    if (alive(g) && status === 'done') { d.cancel(); set('closed'); }
  }

  async function respond(g: number, r: Reply) {
    turns++;
    await say(g, r.text);
    if (!alive(g)) return;
    if (mode === 'typing') { set('typing'); return; }
    const more = d.expectsMore(r);
    asking = more;
    // A WhatsApp link means the person is about to leave for WhatsApp: wait for their tap, do not listen to silence.
    if (r.share && !listenNext) { set('done'); return; }
    // Never leave a half-asked question behind: at the cap, close (which drops it) instead of finishing.
    if (more && turns >= MAX_TURNS) return close();
    // A question waits for its answer (or the orb was tapped while it spoke): listen, with no tap needed.
    // The next listen runs on its own; the caller (a tap, a typed line) is done once its reply is spoken.
    if (more || listenNext) { listenNext = false; void listenLoop(g); return; }
    // One tap, one command: a finished command turns the mic off, so talk around the counter is never heard.
    return finish(g, r);
  }

  function toTyping(g: number, notice: SessionNotice) {
    if (!alive(g)) return;
    mode = 'typing';
    d.onNotice(notice);
    set('typing');
  }

  async function listenLoop(g: number): Promise<void> {
    if (!alive(g)) return;
    set('listening');
    tapped = false;
    const h = d.listen(d.onInterim);
    mic = h;
    const r = await h.done;
    if (mic === h) mic = null;
    if (!alive(g)) return; // a tap, a typed line or close() took over this turn
    if (r.error === 'not-allowed' || r.error === 'service-not-allowed' || r.error === 'audio-capture') return toTyping(g, 'micDenied');
    if (r.error === 'network') return toTyping(g, 'noNet');
    if (r.error === 'unsupported' || r.error === 'language-not-supported' || r.error === 'start-failed') return toTyping(g, 'noMic');
    const text = r.text.trim();
    // The orb tapped with nothing said: the mic goes off and stays off until the next tap (no "didn't hear", no new listen).
    if (!text && tapped) { tapped = false; held = false; set('done'); return; }
    tapped = false;
    if (!text) {
      if (held) { held = false; return finish(g, { text: '', buttons: [] }); }
      silences++;
      if (silences >= 2) return close();
      await say(g, L('कुछ सुनाई नहीं दिया, फिर से बोलिए।', "I didn't hear anything, please say it again."));
      return listenLoop(g);
    }
    silences = 0;
    held = false;
    d.onTurn('me', text, r.audio);
    // A goodbye, not a slammed door: "ठीक है।", seen for a moment as well as heard, then the panel closes.
    if (!d.takes?.(text) && isStop(text, asking)) { await say(g, L('ठीक है जी।', 'Okay.')); await d.wait(900); if (alive(g)) close(); return; }
    set('thinking');
    const reply = await d.run(text);
    if (!alive(g) || reply.stale) return; // closed, or a tap took over, while it was thinking
    return respond(g, reply);
  }

  /** greet: false (Space bar) listens at once, with no greeting first. */
  function open({ greet = true }: { greet?: boolean } = {}) {
    if (status !== 'closed') return;
    gen++;
    const g = gen;
    turns = 0;
    asking = false;
    silences = 0;
    mode = d.canListen() ? 'voice' : 'typing';
    d.onNotice(mode === 'typing' ? 'noMic' : null);
    set(greet ? 'speaking' : 'listening');
    void (async () => {
      if (greet) await say(g, d.greeting());
      listenNext = false;
      if (!alive(g)) return;
      if (mode === 'typing') set('typing'); else await listenLoop(g);
    })();
  }

  function close() {
    gen++;
    if (mic?.cancel) mic.cancel(); else mic?.stop();
    mic = null;
    d.stopSpeaking();
    d.cancel();
    set('closed');
  }

  /** Opens on a reply instead of a greeting: a tap elsewhere asked a question ("how many?"), so it is shown and answered here. */
  async function start(run: () => Reply | Promise<Reply>) {
    if (status !== 'closed') return input(run);
    gen++;
    const g = gen;
    turns = 0;
    asking = false;
    silences = 0;
    mode = d.canListen() ? 'voice' : 'typing';
    d.onNotice(mode === 'typing' ? 'noMic' : null);
    set('thinking');
    const r = await run();
    if (!alive(g) || r.stale) return;
    await respond(g, r);
  }

  /** A tap or typed line while the panel is open: it replaces whatever was being heard and becomes this turn. */
  async function input(run: () => Reply | Promise<Reply>) {
    if (status === 'closed') return;
    gen++;
    const g = gen;
    const m = mic;
    mic = null;
    m?.stop();
    d.stopSpeaking();
    silences = 0;
    set('thinking');
    const r = await run();
    if (!alive(g) || r.stale) return;
    await respond(g, r);
  }

  /** The person chose to type instead of talking. */
  function typing() {
    if (status === 'closed') return;
    gen++;
    const m = mic;
    mic = null;
    m?.stop();
    d.stopSpeaking();
    mode = 'typing';
    set('typing');
  }

  /** The big button inside the panel: stop talking now, skip the reply, or start listening again. */
  function talk() {
    if (status === 'closed') return;
    if (status === 'listening') { tapped = true; mic?.stop(); return; }
    if (status === 'speaking') { if (mode === 'voice') listenNext = true; d.stopSpeaking(); return; }
    if (!d.canListen()) return;
    gen++;
    const g = gen;
    mode = 'voice';
    silences = 0;
    d.onNotice(null);
    void listenLoop(g);
  }

  /** Space held down: listen now, from any state (closed: open with no greeting; speaking: cut it short). */
  function hold() {
    held = true;
    if (status === 'closed') return open({ greet: false });
    if (status === 'listening') return;
    // Still working out the answer: listen once it has been said.
    if (status === 'thinking') { listenNext = true; return; }
    talk();
  }
  /** Space released: the turn ends now and what was said is used (no waiting for quiet). */
  function release() {
    if (status === 'listening') mic?.stop();
  }
  return { open, start, close, input, typing, talk, hold, release, status: () => status };
}
