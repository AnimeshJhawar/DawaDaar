// The person using the app: asked once on first open, kept on this device, used in greetings and the
// header. Also whether the Owner or Staff is holding the phone: a plain switch, no login or PIN.
import type { Role } from '../domain/roles';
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
const ROLE_KEY = 'dawadar-role';
function readRole(): Role {
  try { return globalThis.localStorage?.getItem(ROLE_KEY) === 'staff' ? 'staff' : 'owner'; } catch { return 'owner'; }
}
let role: Role = readRole();
export const getRole = (): Role => role;
export function setRole(r: Role): void {
  role = r;
  try { globalThis.localStorage?.setItem(ROLE_KEY, r); } catch { /* private mode: Owner again next visit */ }
  listeners.forEach((l) => l());
}
const listeners = new Set<() => void>();
export const onOwnerChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
