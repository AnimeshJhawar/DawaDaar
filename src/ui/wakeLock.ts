// Keeps the phone's screen on while the app is open at the counter (Screen Wake Lock), so it is ready for the next
// line without unlocking. The browser drops the lock whenever the app is hidden, so it is asked for again on return.
// A browser without the API, or one that refuses, simply lets the screen sleep as before.
type Lock = { release(): Promise<void> };
type Env = {
  wakeLock?: { request(type: 'screen'): Promise<Lock> };
  doc: { visibilityState: string; addEventListener(t: 'visibilitychange', f: () => void): void; removeEventListener(t: 'visibilitychange', f: () => void): void };
};

/** Holds the screen on until the returned stop is called. */
export function holdScreen({ wakeLock, doc }: Env): () => void {
  if (!wakeLock) return () => {};
  let lock: Lock | null = null;
  let stopped = false;
  const ask = () => {
    if (stopped || doc.visibilityState !== 'visible') return;
    wakeLock.request('screen').then((l) => { if (stopped) void l.release().catch(() => {}); else lock = l; }).catch(() => {});
  };
  doc.addEventListener('visibilitychange', ask);
  ask();
  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', ask);
    if (lock) void lock.release().catch(() => {});
    lock = null;
  };
}
