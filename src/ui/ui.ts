import { useSyncExternalStore } from 'react';
import type { Intent } from '../domain/intents';
import type { Screen } from '../domain/types';
import { getPending, handleAsync, tapPress, type Card, type Reply, type Spot } from '../voice/conversation';
import type { Period } from '../domain/periods';
import { catalogueFor } from './catalogue';
import { route } from '../voice/brain';
import type { SessionNotice, SessionStatus } from '../voice/session';
import { speak } from '../voice/speech';
import { getState } from '../store/store';

export type Notice = SessionNotice;
/** first: when a conversation started (set on its first turn), so the chat can show where each one begins. */
export type Turn = { who: 'me' | 'app'; text: string; card?: Card; first?: number };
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
};

// Chat history: kept across openings and reloads, on this device only, the last 60 lines.
const CHAT_KEY = 'dawadar-chat';
const KEEP = 60;
function loadChat(): Turn[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(CHAT_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as Turn[]).filter((x) => x && (x.who === 'me' || x.who === 'app') && typeof x.text === 'string').slice(-KEEP) : [];
  } catch { return []; }
}
function saveChat(turns: Turn[]) { try { globalThis.localStorage?.setItem(CHAT_KEY, JSON.stringify(turns)); } catch { /* private mode: the chat lives for this visit */ } }
/** Set by a new opening: the next turn is the first of a new conversation. */
let newChatAt: number | null = Date.now();

let ui: UIState = { screen: 'home', reply: null, form: null, tapList: false, notice: null, status: 'closed', turns: loadChat(), interim: '', compact: false, saved: null, stockFilter: null, spokenPart: null, spot: null, reportPeriod: 'week' };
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
export const setStatus = (status: SessionStatus) => set({ status, ...(status === 'closed' ? { interim: '' } : {}) });
export const setInterim = (interim: string) => set({ interim });
/** A new opening: earlier turns stay (chat history); the next turn starts a new conversation. */
export const resetTurns = () => { turnMark = lastActivity()?.id ?? null; newChatAt = Date.now(); set({ interim: '', reply: null, notice: null, compact: false, saved: null, spokenPart: null }); };
export const clearChat = () => { newChatAt = Date.now(); saveChat([]); set({ turns: [] }); };
export const setSpokenPart = (spokenPart: number | null) => set({ spokenPart });
export const expand = () => set({ compact: false });
/** The owner folds the conversation into the slim bar; it keeps listening and talking. */
export const collapse = () => set({ compact: true });
export const addTurn = (turn: Turn) => {
  if (turn.who === 'me') turnMark = lastActivity()?.id ?? null;
  // The app's line keeps the card of the reply it came from (the voice says only the line).
  if (turn.who === 'app' && !turn.card && ui.reply?.card && ui.reply.text === turn.text) turn = { ...turn, card: ui.reply.card };
  if (newChatAt !== null) { turn = { ...turn, first: newChatAt }; newChatAt = null; }
  const turns = [...ui.turns.slice(-(KEEP - 1)), turn];
  saveChat(turns);
  set({ turns, ...(turn.who === 'me' ? { interim: '', compact: false, saved: null } : {}) });
};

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

export const setReportPeriod = (reportPeriod: Period) => set({ reportPeriod });

export function showReply(r: Reply) {
  if (r.period) set({ reportPeriod: r.period });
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

/** Runs one spoken or typed line. Lines the rules cannot parse are shown to the AI first (see handleAsync). */
export function say(text: string) {
  const run = async () => { mark(); const r = await handleAsync(text, route, catalogueFor); if (!r.stale) showReply(r); return r; };
  if (bridge?.isOpen()) { addTurn({ who: 'me', text }); bridge.input(run); return; }
  void run().then((r) => { if (!r.stale) speak(r.text, getState().lang); });
}
/** Runs a tapped answer or action through the same conversation. */
export function tap(intent: Intent) {
  const run = () => { mark(); const r = tapPress(intent); showReply(r); return r; };
  if (bridge?.isOpen()) { bridge.input(run); return; }
  const r = run();
  // A tap that asks something ("how many?") opens the chat on that question, so it can be seen and answered.
  if (bridge?.start && (r.buttons.length > 0 || getPending() !== null)) { resetTurns(); bridge.start(() => { showReply(r); return r; }); return; }
  applyReply(r);
}
