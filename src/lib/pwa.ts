import { dev } from '$app/environment';

/**
 * Register the service worker in production builds, including `npm run preview`
 * on localhost. In dev it would intercept HMR, so remove any left over from an
 * earlier session on the same port.
 */
export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    if (!dev) {
      await navigator.serviceWorker.register('/service-worker.js');
      return;
    }
    const regs = await navigator.serviceWorker.getRegistrations();
    if (regs.length === 0) return;
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch (e) {
    console.warn('service worker setup failed (continuing):', e);
  }
}

/**
 * Ask the service worker to store the large files (tracker, music) for offline
 * use. Called once startup has settled, so the copy never competes with the
 * downloads the player is waiting for.
 */
export async function cacheForOffline(): Promise<void> {
  if (dev || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({ type: 'cache-large-assets' });
    // Lowers the chance that the browser evicts ~25 MB of game files.
    await navigator.storage?.persist?.();
  } catch (e) {
    console.warn('offline caching failed (continuing):', e);
  }
}
