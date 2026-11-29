// The space bar on a PC (founder, 29 Nov): hold to talk (the turn ends on release), double-press for hands-free,
// a single press while open ends the session, Escape closes it. Never while typing in a field.
import type { SessionStatus } from '../voice/session';

type Session = { status(): SessionStatus; open(o: { greet: boolean }): void; hold(): void; release(): void; close(): void };
type Key = { key: string; code?: string; repeat?: boolean; target: EventTarget | null | unknown; preventDefault(): void };

const isSpace = (e: Key) => e.key === ' ' || e.code === 'Space';
/** A text field keeps its spaces. */
function typing(target: unknown): boolean {
  const t = target as { tagName?: string; isContentEditable?: boolean } | null;
  return !!t && (t.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(String(t.tagName).toUpperCase()));
}

export function createSpaceTalk(s: Session, { holdMs = 250, doubleMs = 400 }: { holdMs?: number; doubleMs?: number } = {}) {
  let down = false;
  let holding = false;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  // A short press waits this long for a second one before it counts as a single press.
  let single: ReturnType<typeof setTimeout> | null = null;
  return {
    /** The key-up never came (the window lost focus): end a hold, forget a half press. */
    reset() {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (holding) s.release();
      holding = false;
      down = false;
    },
    keydown(e: Key) {
      if (e.key === 'Escape') { if (s.status() !== 'closed') s.close(); return; }
      if (!isSpace(e)) return;
      // A hold in progress owns every Space until it is released, even if focus moved into a field meanwhile.
      if (down) { e.preventDefault(); return; }
      if (typing(e.target)) return;
      // Outside a text field Space is ours: a focused button must not also be clicked.
      e.preventDefault();
      if (e.repeat) return;
      down = true;
      holdTimer = setTimeout(() => {
        holding = true;
        if (single) { clearTimeout(single); single = null; }
        s.hold();
      }, holdMs);
    },
    keyup(e: Key) {
      if (!isSpace(e)) return;
      if (!down) return;
      e.preventDefault();
      down = false;
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (holding) { holding = false; s.release(); return; }
      if (single) {
        // The second short press: hands-free, straight into listening.
        clearTimeout(single);
        single = null;
        if (s.status() === 'closed') s.open({ greet: false });
        return;
      }
      single = setTimeout(() => {
        single = null;
        // A stray single press never starts the microphone; it only ends a session that is open.
        if (s.status() !== 'closed') s.close();
      }, doubleMs);
    },
  };
}
