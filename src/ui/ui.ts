import { useSyncExternalStore } from 'react';
import type { Intent } from '../domain/intents';
import type { Screen } from '../domain/types';
import { handleAsync, tapPress, type Reply } from '../voice/conversation';
import { catalogueFor } from './catalogue';
import { understand } from '../voice/brain';
import type { SessionNotice, SessionStatus } from '../voice/session';
import { speak } from '../voice/speech';
import { getState } from '../store/store';

export type Notice = SessionNotice;
export type Turn = { who: 'me' | 'app'; text: string };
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
};

let ui: UIState = { screen: 'home', reply: null, form: null, tapList: false, notice: null, status: 'closed', turns: [], interim: '' };
const listeners = new Set<() => void>();
const set = (patch: Partial<UIState>) => { ui = { ...ui, ...patch }; listeners.forEach((l) => l()); };

export const getUI = () => ui;
export const useUI = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, getUI, getUI);
export const setScreen = (screen: Screen) => set({ screen, tapList: false });
export const setNotice = (notice: Notice) => set({ notice });
export const closeForm = () => set({ form: null });
export const openForm = (form: NonNullable<Reply['openForm']>) => set({ form, screen: 'stock' });
export const setTapList = (tapList: boolean) => set({ tapList });
export const setStatus = (status: SessionStatus) => set({ status, ...(status === 'closed' ? { interim: '' } : {}) });
export const setInterim = (interim: string) => set({ interim });
export const resetTurns = () => set({ turns: [], interim: '', reply: null, notice: null });
export const addTurn = (turn: Turn) => set({ turns: [...ui.turns.slice(-20), turn], ...(turn.who === 'me' ? { interim: '' } : {}) });

/** Shows a reply on screen (navigation, forms, the tap list) without speaking it. */
export function showReply(r: Reply) {
  set({ reply: r, ...(r.nav ? { screen: r.nav } : {}), ...(r.openForm ? { form: r.openForm } : {}), ...(r.tapList ? { tapList: true } : {}) });
}
/** The open voice assistant, when there is one: taps, typed lines and any other reply become its turns, so it never talks over itself or hears itself. */
type Bridge = { isOpen(): boolean; input(run: () => Reply | Promise<Reply>): void };
let bridge: Bridge | null = null;

/** Shows and speaks a reply. Share links wait for a tap (browsers block pop-ups otherwise). */
export function applyReply(r: Reply) {
  if (bridge?.isOpen()) { bridge.input(() => { showReply(r); return r; }); return; }
  showReply(r);
  speak(r.text, getState().lang);
}
export function connectAssistant(b: Bridge) { bridge = b; }

/** Runs one spoken or typed line. Lines the rules cannot parse are shown to the AI first (see handleAsync). */
export function say(text: string) {
  const run = async () => { const r = await handleAsync(text, understand, catalogueFor); if (!r.stale) showReply(r); return r; };
  if (bridge?.isOpen()) { addTurn({ who: 'me', text }); bridge.input(run); return; }
  void run().then((r) => { if (!r.stale) speak(r.text, getState().lang); });
}
/** Runs a tapped answer or action through the same conversation. */
export function tap(intent: Intent) {
  const run = () => { const r = tapPress(intent); showReply(r); return r; };
  if (bridge?.isOpen()) { bridge.input(run); return; }
  applyReply(run());
}
