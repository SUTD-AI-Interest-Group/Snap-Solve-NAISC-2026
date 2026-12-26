// Inlined into the bundle because SvelteKit leaves separate worker files out of
// the service worker's precache list, which would break clips when offline.
import GifWorker from './gif.worker?worker&inline';
import type { ClipFrame } from './session';

/** Join frames into a GIF off the main thread, so the result screen stays smooth. */
export function framesToGif(frames: ClipFrame[], signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new GifWorker();
    const settle = (finish: () => void) => {
      worker.terminate();
      signal.removeEventListener('abort', onAbort);
      finish();
    };
    const onAbort = () => settle(() => reject(signal.reason));
    worker.onmessage = ({ data }: MessageEvent<Blob | { error: string }>) =>
      settle(() => (data instanceof Blob ? resolve(data) : reject(new Error(data.error))));
    worker.onerror = (e) => settle(() => reject(new Error(e.message || 'GIF worker failed')));
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort);
    worker.postMessage(frames);
  });
}
