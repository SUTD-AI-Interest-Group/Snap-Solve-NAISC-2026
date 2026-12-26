import type { HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { DetectedHand, Picture } from './types';
import { SIDE_WIDTH, mergeSides, sideStart, uncrop } from './sides';
import { MODEL_URL, WASM_BASE, siteUrl, versionFileset } from './trackerAssets';

type Delegate = 'GPU' | 'CPU';

const HANDS_PER_SIDE = 2;

/** More detail than this only costs time; the model works on small images. */
const MAX_CROP_HEIGHT = 720;

/**
 * The first tracker finds everyone's hands in the whole picture until the second
 * is ready. From then on each takes one side. The model shrinks whatever it is
 * given to a small square before looking for hands, so in a whole wide frame,
 * players a step or two back have hands too small to find.
 */
let first: { tracker: HandLandmarker; delegate: Delegate } | null = null;
let second: HandLandmarker | null = null;
let loadingFirst: Promise<void> | null = null;
let loadingSecond: Promise<void> | null = null;

/**
 * Load hand tracking once. Repeat calls share the same load, so a camera
 * retry never downloads or compiles the engine again. A failed load is
 * forgotten so the next call starts over.
 */
export function initHandLandmarker(): Promise<void> {
  loadingFirst ??= loadFirst().catch((e) => {
    loadingFirst = null;
    throw e;
  });
  return loadingFirst;
}

/**
 * Extend the range by giving each side of the picture its own tracker. Call it
 * once hand tracking is ready: every tracker compiles its own GPU programs, so
 * this takes as long again. Never rejects, because one tracker is enough to play.
 */
export function extendHandRange(): Promise<void> {
  loadingSecond ??= loadSecond().catch((e) => {
    console.warn('second hand tracker failed, keeping one:', e);
  });
  return loadingSecond;
}

async function create(delegate: Delegate, numHands: number): Promise<HandLandmarker> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = versionFileset(await FilesetResolver.forVisionTasks(siteUrl(WASM_BASE)));
  const tracker = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: siteUrl(MODEL_URL), delegate },
    canvas: workerCanvas(),
    runningMode: 'VIDEO',
    numHands,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  try {
    warmUp(tracker);
  } catch (e) {
    try {
      tracker.close();
    } catch {
      // Closing a tracker that has crashed can throw too.
    }
    throw new WarmUpError(e);
  }
  return tracker;
}

/** The tracker loaded but can't detect. */
class WarmUpError extends Error {
  constructor(cause: unknown) {
    super((cause as { message?: string } | null)?.message ?? String(cause), { cause });
  }
}

async function loadFirst(): Promise<void> {
  // Changing the number of hands later would compile everything again.
  const everyone = 4;
  try {
    first = { tracker: await create('GPU', everyone), delegate: 'GPU' };
  } catch (e) {
    // A GPU that can't run the model still loads it, and only fails on the first
    // detection. The CPU is slower but works there.
    if (!(e instanceof WarmUpError)) throw e;
    console.warn('GPU hand tracking failed, using the CPU:', e);
    first = { tracker: await create('CPU', everyone), delegate: 'CPU' };
  }
}

async function loadSecond(): Promise<void> {
  if (!first) throw new Error('the first has not loaded');
  second = await create(first.delegate, HANDS_PER_SIDE);
  // A tracker looks for new hands, its slowest step, whenever it follows fewer
  // than it was made for. The first was made for everyone's, so with only one
  // side to watch it would never stop looking. On the page the players would
  // feel another load, so it stays there.
  if (typeof document !== 'undefined') return;
  const everyone = first.tracker;
  first = { ...first, tracker: await create(first.delegate, HANDS_PER_SIDE) };
  everyone.close();
}

/**
 * The first detection compiles GPU shaders, which can take seconds. Do it on a
 * blank image now, while players are still on the lobby screens.
 */
function warmUp(l: HandLandmarker) {
  const blank = newCanvas(64, 64);
  if (!blank) return;
  context2d(blank)?.fillRect(0, 0, 64, 64);
  l.detectForVideo(blank, performance.now());
}

/** Explain a failed load, with advice that fits the cause. */
export function describeTrackerError(e: unknown): string {
  // Without WebGL 2 the tracker can't read camera frames, even on the CPU.
  if (!document.createElement('canvas').getContext('webgl2'))
    return "Hand tracking needs graphics acceleration (WebGL 2), which is off or unavailable in this browser. Turn on graphics acceleration in the browser's settings, or try another browser, then reload the page.";
  // A script that fails to download rejects with a bare Event.
  const reason =
    e instanceof Event
      ? 'the tracking engine did not download'
      : ((e as { message?: string } | null)?.message ?? String(e));
  return `Hand tracking failed to load: ${reason}. Check your internet connection and click Retry.`;
}

/** Detect hands in the current video frame. Empty until hand tracking has loaded. */
export function detectHands(picture: Picture, tsMs: number): DetectedHand[] {
  if (!first) return [];
  if (!second) return toHands(first.tracker.detectForVideo(picture, tsMs));
  const [left, right] = [first.tracker, second].map((tracker, side) => {
    const crop = cropSide(picture, side);
    return crop ? toHands(tracker.detectForVideo(crop, tsMs)).map((h) => uncrop(h, side)) : [];
  });
  return mergeSides(left, right);
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;

/** Null outside a browser. */
function newCanvas(width: number, height: number): Canvas | null {
  if (typeof document === 'undefined')
    return typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(width, height);
  return Object.assign(document.createElement('canvas'), { width, height });
}

const context2d = (canvas: Canvas) =>
  canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;

/**
 * MediaPipe decides from the browser's name whether it can draw in a worker, and
 * wrongly says no to Chrome on iPad. Giving it a canvas skips that check.
 */
export function workerCanvas(): OffscreenCanvas | undefined {
  if (typeof document !== 'undefined' || typeof OffscreenCanvas === 'undefined') return undefined;
  return new OffscreenCanvas(1, 1);
}

const crops: (Canvas | null)[] = [];

function cropSide(picture: Picture, side: number): Canvas | null {
  const [pw, ph] =
    'videoWidth' in picture
      ? [picture.videoWidth, picture.videoHeight]
      : [picture.width, picture.height];
  if (!pw || !ph) return null;
  const scale = Math.min(1, MAX_CROP_HEIGHT / ph);
  const w = Math.round(pw * SIDE_WIDTH * scale);
  const h = Math.round(ph * scale);
  const crop = (crops[side] ??= newCanvas(w, h));
  if (!crop) return null;
  if (crop.width !== w || crop.height !== h) {
    crop.width = w;
    crop.height = h;
  }
  const ctx = context2d(crop);
  if (!ctx) return null;
  ctx.drawImage(picture, sideStart(side) * pw, 0, SIDE_WIDTH * pw, ph, 0, 0, w, h);
  return crop;
}

function toHands(res: HandLandmarkerResult): DetectedHand[] {
  return res.landmarks.map((landmarks, i) => ({
    landmarks: landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z })),
    worldLandmarks: res.worldLandmarks[i]?.map((p) => ({ x: p.x, y: p.y, z: p.z })),
    confidence: res.handedness[i]?.[0]?.score ?? 1
  }));
}
