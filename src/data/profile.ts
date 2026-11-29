// The person using the app: asked once on first open (founder, 29 Nov), kept on this device, used in greetings and the
// header. Display only: there is no login or permission system in this prototype.
const KEY = 'dawadar-owner';
export type Owner = { name: string; initials: string };

const tidy = (n: string) => n.trim().replace(/\s+/g, ' ').slice(0, 30).replace(/^\p{Ll}/u, (c) => c.toUpperCase());

function read(): Owner | null {
  try {
    const name = tidy(globalThis.localStorage?.getItem(KEY) ?? '');
    return name ? { name, initials: [...name][0].toUpperCase() } : null;
  } catch { return null; }
}
/** The same object until the name changes, so React can subscribe to it. */
let owner: Owner | null = read();
export const getOwner = (): Owner | null => owner;
export function setOwner(name: string): void {
  const n = tidy(name);
  if (!n) return;
  try { globalThis.localStorage?.setItem(KEY, n); } catch { /* private mode: asked again next visit */ }
  owner = { name: n, initials: [...n][0].toUpperCase() };
  listeners.forEach((l) => l());
}
const listeners = new Set<() => void>();
export const onOwnerChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
