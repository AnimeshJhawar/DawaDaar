import { getState, requestsWaiting } from '../store/store';
import { askAgain, cancelPending, endConversation, getPending, handleAsync, meansDone, quickTurn, setVoiceSession } from '../voice/conversation';
import { route } from '../voice/brain';
import { readerFollows } from '../voice/reader';
import { catalogueFor } from './catalogue';
import { createSession, voiceActive } from '../voice/session';
import { beep, canListen, listenOnce, onVoiceStuck, speakAsync } from '../voice/speech';
import { canRecord, cloudListen, cloudSpeak, loadEngines, shopTerms, stopCloudSpeaking, voiceEngines, warmSpeech, watchVoice } from '../voice/cloud';
import { getOwner } from '../data/profile';
import { greetingText } from '../voice/greeting';
import { lang as talkLang } from '../voice/say';
import { addTurn, connectAssistant, resetTurns, say, setHeard, setInterim, setNotice, setSpokenPart, setStatus, showReply } from './ui';
import { logTurn } from './logTurn';
import { createSpaceTalk } from './spaceTalk';

let greeted = false;
// The assistant's language: the one it was last spoken to in, or asked for, else the screen's (src/voice/say.ts). The
// voice, the mic's own prompts and what the recogniser listens for all follow it.
const lang = talkLang;
const L = (hi: string, en: string) => (lang() === 'hi' ? hi : en);

/** First open: a greeting by name. Later opens: "जी, बताइए, क्या करना है?". */
function greeting(): string {
  if (greeted) return L('जी, बताइए, क्या करना है?', 'Yes, how can I help you?');
  greeted = true;
  const s = getState();
  const waiting = requestsWaiting(s);
  // By name: "नमस्ते Animesh! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?"
  return greetingText(getOwner()?.name ?? null, lang(), waiting);
}

// Sarvam through brain when it is on (listens to Hindi-English mix, speaks without Chrome's voice); else the browser.
// Lines said often are made ready once, so they play at once. If a line here
// drifts from its source it is simply fetched when said, as any other line.
const OFTEN = {
  hi: ['जी, बताइए, क्या करना है?', 'ठीक है जी।', 'दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?', 'कुछ सुनाई नहीं दिया, फिर से बोलिए।'],
  en: ['Yes, how can I help you?', 'Okay.', 'Medicines, bills, stock, orders or credit: which one?', "I didn't hear anything, please say it again."],
};
void loadEngines().then((e) => { readerFollows(e); if (e.tts) void warmSpeech(OFTEN[lang()], lang()); });
const useCloudEars = () => voiceEngines().stt !== null && canRecord();

export const assistant = createSession({
  speak: (text) => (voiceEngines().tts ? cloudSpeak(text, lang(), setSpokenPart) : speakAsync(text, lang())),
  stopSpeaking: stopCloudSpeaking,
  listen: (onInterim) => {
    beep();
    const s = getState();
    return useCloudEars() ? cloudListen(lang(), onInterim, shopTerms(s.meds), quickTurn, setHeard) : listenOnce(lang(), onInterim);
  },
  canListen: () => canListen() || useCloudEars(),
  run: async (text) => {
    const before = getState().activity.at(-1)?.id ?? null;
    const r = await handleAsync(text, route, catalogueFor);
    if (!r.stale) showReply(r);
    logTurn(text, 'voice', r, before);
    return r;
  },
  expectsMore: (r) => getPending() !== null || r.buttons.length > 0 || r.again === true,
  // "बस" to "और कुछ?" with a bill open moves the bill on; it does not close the panel.
  takes: meansDone,
  greeting,
  lang,
  onStatus: (st) => { setVoiceSession(voiceActive(st)); setStatus(st); },
  onTurn: (who, text, audio) => addTurn({ who, text }, audio),
  onInterim: setInterim,
  onNotice: setNotice,
  cancel: endConversation,
  // Talking over DawaDaar interrupts it, where the browser can record.
  watchVoice: canRecord() ? watchVoice : undefined,
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
});

// Chrome's speech can get stuck until the browser restarts: say so instead of sitting on "speaking".
onVoiceStuck(() => setNotice('noVoice'));

connectAssistant({ isOpen: () => assistant.status() !== 'closed', input: (run) => { void assistant.input(run); }, start: (run) => { greeted = true; void assistant.start(run); } });

export function openAssistant() {
  if (assistant.status() !== 'closed') return;
  resetTurns();
  // A question asked while the panel was closed (a line typed in the search box): the panel opens on it, asked again,
  // so its answer is an answer to what is on screen, never to a greeting.
  const q = askAgain();
  if (q) { greeted = true; void assistant.start(() => { showReply(q); return q; }); return; }
  // One tap, one command: only the first open greets by name; later taps go straight to the beep and listen.
  assistant.open({ greet: !greeted });
}

/** Help-page "try it": opens the assistant if needed and runs the line as if it had been spoken. */
export function tryLine(text: string) {
  // A tap on an example does what it shows, so a half-asked question is dropped first.
  cancelPending();
  if (assistant.status() === 'closed') { resetTurns(); greeted = true; assistant.open(); }
  say(text);
}

// The space bar: hold to talk, double-press for hands-free, Escape to close. A new session starts
// with a clean panel, as a tap on Talk does.
const space = createSpaceTalk({
  status: () => assistant.status(),
  open: (o) => { resetTurns(); assistant.open(o); },
  hold: () => { if (assistant.status() === 'closed') resetTurns(); assistant.hold(); },
  release: () => assistant.release(),
  close: () => assistant.close(),
});
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => space.keydown(e));
  window.addEventListener('keyup', (e) => space.keyup(e));
  // A hold whose key-up never arrives (the window lost focus) ends there.
  window.addEventListener('blur', () => space.reset());
}
