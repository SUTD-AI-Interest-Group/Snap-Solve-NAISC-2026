// Inlined into the bundle because SvelteKit leaves separate worker files out of
// the service worker's precache list, which would break clips when offline.
import GifWorker from './gif.worker?worker&inline';
import type { ClipFrame } from './clipMaker';
import type { GifWorkerMessage } from './gif.worker';

/**
 * Join frames into a GIF off the main thread. The worker rests between frames
 * until `hurry` fires, which leaves the processor to the game.
 */
export function framesToGif(
  frames: ClipFrame[],
  stop: AbortSignal,
  hurry: AbortSignal
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (stop.aborted) return reject(stop.reason);
    const worker = new GifWorker();
    const send = (message: GifWorkerMessage) => worker.postMessage(message);
    const onHurry = () => send('hurry');
    const settle = (finish: () => void) => {
      worker.terminate();
      stop.removeEventListener('abort', onStop);
      hurry.removeEventListener('abort', onHurry);
      finish();
    };
    const onStop = () => settle(() => reject(stop.reason));
    worker.onmessage = ({ data }: MessageEvent<Blob | { error: string }>) =>
      settle(() => (data instanceof Blob ? resolve(data) : reject(new Error(data.error))));
    worker.onerror = (e) => settle(() => reject(new Error(e.message || 'GIF worker failed')));
    stop.addEventListener('abort', onStop);
    hurry.addEventListener('abort', onHurry);
    send({ frames, gentle: !hurry.aborted });
  });
}
