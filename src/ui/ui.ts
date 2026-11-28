import { useSyncExternalStore } from 'react';
import type { Intent } from '../domain/intents';
import type { Screen } from '../domain/types';
import { handle, tapPress, type Reply } from '../voice/conversation';
import { speak } from '../voice/speech';
import { getState } from '../store/store';

export type Notice = 'noMic' | 'micDenied' | 'noNet' | null;
export type UIState = {
  screen: Screen;
  reply: Reply | null;
  heard: string;
  listening: boolean;
  form: NonNullable<Reply['openForm']> | null;
  tapList: boolean;
  notice: Notice;
};

let ui: UIState = { screen: 'home', reply: null, heard: '', listening: false, form: null, tapList: false, notice: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<UIState>) => { ui = { ...ui, ...patch }; listeners.forEach((l) => l()); };

export const getUI = () => ui;
export const useUI = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, getUI, getUI);
export const setScreen = (screen: Screen) => set({ screen, tapList: false });
export const setHeard = (heard: string) => set({ heard });
export const setListening = (listening: boolean) => set({ listening });
export const setNotice = (notice: Notice) => set({ notice });
export const closeForm = () => set({ form: null });
export const openForm = (form: NonNullable<Reply['openForm']>) => set({ form, screen: 'stock' });
export const setTapList = (tapList: boolean) => set({ tapList });

/** Shows, speaks and acts on a reply: navigation, forms and the tap list. Share links wait for a tap (browsers block pop-ups otherwise). */
export function applyReply(r: Reply) {
  set({ reply: r, ...(r.nav ? { screen: r.nav } : {}), ...(r.openForm ? { form: r.openForm } : {}), ...(r.tapList ? { tapList: true } : {}) });
  speak(r.text, getState().lang);
}
/** Runs one spoken or typed line. */
export function say(text: string) {
  set({ heard: text });
  applyReply(handle(text));
}
/** Runs a tapped answer or action through the same conversation. */
export function tap(intent: Intent) {
  set({ heard: '' });
  applyReply(tapPress(intent));
}
