import { useSyncExternalStore } from 'react';
import type { Intent } from '../domain/intents';
import type { Screen } from '../domain/types';
import { cancelPending, getPending, handleAsync, tapPress, type Card, type Reply, type Spot } from '../voice/conversation';
import type { Period } from '../domain/periods';
import { catalogueFor } from './catalogue';
import { route } from '../voice/brain';
import type { SessionNotice, SessionStatus } from '../voice/session';
import { speak } from '../voice/speech';
import { clearAudio, keepAudio } from '../data/audio';
import { shouldAsk } from '../domain/feedback';
import type { Reason } from '../domain/types';
import { breakCount, clearChats, getState, markAsked, noteMiss, rateChat, rateTurn, readingOf, setReason, startChat, subscribe, undo } from '../store/store';
import { context } from '../voice/memory';
import { undoReasonReply } from './format';
import { flushLog, logTurn } from './logTurn';
import { forget, fromOldList, held, isOpen, lines, record } from './chats';

export type Notice = SessionNotice;
/** first: when a conversation started (on its first line), so the chat can show where each one begins. */
export type Turn = { who: 'me' | 'app'; text: string; card?: Card; first?: number; id?: string; via?: string; rated?: 'up' | 'down'; audio?: boolean; reason?: Reason };
export type UIState = {
  screen: Screen;
  reply: Reply | null;
  form: NonNullable<Reply['openForm']> | null;
  tapList: boolean;
  notice: Notice;
  /** The voice assistant: its state, the conversation so far, and words heard so far in this turn. */
  status: SessionStatus;
  turns: Turn[];
  interim: string;
  /** The owner has stopped and the words are on their way to Sarvam: the helper shows it is working, not listening. */
  heard: boolean;
  /** The screen answered, so the panel is a slim bar. */
  compact: boolean;
  /** Stock opened from Home's "Needs attention" starts on this filter. */
  stockFilter: 'low' | 'expiring' | null;
  /** The activity the last reply saved, offered for Undo until the next turn. */
  saved: string | null;
  /** The sentence of the last reply being spoken now (an index into chunks(text)), to highlight it. */
  spokenPart: number | null;
  /** The record a voice action just touched: its row is highlighted ("just now") for a few seconds. */
  spot: (Spot & { at: number }) | null;
  /** The period Reports shows, set when the voice answers a sales question. */
  reportPeriod: Period;
  /** Reports open on one calendar day (YYYY-MM-DD), or null for the period tabs. */
  reportDay: string | null;
  /** A conversation that just ended, asked about once: "did I understand everything right?" (src/domain/feedback.ts). */
  ask: string | null;
};

// The chat shows the newest lines of the conversations kept in the shop's data (see chats.ts), and what the app has
// said since with no line from the owner yet.
const KEEP = 60;
const shown = (): Turn[] => {
  const h = held();
  return [...lines(getState().chats ?? [], KEEP), ...h.turns.map((t, i) => (i === 0 ? { ...t, first: h.at } : t))] as Turn[];
};
/** How many activity entries there were when the owner's line began: newer ones were saved by it. */
let savedFrom = Infinity;

let ui: UIState = { screen: 'home', reply: null, form: null, tapList: false, notice: null, status: 'closed', turns: [], interim: '', heard: false, compact: false, saved: null, stockFilter: null, spokenPart: null, spot: null, reportPeriod: 'week', reportDay: null, ask: null };
/** The newest activity when the current turn began: anything newer was saved by its reply. */
let turnMark: string | null = null;
const lastActivity = () => getState().activity.at(-1);
const listeners = new Set<() => void>();
const set = (patch: Partial<UIState>) => { ui = { ...ui, ...patch }; listeners.forEach((l) => l()); };

export const getUI = () => ui;
export const useUI = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, getUI, getUI);
export const setScreen = (screen: Screen, stockFilter: 'low' | 'expiring' | null = null) => set({ screen, tapList: false, stockFilter });
export const setNotice = (notice: Notice) => set({ notice });
export const closeForm = () => set({ form: null });
export const openForm = (form: NonNullable<Reply['openForm']>) => set({ form, screen: 'stock' });
export const setTapList = (tapList: boolean) => set({ tapList });
export const setStatus = (status: SessionStatus) => set({ status, heard: false, ...(status === 'closed' ? { interim: '' } : {}) });
export const setInterim = (interim: string) => set({ interim });
export const setHeard = () => set({ heard: true });
/** A new opening: earlier lines stay, and the conversation goes on unless its customer is done (see chats.ts). */
export const resetTurns = () => { turnMark = lastActivity()?.id ?? null; set({ interim: '', reply: null, notice: null, compact: false, saved: null, spokenPart: null, ask: null }); };
/** 👍 / 👎 on a reply in the chat. */
export const rate = (turnId: string, good: boolean) => { rateTurn(turnId, good); set({ turns: shown() }); };
/** The one reason tapped on a 👎. */
export const giveReason = (turnId: string, reason: Reason) => { setReason(turnId, reason); set({ turns: shown() }); };
/** The answer to "did I understand everything right?"; null puts the question away unanswered. */
export const answerAsk = (good: boolean | null) => { if (ui.ask) { markAsked(Date.now()); if (good !== null) rateChat(ui.ask, good); } set({ ask: null }); };
/** Removes every past conversation from this device, with its ratings and recordings. */
export const clearChat = () => { forget(); clearChats(); void clearAudio(); set({ turns: [] }); };
export const setSpokenPart = (spokenPart: number | null) => set({ spokenPart });
export const expand = () => set({ compact: false });
/** The owner folds the conversation into the slim bar; it keeps listening and talking. */
export const collapse = () => set({ compact: true });
export const addTurn = (turn: Turn, audio?: Blob) => {
  const log = getState().activity;
  if (turn.who === 'me') { turnMark = lastActivity()?.id ?? null; savedFrom = log.length; doneBefore = context().lastDone; }
  // Seen and put away by the next line: that counts as asked.
  if (turn.who === 'me' && ui.ask) markAsked(Date.now());
  // The app's line keeps the card of the reply it came from (the voice says only the line).
  if (turn.who === 'app' && !turn.card && ui.reply?.card && ui.reply.text === turn.text) turn = { ...turn, card: ui.reply.card };
  // And which step read the owner's line, shown under the reply.
  if (turn.who === 'app' && !turn.via && ui.reply?.via && ui.reply.text === turn.text) turn = { ...turn, via: ui.reply.via };
  const isReply = turn.who === 'app' && !!ui.reply && ui.reply.text === turn.text;
  const miss = isReply ? ui.reply!.miss ?? null : null;
  const about = isReply ? ui.reply!.about : undefined;
  const tid = turn.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  // The owner's own recording of a spoken line stays on this device, unless keeping it is turned off.
  const kept = turn.who === 'me' && !!audio && audio.size > 0 && getState().keepAudio !== false;
  if (kept) void keepAudio(tid, audio!);
  // What the owner's line saved goes in the record with the reply to it.
  const saved = turn.who === 'app' ? log.slice(savedFrom).map((a) => a.id) : [];
  if (turn.who === 'app') savedFrom = Infinity;
  record({ who: turn.who, text: turn.text, id: tid, ...(turn.card ? { card: turn.card } : {}), ...(turn.via ? { via: turn.via } : {}), ...(kept ? { audio: true } : {}) }, saved);
  if (turn.who === 'app') {
    // What this line did (a bill line, a saved entry) is remembered with the reply where it was read.
    const d = context().lastDone;
    const t = getState().chats?.at(-1)?.turns ?? [];
    if (d && d !== doneBefore && !doneBy.has(d) && t.at(-1)?.id === tid) doneBy.set(d, readingOf(t, t.length - 1) ?? tid);
  }
  if (miss) {
    const on = miss === 'unclear' ? tid : miss === 'declined' ? lastReply : about ? doneBy.get(about) ?? null : null;
    if (on) noteMiss(on, miss);
  }
  if (isReply) lastReply = tid;
  set({ turns: shown(), ...(turn.who === 'me' ? { interim: '', compact: false, saved: null, ask: null } : { ask: askAbout(tid) ?? ui.ask }) });
};

/** The newest reply the conversation gave (not a prompt such as "I didn't hear"): a "no" answers that one. */
let lastReply: string | null = null;
/** What the conversation had done when the owner's newest line began, and which reply did each later thing. */
let doneBefore: object | null = null;
const doneBy = new WeakMap<object, string>();
/** The conversation this reply just ended, when it is worth one question about it (never mid-conversation, never spoken). */
function askAbout(tid: string): string | null {
  const chat = getState().chats?.at(-1);
  if (isOpen() || !chat || chat.turns.at(-1)?.id !== tid) return null;
  const s = getState();
  const now = Date.now();
  // Counted as asked once it is answered or seen and put away (answerAsk, the next line), not when the panel closes first.
  return shouldAsk(chat, s.feedback ?? [], s.feedbackAskedAt, now, Math.random()) ? chat.id : null;
}

// The lines an older version kept in localStorage become records, once, when the shop has loaded.
const OLD_KEY = 'dawadar-chat';
function adoptOld() {
  try {
    const raw = globalThis.localStorage?.getItem(OLD_KEY);
    if (!raw) return;
    globalThis.localStorage?.removeItem(OLD_KEY);
    const v = JSON.parse(raw) as unknown;
    const old = Array.isArray(v) ? (v as Turn[]).filter((x) => x && (x.who === 'me' || x.who === 'app') && typeof x.text === 'string') : [];
    if (!getState().chats?.length) for (const c of fromOldList(old)) startChat(c.turns, c.startedAt);
  } catch { /* unreadable: nothing to bring over */ }
}
// Another shop, a cleared history or a reload: the chat follows the records.
let seen = '';
let adopted = false;
function follow() {
  if (!adopted && breakCount() > 0) { adopted = true; adoptOld(); }
  const c = getState().chats ?? [];
  const now = `${c.length}:${c[0]?.id ?? ''}:${c.at(-1)?.id ?? ''}:${c.at(-1)?.turns.length ?? 0}`;
  if (now === seen) return;
  seen = now;
  if (!c.length) forget();
  set({ turns: shown() });
}
subscribe(follow);
follow();

/** A reply that opened a screen and asks nothing: on a phone the screen answers, so the panel shrinks to a slim
 * bar. On a wide screen the panel sits beside the screen it opened, so the conversation stays in view. */
export function compactAfter(r: Reply, pending: boolean, wide = false): boolean {
  // A reply with its own chart or table stays open: it is what the person follows while the answer is spoken.
  return !wide && !!r.nav && !r.buttons.length && !r.share && !r.card && !pending;
}
const isWide = () => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1024px)').matches;

/** Shows a reply on screen (navigation, forms, the tap list) without speaking it. */
const SPOT_MS = 4500;
let spotTimer: ReturnType<typeof setTimeout> | undefined;
/** Whether this row is the one a voice action just touched. */
export const isSpot = (spot: UIState['spot'], kind: Spot['kind'], id: string) => !!spot && spot.kind === kind && spot.id === id;

export const setReportPeriod = (reportPeriod: Period) => set({ reportPeriod, reportDay: null });
export const setReportDay = (reportDay: string | null) => set({ reportDay });

export function showReply(r: Reply) {
  if (r.period) set({ reportPeriod: r.period, reportDay: null });
  if (r.day) set({ reportDay: r.day });
  // A screen opened by voice glows as a whole when the reply names no row of its own.
  const spot = r.spot ?? (r.nav ? { kind: 'screen' as const, id: r.nav } : null);
  if (spot) {
    clearTimeout(spotTimer);
    set({ spot: { ...spot, at: Date.now() } });
    spotTimer = setTimeout(() => set({ spot: null }), SPOT_MS);
  }
  const a = lastActivity();
  const saved = a && a.id !== turnMark && a.undo && !a.undone ? a.id : null;
  set({ reply: r, compact: compactAfter(r, getPending() !== null, isWide()), saved, ...(r.nav ? { screen: r.nav } : {}), ...(r.openForm ? { form: r.openForm } : {}), ...(r.tapList ? { tapList: true } : {}) });
}
/** The open voice assistant, when there is one: taps, typed lines and any other reply become its turns, so it never talks over itself or hears itself. */
type Bridge = { isOpen(): boolean; input(run: () => Reply | Promise<Reply>): void; start?(run: () => Reply | Promise<Reply>): void };
let bridge: Bridge | null = null;

/** A new turn through the panel (a tap, a typed line): only what it saves is offered for Undo. */
const mark = () => { turnMark = lastActivity()?.id ?? null; };

/** Shows and speaks a reply. Share links wait for a tap (browsers block pop-ups otherwise). */
export function applyReply(r: Reply) {
  if (bridge?.isOpen()) { bridge.input(() => { showReply(r); return r; }); return; }
  showReply(r);
  speak(r.text, getState().lang);
}
export function connectAssistant(b: Bridge) { bridge = b; }

/** A screen did the job (a form saved, a tap elsewhere): a question still waiting in the conversation is dropped,
 * so a later "ठीक है" cannot do the same thing again. Then the screen's reply is shown and spoken. */
export function screenReply(r: Reply) {
  cancelPending();
  applyReply(r);
}
/** Undo from the Saved chip or the activity list. Whatever question was waiting may depend on what is undone. */
export function undoFromScreen(activityId: string) {
  cancelPending();
  const r = undo(activityId);
  if (ui.saved === activityId) set({ saved: null });
  if (!r.ok) applyReply(undoReasonReply(r.reasonKey, getState().lang));
}

/** What a tap is logged as: the label of the reply button it came from, else the intent's name. */
function tapSaid(intent: Intent): string {
  try {
    const key = JSON.stringify(intent);
    const b = ui.reply?.buttons.find((x) => x.intent === intent || JSON.stringify(x.intent) === key);
    return `tap: ${b?.label ?? intent.type}`;
  } catch { return 'tap'; }
}
// Turns that waited offline are sent when the phone is back online.
if (typeof window !== 'undefined') window.addEventListener('online', flushLog);

/** Runs one spoken or typed line. Lines the rules cannot parse are shown to the AI first (see handleAsync). */
export function say(text: string) {
  const run = async () => { mark(); const before = turnMark; const r = await handleAsync(text, route, catalogueFor); if (!r.stale) showReply(r); logTurn(text, 'line', r, before); return r; };
  if (bridge?.isOpen()) { addTurn({ who: 'me', text }); bridge.input(run); return; }
  void run().then((r) => { if (!r.stale) speak(r.text, getState().lang); });
}
/** Runs a tapped answer or action through the same conversation. */
export function tap(intent: Intent) {
  const said = tapSaid(intent);
  const run = () => { mark(); const before = turnMark; const r = tapPress(intent); showReply(r); logTurn(said, 'tap', r, before); return r; };
  if (bridge?.isOpen()) { bridge.input(run); return; }
  const r = run();
  // A tap that asks something ("how many?") opens the chat on that question, so it can be seen and answered.
  if (bridge?.start && (r.buttons.length > 0 || getPending() !== null)) { resetTurns(); bridge.start(() => { showReply(r); return r; }); return; }
  applyReply(r);
}
