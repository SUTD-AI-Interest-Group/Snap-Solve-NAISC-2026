import type { HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { Hand } from './types';
import { MODEL_URL, WASM_BASE, versionFileset } from './trackerAssets';

let landmarker: HandLandmarker | null = null;
let loading: Promise<HandLandmarker> | null = null;

/**
 * Load the hand tracker once. Repeat calls share the same load, so a camera
 * retry never downloads or compiles the engine again. A failed load is
 * forgotten so the next call starts over.
 */
export function initHandLandmarker(numHands = 4): Promise<HandLandmarker> {
  loading ??= load(numHands).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function load(numHands: number): Promise<HandLandmarker> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = versionFileset(await FilesetResolver.forVisionTasks(WASM_BASE));
  const created = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  warmUp(created);
  landmarker = created;
  performance.mark('tracker-ready');
  return created;
}

/**
 * The first detection compiles GPU shaders, which can freeze the page. Do it on
 * a blank image now, while players are still on the lobby screens.
 */
function warmUp(l: HandLandmarker) {
  if (typeof document === 'undefined') return;
  try {
    const blank = document.createElement('canvas');
    blank.width = blank.height = 64;
    blank.getContext('2d')?.fillRect(0, 0, 64, 64);
    l.detectForVideo(blank, performance.now());
  } catch (e) {
    console.warn('tracker warm-up failed (continuing):', e);
  }
}

/** Detect hands in the current video frame. Empty until the tracker has loaded. */
export function detectHands(video: HTMLVideoElement, tsMs: number): Hand[] {
  if (!landmarker) return [];
  const res: HandLandmarkerResult = landmarker.detectForVideo(video, tsMs);
  const hands: Hand[] = [];
  for (let i = 0; i < res.landmarks.length; i++) {
    const lms = res.landmarks[i].map((p) => ({ x: p.x, y: p.y, z: p.z }));
    const conf = res.handedness[i]?.[0]?.score ?? 1;
    hands.push({
      landmarks: lms,
      worldLandmarks: res.worldLandmarks[i]?.map((p) => ({ x: p.x, y: p.y, z: p.z })),
      confidence: conf
    });
  }
  return hands;
}
