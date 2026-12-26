let sentinel: WakeLockSentinel | null = null;
let wanted = false;

/**
 * Keep the screen awake while `on`. Players never touch the screen while hand
 * tracking, so a tablet would otherwise dim and lock mid-round. Best-effort:
 * unsupported browsers and refusals (e.g. low battery) are ignored.
 *
 * The browser drops the lock whenever the page is hidden, so call this again
 * when the page becomes visible.
 */
export async function keepAwake(on: boolean): Promise<void> {
  wanted = on;
  if (!on) {
    const held = sentinel;
    sentinel = null;
    await held?.release().catch(() => {});
    return;
  }
  if ((sentinel && !sentinel.released) || !('wakeLock' in navigator)) return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    // The caller may have changed its mind, or another request may have won.
    if (!wanted || (sentinel && !sentinel.released)) await lock.release();
    else sentinel = lock;
  } catch {
    // Not allowed right now; the next call retries.
  }
}
