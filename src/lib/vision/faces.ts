import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import { crop, sizeOf, workerCanvas } from './crop';
import { FaceSeeker } from './faceSeeker';
import { FACE_MODEL_URL, WASM_BASE, siteUrl, versionFileset } from './trackerAssets';
import type { Picture, Point, Rect } from './types';

export type Face = {
  /** Face centre, mirrored like hand landmarks (left of screen = low x). */
  x: number;
  y: number;
  /** Width relative to the frame; the nearest face is the largest. */
  size: number;
  /** Outer corners of the eyes, left of the screen first. */
  eyes: [Point, Point];
  /** Top of the forehead. */
  top: Point;
  /** MediaPipe blendshape scores by name, each 0 to 1. */
  scores: Record<string, number>;
};

export type FaceCheck = {
  faces: Face[];
  /** How long the model worked, without any time spent waiting for its turn. */
  costMs: number;
};

/** Positions in the model's list of face points. */
const EYE_CORNERS = [33, 263] as const;
const FOREHEAD = 10;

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
    // Both sides share this model, so it can't follow faces from frame to frame.
    runningMode: 'IMAGE',
    // The player, and someone watching over their shoulder.
    numFaces: 2,
    outputFaceBlendshapes: true
  });
}

/** The model works on small images, so more detail than this only costs time. */
const CLOSE_UP_HEIGHT = 480;

/** One for each side of the camera picture. */
const seekers = [new FaceSeeker(0), new FaceSeeker(1)];

/**
 * Look for the player on each side, at most one face each. Looking at each side
 * alone means a crowd on one side can't use up the other player's place. Empty
 * until the model has loaded.
 */
export function detectFaces(picture: Picture): FaceCheck {
  const { width, height } = sizeOf(picture);
  if (!landmarker || !width || !height) return { faces: [], costMs: 0 };
  const startedAt = performance.now();
  const faces: Face[] = [];
  for (const [side, seeker] of seekers.entries()) {
    const found = seeker.views(width / height).map((view) => {
      const image = crop(picture, view, 'face', CLOSE_UP_HEIGHT);
      // The left of the camera picture is the right of the mirrored screen. A face
      // on the middle line is seen from both sides; count it on the one it is on.
      const onSide = (f: Face) => f.x < 0.5 === (side === 1);
      return image ? toFaces(landmarker!.detect(image), view).filter(onSide) : [];
    });
    const face = seeker.choose(found);
    if (face) faces.push(face);
  }
  return { faces, costMs: performance.now() - startedAt };
}

/** Faces found in part of the camera picture, placed in the whole mirrored picture. */
export function toFaces(
  res: Pick<FaceLandmarkerResult, 'faceLandmarks' | 'faceBlendshapes'>,
  view: Rect
): Face[] {
  return res.faceLandmarks.map((landmarks, i) => {
    const points = landmarks.map((p) => ({
      x: 1 - (view.x + p.x * view.w),
      y: view.y + p.y * view.h
    }));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const [a, b] = EYE_CORNERS.map((n) => points[n]);
    const scores: Record<string, number> = {};
    for (const c of res.faceBlendshapes[i]?.categories ?? []) scores[c.categoryName] = c.score;
    return {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      size: maxX - minX,
      eyes: a.x < b.x ? [a, b] : [b, a],
      top: points[FOREHEAD],
      scores
    };
  });
}
