// After a reply is shown, the turn is queued for the usage log and the queue is sent. It never delays or changes the reply.
import { clearTurns, flushTurns, queueTurn, type TurnIn } from '../data/usageLog';
import { getPending, lastIntent, type Reply } from '../voice/conversation';
import { lang } from '../voice/say';
import { getState, setShareLog } from '../store/store';

export type TurnRow = Omit<TurnIn, 'id' | 'at'>;

/** `lang` is the language the assistant replied in (it follows how it was spoken to), not the screen's language. */
export function rowFor(said: string, kind: TurnIn['kind'], r: Reply, savedSomething: boolean, asked: boolean, intent: string | null): TurnRow {
  return { lang: lang(), kind, said, reply: r.text, via: r.via ?? null, intent, saved: savedSomething, asked };
}

/** The app's version: the file name of the page's own script, or 'dev' when there is none. */
export function versionOf(): string {
  try {
    for (const s of Array.from(document.scripts)) {
      const m = /\/assets\/(index-[^/]+\.js)$/.exec(s.src ?? '');
      if (m) return m[1];
    }
  } catch { /* not in a page */ }
  return 'dev';
}

/** Sends whatever waits in the queue. */
export function flushLog(): void {
  try { void flushTurns(getState().shopName, versionOf()).catch(() => {}); } catch { /* not sent now */ }
}

/** Queues one finished turn. `before` is the newest activity id from before the turn ran. */
export function logTurn(said: string, kind: TurnIn['kind'], r: Reply, before: string | null): void {
  try {
    if (!r || r.stale) return;
    const savedSomething = (getState().activity.at(-1)?.id ?? null) !== before;
    const asked = r.buttons.length > 0 || getPending() !== null;
    const intent = kind === 'tap' ? null : lastIntent();
    const row = rowFor(said, kind, r, savedSomething, asked, intent);
    void queueTurn(row, getState().shareLog !== false).then(flushLog, () => {});
  } catch { /* this turn is not logged */ }
}

/** The settings switch. Turning it off also drops what was waiting to be sent. */
export function setSharing(on: boolean): void {
  setShareLog(on);
  if (!on) void clearTurns();
}
