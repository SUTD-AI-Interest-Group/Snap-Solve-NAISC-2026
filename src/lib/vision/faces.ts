import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { workerCanvas } from './mediapipe';
import { FACE_MODEL_URL, WASM_BASE, siteUrl, versionFileset } from './trackerAssets';
import type { Picture } from './types';

export type Face = {
  /** Face centre, mirrored like hand landmarks (left of screen = low x). */
  x: number;
  y: number;
  /** Width relative to the frame; the nearest face is the largest. */
  size: number;
  /** MediaPipe blendshape scores by name, each 0 to 1. */
  scores: Record<string, number>;
};

let landmarker: FaceLandmarker | null = null;
let loading: Promise<void> | null = null;

/** Load the face model once. Only highlights use it, so the game never waits for it. */
export function initFaceLandmarker(): Promise<void> {
  loading ??= load().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function load(): Promise<void> {
  const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = versionFileset(await FilesetResolver.forVisionTasks(siteUrl(WASM_BASE)));
  landmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: siteUrl(FACE_MODEL_URL), delegate: 'GPU' },
    canvas: workerCanvas(),
    runningMode: 'VIDEO',
    numFaces: 2,
    outputFaceBlendshapes: true
  });
}

/** Detect faces in the current video frame. Empty until the model has loaded. */
export function detectFaces(picture: Picture, tsMs: number): Face[] {
  if (!landmarker) return [];
  const res = landmarker.detectForVideo(picture, tsMs);
  return res.faceLandmarks.map((points, i) => {
    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const scores: Record<string, number> = {};
    for (const c of res.faceBlendshapes[i]?.categories ?? []) scores[c.categoryName] = c.score;
    return { x: 1 - (minX + maxX) / 2, y: (minY + maxY) / 2, size: maxX - minX, scores };
  });
}
