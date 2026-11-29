import { lowStock } from '../domain/inventory';
import { getState } from '../store/store';
import { cancelPending, endConversation, getPending, handleAsync, setVoiceSession } from '../voice/conversation';
import { route } from '../voice/brain';
import { catalogueFor } from './catalogue';
import { createSession, voiceActive } from '../voice/session';
import { beep, canListen, listenOnce, onVoiceStuck, speakAsync } from '../voice/speech';
import { canRecord, cloudListen, cloudSpeak, loadEngines, shopTerms, stopCloudSpeaking, voiceEngines, warmSpeech } from '../voice/cloud';
import { addTurn, connectAssistant, resetTurns, say, setInterim, setNotice, setSpokenPart, setStatus, showReply } from './ui';
import { createSpaceTalk } from './spaceTalk';

let greeted = false;
const lang = () => getState().lang;
const L = (hi: string, en: string) => (lang() === 'hi' ? hi : en);

/** First open: one useful line about the shop. Later opens: just "बोलिए". */
function greeting(): string {
  if (greeted) return L('जी, बोलिए।', 'Yes, go ahead.');
  greeted = true;
  const s = getState();
  const waiting = s.requests.reduce((n, r) => n + r.items.filter((i) => i.status === 'pending').length, 0);
  const low = lowStock(s.meds, s.batches).length;
  const nudge = waiting
    ? L(`${waiting} ग्राहक जवाब का इंतज़ार कर रहे हैं।`, `${waiting} customer ${waiting === 1 ? 'request is' : 'requests are'} waiting.`)
    : low ? L(`${low} दवाएं कम हैं।`, `${low} medicines are running low.`) : '';
  return `${L('नमस्ते!', 'Hello!')} ${nudge} ${L('बोलिए, क्या करना है?', 'What would you like to do?')}`.replace(/\s+/g, ' ');
}

// Sarvam through brain when it is on (listens to Hindi-English mix, speaks without Chrome's voice); else the browser.
// Lines said often are made ready once, so they play at once (founder, 29 Nov: quicker voice-to-voice). If a line here
// drifts from its source it is simply fetched when said, as any other line.
const OFTEN = {
  hi: ['जी, बोलिए।', 'ठीक है।', 'दवा, बिल, स्टॉक, ऑर्डर या उधार, किस बारे में?', 'कुछ सुनाई नहीं दिया, फिर से बोलिए।'],
  en: ['Yes, go ahead.', 'OK.', 'Medicines, bills, stock, orders or udhaar: which one?', "I didn't hear anything, please say it again."],
};
void loadEngines().then((e) => { if (e.tts) void warmSpeech(OFTEN[lang()], lang()); });
const useCloudEars = () => voiceEngines().stt !== null && canRecord();

export const assistant = createSession({
  speak: (text) => (voiceEngines().tts ? cloudSpeak(text, lang(), setSpokenPart) : speakAsync(text, lang())),
  stopSpeaking: stopCloudSpeaking,
  listen: (onInterim) => {
    beep();
    const s = getState();
    return useCloudEars() ? cloudListen(lang(), onInterim, shopTerms(s.meds)) : listenOnce(lang(), onInterim);
  },
  canListen: () => canListen() || useCloudEars(),
  run: async (text) => { const r = await handleAsync(text, route, catalogueFor); if (!r.stale) showReply(r); return r; },
  expectsMore: (r) => getPending() !== null || r.buttons.length > 0 || r.again === true,
  greeting,
  lang,
  onStatus: (st) => { setVoiceSession(voiceActive(st)); setStatus(st); },
  onTurn: (who, text) => addTurn({ who, text }),
  onInterim: setInterim,
  onNotice: setNotice,
  cancel: endConversation,
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
});

// Chrome's speech can get stuck until the browser restarts: say so instead of sitting on "speaking".
onVoiceStuck(() => setNotice('noVoice'));

connectAssistant({ isOpen: () => assistant.status() !== 'closed', input: (run) => { void assistant.input(run); } });

export function openAssistant() {
  if (assistant.status() !== 'closed') return;
  resetTurns();
  assistant.open();
}

/** Help-page "try it": opens the assistant if needed and runs the line as if it had been spoken. */
export function tryLine(text: string) {
  // A tap on an example does what it shows, so a half-asked question is dropped first.
  cancelPending();
  if (assistant.status() === 'closed') { resetTurns(); greeted = true; assistant.open(); }
  say(text);
}

// The space bar (founder, 29 Nov): hold to talk, double-press for hands-free, Escape to close. A new session starts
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
