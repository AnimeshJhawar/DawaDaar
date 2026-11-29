// A new build reaches a tab that stays open all day: checked when the tab comes back and every 15 minutes,
// applied at once in the first moments after opening, otherwise when no bill or conversation is in progress.
import * as store from '../store/store';
import { getUI } from './ui';

const FRESH_MS = 20_000;

export function shouldReload(o: { hadOldVersion: boolean; msSinceOpen: number; busy: boolean }): boolean {
  if (!o.hadOldVersion) return false;
  return o.msSinceOpen < FRESH_MS || !o.busy;
}

const busy = () => store.getState().openBill.length > 0 || getUI().status !== 'closed';

export function watchForUpdates() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const openedAt = Date.now();
  const hadOldVersion = !!sw.controller;
  let waiting = false;
  const tryReload = () => { if (shouldReload({ hadOldVersion, msSinceOpen: Date.now() - openedAt, busy: busy() })) location.reload(); };
  sw.addEventListener('controllerchange', () => { waiting = true; tryReload(); });
  const check = () => { sw.getRegistration().then((r) => r?.update()).catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setInterval(check, 15 * 60_000);
  setInterval(() => { if (waiting) tryReload(); }, 30_000);
}
