// Which conversation a line belongs to. A conversation is one context of the memory (one customer): it ends with the
// bill saved or cancelled, "next customer", or ten minutes with no line. Each is kept as a record in the shop's data.
import type { Chat, ChatTurn } from '../domain/types';
import { addToChat, getState, startChat } from '../store/store';
import { context, contextEnds, idleNow } from '../voice/memory';

/** The context the newest record belongs to; null when the next line starts a new record. */
let bound: string | null = null;
/** A line whose reply has not come: how many contexts will have ended once it is handled, if it ends none itself. */
let waiting: number | null = null;
/** What the app said before the owner's first line (a greeting). It goes in with that line, or nowhere. */
let lead: ChatTurn[] = [];
let leadAt = 0;

const settle = () => { if (waiting === null) return; bound = contextEnds() > waiting ? null : context().id; waiting = null; };
const current = () => bound !== null && !idleNow() && bound === context().id && !!getState().chats?.length;

/** Puts a line in its conversation's record. saved: the activity entries the line made. */
export function record(turn: ChatTurn, saved: string[] = []): void {
  if (turn.who === 'app') {
    // The reply to a line stays with that line, also when the line itself ended the conversation ("bill saved").
    if (waiting !== null) { addToChat(turn, saved); settle(); return; }
    if (current()) { addToChat(turn, saved); return; }
    if (!lead.length) leadAt = Date.now();
    lead = [...lead, turn].slice(-2);
    return;
  }
  settle();
  // A line after ten idle minutes ends the old context as it is handled: one more ended context is expected.
  const expected = contextEnds() + (idleNow() ? 1 : 0);
  if (current()) addToChat(turn);
  else startChat([...lead, turn], lead.length ? leadAt : Date.now());
  lead = [];
  waiting = expected;
}
/** What the app has said with no line from the owner yet, and when. */
export const held = (): { turns: ChatTurn[]; at: number } => ({ turns: lead, at: leadAt });
/** Whether the newest conversation is still going on: false once its customer is done (bill saved, "next customer"). */
export const isOpen = (): boolean => bound !== null;
export function forget(): void { bound = null; waiting = null; lead = []; }

/** The records as one list of lines, newest last, each conversation's first line carrying when it started. */
export function lines(chats: Chat[], keep: number): (ChatTurn & { first?: number })[] {
  const out = chats.flatMap((c) => c.turns.map((t, i) => (i === 0 ? { ...t, first: c.startedAt } : t)));
  return out.slice(-keep);
}

/** The flat list an older version kept in localStorage, as records: `first` marked where each one started. */
export function fromOldList(turns: (ChatTurn & { first?: number })[]): { startedAt: number; turns: ChatTurn[] }[] {
  const out: { startedAt: number; turns: ChatTurn[] }[] = [];
  for (const { first, ...t } of turns) {
    if (first !== undefined || !out.length) out.push({ startedAt: first ?? Date.now(), turns: [] });
    out.at(-1)!.turns.push(t);
  }
  return out;
}

/** Past conversations for the history view: newest first, grouped by the day each started. ago: days before today. */
export function byDay(chats: Chat[], now = Date.now()): { day: number; ago: number; chats: Chat[] }[] {
  const start = (at: number) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const out: { day: number; ago: number; chats: Chat[] }[] = [];
  for (const c of [...chats].reverse()) {
    const day = start(c.startedAt);
    if (out.at(-1)?.day !== day) out.push({ day, ago: Math.round((start(now) - day) / 86400000), chats: [] });
    out.at(-1)!.chats.push(c);
  }
  return out;
}
