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
  const create = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numHands,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

  // A GPU that can't run the model still loads it, and only fails on the first
  // detection. The CPU is slower but works there.
  let created = await create('GPU');
  try {
    warmUp(created);
  } catch (e) {
    console.warn('GPU hand tracking failed, using the CPU:', e);
    try {
      created.close();
    } catch {
      // Closing a tracker that has crashed can throw too.
    }
    created = await create('CPU');
    warmUp(created);
  }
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
  const blank = document.createElement('canvas');
  blank.width = blank.height = 64;
  blank.getContext('2d')?.fillRect(0, 0, 64, 64);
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
