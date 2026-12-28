import { engine, type Engine, type EngineReply, type EngineRequest } from './engine';
import type { FaceCheck } from './faces';
import type { DetectedHand } from './types';

/**
 * Hand and face tracking for the page. Each detection waits for the graphics
 * chip, which on a tablet can take longer than a camera frame, so it happens in
 * a worker and the picture and pieces keep moving meanwhile.
 */

/** Null until loaded. */
let active: Engine | null = null;
let loading: Promise<void> | null = null;

/** For the dev panel. */
export const trackingStats = { checks: 0, totalMs: 0, where: 'not loaded' };

/** Load hand tracking once. After a failure, the next call starts over. */
export function loadTracking(): Promise<void> {
  loading ??= load().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function load(): Promise<void> {
  let loaded: Engine | null = null;
  try {
    loaded = await startWorker();
  } catch (e) {
    // Older browsers, such as Safari before 17, can't track in a worker.
    console.warn('tracking in a worker failed, using the page:', e);
  }
  if (!loaded) await engine.loadHands();
  active = loaded ?? engine;
  trackingStats.where = loaded ? 'background' : 'page';
  performance.mark('tracker-ready');
}

/** Extend the range. Call it once hand tracking is ready. Never rejects. */
export async function extendRange(): Promise<void> {
  await active?.extendRange();
}

/** Only highlights use faces, so load them last. */
export async function loadFaces(): Promise<void> {
  await active?.loadFaces();
}

/** Find hands in the current camera picture. Empty until tracking has loaded. */
export async function findHands(video: HTMLVideoElement, tMs: number): Promise<DetectedHand[]> {
  if (!active) return [];
  const startedAt = performance.now();
  const hands = await active.hands(video, tMs);
  trackingStats.checks++;
  trackingStats.totalMs += performance.now() - startedAt;
  return hands;
}

/** Find faces in the current camera picture. Empty until the face model has loaded. */
export async function findFaces(video: HTMLVideoElement): Promise<FaceCheck> {
  return active ? active.faces(video) : { faces: [], costMs: 0 };
}

async function startWorker(): Promise<Engine | null> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  // Inlined for the same reason as the GIF worker: separate worker files would
  // be missing from the offline copy.
  const { default: TrackingWorker } = await import('./tracking.worker?worker&inline');
  const worker = new TrackingWorker();
  const waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  let nextId = 0;

  worker.onmessage = ({ data }: MessageEvent<EngineReply>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error === undefined) job?.resolve(data.value as never);
    else job?.reject(new Error(data.error));
  };
  worker.onerror = (e) => {
    for (const job of waiting.values())
      job.reject(new Error(e.message || 'tracking worker failed'));
    waiting.clear();
  };

  const ask = <T>(request: Omit<EngineRequest, 'id'>): Promise<T> =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ ...request, id }, request.picture ? [request.picture] : []);
    });
  const look = async <T>(job: 'hands' | 'faces', video: unknown, tMs?: number): Promise<T> =>
    ask({ job, tMs, picture: await createImageBitmap(video as HTMLVideoElement) });

  const remote: Engine = {
    loadHands: () => ask({ job: 'loadHands' }),
    extendRange: () => ask({ job: 'extendRange' }),
    loadFaces: () => ask({ job: 'loadFaces' }),
    hands: (video, tMs) => look('hands', video, tMs),
    faces: (video) => look('faces', video)
  };
  try {
    await remote.loadHands();
  } catch (e) {
    worker.terminate();
    throw e;
  }
  return remote;
}
